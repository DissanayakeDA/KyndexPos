CREATE TYPE "public"."receipt_language" AS ENUM('si', 'en');--> statement-breakpoint
CREATE TABLE "shop_receipt_settings" (
	"shop_id" uuid PRIMARY KEY NOT NULL,
	"name" text DEFAULT '' NOT NULL,
	"address" text DEFAULT '' NOT NULL,
	"phone" text DEFAULT '' NOT NULL,
	"greeting" text DEFAULT '' NOT NULL,
	"language" "receipt_language" DEFAULT 'si' NOT NULL,
	"logo" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "shop_receipt_settings" ADD CONSTRAINT "shop_receipt_settings_shop_id_shops_id_fk" FOREIGN KEY ("shop_id") REFERENCES "public"."shops"("id") ON DELETE cascade ON UPDATE no action;