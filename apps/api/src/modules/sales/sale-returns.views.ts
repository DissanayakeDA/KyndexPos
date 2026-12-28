import { asc, eq, inArray, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { type DatabaseExecutor, schema } from '@kyndex-pos/api-database';
import { type SaleReturn, toThousandths } from '@kyndex-pos/shared-contracts';

const { customerEntries, saleItems, saleReturnItems, saleReturns, users } =
  schema;

/** Thousandths of each bill item given back so far, damaged or not. */
export async function returnedQuantities(
  db: DatabaseExecutor,
  saleItemIds: readonly string[],
): Promise<Map<string, number>> {
  if (saleItemIds.length === 0) return new Map();
  const rows = await db
    .select({
      saleItemId: saleReturnItems.saleItemId,
      quantity: sql<string>`sum(${saleReturnItems.quantity})`,
    })
    .from(saleReturnItems)
    .where(inArray(saleReturnItems.saleItemId, [...saleItemIds]))
    .groupBy(saleReturnItems.saleItemId);
  return new Map(
    rows.map((row) => [row.saleItemId, toThousandths(row.quantity)]),
  );
}

/** A bill's voids and refunds, oldest first. */
export async function saleReturnsOf(
  db: DatabaseExecutor,
  saleId: string,
  showCost: boolean,
): Promise<SaleReturn[]> {
  const approvers = alias(users, 'approver');
  const rows = await db
    .select({
      id: saleReturns.id,
      number: saleReturns.number,
      kind: saleReturns.kind,
      amount: saleReturns.amount,
      creditBack: saleReturns.creditBack,
      cashBack: saleReturns.cashBack,
      cardBack: saleReturns.cardBack,
      costTotal: saleReturns.costTotal,
      restockedCost: saleReturns.restockedCost,
      reason: saleReturns.reason,
      createdById: saleReturns.createdBy,
      createdByName: users.fullName,
      approvedById: saleReturns.approvedBy,
      approvedByName: approvers.fullName,
      createdAt: saleReturns.createdAt,
    })
    .from(saleReturns)
    .leftJoin(users, eq(users.id, saleReturns.createdBy))
    .leftJoin(approvers, eq(approvers.id, saleReturns.approvedBy))
    .where(eq(saleReturns.saleId, saleId))
    .orderBy(asc(saleReturns.createdAt), asc(saleReturns.number));
  if (rows.length === 0) return [];
  const ids = rows.map((row) => row.id);
  const [items, balances] = await Promise.all([
    db
      .select({
        returnId: saleReturnItems.returnId,
        saleItemId: saleReturnItems.saleItemId,
        productName: saleItems.productName,
        productSinhalaName: saleItems.productSinhalaName,
        unit: saleItems.unit,
        quantity: saleReturnItems.quantity,
        amount: saleReturnItems.amount,
        restock: saleReturnItems.restock,
      })
      .from(saleReturnItems)
      .innerJoin(saleItems, eq(saleItems.id, saleReturnItems.saleItemId))
      .where(inArray(saleReturnItems.returnId, ids))
      .orderBy(asc(saleItems.lineNo)),
    db
      .select({
        returnId: customerEntries.saleReturnId,
        balanceAfter: customerEntries.balanceAfter,
      })
      .from(customerEntries)
      .where(inArray(customerEntries.saleReturnId, ids)),
  ]);
  return rows.map((row) => ({
    id: row.id,
    number: row.number,
    kind: row.kind,
    amount: row.amount,
    creditBack: row.creditBack,
    cashBack: row.cashBack,
    cardBack: row.cardBack,
    customerBalanceAfter:
      balances.find((entry) => entry.returnId === row.id)?.balanceAfter ?? null,
    costTotal: showCost ? row.costTotal : null,
    restockedCost: showCost ? row.restockedCost : null,
    reason: row.reason,
    createdBy:
      row.createdById && row.createdByName
        ? { id: row.createdById, fullName: row.createdByName }
        : null,
    approvedBy:
      row.approvedById && row.approvedByName
        ? { id: row.approvedById, fullName: row.approvedByName }
        : null,
    createdAt: row.createdAt.toISOString(),
    items: items
      .filter((item) => item.returnId === row.id)
      .map((item) => ({
        saleItemId: item.saleItemId,
        productName: item.productName,
        productSinhalaName: item.productSinhalaName,
        unit: item.unit,
        quantity: item.quantity,
        amount: item.amount,
        restock: item.restock,
      })),
  }));
}
