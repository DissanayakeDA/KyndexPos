import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  boolean,
  check,
  index,
  integer,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { MAX_ROUND_OFF } from '@kyndex-pos/shared-contracts';
import { primaryId, timestamps } from './columns';
import {
  customerEntryTypeEnum,
  customerPaymentMethodEnum,
  paymentMethodEnum,
  priceTierEnum,
  productUnitEnum,
  saleReturnKindEnum,
} from './enums';
import { products } from './products';
import { shops } from './shops';
import { users } from './users';

const money = () => numeric({ precision: 14, scale: 2 });

/**
 * A shop's customers. `balance` is what the customer owes: the unpaid part of
 * their bills less their payments. It changes only with a customer entry.
 */
export const customers = pgTable(
  'customers',
  {
    id: primaryId(),
    shopId: uuid()
      .notNull()
      .references(() => shops.id, { onDelete: 'restrict' }),
    name: text().notNull(),
    /** Digits only, with an optional leading +. Unique per shop. */
    phone: text(),
    address: text(),
    note: text(),
    balance: money().notNull().default('0'),
    createdBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('customers_shop_phone_key')
      .on(t.shopId, t.phone)
      .where(sql`${t.phone} is not null`),
    index('customers_shop_name_idx').on(t.shopId, sql`lower(${t.name})`),
    check('customers_balance_not_negative', sql`${t.balance} >= 0`),
  ],
);

/**
 * A bill. Amounts are worked out by `computeBill` in the shared contracts and
 * checked again here: total = subtotal − discounts − amount waived, and the
 * total is paid in cash, by card, or left owing on the customer's account.
 */
export const sales = pgTable(
  'sales',
  {
    id: primaryId(),
    shopId: uuid()
      .notNull()
      .references(() => shops.id, { onDelete: 'restrict' }),
    /** Counts up per shop: the bill number. */
    number: integer().notNull(),
    /** Made by the till for each bill, so a bill sent twice is saved once. */
    clientRef: uuid().notNull(),
    priceTier: priceTierEnum().notNull(),
    paymentMethod: paymentMethodEnum().notNull(),
    customerId: uuid().references(() => customers.id, {
      onDelete: 'restrict',
    }),
    /** Items before discounts. */
    subtotal: money().notNull(),
    discountTotal: money().notNull(),
    /** Amount waived off the bill, such as 151 → 150. */
    roundOff: money().notNull(),
    total: money().notNull(),
    /** What the stock sold cost, from its batches' buying prices. */
    costTotal: money().notNull(),
    paidCash: money().notNull(),
    paidCard: money().notNull(),
    /** Left owing on the customer's account. */
    creditAmount: money().notNull(),
    cashTendered: money().notNull(),
    changeDue: money().notNull(),
    cardReference: text(),
    note: text(),
    /** Times the bill was printed again after the first print. */
    reprintCount: integer().notNull().default(0),
    /** Given back by voids and refunds. Changes only with a sale return. */
    refundedTotal: money().notNull().default('0'),
    /** Set when the bill was voided: everything given back on the day. */
    voidedAt: timestamp({ withTimezone: true, mode: 'date' }),
    createdBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('sales_shop_number_key').on(t.shopId, t.number),
    uniqueIndex('sales_shop_client_ref_key').on(t.shopId, t.clientRef),
    index('sales_shop_created_idx').on(t.shopId, t.createdAt),
    index('sales_created_by_created_idx').on(t.createdBy, t.createdAt),
    index('sales_customer_id_idx').on(t.customerId),
    check(
      'sales_amounts_not_negative',
      sql`${t.subtotal} >= 0 and ${t.discountTotal} >= 0 and ${t.roundOff} >= 0 and ${t.total} >= 0 and ${t.costTotal} >= 0 and ${t.paidCash} >= 0 and ${t.paidCard} >= 0 and ${t.creditAmount} >= 0 and ${t.changeDue} >= 0`,
    ),
    check(
      'sales_total_adds_up',
      sql`${t.total} = ${t.subtotal} - ${t.discountTotal} - ${t.roundOff}`,
    ),
    check(
      'sales_payment_adds_up',
      sql`${t.paidCash} + ${t.paidCard} + ${t.creditAmount} = ${t.total}`,
    ),
    check(
      'sales_credit_has_customer',
      sql`${t.creditAmount} = 0 or ${t.customerId} is not null`,
    ),
    check(
      'sales_change_adds_up',
      sql`${t.changeDue} = ${t.cashTendered} - ${t.paidCash}`,
    ),
    check(
      'sales_round_off_within_limit',
      sql`${t.roundOff} <= ${sql.raw(MAX_ROUND_OFF)}`,
    ),
    check('sales_number_positive', sql`${t.number} > 0`),
    check(
      'sales_refunded_within_total',
      sql`${t.refundedTotal} >= 0 and ${t.refundedTotal} <= ${t.total}`,
    ),
    check(
      'sales_voided_fully_refunded',
      sql`${t.voidedAt} is null or ${t.refundedTotal} = ${t.total}`,
    ),
  ],
);

/** An item on a bill. Name and unit are copied, so old bills read as printed. */
export const saleItems = pgTable(
  'sale_items',
  {
    id: primaryId(),
    saleId: uuid()
      .notNull()
      .references(() => sales.id, { onDelete: 'restrict' }),
    shopId: uuid()
      .notNull()
      .references(() => shops.id, { onDelete: 'restrict' }),
    productId: uuid()
      .notNull()
      .references(() => products.id, { onDelete: 'restrict' }),
    lineNo: integer().notNull(),
    productName: text().notNull(),
    /** The product's Sinhala name when the bill was made. */
    productSinhalaName: text(),
    unit: productUnitEnum().notNull(),
    quantity: numeric({ precision: 14, scale: 3 }).notNull(),
    unitPrice: money().notNull(),
    /** MRP, for "you saved" on the bill. */
    retailPrice: money().notNull(),
    gross: money().notNull(),
    discount: money().notNull(),
    total: money().notNull(),
    costTotal: money().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex('sale_items_sale_line_key').on(t.saleId, t.lineNo),
    index('sale_items_product_id_idx').on(t.productId),
    check('sale_items_quantity_positive', sql`${t.quantity} > 0`),
    check(
      'sale_items_discount_within_line',
      sql`${t.discount} >= 0 and ${t.discount} <= ${t.gross}`,
    ),
    check(
      'sale_items_total_adds_up',
      sql`${t.total} = ${t.gross} - ${t.discount}`,
    ),
    check(
      'sale_items_amounts_not_negative',
      sql`${t.unitPrice} >= 0 and ${t.retailPrice} >= 0 and ${t.costTotal} >= 0`,
    ),
  ],
);

/**
 * A void or refund: items of a bill given back, and the money returned for
 * them. Off the customer's account, cash and card add up to the amount.
 */
export const saleReturns = pgTable(
  'sale_returns',
  {
    id: primaryId(),
    shopId: uuid()
      .notNull()
      .references(() => shops.id, { onDelete: 'restrict' }),
    saleId: uuid()
      .notNull()
      .references(() => sales.id, { onDelete: 'restrict' }),
    /** Counts up per shop: R000001. */
    number: integer().notNull(),
    /** Made by the screen for each return, so one sent twice is saved once. */
    clientRef: uuid().notNull(),
    kind: saleReturnKindEnum().notNull(),
    amount: money().notNull(),
    creditBack: money().notNull(),
    cashBack: money().notNull(),
    cardBack: money().notNull(),
    /** What the stock given back cost, from the batches it was sold from. */
    costTotal: money().notNull(),
    /** The part of that cost that went back to stock; the rest was damaged. */
    restockedCost: money().notNull(),
    reason: text().notNull(),
    createdBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    /** The admin who approved it with their PIN, when a cashier made it. */
    approvedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp({ withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex('sale_returns_shop_number_key').on(t.shopId, t.number),
    uniqueIndex('sale_returns_shop_client_ref_key').on(t.shopId, t.clientRef),
    index('sale_returns_shop_created_idx').on(t.shopId, t.createdAt),
    index('sale_returns_sale_id_idx').on(t.saleId),
    check(
      'sale_returns_amounts_not_negative',
      sql`${t.amount} >= 0 and ${t.creditBack} >= 0 and ${t.cashBack} >= 0 and ${t.cardBack} >= 0 and ${t.restockedCost} >= 0`,
    ),
    check(
      'sale_returns_amount_adds_up',
      sql`${t.creditBack} + ${t.cashBack} + ${t.cardBack} = ${t.amount}`,
    ),
    check(
      'sale_returns_restocked_within_cost',
      sql`${t.restockedCost} <= ${t.costTotal}`,
    ),
    check('sale_returns_number_positive', sql`${t.number} > 0`),
  ],
);

/** An item given back by a sale return. */
export const saleReturnItems = pgTable(
  'sale_return_items',
  {
    id: primaryId(),
    returnId: uuid()
      .notNull()
      .references(() => saleReturns.id, { onDelete: 'restrict' }),
    saleItemId: uuid()
      .notNull()
      .references(() => saleItems.id, { onDelete: 'restrict' }),
    quantity: numeric({ precision: 14, scale: 3 }).notNull(),
    /** The item's share of the bill for this quantity. */
    amount: money().notNull(),
    costTotal: money().notNull(),
    /** Went back to the batches it was sold from. False when damaged. */
    restock: boolean().notNull(),
  },
  (t) => [
    uniqueIndex('sale_return_items_return_item_key').on(
      t.returnId,
      t.saleItemId,
    ),
    index('sale_return_items_sale_item_id_idx').on(t.saleItemId),
    check('sale_return_items_quantity_positive', sql`${t.quantity} > 0`),
    check(
      'sale_return_items_amounts_not_negative',
      sql`${t.amount} >= 0 and ${t.costTotal} >= 0`,
    ),
  ],
);

/**
 * Every change to a customer's balance: the ledger behind `customers.balance`.
 */
export const customerEntries = pgTable(
  'customer_entries',
  {
    id: primaryId(),
    shopId: uuid()
      .notNull()
      .references(() => shops.id, { onDelete: 'restrict' }),
    customerId: uuid()
      .notNull()
      .references(() => customers.id, { onDelete: 'restrict' }),
    type: customerEntryTypeEnum().notNull(),
    /** Signed: positive adds to what they owe, negative is a payment. */
    amount: money().notNull(),
    balanceAfter: money().notNull(),
    /** Set for bills and refunds. */
    saleId: uuid().references(() => sales.id, { onDelete: 'restrict' }),
    /** Set for refunds only: the void or refund that took it off. */
    saleReturnId: uuid().references((): AnyPgColumn => saleReturns.id, {
      onDelete: 'restrict',
    }),
    /** Set for payments only. */
    method: customerPaymentMethodEnum(),
    note: text(),
    createdBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp({ withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index('customer_entries_customer_created_idx').on(
      t.customerId,
      t.createdAt,
    ),
    index('customer_entries_shop_created_idx').on(t.shopId, t.createdAt),
    index('customer_entries_sale_id_idx').on(t.saleId),
    index('customer_entries_sale_return_id_idx').on(t.saleReturnId),
    check(
      'customer_entries_sale_adds_debt',
      sql`(${t.type} = 'sale') = (${t.saleId} is not null and ${t.amount} > 0)`,
    ),
    check(
      'customer_entries_payment_reduces_debt',
      sql`(${t.type} = 'payment') = (${t.method} is not null and ${t.amount} < 0)`,
    ),
    check(
      'customer_entries_refund_reduces_debt',
      // Compared as text: Postgres cannot use an enum value in the transaction that adds it.
      sql`(${t.type}::text = 'refund') = (${t.saleReturnId} is not null and ${t.saleId} is not null and ${t.amount} < 0)`,
    ),
    check('customer_entries_balance_not_negative', sql`${t.balanceAfter} >= 0`),
  ],
);

export type CustomerRow = typeof customers.$inferSelect;
export type SaleRow = typeof sales.$inferSelect;
export type SaleItemRow = typeof saleItems.$inferSelect;
export type CustomerEntryRow = typeof customerEntries.$inferSelect;
export type SaleReturnRow = typeof saleReturns.$inferSelect;
export type SaleReturnItemRow = typeof saleReturnItems.$inferSelect;
