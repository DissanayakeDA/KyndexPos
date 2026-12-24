import { sql } from 'drizzle-orm';
import {
  check,
  index,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { primaryId, timestamps } from './columns';
import { productUnitEnum, stockMovementTypeEnum } from './enums';
import { shops } from './shops';
import { users } from './users';

/** A shop's product categories. Names are unique per shop, ignoring case. */
export const productCategories = pgTable(
  'product_categories',
  {
    id: primaryId(),
    shopId: uuid()
      .notNull()
      .references(() => shops.id, { onDelete: 'restrict' }),
    name: text().notNull(),
    createdBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('product_categories_shop_name_key').on(
      t.shopId,
      sql`lower(${t.name})`,
    ),
  ],
);

/**
 * A product a shop sells. Prices are `numeric(14, 2)`; quantities are
 * `numeric(14, 3)` so items sold by weight or volume can hold fractions.
 *
 * `stockQuantity` is the running balance of the product's stock movements and is
 * only changed in the same transaction as a movement is recorded.
 */
export const products = pgTable(
  'products',
  {
    id: primaryId(),
    shopId: uuid()
      .notNull()
      .references(() => shops.id, { onDelete: 'restrict' }),
    categoryId: uuid().references(() => productCategories.id, {
      onDelete: 'restrict',
    }),
    name: text().notNull(),
    barcode: text(),
    unit: productUnitEnum().notNull().default('pcs'),
    supplierName: text(),
    buyingPrice: numeric({ precision: 14, scale: 2 }).notNull(),
    wholesalePrice: numeric({ precision: 14, scale: 2 }).notNull(),
    /** Marked retail price (MRP). */
    retailPrice: numeric({ precision: 14, scale: 2 }).notNull(),
    /** "Our price": what the shop charges at the till. */
    sellingPrice: numeric({ precision: 14, scale: 2 }).notNull(),
    stockQuantity: numeric({ precision: 14, scale: 3 }).notNull().default('0'),
    createdBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('products_shop_barcode_key')
      .on(t.shopId, t.barcode)
      .where(sql`${t.barcode} is not null`),
    index('products_shop_name_idx').on(t.shopId, t.name),
    index('products_category_id_idx').on(t.categoryId),
    check(
      'products_prices_not_negative',
      sql`${t.buyingPrice} >= 0 and ${t.wholesalePrice} >= 0 and ${t.retailPrice} >= 0 and ${t.sellingPrice} >= 0`,
    ),
    check(
      'products_selling_price_within_mrp',
      sql`${t.sellingPrice} <= ${t.retailPrice}`,
    ),
  ],
);

/**
 * Every change to a product's stock, positive or negative. The ledger behind
 * `products.stock_quantity`: the sum of a product's movements equals its stock.
 */
export const stockMovements = pgTable(
  'stock_movements',
  {
    id: primaryId(),
    shopId: uuid()
      .notNull()
      .references(() => shops.id, { onDelete: 'restrict' }),
    productId: uuid()
      .notNull()
      .references(() => products.id, { onDelete: 'restrict' }),
    type: stockMovementTypeEnum().notNull(),
    /** Signed: positive adds stock, negative removes it. */
    quantity: numeric({ precision: 14, scale: 3 }).notNull(),
    /** Cost per unit at the time, where known. */
    unitCost: numeric({ precision: 14, scale: 2 }),
    note: text(),
    createdBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp({ withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index('stock_movements_product_created_idx').on(t.productId, t.createdAt),
    index('stock_movements_shop_created_idx').on(t.shopId, t.createdAt),
  ],
);

export type ProductCategoryRow = typeof productCategories.$inferSelect;
export type ProductRow = typeof products.$inferSelect;
export type StockMovementRow = typeof stockMovements.$inferSelect;
