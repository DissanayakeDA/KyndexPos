import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  check,
  date,
  index,
  integer,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { primaryId, timestamps } from './columns';
import {
  productUnitEnum,
  stockAdjustmentReasonEnum,
  stockMovementTypeEnum,
} from './enums';
import { saleItems, saleReturns } from './sales';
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
 * The prices here are the product's current prices: those of the latest
 * delivery, and the defaults for the next one. Stock on hand sells at the
 * prices of its own batch (see `stockBatches`).
 *
 * `stockQuantity` is the sum of the product's batches on hand. It changes only
 * in the same transaction as a stock movement is recorded.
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
    /** The name in Sinhala letters, printed on bills in place of the name. */
    sinhalaName: text(),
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
    /** Stock alerts show the product as low at or below this. Optional. */
    reorderLevel: numeric({ precision: 14, scale: 3 }),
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
    check(
      'products_reorder_level_positive',
      sql`${t.reorderLevel} is null or ${t.reorderLevel} > 0`,
    ),
  ],
);

/**
 * One delivery of a product, with the prices it sells at. Stock bought at
 * different prices is kept in different batches; sales take the oldest first.
 */
export const stockBatches = pgTable(
  'stock_batches',
  {
    id: primaryId(),
    shopId: uuid()
      .notNull()
      .references(() => shops.id, { onDelete: 'restrict' }),
    productId: uuid()
      .notNull()
      .references(() => products.id, { onDelete: 'restrict' }),
    /** 1 for the product's first batch, then 2, 3… */
    number: integer().notNull(),
    /** The supplier's batch or lot number. */
    code: text(),
    supplierName: text(),
    receivedAt: timestamp({ withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
    expiryDate: date({ mode: 'string' }),
    manufacturedDate: date({ mode: 'string' }),
    buyingPrice: numeric({ precision: 14, scale: 2 }).notNull(),
    wholesalePrice: numeric({ precision: 14, scale: 2 }).notNull(),
    retailPrice: numeric({ precision: 14, scale: 2 }).notNull(),
    sellingPrice: numeric({ precision: 14, scale: 2 }).notNull(),
    quantityReceived: numeric({ precision: 14, scale: 3 }).notNull(),
    /** Stock left in this batch. Changes only with a stock movement. */
    quantityOnHand: numeric({ precision: 14, scale: 3 }).notNull(),
    createdBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('stock_batches_product_number_key').on(t.productId, t.number),
    index('stock_batches_product_received_idx').on(t.productId, t.receivedAt),
    index('stock_batches_shop_expiry_idx')
      .on(t.shopId, t.expiryDate)
      .where(sql`${t.expiryDate} is not null and ${t.quantityOnHand} > 0`),
    check(
      'stock_batches_prices_not_negative',
      sql`${t.buyingPrice} >= 0 and ${t.wholesalePrice} >= 0 and ${t.retailPrice} >= 0 and ${t.sellingPrice} >= 0`,
    ),
    check(
      'stock_batches_selling_price_within_mrp',
      sql`${t.sellingPrice} <= ${t.retailPrice}`,
    ),
    check(
      'stock_batches_quantity_on_hand_not_negative',
      sql`${t.quantityOnHand} >= 0`,
    ),
    check(
      'stock_batches_dates_in_order',
      sql`${t.manufacturedDate} is null or ${t.expiryDate} is null or ${t.manufacturedDate} <= ${t.expiryDate}`,
    ),
  ],
);

/**
 * Every change to a batch's stock, positive or negative: the ledger behind
 * `stock_batches.quantity_on_hand` and `products.stock_quantity`.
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
    batchId: uuid()
      .notNull()
      .references(() => stockBatches.id, { onDelete: 'restrict' }),
    type: stockMovementTypeEnum().notNull(),
    /** Set for adjustments only. */
    reason: stockAdjustmentReasonEnum(),
    /** Set for stock sold or returned: the bill item it was sold on. */
    saleItemId: uuid().references((): AnyPgColumn => saleItems.id, {
      onDelete: 'restrict',
    }),
    /** Set for stock returned: the void or refund that gave it back. */
    saleReturnId: uuid().references((): AnyPgColumn => saleReturns.id, {
      onDelete: 'restrict',
    }),
    /** Signed: positive adds stock, negative removes it. */
    quantity: numeric({ precision: 14, scale: 3 }).notNull(),
    /** The batch's stock after this movement. */
    balanceAfter: numeric({ precision: 14, scale: 3 }).notNull(),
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
    index('stock_movements_batch_id_idx').on(t.batchId),
    index('stock_movements_sale_item_id_idx').on(t.saleItemId),
    index('stock_movements_sale_return_id_idx').on(t.saleReturnId),
    check(
      'stock_movements_reason_for_adjustments',
      // Compared as text: Postgres cannot use an enum value in the transaction that adds it.
      sql`(${t.type}::text = 'adjustment') = (${t.reason} is not null)`,
    ),
    check(
      'stock_movements_sale_has_item',
      sql`(${t.type}::text in ('sale', 'return')) = (${t.saleItemId} is not null)`,
    ),
    check(
      'stock_movements_return_has_return',
      sql`(${t.type}::text = 'return') = (${t.saleReturnId} is not null and ${t.quantity} > 0)`,
    ),
    check('stock_movements_quantity_not_zero', sql`${t.quantity} <> 0`),
  ],
);

export type ProductCategoryRow = typeof productCategories.$inferSelect;
export type ProductRow = typeof products.$inferSelect;
export type StockBatchRow = typeof stockBatches.$inferSelect;
export type StockMovementRow = typeof stockMovements.$inferSelect;
