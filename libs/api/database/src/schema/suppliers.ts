import { sql } from 'drizzle-orm';
import {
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
import { productUnitEnum, supplierEntryTypeEnum } from './enums';
import { products, stockBatches } from './products';
import { shops } from './shops';
import { users } from './users';

const money = () => numeric({ precision: 14, scale: 2 });

/**
 * A shop's suppliers. `balance` is what the shop owes the supplier. It changes
 * only with a supplier entry. Names are unique per shop, ignoring case.
 */
export const suppliers = pgTable(
  'suppliers',
  {
    id: primaryId(),
    shopId: uuid()
      .notNull()
      .references(() => shops.id, { onDelete: 'restrict' }),
    name: text().notNull(),
    /** Digits only, with an optional leading +. */
    phone: text(),
    address: text(),
    note: text(),
    balance: money().notNull().default('0'),
    createdBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('suppliers_shop_name_key').on(t.shopId, sql`lower(${t.name})`),
    check('suppliers_balance_not_negative', sql`${t.balance} >= 0`),
  ],
);

/**
 * A goods received note: one delivery from a supplier, with every item on the
 * supplier's invoice. Each item became a stock batch. Never changed once saved.
 */
export const goodsReceipts = pgTable(
  'goods_receipts',
  {
    id: primaryId(),
    shopId: uuid()
      .notNull()
      .references(() => shops.id, { onDelete: 'restrict' }),
    /** Counts up per shop: GRN000001. */
    number: integer().notNull(),
    /** Made by the form for each GRN, so one sent twice is saved once. */
    clientRef: uuid().notNull(),
    supplierId: uuid()
      .notNull()
      .references(() => suppliers.id, { onDelete: 'restrict' }),
    supplierInvoiceNo: text(),
    /** The day the goods arrived. */
    receivedOn: date({ mode: 'string' }).notNull(),
    note: text(),
    /** The sum of the items' amounts: what the GRN added to the balance. */
    total: money().notNull(),
    createdBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp({ withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex('goods_receipts_shop_number_key').on(t.shopId, t.number),
    uniqueIndex('goods_receipts_shop_client_ref_key').on(t.shopId, t.clientRef),
    // One invoice is entered once.
    uniqueIndex('goods_receipts_supplier_invoice_key')
      .on(t.supplierId, sql`lower(${t.supplierInvoiceNo})`)
      .where(sql`${t.supplierInvoiceNo} is not null`),
    index('goods_receipts_shop_created_idx').on(t.shopId, t.createdAt),
    index('goods_receipts_supplier_created_idx').on(t.supplierId, t.createdAt),
    check('goods_receipts_number_positive', sql`${t.number} > 0`),
    check('goods_receipts_total_not_negative', sql`${t.total} >= 0`),
  ],
);

/**
 * An item of a GRN, as on the supplier's invoice, and the batch it became.
 * Name and unit are copied, so old GRNs read as entered.
 */
export const goodsReceiptItems = pgTable(
  'goods_receipt_items',
  {
    id: primaryId(),
    goodsReceiptId: uuid()
      .notNull()
      .references(() => goodsReceipts.id, { onDelete: 'restrict' }),
    shopId: uuid()
      .notNull()
      .references(() => shops.id, { onDelete: 'restrict' }),
    lineNo: integer().notNull(),
    productId: uuid()
      .notNull()
      .references(() => products.id, { onDelete: 'restrict' }),
    batchId: uuid()
      .notNull()
      .references(() => stockBatches.id, { onDelete: 'restrict' }),
    productName: text().notNull(),
    unit: productUnitEnum().notNull(),
    quantity: numeric({ precision: 14, scale: 3 }).notNull(),
    buyingPrice: money().notNull(),
    /** quantity × buying price. */
    total: money().notNull(),
  },
  (t) => [
    uniqueIndex('goods_receipt_items_receipt_line_key').on(
      t.goodsReceiptId,
      t.lineNo,
    ),
    uniqueIndex('goods_receipt_items_batch_id_key').on(t.batchId),
    index('goods_receipt_items_product_id_idx').on(t.productId),
    check('goods_receipt_items_quantity_positive', sql`${t.quantity} > 0`),
    check(
      'goods_receipt_items_amounts_not_negative',
      sql`${t.buyingPrice} >= 0 and ${t.total} >= 0`,
    ),
  ],
);

/**
 * Every change to what the shop owes a supplier: the ledger behind
 * `suppliers.balance`.
 */
export const supplierEntries = pgTable(
  'supplier_entries',
  {
    id: primaryId(),
    shopId: uuid()
      .notNull()
      .references(() => shops.id, { onDelete: 'restrict' }),
    supplierId: uuid()
      .notNull()
      .references(() => suppliers.id, { onDelete: 'restrict' }),
    type: supplierEntryTypeEnum().notNull(),
    /** Signed: positive adds to what the shop owes. */
    amount: money().notNull(),
    balanceAfter: money().notNull(),
    /** Set for goods received. */
    goodsReceiptId: uuid().references(() => goodsReceipts.id, {
      onDelete: 'restrict',
    }),
    note: text(),
    createdBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp({ withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index('supplier_entries_supplier_created_idx').on(
      t.supplierId,
      t.createdAt,
    ),
    index('supplier_entries_shop_created_idx').on(t.shopId, t.createdAt),
    uniqueIndex('supplier_entries_goods_receipt_id_key').on(t.goodsReceiptId),
    check(
      'supplier_entries_opening_adds_debt',
      // Compared as text: Postgres cannot use an enum value in the transaction that adds it.
      sql`${t.type}::text <> 'opening' or ${t.amount} > 0`,
    ),
    check(
      'supplier_entries_goods_received_has_grn',
      sql`(${t.type}::text = 'goods_received') = (${t.goodsReceiptId} is not null and ${t.amount} >= 0)`,
    ),
    check('supplier_entries_balance_not_negative', sql`${t.balanceAfter} >= 0`),
  ],
);

export type SupplierRow = typeof suppliers.$inferSelect;
export type SupplierEntryRow = typeof supplierEntries.$inferSelect;
export type GoodsReceiptRow = typeof goodsReceipts.$inferSelect;
export type GoodsReceiptItemRow = typeof goodsReceiptItems.$inferSelect;
