CREATE TYPE "public"."cash_movement_reason" AS ENUM('float', 'expense', 'owner', 'bank_deposit', 'other');--> statement-breakpoint
CREATE TYPE "public"."cash_movement_type" AS ENUM('in', 'out');--> statement-breakpoint
CREATE TABLE "cash_movements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"shop_id" uuid NOT NULL,
	"type" "cash_movement_type" NOT NULL,
	"reason" "cash_movement_reason" NOT NULL,
	"amount" numeric(14, 2) NOT NULL,
	"note" text NOT NULL,
	"client_ref" uuid NOT NULL,
	"created_by" uuid,
	"approved_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cash_movements_amount_positive" CHECK ("cash_movements"."amount" > 0),
	CONSTRAINT "cash_movements_reason_fits" CHECK (("cash_movements"."type" = 'in' and "cash_movements"."reason" in ('float', 'owner', 'other')) or ("cash_movements"."type" = 'out' and "cash_movements"."reason" in ('expense', 'owner', 'bank_deposit', 'other')))
);
--> statement-breakpoint
ALTER TABLE "cash_movements" ADD CONSTRAINT "cash_movements_shop_id_shops_id_fk" FOREIGN KEY ("shop_id") REFERENCES "public"."shops"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_movements" ADD CONSTRAINT "cash_movements_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_movements" ADD CONSTRAINT "cash_movements_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "cash_movements_shop_client_ref_key" ON "cash_movements" USING btree ("shop_id","client_ref");--> statement-breakpoint
CREATE INDEX "cash_movements_shop_created_idx" ON "cash_movements" USING btree ("shop_id","created_at");--> statement-breakpoint
CREATE INDEX "cash_movements_created_by_idx" ON "cash_movements" USING btree ("created_by");