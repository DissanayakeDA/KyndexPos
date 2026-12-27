CREATE TYPE "public"."stock_adjustment_reason" AS ENUM('count_correction', 'damaged', 'expired', 'lost', 'returned_to_supplier', 'other');--> statement-breakpoint
ALTER TYPE "public"."stock_movement_type" ADD VALUE 'received';--> statement-breakpoint
ALTER TYPE "public"."stock_movement_type" ADD VALUE 'adjustment';--> statement-breakpoint
CREATE TABLE "stock_batches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"shop_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"code" text,
	"supplier_name" text,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expiry_date" date,
	"manufactured_date" date,
	"buying_price" numeric(14, 2) NOT NULL,
	"wholesale_price" numeric(14, 2) NOT NULL,
	"retail_price" numeric(14, 2) NOT NULL,
	"selling_price" numeric(14, 2) NOT NULL,
	"quantity_received" numeric(14, 3) NOT NULL,
	"quantity_on_hand" numeric(14, 3) NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stock_batches_prices_not_negative" CHECK ("stock_batches"."buying_price" >= 0 and "stock_batches"."wholesale_price" >= 0 and "stock_batches"."retail_price" >= 0 and "stock_batches"."selling_price" >= 0),
	CONSTRAINT "stock_batches_selling_price_within_mrp" CHECK ("stock_batches"."selling_price" <= "stock_batches"."retail_price"),
	CONSTRAINT "stock_batches_quantity_on_hand_not_negative" CHECK ("stock_batches"."quantity_on_hand" >= 0),
	CONSTRAINT "stock_batches_dates_in_order" CHECK ("stock_batches"."manufactured_date" is null or "stock_batches"."expiry_date" is null or "stock_batches"."manufactured_date" <= "stock_batches"."expiry_date")
);
--> statement-breakpoint
-- Added nullable, filled in below, then made NOT NULL.
ALTER TABLE "stock_movements" ADD COLUMN "batch_id" uuid;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD COLUMN "reason" "stock_adjustment_reason";--> statement-breakpoint
ALTER TABLE "stock_movements" ADD COLUMN "balance_after" numeric(14, 3);--> statement-breakpoint
ALTER TABLE "stock_batches" ADD CONSTRAINT "stock_batches_shop_id_shops_id_fk" FOREIGN KEY ("shop_id") REFERENCES "public"."shops"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_batches" ADD CONSTRAINT "stock_batches_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_batches" ADD CONSTRAINT "stock_batches_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "stock_batches_product_number_key" ON "stock_batches" USING btree ("product_id","number");--> statement-breakpoint
CREATE INDEX "stock_batches_product_received_idx" ON "stock_batches" USING btree ("product_id","received_at");--> statement-breakpoint
CREATE INDEX "stock_batches_shop_expiry_idx" ON "stock_batches" USING btree ("shop_id","expiry_date") WHERE "stock_batches"."expiry_date" is not null and "stock_batches"."quantity_on_hand" > 0;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_batch_id_stock_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."stock_batches"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "stock_movements_batch_id_idx" ON "stock_movements" USING btree ("batch_id");--> statement-breakpoint
-- Existing stock becomes each product's batch 1, at the product's current prices.
INSERT INTO "stock_batches" (
	"shop_id", "product_id", "number", "supplier_name", "received_at",
	"buying_price", "wholesale_price", "retail_price", "selling_price",
	"quantity_received", "quantity_on_hand", "created_by", "created_at", "updated_at"
)
SELECT
	p."shop_id", p."id", 1, p."supplier_name", p."created_at",
	p."buying_price", p."wholesale_price", p."retail_price", p."selling_price",
	greatest(
		coalesce((SELECT sum(m."quantity") FROM "stock_movements" m WHERE m."product_id" = p."id" AND m."quantity" > 0), 0),
		p."stock_quantity"
	),
	p."stock_quantity", p."created_by", p."created_at", now()
FROM "products" p
WHERE p."stock_quantity" > 0
	OR EXISTS (SELECT 1 FROM "stock_movements" m WHERE m."product_id" = p."id");--> statement-breakpoint
UPDATE "stock_movements" m SET "batch_id" = b."id"
FROM "stock_batches" b
WHERE b."product_id" = m."product_id" AND b."number" = 1;--> statement-breakpoint
-- Stock without a movement (none is expected) gets one, so the ledger adds up.
INSERT INTO "stock_movements" ("shop_id", "product_id", "batch_id", "type", "quantity", "unit_cost", "note", "created_by", "created_at")
SELECT b."shop_id", b."product_id", b."id", 'opening', b."quantity_on_hand", b."buying_price", 'Starting stock', b."created_by", b."created_at"
FROM "stock_batches" b
WHERE b."quantity_on_hand" > 0
	AND NOT EXISTS (SELECT 1 FROM "stock_movements" m WHERE m."batch_id" = b."id");--> statement-breakpoint
UPDATE "stock_movements" m SET "balance_after" = running."balance"
FROM (
	SELECT "id", sum("quantity") OVER (PARTITION BY "batch_id" ORDER BY "created_at", "id") AS "balance"
	FROM "stock_movements"
) running
WHERE running."id" = m."id";--> statement-breakpoint
ALTER TABLE "stock_movements" ALTER COLUMN "batch_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "stock_movements" ALTER COLUMN "balance_after" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_reason_for_adjustments" CHECK (("stock_movements"."type"::text = 'adjustment') = ("stock_movements"."reason" is not null));--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_quantity_not_zero" CHECK ("stock_movements"."quantity" <> 0);