CREATE TABLE "cash_shifts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"shop_id" uuid NOT NULL,
	"previous_shift_id" uuid,
	"opened_at" timestamp with time zone NOT NULL,
	"opened_by" uuid,
	"opening" numeric(14, 2) NOT NULL,
	"opening_counts" jsonb NOT NULL,
	"taken_over" boolean DEFAULT false NOT NULL,
	"opening_expected" numeric(14, 2),
	"open_client_ref" uuid NOT NULL,
	"closed_at" timestamp with time zone,
	"closed_by" uuid,
	"closing_counts" jsonb,
	"sales_cash" numeric(14, 2),
	"refunds_cash" numeric(14, 2),
	"customer_payments" numeric(14, 2),
	"supplier_payments" numeric(14, 2),
	"cash_in" numeric(14, 2),
	"cash_out" numeric(14, 2),
	"expected" numeric(14, 2),
	"counted" numeric(14, 2),
	"note" text,
	"close_client_ref" uuid,
	CONSTRAINT "cash_shifts_ended_together" CHECK (num_nulls("cash_shifts"."closed_at", "cash_shifts"."closing_counts", "cash_shifts"."sales_cash", "cash_shifts"."refunds_cash", "cash_shifts"."customer_payments", "cash_shifts"."supplier_payments", "cash_shifts"."cash_in", "cash_shifts"."cash_out", "cash_shifts"."expected", "cash_shifts"."counted", "cash_shifts"."close_client_ref") in (0, 11)),
	CONSTRAINT "cash_shifts_amounts_not_negative" CHECK ("cash_shifts"."opening" >= 0 and "cash_shifts"."sales_cash" >= 0 and "cash_shifts"."refunds_cash" >= 0 and "cash_shifts"."customer_payments" >= 0 and "cash_shifts"."supplier_payments" >= 0 and "cash_shifts"."cash_in" >= 0 and "cash_shifts"."cash_out" >= 0 and "cash_shifts"."counted" >= 0),
	CONSTRAINT "cash_shifts_expected_adds_up" CHECK ("cash_shifts"."expected" = "cash_shifts"."opening" + "cash_shifts"."sales_cash" - "cash_shifts"."refunds_cash" + "cash_shifts"."customer_payments" - "cash_shifts"."supplier_payments" + "cash_shifts"."cash_in" - "cash_shifts"."cash_out"),
	CONSTRAINT "cash_shifts_in_order" CHECK ("cash_shifts"."closed_at" >= "cash_shifts"."opened_at"),
	CONSTRAINT "cash_shifts_opening_check" CHECK (("cash_shifts"."previous_shift_id" is null) = ("cash_shifts"."opening_expected" is null)),
	CONSTRAINT "cash_shifts_taken_over_from_previous" CHECK (not "cash_shifts"."taken_over" or "cash_shifts"."previous_shift_id" is not null)
);
--> statement-breakpoint
ALTER TABLE "cash_shifts" ADD CONSTRAINT "cash_shifts_shop_id_shops_id_fk" FOREIGN KEY ("shop_id") REFERENCES "public"."shops"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_shifts" ADD CONSTRAINT "cash_shifts_previous_shift_id_cash_shifts_id_fk" FOREIGN KEY ("previous_shift_id") REFERENCES "public"."cash_shifts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_shifts" ADD CONSTRAINT "cash_shifts_opened_by_users_id_fk" FOREIGN KEY ("opened_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_shifts" ADD CONSTRAINT "cash_shifts_closed_by_users_id_fk" FOREIGN KEY ("closed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "cash_shifts_shop_open_client_ref_key" ON "cash_shifts" USING btree ("shop_id","open_client_ref");--> statement-breakpoint
CREATE UNIQUE INDEX "cash_shifts_shop_close_client_ref_key" ON "cash_shifts" USING btree ("shop_id","close_client_ref");--> statement-breakpoint
CREATE UNIQUE INDEX "cash_shifts_shop_open_key" ON "cash_shifts" USING btree ("shop_id") WHERE "cash_shifts"."closed_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "cash_shifts_previous_key" ON "cash_shifts" USING btree ("previous_shift_id") WHERE "cash_shifts"."previous_shift_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "cash_shifts_shop_first_key" ON "cash_shifts" USING btree ("shop_id") WHERE "cash_shifts"."previous_shift_id" is null;--> statement-breakpoint
CREATE INDEX "cash_shifts_shop_opened_idx" ON "cash_shifts" USING btree ("shop_id","opened_at");--> statement-breakpoint
CREATE INDEX "cash_shifts_opened_by_idx" ON "cash_shifts" USING btree ("opened_by","opened_at");