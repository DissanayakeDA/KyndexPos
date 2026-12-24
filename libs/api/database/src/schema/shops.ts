import { pgTable, text, uniqueIndex } from 'drizzle-orm/pg-core';
import { primaryId, timestamps } from './columns';
import { shopStatusEnum } from './enums';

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

export type ShopRow = typeof shops.$inferSelect;
export type NewShopRow = typeof shops.$inferInsert;
