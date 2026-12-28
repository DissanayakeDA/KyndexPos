import {
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { primaryId, timestamps } from './columns';
import {
  receiptItemNamesEnum,
  receiptLanguageEnum,
  shopStatusEnum,
} from './enums';

/** A tenant: one retail or wholesale business. All operational data belongs to a shop. */
export const shops = pgTable(
  'shops',
  {
    id: primaryId(),
    name: text().notNull(),
    /** Short unique code, lowercase (for example `colombo-traders`). */
    slug: text().notNull(),
    status: shopStatusEnum().notNull().default('active'),
    ...timestamps,
  },
  (t) => [uniqueIndex('shops_slug_key').on(t.slug)],
);

/**
 * What a shop prints on its bills. One row per shop, made when its admin first
 * saves; until then bills print the defaults. Empty texts mean "the default".
 */
export const shopReceiptSettings = pgTable('shop_receipt_settings', {
  shopId: uuid()
    .primaryKey()
    .references(() => shops.id, { onDelete: 'cascade' }),
  /** Printed instead of the shop's name when set. */
  name: text().notNull().default(''),
  address: text().notNull().default(''),
  phone: text().notNull().default(''),
  greeting: text().notNull().default(''),
  language: receiptLanguageEnum().notNull().default('si'),
  /** Sinhala names print for the products that have one. */
  itemNames: receiptItemNamesEnum().notNull().default('sinhala'),
  /** A small PNG, JPEG or WebP picture as a data URL. */
  logo: text(),
  updatedAt: timestamp({ withTimezone: true, mode: 'date' })
    .notNull()
    .defaultNow(),
});

export type ShopRow = typeof shops.$inferSelect;
export type NewShopRow = typeof shops.$inferInsert;
