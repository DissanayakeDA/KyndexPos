CREATE TABLE "approval_pins" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"pin_hash" text NOT NULL,
	"set_at" timestamp with time zone DEFAULT now() NOT NULL,
	"failures" integer DEFAULT 0 NOT NULL,
	"locked_until" timestamp with time zone,
	"last_used_at" timestamp with time zone,
	CONSTRAINT "approval_pins_failures_not_negative" CHECK ("approval_pins"."failures" >= 0)
);
--> statement-breakpoint
ALTER TABLE "sale_returns" ADD COLUMN "approved_by" uuid;--> statement-breakpoint
ALTER TABLE "approval_pins" ADD CONSTRAINT "approval_pins_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sale_returns" ADD CONSTRAINT "sale_returns_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;