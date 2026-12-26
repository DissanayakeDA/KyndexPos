CREATE TYPE "public"."cheque_direction" AS ENUM('issued', 'received');--> statement-breakpoint
CREATE TYPE "public"."cheque_status" AS ENUM('pending', 'cleared', 'bounced', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."supplier_payment_method" AS ENUM('cash', 'bank_transfer', 'cheque');--> statement-breakpoint
ALTER TYPE "public"."supplier_entry_type" ADD VALUE 'payment';--> statement-breakpoint
CREATE TABLE "cheques" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"shop_id" uuid NOT NULL,
	"direction" "cheque_direction" NOT NULL,
	"status" "cheque_status" DEFAULT 'pending' NOT NULL,
	"supplier_id" uuid,
	"customer_id" uuid,
	"number" text NOT NULL,
	"bank" text NOT NULL,
	"cheque_date" date NOT NULL,
	"amount" numeric(14, 2) NOT NULL,
	"status_changed_at" timestamp with time zone,
	"status_changed_by" uuid,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cheques_amount_positive" CHECK ("cheques"."amount" > 0),
	CONSTRAINT "cheques_party" CHECK (("cheques"."direction" = 'issued' and "cheques"."supplier_id" is not null and "cheques"."customer_id" is null) or ("cheques"."direction" = 'received' and "cheques"."customer_id" is not null and "cheques"."supplier_id" is null))
);
--> statement-breakpoint
ALTER TABLE "supplier_entries" DROP CONSTRAINT "supplier_entries_goods_received_has_grn";--> statement-breakpoint
DROP INDEX "supplier_entries_goods_receipt_id_key";--> statement-breakpoint
ALTER TABLE "supplier_entries" ADD COLUMN "method" "supplier_payment_method";--> statement-breakpoint
ALTER TABLE "supplier_entries" ADD COLUMN "reference" text;--> statement-breakpoint
ALTER TABLE "supplier_entries" ADD COLUMN "cheque_id" uuid;--> statement-breakpoint
ALTER TABLE "supplier_entries" ADD COLUMN "client_ref" uuid;--> statement-breakpoint
ALTER TABLE "cheques" ADD CONSTRAINT "cheques_shop_id_shops_id_fk" FOREIGN KEY ("shop_id") REFERENCES "public"."shops"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cheques" ADD CONSTRAINT "cheques_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cheques" ADD CONSTRAINT "cheques_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cheques" ADD CONSTRAINT "cheques_status_changed_by_users_id_fk" FOREIGN KEY ("status_changed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cheques" ADD CONSTRAINT "cheques_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "cheques_issued_number_key" ON "cheques" USING btree ("shop_id",lower("bank"),"number") WHERE "cheques"."direction" = 'issued';--> statement-breakpoint
CREATE INDEX "cheques_shop_status_date_idx" ON "cheques" USING btree ("shop_id","status","cheque_date");--> statement-breakpoint
CREATE INDEX "cheques_supplier_id_idx" ON "cheques" USING btree ("supplier_id");--> statement-breakpoint
CREATE INDEX "cheques_customer_id_idx" ON "cheques" USING btree ("customer_id");--> statement-breakpoint
ALTER TABLE "supplier_entries" ADD CONSTRAINT "supplier_entries_cheque_id_cheques_id_fk" FOREIGN KEY ("cheque_id") REFERENCES "public"."cheques"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "supplier_entries_shop_client_ref_key" ON "supplier_entries" USING btree ("shop_id","client_ref") WHERE "supplier_entries"."client_ref" is not null;--> statement-breakpoint
CREATE INDEX "supplier_entries_cheque_id_idx" ON "supplier_entries" USING btree ("cheque_id");--> statement-breakpoint
CREATE UNIQUE INDEX "supplier_entries_goods_receipt_id_key" ON "supplier_entries" USING btree ("goods_receipt_id") WHERE "supplier_entries"."type" = 'goods_received';--> statement-breakpoint
ALTER TABLE "supplier_entries" ADD CONSTRAINT "supplier_entries_grn_entry_types" CHECK ("supplier_entries"."goods_receipt_id" is null or "supplier_entries"."type"::text in ('goods_received', 'payment'));--> statement-breakpoint
ALTER TABLE "supplier_entries" ADD CONSTRAINT "supplier_entries_payment_has_method" CHECK (("supplier_entries"."type"::text = 'payment') = ("supplier_entries"."method" is not null and "supplier_entries"."amount" < 0));--> statement-breakpoint
ALTER TABLE "supplier_entries" ADD CONSTRAINT "supplier_entries_cheque_payment" CHECK (coalesce("supplier_entries"."method" = 'cheque', false) = ("supplier_entries"."cheque_id" is not null));--> statement-breakpoint
ALTER TABLE "supplier_entries" ADD CONSTRAINT "supplier_entries_goods_received_has_grn" CHECK ("supplier_entries"."type"::text <> 'goods_received' or ("supplier_entries"."goods_receipt_id" is not null and "supplier_entries"."amount" >= 0));