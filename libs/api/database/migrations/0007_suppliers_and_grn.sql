CREATE TYPE "public"."supplier_entry_type" AS ENUM('opening', 'goods_received');--> statement-breakpoint
CREATE TABLE "goods_receipt_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"goods_receipt_id" uuid NOT NULL,
	"shop_id" uuid NOT NULL,
	"line_no" integer NOT NULL,
	"product_id" uuid NOT NULL,
	"batch_id" uuid NOT NULL,
	"product_name" text NOT NULL,
	"unit" "product_unit" NOT NULL,
	"quantity" numeric(14, 3) NOT NULL,
	"buying_price" numeric(14, 2) NOT NULL,
	"total" numeric(14, 2) NOT NULL,
	CONSTRAINT "goods_receipt_items_quantity_positive" CHECK ("goods_receipt_items"."quantity" > 0),
	CONSTRAINT "goods_receipt_items_amounts_not_negative" CHECK ("goods_receipt_items"."buying_price" >= 0 and "goods_receipt_items"."total" >= 0)
);
--> statement-breakpoint
CREATE TABLE "goods_receipts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"shop_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"client_ref" uuid NOT NULL,
	"supplier_id" uuid NOT NULL,
	"supplier_invoice_no" text,
	"received_on" date NOT NULL,
	"note" text,
	"total" numeric(14, 2) NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "goods_receipts_number_positive" CHECK ("goods_receipts"."number" > 0),
	CONSTRAINT "goods_receipts_total_not_negative" CHECK ("goods_receipts"."total" >= 0)
);
--> statement-breakpoint
CREATE TABLE "supplier_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"shop_id" uuid NOT NULL,
	"supplier_id" uuid NOT NULL,
	"type" "supplier_entry_type" NOT NULL,
	"amount" numeric(14, 2) NOT NULL,
	"balance_after" numeric(14, 2) NOT NULL,
	"goods_receipt_id" uuid,
	"note" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "supplier_entries_opening_adds_debt" CHECK ("supplier_entries"."type"::text <> 'opening' or "supplier_entries"."amount" > 0),
	CONSTRAINT "supplier_entries_goods_received_has_grn" CHECK (("supplier_entries"."type"::text = 'goods_received') = ("supplier_entries"."goods_receipt_id" is not null and "supplier_entries"."amount" >= 0)),
	CONSTRAINT "supplier_entries_balance_not_negative" CHECK ("supplier_entries"."balance_after" >= 0)
);
--> statement-breakpoint
CREATE TABLE "suppliers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"shop_id" uuid NOT NULL,
	"name" text NOT NULL,
	"phone" text,
	"address" text,
	"note" text,
	"balance" numeric(14, 2) DEFAULT '0' NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "suppliers_balance_not_negative" CHECK ("suppliers"."balance" >= 0)
);
--> statement-breakpoint
ALTER TABLE "goods_receipt_items" ADD CONSTRAINT "goods_receipt_items_goods_receipt_id_goods_receipts_id_fk" FOREIGN KEY ("goods_receipt_id") REFERENCES "public"."goods_receipts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goods_receipt_items" ADD CONSTRAINT "goods_receipt_items_shop_id_shops_id_fk" FOREIGN KEY ("shop_id") REFERENCES "public"."shops"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goods_receipt_items" ADD CONSTRAINT "goods_receipt_items_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goods_receipt_items" ADD CONSTRAINT "goods_receipt_items_batch_id_stock_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."stock_batches"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goods_receipts" ADD CONSTRAINT "goods_receipts_shop_id_shops_id_fk" FOREIGN KEY ("shop_id") REFERENCES "public"."shops"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goods_receipts" ADD CONSTRAINT "goods_receipts_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goods_receipts" ADD CONSTRAINT "goods_receipts_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_entries" ADD CONSTRAINT "supplier_entries_shop_id_shops_id_fk" FOREIGN KEY ("shop_id") REFERENCES "public"."shops"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_entries" ADD CONSTRAINT "supplier_entries_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_entries" ADD CONSTRAINT "supplier_entries_goods_receipt_id_goods_receipts_id_fk" FOREIGN KEY ("goods_receipt_id") REFERENCES "public"."goods_receipts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_entries" ADD CONSTRAINT "supplier_entries_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_shop_id_shops_id_fk" FOREIGN KEY ("shop_id") REFERENCES "public"."shops"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "goods_receipt_items_receipt_line_key" ON "goods_receipt_items" USING btree ("goods_receipt_id","line_no");--> statement-breakpoint
CREATE UNIQUE INDEX "goods_receipt_items_batch_id_key" ON "goods_receipt_items" USING btree ("batch_id");--> statement-breakpoint
CREATE INDEX "goods_receipt_items_product_id_idx" ON "goods_receipt_items" USING btree ("product_id");--> statement-breakpoint
CREATE UNIQUE INDEX "goods_receipts_shop_number_key" ON "goods_receipts" USING btree ("shop_id","number");--> statement-breakpoint
CREATE UNIQUE INDEX "goods_receipts_shop_client_ref_key" ON "goods_receipts" USING btree ("shop_id","client_ref");--> statement-breakpoint
CREATE UNIQUE INDEX "goods_receipts_supplier_invoice_key" ON "goods_receipts" USING btree ("supplier_id",lower("supplier_invoice_no")) WHERE "goods_receipts"."supplier_invoice_no" is not null;--> statement-breakpoint
CREATE INDEX "goods_receipts_shop_created_idx" ON "goods_receipts" USING btree ("shop_id","created_at");--> statement-breakpoint
CREATE INDEX "goods_receipts_supplier_created_idx" ON "goods_receipts" USING btree ("supplier_id","created_at");--> statement-breakpoint
CREATE INDEX "supplier_entries_supplier_created_idx" ON "supplier_entries" USING btree ("supplier_id","created_at");--> statement-breakpoint
CREATE INDEX "supplier_entries_shop_created_idx" ON "supplier_entries" USING btree ("shop_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "supplier_entries_goods_receipt_id_key" ON "supplier_entries" USING btree ("goods_receipt_id");--> statement-breakpoint
CREATE UNIQUE INDEX "suppliers_shop_name_key" ON "suppliers" USING btree ("shop_id",lower("name"));