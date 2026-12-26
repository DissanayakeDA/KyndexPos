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
import {
  chequeDirectionEnum,
  chequeStatusEnum,
  productUnitEnum,
  supplierEntryTypeEnum,
  supplierPaymentMethodEnum,
} from './enums';
import { products, stockBatches } from './products';
import { customers } from './sales';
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
 * Cheques the shop issues to suppliers and receives from customers. A cheque
 * counts as paid when handed over; if it bounces or is cancelled, its amount is
 * owed again. The shop's own cheque numbers are unique per bank.
 */
export const cheques = pgTable(
  'cheques',
  {
    id: primaryId(),
    shopId: uuid()
      .notNull()
      .references(() => shops.id, { onDelete: 'restrict' }),
    direction: chequeDirectionEnum().notNull(),
    status: chequeStatusEnum().notNull().default('pending'),
    /** Who it was issued to. */
    supplierId: uuid().references(() => suppliers.id, { onDelete: 'restrict' }),
    /** Who it was received from. */
    customerId: uuid().references(() => customers.id, { onDelete: 'restrict' }),
    number: text().notNull(),
    bank: text().notNull(),
    /** The date written on it: later than the day given for a post-dated cheque. */
    chequeDate: date({ mode: 'string' }).notNull(),
    amount: money().notNull(),
    statusChangedAt: timestamp({ withTimezone: true, mode: 'date' }),
    statusChangedBy: uuid().references(() => users.id, {
      onDelete: 'set null',
    }),
    createdBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('cheques_issued_number_key')
      .on(t.shopId, sql`lower(${t.bank})`, t.number)
      .where(sql`${t.direction} = 'issued'`),
    index('cheques_shop_status_date_idx').on(t.shopId, t.status, t.chequeDate),
    index('cheques_supplier_id_idx').on(t.supplierId),
    index('cheques_customer_id_idx').on(t.customerId),
    check('cheques_amount_positive', sql`${t.amount} > 0`),
    check(
      'cheques_party',
      sql`(${t.direction} = 'issued' and ${t.supplierId} is not null and ${t.customerId} is null) or (${t.direction} = 'received' and ${t.customerId} is not null and ${t.supplierId} is null)`,
    ),
  ],
);

/**
 * Every change to what the shop owes a supplier: the ledger behind
 * `suppliers.balance`. A payment carries how it was paid; one made when the
 * goods came also carries the GRN.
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
    /** Set for goods received, and for a payment made with the GRN. */
    goodsReceiptId: uuid().references(() => goodsReceipts.id, {
      onDelete: 'restrict',
    }),
    /** How a payment was made. */
    method: supplierPaymentMethodEnum(),
    /** The bank's reference, for a transfer. */
    reference: text(),
    /** The cheque, for a payment by cheque. */
    chequeId: uuid().references(() => cheques.id, { onDelete: 'restrict' }),
    /** Made by the form for a payment on account, so one sent twice is saved once. */
    clientRef: uuid(),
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
    // A GRN adds to what is owed once.
    uniqueIndex('supplier_entries_goods_receipt_id_key')
      .on(t.goodsReceiptId)
      .where(sql`${t.type} = 'goods_received'`),
    uniqueIndex('supplier_entries_shop_client_ref_key')
      .on(t.shopId, t.clientRef)
      .where(sql`${t.clientRef} is not null`),
    index('supplier_entries_cheque_id_idx').on(t.chequeId),
    check(
      'supplier_entries_opening_adds_debt',
      // Compared as text: Postgres cannot use an enum value in the transaction that adds it.
      sql`${t.type}::text <> 'opening' or ${t.amount} > 0`,
    ),
    check(
      'supplier_entries_goods_received_has_grn',
      sql`${t.type}::text <> 'goods_received' or (${t.goodsReceiptId} is not null and ${t.amount} >= 0)`,
    ),
    check(
      'supplier_entries_grn_entry_types',
      sql`${t.goodsReceiptId} is null or ${t.type}::text in ('goods_received', 'payment')`,
    ),
    check(
      'supplier_entries_payment_has_method',
      sql`(${t.type}::text = 'payment') = (${t.method} is not null and ${t.amount} < 0)`,
    ),
    check(
      'supplier_entries_cheque_payment',
      sql`coalesce(${t.method} = 'cheque', false) = (${t.chequeId} is not null)`,
    ),
    check('supplier_entries_balance_not_negative', sql`${t.balanceAfter} >= 0`),
  ],
);

export type SupplierRow = typeof suppliers.$inferSelect;
export type SupplierEntryRow = typeof supplierEntries.$inferSelect;
export type ChequeRow = typeof cheques.$inferSelect;
export type GoodsReceiptRow = typeof goodsReceipts.$inferSelect;
export type GoodsReceiptItemRow = typeof goodsReceiptItems.$inferSelect;
