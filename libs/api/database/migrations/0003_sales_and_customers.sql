CREATE TYPE "public"."customer_entry_type" AS ENUM('sale', 'payment');--> statement-breakpoint
CREATE TYPE "public"."customer_payment_method" AS ENUM('cash', 'card');--> statement-breakpoint
CREATE TYPE "public"."payment_method" AS ENUM('cash', 'card', 'card_cash', 'credit', 'partial');--> statement-breakpoint
CREATE TYPE "public"."price_tier" AS ENUM('retail', 'wholesale');--> statement-breakpoint
ALTER TYPE "public"."stock_movement_type" ADD VALUE 'sale';--> statement-breakpoint
CREATE TABLE "customer_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"shop_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"type" "customer_entry_type" NOT NULL,
	"amount" numeric(14, 2) NOT NULL,
	"balance_after" numeric(14, 2) NOT NULL,
	"sale_id" uuid,
	"method" "customer_payment_method",
	"note" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "customer_entries_sale_adds_debt" CHECK (("customer_entries"."type" = 'sale') = ("customer_entries"."sale_id" is not null and "customer_entries"."amount" > 0)),
	CONSTRAINT "customer_entries_payment_reduces_debt" CHECK (("customer_entries"."type" = 'payment') = ("customer_entries"."method" is not null and "customer_entries"."amount" < 0)),
	CONSTRAINT "customer_entries_balance_not_negative" CHECK ("customer_entries"."balance_after" >= 0)
);
--> statement-breakpoint
CREATE TABLE "customers" (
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
	CONSTRAINT "customers_balance_not_negative" CHECK ("customers"."balance" >= 0)
);
--> statement-breakpoint
CREATE TABLE "sale_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sale_id" uuid NOT NULL,
	"shop_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"line_no" integer NOT NULL,
	"product_name" text NOT NULL,
	"unit" "product_unit" NOT NULL,
	"quantity" numeric(14, 3) NOT NULL,
	"unit_price" numeric(14, 2) NOT NULL,
	"retail_price" numeric(14, 2) NOT NULL,
	"gross" numeric(14, 2) NOT NULL,
	"discount" numeric(14, 2) NOT NULL,
	"total" numeric(14, 2) NOT NULL,
	"cost_total" numeric(14, 2) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sale_items_quantity_positive" CHECK ("sale_items"."quantity" > 0),
	CONSTRAINT "sale_items_discount_within_line" CHECK ("sale_items"."discount" >= 0 and "sale_items"."discount" <= "sale_items"."gross"),
	CONSTRAINT "sale_items_total_adds_up" CHECK ("sale_items"."total" = "sale_items"."gross" - "sale_items"."discount"),
	CONSTRAINT "sale_items_amounts_not_negative" CHECK ("sale_items"."unit_price" >= 0 and "sale_items"."retail_price" >= 0 and "sale_items"."cost_total" >= 0)
);
--> statement-breakpoint
CREATE TABLE "sales" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"shop_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"client_ref" uuid NOT NULL,
	"price_tier" "price_tier" NOT NULL,
	"payment_method" "payment_method" NOT NULL,
	"customer_id" uuid,
	"subtotal" numeric(14, 2) NOT NULL,
	"discount_total" numeric(14, 2) NOT NULL,
	"round_off" numeric(14, 2) NOT NULL,
	"total" numeric(14, 2) NOT NULL,
	"cost_total" numeric(14, 2) NOT NULL,
	"paid_cash" numeric(14, 2) NOT NULL,
	"paid_card" numeric(14, 2) NOT NULL,
	"credit_amount" numeric(14, 2) NOT NULL,
	"cash_tendered" numeric(14, 2) NOT NULL,
	"change_due" numeric(14, 2) NOT NULL,
	"card_reference" text,
	"note" text,
	"reprint_count" integer DEFAULT 0 NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sales_amounts_not_negative" CHECK ("sales"."subtotal" >= 0 and "sales"."discount_total" >= 0 and "sales"."round_off" >= 0 and "sales"."total" >= 0 and "sales"."cost_total" >= 0 and "sales"."paid_cash" >= 0 and "sales"."paid_card" >= 0 and "sales"."credit_amount" >= 0 and "sales"."change_due" >= 0),
	CONSTRAINT "sales_total_adds_up" CHECK ("sales"."total" = "sales"."subtotal" - "sales"."discount_total" - "sales"."round_off"),
	CONSTRAINT "sales_payment_adds_up" CHECK ("sales"."paid_cash" + "sales"."paid_card" + "sales"."credit_amount" = "sales"."total"),
	CONSTRAINT "sales_credit_has_customer" CHECK ("sales"."credit_amount" = 0 or "sales"."customer_id" is not null),
	CONSTRAINT "sales_change_adds_up" CHECK ("sales"."change_due" = "sales"."cash_tendered" - "sales"."paid_cash"),
	CONSTRAINT "sales_round_off_within_limit" CHECK ("sales"."round_off" <= 100.00),
	CONSTRAINT "sales_number_positive" CHECK ("sales"."number" > 0)
);
--> statement-breakpoint
ALTER TABLE "stock_movements" ADD COLUMN "sale_item_id" uuid;--> statement-breakpoint
ALTER TABLE "customer_entries" ADD CONSTRAINT "customer_entries_shop_id_shops_id_fk" FOREIGN KEY ("shop_id") REFERENCES "public"."shops"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_entries" ADD CONSTRAINT "customer_entries_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_entries" ADD CONSTRAINT "customer_entries_sale_id_sales_id_fk" FOREIGN KEY ("sale_id") REFERENCES "public"."sales"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_entries" ADD CONSTRAINT "customer_entries_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_shop_id_shops_id_fk" FOREIGN KEY ("shop_id") REFERENCES "public"."shops"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sale_items" ADD CONSTRAINT "sale_items_sale_id_sales_id_fk" FOREIGN KEY ("sale_id") REFERENCES "public"."sales"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sale_items" ADD CONSTRAINT "sale_items_shop_id_shops_id_fk" FOREIGN KEY ("shop_id") REFERENCES "public"."shops"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sale_items" ADD CONSTRAINT "sale_items_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales" ADD CONSTRAINT "sales_shop_id_shops_id_fk" FOREIGN KEY ("shop_id") REFERENCES "public"."shops"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales" ADD CONSTRAINT "sales_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales" ADD CONSTRAINT "sales_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "customer_entries_customer_created_idx" ON "customer_entries" USING btree ("customer_id","created_at");--> statement-breakpoint
CREATE INDEX "customer_entries_shop_created_idx" ON "customer_entries" USING btree ("shop_id","created_at");--> statement-breakpoint
CREATE INDEX "customer_entries_sale_id_idx" ON "customer_entries" USING btree ("sale_id");--> statement-breakpoint
CREATE UNIQUE INDEX "customers_shop_phone_key" ON "customers" USING btree ("shop_id","phone") WHERE "customers"."phone" is not null;--> statement-breakpoint
CREATE INDEX "customers_shop_name_idx" ON "customers" USING btree ("shop_id",lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "sale_items_sale_line_key" ON "sale_items" USING btree ("sale_id","line_no");--> statement-breakpoint
CREATE INDEX "sale_items_product_id_idx" ON "sale_items" USING btree ("product_id");--> statement-breakpoint
CREATE UNIQUE INDEX "sales_shop_number_key" ON "sales" USING btree ("shop_id","number");--> statement-breakpoint
CREATE UNIQUE INDEX "sales_shop_client_ref_key" ON "sales" USING btree ("shop_id","client_ref");--> statement-breakpoint
CREATE INDEX "sales_shop_created_idx" ON "sales" USING btree ("shop_id","created_at");--> statement-breakpoint
CREATE INDEX "sales_created_by_created_idx" ON "sales" USING btree ("created_by","created_at");--> statement-breakpoint
CREATE INDEX "sales_customer_id_idx" ON "sales" USING btree ("customer_id");--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_sale_item_id_sale_items_id_fk" FOREIGN KEY ("sale_item_id") REFERENCES "public"."sale_items"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "stock_movements_sale_item_id_idx" ON "stock_movements" USING btree ("sale_item_id");--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_sale_has_item" CHECK (("stock_movements"."type"::text = 'sale') = ("stock_movements"."sale_item_id" is not null));--> statement-breakpoint
-- Cashiers could always give discounts; it is now a permission an admin can take away.
INSERT INTO "user_permissions" ("user_id", "permission")
SELECT "id", 'sales:discount' FROM "users" WHERE "role" = 'cashier'
ON CONFLICT DO NOTHING;
