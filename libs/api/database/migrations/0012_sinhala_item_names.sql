CREATE TYPE "public"."receipt_item_names" AS ENUM('sinhala', 'product');--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "sinhala_name" text;--> statement-breakpoint
ALTER TABLE "sale_items" ADD COLUMN "product_sinhala_name" text;--> statement-breakpoint
ALTER TABLE "shop_receipt_settings" ADD COLUMN "item_names" "receipt_item_names" DEFAULT 'sinhala' NOT NULL;