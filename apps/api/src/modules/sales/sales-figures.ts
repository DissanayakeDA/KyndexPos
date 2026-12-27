import { and, count, eq, isNull, type SQL, sql } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';
import { type DatabaseExecutor, schema } from '@kyndex-pos/api-database';
import {
  fromCents,
  SHOP_TIME_ZONE,
  toCents,
} from '@kyndex-pos/shared-contracts';

/*
 * Takings and profit, in one place, so the Sales page, the dashboard and the
 * analysis always agree. Voided bills are left out; voids and refunds count on
 * the day they were made. Profit is takings less refunds less what the stock
 * cost, where stock refunded back to the shelves comes off the cost and stock
 * of voided bills that could not go back is added to it.
 */

const { sales, saleReturns } = schema;

const sum = (column: PgColumn | SQL, filter?: SQL) =>
  filter
    ? sql<string>`coalesce(sum(${column}) filter (where ${filter}), 0)::numeric(14,2)`
    : sql<string>`coalesce(sum(${column}), 0)::numeric(14,2)`;
const isRefund = sql`${saleReturns.kind} = 'refund'`;
const isVoid = sql`${saleReturns.kind} = 'void'`;

/** Sums of the bills a select covers. */
const billSums = () => ({
  billCount: count(),
  salesTotal: sum(sales.total),
  discountTotal: sum(sales.discountTotal),
  roundOffTotal: sum(sales.roundOff),
  cash: sum(sales.paidCash),
  card: sum(sales.paidCard),
  credit: sum(sales.creditAmount),
  cost: sum(sales.costTotal),
});

/** Sums of the voids and refunds a select covers. */
const returnSums = () => ({
  voidCount: sql<number>`(count(*) filter (where ${isVoid}))::int`,
  refundCount: sql<number>`(count(*) filter (where ${isRefund}))::int`,
  refundTotal: sum(saleReturns.amount, isRefund),
  cash: sum(saleReturns.cashBack, isRefund),
  card: sum(saleReturns.cardBack, isRefund),
  credit: sum(saleReturns.creditBack, isRefund),
  restocked: sum(saleReturns.restockedCost, isRefund),
  // Stock of voided bills that could not go back to the shelves.
  lost: sum(
    sql`${saleReturns.costTotal} - ${saleReturns.restockedCost}`,
    isVoid,
  ),
});

export interface BillSums {
  billCount: number;
  salesTotal: string;
  discountTotal: string;
  roundOffTotal: string;
  cash: string;
  card: string;
  credit: string;
  cost: string;
}

export interface ReturnSums {
  voidCount: number;
  refundCount: number;
  refundTotal: string;
  cash: string;
  card: string;
  credit: string;
  restocked: string;
  lost: string;
}

export interface SalesSums {
  bills: BillSums;
  returns: ReturnSums;
}

export const NO_BILLS: BillSums = {
  billCount: 0,
  salesTotal: '0.00',
  discountTotal: '0.00',
  roundOffTotal: '0.00',
  cash: '0.00',
  card: '0.00',
  credit: '0.00',
  cost: '0.00',
};

export const NO_RETURNS: ReturnSums = {
  voidCount: 0,
  refundCount: 0,
  refundTotal: '0.00',
  cash: '0.00',
  card: '0.00',
  credit: '0.00',
  restocked: '0.00',
  lost: '0.00',
};

/**
 * Bills matching `billWhere`, voided ones left out, and the voids and refunds
 * matching `returnWhere`. Return conditions may use the bill's columns: each
 * return is joined to its bill.
 */
export async function salesSums(
  db: DatabaseExecutor,
  billWhere: SQL[],
  returnWhere: SQL[],
): Promise<SalesSums> {
  const [[bills], [returns]] = await Promise.all([
    db
      .select(billSums())
      .from(sales)
      .where(and(...billWhere, isNull(sales.voidedAt))),
    db
      .select(returnSums())
      .from(saleReturns)
      .innerJoin(sales, eq(sales.id, saleReturns.saleId))
      .where(and(...returnWhere)),
  ]);
  return { bills: bills ?? NO_BILLS, returns: returns ?? NO_RETURNS };
}

/**
 * A moment's bucket, in the shop's time zone, as text: the hour `00` to `23`,
 * the day `YYYY-MM-DD`, the Monday of its week, or the month `YYYY-MM`.
 */
export function bucketOf(
  column: PgColumn,
  unit: 'hour' | 'day' | 'week' | 'month',
): SQL<string> {
  // A literal, not a parameter, so GROUP BY sees the same expression as SELECT.
  const local = sql`(${column} at time zone ${sql.raw(`'${SHOP_TIME_ZONE}'`)})`;
  switch (unit) {
    case 'hour':
      return sql<string>`to_char(${local}, 'HH24')`;
    case 'day':
      return sql<string>`to_char(${local}, 'YYYY-MM-DD')`;
    case 'week':
      return sql<string>`to_char(date_trunc('week', ${local}), 'YYYY-MM-DD')`;
    case 'month':
      return sql<string>`to_char(${local}, 'YYYY-MM')`;
  }
}

/** As `salesSums`, split by the bucket each bill or return was made in. */
export async function salesSumsBy(
  db: DatabaseExecutor,
  unit: 'hour' | 'day' | 'week' | 'month',
  billWhere: SQL[],
  returnWhere: SQL[],
): Promise<Map<string, SalesSums>> {
  const billKey = bucketOf(sales.createdAt, unit);
  const returnKey = bucketOf(saleReturns.createdAt, unit);
  const [bills, returns] = await Promise.all([
    db
      .select({ key: billKey, ...billSums() })
      .from(sales)
      .where(and(...billWhere, isNull(sales.voidedAt)))
      .groupBy(billKey),
    db
      .select({ key: returnKey, ...returnSums() })
      .from(saleReturns)
      .innerJoin(sales, eq(sales.id, saleReturns.saleId))
      .where(and(...returnWhere))
      .groupBy(returnKey),
  ]);
  const byKey = new Map<string, SalesSums>();
  for (const { key, ...sums } of bills)
    byKey.set(key, { bills: sums, returns: NO_RETURNS });
  for (const { key, ...sums } of returns)
    byKey.set(key, { bills: byKey.get(key)?.bills ?? NO_BILLS, returns: sums });
  return byKey;
}

/**
 * Cost of the stock sold, less stock refunded back to the shelves, plus stock
 * of voided bills that could not go back.
 */
export function costOf({ bills, returns }: SalesSums): string {
  return fromCents(
    toCents(bills.cost) - toCents(returns.restocked) + toCents(returns.lost),
  );
}

/** Takings less refunds less cost. */
export function profitOf(sums: SalesSums): string {
  return fromCents(
    toCents(sums.bills.salesTotal) -
      toCents(sums.returns.refundTotal) -
      toCents(costOf(sums)),
  );
}
