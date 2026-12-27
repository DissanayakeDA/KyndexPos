import { and, eq, gte, lt, type SQL, sql } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';
import { type DatabaseExecutor, schema } from '@kyndex-pos/api-database';
import { type DrawerFlows, SHOP_TIME_ZONE } from '@kyndex-pos/shared-contracts';

const {
  cashMovements,
  customerEntries,
  saleReturns,
  sales,
  shops,
  supplierEntries,
} = schema;

const total = (amount: PgColumn | SQL) =>
  sql<string>`coalesce(sum(${amount}), 0)::numeric(14,2)::text`;

const movedTotal = (type: 'in' | 'out') =>
  sql<string>`coalesce(sum(${cashMovements.amount}) filter (where ${cashMovements.type} = ${type}), 0)::numeric(14,2)::text`;

export interface DrawerClock {
  /** The database's clock: `clock_timestamp()`, not the transaction's start. */
  now: Date;
  /** The start of the shop's day at that moment. */
  dayStart: Date;
}

/** The database's clock now, and the start of the shop's day at that moment. */
export async function drawerClock(db: DatabaseExecutor): Promise<DrawerClock> {
  // Epoch milliseconds, which need no parsing, from one reading of the clock.
  const result = await db.execute<{
    now: number | string;
    day_start: number | string;
  }>(
    sql`select (extract(epoch from c.at) * 1000)::float8 as now,
      (extract(epoch from date_trunc('day', c.at at time zone ${SHOP_TIME_ZONE}) at time zone ${SHOP_TIME_ZONE}) * 1000)::float8 as day_start
      from (select clock_timestamp() as at) as c`,
  );
  const row = result.rows[0];
  if (!row) throw new Error('The database did not tell the time');
  return {
    now: new Date(Math.floor(Number(row.now))),
    dayStart: new Date(Math.floor(Number(row.day_start))),
  };
}

/**
 * Holds a shop's drawer for the rest of the transaction, and tells the time.
 *
 * A shift adds up the cash saved from its start to its end, by the time each
 * thing was saved. So every write that moves cash calls this before it locks
 * any row, and saves its cash rows at the time it returns. Starting and ending
 * a shift take the same lock, so each write falls wholly inside a shift or
 * wholly outside it, and no shift starts or ends while it saves. (`now()`,
 * when the transaction began, would not do: a bill begun just before a shift
 * ended but held up behind it would fall in no shift and no gap at all.)
 *
 * Bills lock the shop's row and then products and customers, so writers lock
 * it first too: in the other order two of them could wait on each other.
 */
export async function lockDrawer(
  tx: DatabaseExecutor,
  shopId: string,
): Promise<DrawerClock> {
  await tx
    .select({ id: shops.id })
    .from(shops)
    .where(eq(shops.id, shopId))
    .for('no key update');
  return drawerClock(tx);
}

/**
 * Cash that came into a shop's drawer or went out of it from `from` up to
 * (not including) `until`, by when each thing was saved. A bill voided later
 * counts its cash when it was sold and gives it back when it was voided.
 */
export async function drawerFlows(
  db: DatabaseExecutor,
  shopId: string,
  from: Date,
  until?: Date,
): Promise<DrawerFlows> {
  const within = (column: PgColumn): SQL[] => [
    gte(column, from),
    ...(until ? [lt(column, until)] : []),
  ];
  const [sold] = await db
    .select({ amount: total(sales.paidCash) })
    .from(sales)
    .where(and(eq(sales.shopId, shopId), ...within(sales.createdAt)));
  const [givenBack] = await db
    .select({ amount: total(saleReturns.cashBack) })
    .from(saleReturns)
    .where(
      and(eq(saleReturns.shopId, shopId), ...within(saleReturns.createdAt)),
    );
  const [fromCustomers] = await db
    .select({ amount: total(sql`-${customerEntries.amount}`) })
    .from(customerEntries)
    .where(
      and(
        eq(customerEntries.shopId, shopId),
        eq(customerEntries.type, 'payment'),
        eq(customerEntries.method, 'cash'),
        ...within(customerEntries.createdAt),
      ),
    );
  const [toSuppliers] = await db
    .select({ amount: total(sql`-${supplierEntries.amount}`) })
    .from(supplierEntries)
    .where(
      and(
        eq(supplierEntries.shopId, shopId),
        eq(supplierEntries.type, 'payment'),
        eq(supplierEntries.method, 'cash'),
        ...within(supplierEntries.createdAt),
      ),
    );
  const [moved] = await db
    .select({ cashIn: movedTotal('in'), cashOut: movedTotal('out') })
    .from(cashMovements)
    .where(
      and(eq(cashMovements.shopId, shopId), ...within(cashMovements.createdAt)),
    );
  return {
    salesCash: sold?.amount ?? '0.00',
    refundsCash: givenBack?.amount ?? '0.00',
    customerPayments: fromCustomers?.amount ?? '0.00',
    supplierPayments: toSuppliers?.amount ?? '0.00',
    cashIn: moved?.cashIn ?? '0.00',
    cashOut: moved?.cashOut ?? '0.00',
  };
}
