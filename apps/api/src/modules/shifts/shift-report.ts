import { and, asc, eq, gte, lt, type SQL, sql } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';
import { type DatabaseExecutor, schema } from '@kyndex-pos/api-database';
import type {
  CashMovement,
  ShiftBills,
  ShiftPayments,
  ShiftReturns,
} from '@kyndex-pos/shared-contracts';
import { selectCashMovements, toMovement } from '../cash/cash.service';

const { cashMovements, customerEntries, saleReturns, sales, supplierEntries } =
  schema;

/**
 * A shop's drawer from one moment up to (not including) another: a shift.
 * Rows fall in it by when they were saved, as `drawerFlows` counts them, so a
 * report adds up to the cash its shift ended with.
 */
export interface DrawerSpan {
  shopId: string;
  from: Date;
  until: Date;
}

const sum = (amount: PgColumn | SQL, where?: SQL) =>
  where
    ? sql<string>`coalesce(sum(${amount}) filter (where ${where}), 0)::numeric(14,2)::text`
    : sql<string>`coalesce(sum(${amount}), 0)::numeric(14,2)::text`;

const howMany = (where?: SQL) =>
  where
    ? sql<number>`(count(*) filter (where ${where}))::int`
    : sql<number>`count(*)::int`;

function savedIn(shop: PgColumn, savedAt: PgColumn, span: DrawerSpan) {
  return and(
    eq(shop, span.shopId),
    gte(savedAt, span.from),
    lt(savedAt, span.until),
  );
}

/** Adding up without `group by` always gives one row. */
function only<T>(rows: T[]): T {
  const [row] = rows;
  if (!row) throw new Error('A sum gave no row');
  return row;
}

/** The bills saved in the span, and how they were paid. */
export async function billsDuring(
  db: DatabaseExecutor,
  span: DrawerSpan,
): Promise<ShiftBills> {
  return only(
    await db
      .select({
        count: howMany(),
        total: sum(sales.total),
        discounts: sum(sales.discountTotal),
        roundOff: sum(sales.roundOff),
        cash: sum(sales.paidCash),
        card: sum(sales.paidCard),
        credit: sum(sales.creditAmount),
      })
      .from(sales)
      .where(savedIn(sales.shopId, sales.createdAt, span)),
  );
}

/** The voids and refunds made in the span, and how the money went back. */
export async function returnsDuring(
  db: DatabaseExecutor,
  span: DrawerSpan,
): Promise<ShiftReturns> {
  const voids = eq(saleReturns.kind, 'void');
  const refunds = eq(saleReturns.kind, 'refund');
  return only(
    await db
      .select({
        voids: howMany(voids),
        voidsAmount: sum(saleReturns.amount, voids),
        refunds: howMany(refunds),
        refundsAmount: sum(saleReturns.amount, refunds),
        cash: sum(saleReturns.cashBack),
        card: sum(saleReturns.cardBack),
        credit: sum(saleReturns.creditBack),
      })
      .from(saleReturns)
      .where(savedIn(saleReturns.shopId, saleReturns.createdAt, span)),
  );
}

/**
 * Paid on accounts in the span: by customers in cash and by card, and to
 * suppliers in cash. Payments are saved below zero: they take off what is owed.
 */
export async function paymentsDuring(
  db: DatabaseExecutor,
  span: DrawerSpan,
): Promise<ShiftPayments> {
  const paidIn = sql`-${customerEntries.amount}`;
  const customers = only(
    await db
      .select({
        cash: sum(paidIn, eq(customerEntries.method, 'cash')),
        card: sum(paidIn, eq(customerEntries.method, 'card')),
      })
      .from(customerEntries)
      .where(
        and(
          savedIn(customerEntries.shopId, customerEntries.createdAt, span),
          eq(customerEntries.type, 'payment'),
        ),
      ),
  );
  const suppliers = only(
    await db
      .select({ cash: sum(sql`-${supplierEntries.amount}`) })
      .from(supplierEntries)
      .where(
        and(
          savedIn(supplierEntries.shopId, supplierEntries.createdAt, span),
          eq(supplierEntries.type, 'payment'),
          eq(supplierEntries.method, 'cash'),
        ),
      ),
  );
  return {
    customersCash: customers.cash,
    customersCard: customers.card,
    suppliersCash: suppliers.cash,
  };
}

/** Cash put in and taken out in the span, in the order it happened. */
export async function movementsDuring(
  db: DatabaseExecutor,
  span: DrawerSpan,
): Promise<CashMovement[]> {
  const rows = await selectCashMovements(db)
    .where(savedIn(cashMovements.shopId, cashMovements.createdAt, span))
    .orderBy(asc(cashMovements.createdAt), asc(cashMovements.id));
  return rows.map(toMovement);
}
