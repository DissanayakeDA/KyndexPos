CREATE TYPE "public"."sale_return_kind" AS ENUM('void', 'refund');--> statement-breakpoint
ALTER TYPE "public"."customer_entry_type" ADD VALUE 'refund';--> statement-breakpoint
ALTER TYPE "public"."stock_movement_type" ADD VALUE 'return';--> statement-breakpoint
CREATE TABLE "sale_return_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"return_id" uuid NOT NULL,
	"sale_item_id" uuid NOT NULL,
	"quantity" numeric(14, 3) NOT NULL,
	"amount" numeric(14, 2) NOT NULL,
	"cost_total" numeric(14, 2) NOT NULL,
	"restock" boolean NOT NULL,
	CONSTRAINT "sale_return_items_quantity_positive" CHECK ("sale_return_items"."quantity" > 0),
	CONSTRAINT "sale_return_items_amounts_not_negative" CHECK ("sale_return_items"."amount" >= 0 and "sale_return_items"."cost_total" >= 0)
);
--> statement-breakpoint
CREATE TABLE "sale_returns" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"shop_id" uuid NOT NULL,
	"sale_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"client_ref" uuid NOT NULL,
	"kind" "sale_return_kind" NOT NULL,
	"amount" numeric(14, 2) NOT NULL,
	"credit_back" numeric(14, 2) NOT NULL,
	"cash_back" numeric(14, 2) NOT NULL,
	"card_back" numeric(14, 2) NOT NULL,
	"cost_total" numeric(14, 2) NOT NULL,
	"restocked_cost" numeric(14, 2) NOT NULL,
	"reason" text NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sale_returns_amounts_not_negative" CHECK ("sale_returns"."amount" >= 0 and "sale_returns"."credit_back" >= 0 and "sale_returns"."cash_back" >= 0 and "sale_returns"."card_back" >= 0 and "sale_returns"."restocked_cost" >= 0),
	CONSTRAINT "sale_returns_amount_adds_up" CHECK ("sale_returns"."credit_back" + "sale_returns"."cash_back" + "sale_returns"."card_back" = "sale_returns"."amount"),
	CONSTRAINT "sale_returns_restocked_within_cost" CHECK ("sale_returns"."restocked_cost" <= "sale_returns"."cost_total"),
	CONSTRAINT "sale_returns_number_positive" CHECK ("sale_returns"."number" > 0)
);
--> statement-breakpoint
ALTER TABLE "stock_movements" DROP CONSTRAINT "stock_movements_sale_has_item";--> statement-breakpoint
ALTER TABLE "stock_movements" ADD COLUMN "sale_return_id" uuid;--> statement-breakpoint
ALTER TABLE "customer_entries" ADD COLUMN "sale_return_id" uuid;--> statement-breakpoint
ALTER TABLE "sales" ADD COLUMN "refunded_total" numeric(14, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "sales" ADD COLUMN "voided_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "sale_return_items" ADD CONSTRAINT "sale_return_items_return_id_sale_returns_id_fk" FOREIGN KEY ("return_id") REFERENCES "public"."sale_returns"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sale_return_items" ADD CONSTRAINT "sale_return_items_sale_item_id_sale_items_id_fk" FOREIGN KEY ("sale_item_id") REFERENCES "public"."sale_items"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sale_returns" ADD CONSTRAINT "sale_returns_shop_id_shops_id_fk" FOREIGN KEY ("shop_id") REFERENCES "public"."shops"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sale_returns" ADD CONSTRAINT "sale_returns_sale_id_sales_id_fk" FOREIGN KEY ("sale_id") REFERENCES "public"."sales"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sale_returns" ADD CONSTRAINT "sale_returns_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "sale_return_items_return_item_key" ON "sale_return_items" USING btree ("return_id","sale_item_id");--> statement-breakpoint
CREATE INDEX "sale_return_items_sale_item_id_idx" ON "sale_return_items" USING btree ("sale_item_id");--> statement-breakpoint
CREATE UNIQUE INDEX "sale_returns_shop_number_key" ON "sale_returns" USING btree ("shop_id","number");--> statement-breakpoint
CREATE UNIQUE INDEX "sale_returns_shop_client_ref_key" ON "sale_returns" USING btree ("shop_id","client_ref");--> statement-breakpoint
CREATE INDEX "sale_returns_shop_created_idx" ON "sale_returns" USING btree ("shop_id","created_at");--> statement-breakpoint
CREATE INDEX "sale_returns_sale_id_idx" ON "sale_returns" USING btree ("sale_id");--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_sale_return_id_sale_returns_id_fk" FOREIGN KEY ("sale_return_id") REFERENCES "public"."sale_returns"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_entries" ADD CONSTRAINT "customer_entries_sale_return_id_sale_returns_id_fk" FOREIGN KEY ("sale_return_id") REFERENCES "public"."sale_returns"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "stock_movements_sale_return_id_idx" ON "stock_movements" USING btree ("sale_return_id");--> statement-breakpoint
CREATE INDEX "customer_entries_sale_return_id_idx" ON "customer_entries" USING btree ("sale_return_id");--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_return_has_return" CHECK (("stock_movements"."type"::text = 'return') = ("stock_movements"."sale_return_id" is not null and "stock_movements"."quantity" > 0));--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_sale_has_item" CHECK (("stock_movements"."type"::text in ('sale', 'return')) = ("stock_movements"."sale_item_id" is not null));--> statement-breakpoint
ALTER TABLE "customer_entries" ADD CONSTRAINT "customer_entries_refund_reduces_debt" CHECK (("customer_entries"."type"::text = 'refund') = ("customer_entries"."sale_return_id" is not null and "customer_entries"."sale_id" is not null and "customer_entries"."amount" < 0));--> statement-breakpoint
ALTER TABLE "sales" ADD CONSTRAINT "sales_refunded_within_total" CHECK ("sales"."refunded_total" >= 0 and "sales"."refunded_total" <= "sales"."total");--> statement-breakpoint
ALTER TABLE "sales" ADD CONSTRAINT "sales_voided_fully_refunded" CHECK ("sales"."voided_at" is null or "sales"."refunded_total" = "sales"."total");