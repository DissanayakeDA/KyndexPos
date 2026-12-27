import { Injectable } from '@nestjs/common';
import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  ilike,
  inArray,
  isNotNull,
  isNull,
  max,
  or,
  type SQL,
  sql,
} from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';
import {
  type Database,
  type DatabaseExecutor,
  InjectDatabase,
  schema,
} from '@kyndex-pos/api-database';
import {
  allowsFractions,
  computeBill,
  type CreateSaleRequest,
  fromCents,
  fromThousandths,
  type ListSalesQuery,
  multiplyCents,
  type Paginated,
  PRODUCT_UNIT_LABELS,
  type SaleCatalogItem,
  type SaleCatalogQuery,
  type SaleDetail,
  type SalesSummary,
  type SalesSummaryQuery,
  type SaleSummary,
  SHOP_TIME_ZONE,
  shopDate,
  splitPayment,
  tierPrice,
  toCents,
  toThousandths,
} from '@kyndex-pos/shared-contracts';
import { ApiError } from '../../common/errors/api-error';
import { mapDatabaseError } from '../../common/errors/db-errors';
import { toLimitOffset } from '../../common/http/pagination';
import type { RequestMeta } from '../../common/http/request-meta';
import { AuditService } from '../audit/audit.service';
import { canAccessShop, type Principal } from '../auth/principal';
import { canSeeCost, escapeLike, readShopFilter } from '../products/shop-scope';
import { lockDrawer } from '../shifts/drawer-flows';
import { assertOnShift } from '../shifts/on-shift';
import { returnedQuantities, saleReturnsOf } from './sale-returns.views';
import { saleSummaryColumns, toSaleSummary } from './sales.views';

const {
  customerEntries,
  customers,
  products,
  saleItems,
  saleReturns,
  sales,
  shops,
  stockBatches,
  stockMovements,
} = schema;

type BatchRow = typeof stockBatches.$inferSelect;

interface Issue {
  path: string;
  message: string;
}

/** Profit needs costs: people who manage products or read reports see it. */
export function canSeeProfit(principal: Principal): boolean {
  return canSeeCost(principal) || principal.permissions.has('reports:read');
}

/** Today's date in the shop's time zone, `YYYY-MM-DD`. */
export function shopToday(now = new Date()): string {
  return shopDate(now);
}

/** Rows made on these shop-local dates, both inclusive. */
export function createdBetween(
  column: PgColumn,
  from?: string,
  to?: string,
): SQL[] {
  const conditions: SQL[] = [];
  if (from)
    conditions.push(
      sql`${column} >= (${from}::date)::timestamp at time zone ${SHOP_TIME_ZONE}`,
    );
  if (to)
    conditions.push(
      sql`${column} < (${to}::date + 1)::timestamp at time zone ${SHOP_TIME_ZONE}`,
    );
  return conditions;
}

/** Shop staff see their shop's bills: all of them with `sales:read-all`, else their own. */
export function canSeeSale(
  principal: Principal,
  shopId: string,
  cashierId: string | null,
): boolean {
  if (!canAccessShop(principal, shopId)) return false;
  return (
    principal.permissions.has('sales:read-all') ||
    cashierId === principal.userId
  );
}

/** Billing: selling stock from batches, and the bills sold. */
@Injectable()
export class SalesService {
  constructor(
    @InjectDatabase() private readonly db: Database,
    private readonly audit: AuditService,
  ) {}

  /** Products matching a name or barcode, with the stock they can sell from. */
  async catalog(
    principal: Principal,
    query: SaleCatalogQuery,
  ): Promise<SaleCatalogItem[]> {
    const shopId = tillShop(principal);
    const pattern = `%${escapeLike(query.search)}%`;
    const found = await this.db
      .select({
        id: products.id,
        name: products.name,
        barcode: products.barcode,
        unit: products.unit,
        stockQuantity: products.stockQuantity,
      })
      .from(products)
      .where(
        and(
          eq(products.shopId, shopId),
          or(
            eq(products.barcode, query.search),
            ilike(products.name, pattern),
            ilike(products.barcode, pattern),
          ),
        ),
      )
      .orderBy(
        desc(sql`${products.barcode} = ${query.search}`),
        asc(products.name),
        asc(products.id),
      )
      .limit(20);
    if (found.length === 0) return [];

    const batches = await this.db
      .select()
      .from(stockBatches)
      .where(
        and(
          inArray(
            stockBatches.productId,
            found.map((product) => product.id),
          ),
          gt(stockBatches.quantityOnHand, '0'),
        ),
      )
      .orderBy(asc(stockBatches.receivedAt), asc(stockBatches.number));
    return found.map((product) => ({
      ...product,
      batches: batches
        .filter((batch) => batch.productId === product.id)
        .map((batch) => ({
          id: batch.id,
          number: batch.number,
          receivedAt: batch.receivedAt.toISOString(),
          expiryDate: batch.expiryDate,
          quantityOnHand: batch.quantityOnHand,
          sellingPrice: batch.sellingPrice,
          retailPrice: batch.retailPrice,
          wholesalePrice: batch.wholesalePrice,
        })),
    }));
  }

  /**
   * Saves a bill: takes its stock from the batches at the prices chosen, oldest
   * first, and puts any unpaid part on the customer's account. Sending the same
   * bill again (same `clientRef`) returns the bill already saved.
   */
  async create(
    principal: Principal,
    input: CreateSaleRequest,
  ): Promise<SaleDetail> {
    const shopId = tillShop(principal);
    const discounting =
      toCents(input.roundOff) > 0 ||
      input.lines.some((line) => toCents(line.discount) > 0);
    if (discounting && !principal.permissions.has('sales:discount'))
      throw ApiError.forbidden(
        'FORBIDDEN',
        'You may not give discounts or waive amounts. Ask an admin.',
      );

    try {
      const saleId = await this.db.transaction(async (tx) => {
        // One bill at a time per shop, so bill numbers count up without gaps,
        // and each bill falls wholly inside a shift or outside it.
        const { now } = await lockDrawer(tx, shopId);
        const [existing] = await tx
          .select({ id: sales.id })
          .from(sales)
          .where(
            and(eq(sales.shopId, shopId), eq(sales.clientRef, input.clientRef)),
          )
          .limit(1);
        if (existing) return existing.id;
        await assertOnShift(tx, principal, shopId, 'bill');

        const productIds = [
          ...new Set(input.lines.map((line) => line.productId)),
        ].sort();
        // Locked in id order, like every stock change, so bills never deadlock.
        const productRows = await tx
          .select()
          .from(products)
          .where(
            and(inArray(products.id, productIds), eq(products.shopId, shopId)),
          )
          .orderBy(asc(products.id))
          .for('update');
        const productById = new Map(productRows.map((row) => [row.id, row]));
        const batchRows = await tx
          .select()
          .from(stockBatches)
          .where(
            and(
              inArray(stockBatches.productId, productIds),
              gt(stockBatches.quantityOnHand, '0'),
            ),
          )
          .orderBy(asc(stockBatches.receivedAt), asc(stockBatches.number))
          .for('update');

        const customer = input.customerId
          ? await this.lockCustomer(tx, shopId, input.customerId)
          : null;

        // Take each line's stock from its batches, oldest first.
        const remaining = new Map(
          batchRows.map((batch) => [
            batch.id,
            toThousandths(batch.quantityOnHand),
          ]),
        );
        const issues: Issue[] = [];
        const planned = input.lines.map((line, index) => {
          const product = productById.get(line.productId);
          if (!product) {
            issues.push({
              path: `lines.${index}.productId`,
              message: 'Product not found',
            });
            return null;
          }
          if (
            !allowsFractions(product.unit) &&
            toThousandths(line.quantity) % 1000 !== 0
          ) {
            issues.push({
              path: `lines.${index}.quantity`,
              message: `${product.name}: ${PRODUCT_UNIT_LABELS[product.unit]} are sold in whole numbers`,
            });
            return null;
          }
          const atPrice = batchRows.filter(
            (batch) =>
              batch.productId === product.id &&
              tierPrice(batch, input.priceTier) === line.unitPrice,
          );
          let wanted = toThousandths(line.quantity);
          const taken: { batch: BatchRow; quantity: number }[] = [];
          for (const batch of atPrice) {
            if (wanted === 0) break;
            const available = remaining.get(batch.id) ?? 0;
            const take = Math.min(available, wanted);
            if (take === 0) continue;
            remaining.set(batch.id, available - take);
            taken.push({ batch, quantity: take });
            wanted -= take;
          }
          if (wanted > 0) {
            const left = toThousandths(line.quantity) - wanted;
            issues.push({
              path: `lines.${index}.quantity`,
              message:
                atPrice.length === 0
                  ? `${product.name} has no stock at Rs ${line.unitPrice}`
                  : `Only ${Number(fromThousandths(left))} ${product.unit} of ${product.name} left at Rs ${line.unitPrice}`,
            });
            return null;
          }
          const cost = taken.reduce(
            (sum, part) =>
              sum +
              multiplyCents(
                fromThousandths(part.quantity),
                part.batch.buyingPrice,
              ),
            0,
          );
          return { line, product, taken, cost };
        });
        if (issues.length > 0)
          throw ApiError.badRequest(
            'INSUFFICIENT_STOCK',
            issues[0]?.message ?? 'Not enough stock',
            issues,
          );
        const lines = planned.filter((plan) => plan !== null);

        const bill = computeBill(input.lines, input.roundOff);
        const payment = splitPayment(bill.total, {
          method: input.paymentMethod,
          cashAmount: input.cashAmount,
          cardAmount: input.cardAmount,
          cashTendered: input.cashTendered,
        });
        const costTotal = lines.reduce((sum, plan) => sum + plan.cost, 0);

        const [{ last }] = await tx
          .select({ last: max(sales.number) })
          .from(sales)
          .where(eq(sales.shopId, shopId));
        const [sale] = await tx
          .insert(sales)
          .values({
            shopId,
            number: (last ?? 0) + 1,
            createdAt: now,
            clientRef: input.clientRef,
            priceTier: input.priceTier,
            paymentMethod: input.paymentMethod,
            customerId: customer?.id ?? null,
            subtotal: bill.subtotal,
            discountTotal: bill.discountTotal,
            roundOff: bill.roundOff,
            total: bill.total,
            costTotal: fromCents(costTotal),
            paidCash: payment.cash,
            paidCard: payment.card,
            creditAmount: payment.credit,
            cashTendered: payment.tendered,
            changeDue: payment.change,
            cardReference: input.cardReference || null,
            note: input.note || null,
            createdBy: principal.userId,
          })
          .returning({ id: sales.id });

        const items = await tx
          .insert(saleItems)
          .values(
            lines.map((plan, index) => ({
              saleId: sale.id,
              shopId,
              productId: plan.product.id,
              lineNo: index + 1,
              productName: plan.product.name,
              unit: plan.product.unit,
              quantity: plan.line.quantity,
              unitPrice: plan.line.unitPrice,
              retailPrice:
                plan.taken[0]?.batch.retailPrice ?? plan.line.unitPrice,
              gross: bill.lines[index].gross,
              discount: bill.lines[index].discount,
              total: bill.lines[index].total,
              costTotal: fromCents(plan.cost),
            })),
          )
          .returning({ id: saleItems.id, lineNo: saleItems.lineNo });
        const itemIdByLine = new Map(
          items.map((item) => [item.lineNo, item.id]),
        );

        const soldByProduct = new Map<string, number>();
        for (const [index, plan] of lines.entries()) {
          for (const part of plan.taken) {
            const quantity = fromThousandths(part.quantity);
            const [batch] = await tx
              .update(stockBatches)
              .set({
                quantityOnHand: sql`${stockBatches.quantityOnHand} - ${quantity}::numeric`,
              })
              .where(eq(stockBatches.id, part.batch.id))
              .returning({ quantityOnHand: stockBatches.quantityOnHand });
            await tx.insert(stockMovements).values({
              shopId,
              productId: plan.product.id,
              batchId: part.batch.id,
              type: 'sale',
              saleItemId: itemIdByLine.get(index + 1),
              quantity: `-${quantity}`,
              balanceAfter: batch.quantityOnHand,
              unitCost: part.batch.buyingPrice,
              createdBy: principal.userId,
            });
          }
          soldByProduct.set(
            plan.product.id,
            (soldByProduct.get(plan.product.id) ?? 0) +
              toThousandths(plan.line.quantity),
          );
        }
        for (const [productId, sold] of soldByProduct) {
          await tx
            .update(products)
            .set({
              stockQuantity: sql`${products.stockQuantity} - ${fromThousandths(sold)}::numeric`,
            })
            .where(eq(products.id, productId));
        }

        if (customer && toCents(payment.credit) > 0) {
          const balance = fromCents(
            toCents(customer.balance) + toCents(payment.credit),
          );
          await tx
            .update(customers)
            .set({ balance })
            .where(eq(customers.id, customer.id));
          await tx.insert(customerEntries).values({
            shopId,
            customerId: customer.id,
            type: 'sale',
            amount: payment.credit,
            balanceAfter: balance,
            saleId: sale.id,
            createdBy: principal.userId,
          });
        }
        return sale.id;
      });
      return this.detail(principal, saleId);
    } catch (error) {
      throw mapDatabaseError(error);
    }
  }

  async list(
    principal: Principal,
    query: ListSalesQuery,
  ): Promise<Paginated<SaleSummary>> {
    const conditions = this.visibleSales(principal, query);
    if (query.paymentMethod)
      conditions.push(eq(sales.paymentMethod, query.paymentMethod));
    if (query.priceTier) conditions.push(eq(sales.priceTier, query.priceTier));
    if (query.customerId)
      conditions.push(eq(sales.customerId, query.customerId));
    if (query.number) conditions.push(eq(sales.number, query.number));
    if (query.status === 'voided') conditions.push(isNotNull(sales.voidedAt));
    if (query.status === 'refunded')
      conditions.push(isNull(sales.voidedAt), gt(sales.refundedTotal, '0'));
    const where = conditions.length ? and(...conditions) : undefined;
    const { limit, offset } = toLimitOffset(query);

    const [rows, [{ total }]] = await Promise.all([
      this.summaryQuery(this.db)
        .where(where)
        .orderBy(desc(sales.createdAt), desc(sales.number))
        .limit(limit)
        .offset(offset),
      this.db.select({ total: count() }).from(sales).where(where),
    ]);
    const showProfit = canSeeProfit(principal);
    return {
      items: rows.map((row) => toSaleSummary(row, showProfit)),
      page: query.page,
      pageSize: query.pageSize,
      total,
    };
  }

  /**
   * Takings, discounts, amounts waived, refunds and profit over a range of
   * days. Voided bills are left out; refunds count on the day they were made.
   */
  async summary(
    principal: Principal,
    query: SalesSummaryQuery,
  ): Promise<SalesSummary> {
    const from = query.from ?? shopToday();
    const to = query.to ?? from;
    const billConditions = this.visibleSales(principal, { ...query, from, to });
    // Returns made in the range, of bills the caller may see.
    const returnConditions = [
      ...this.visibleSales(principal, { ...query }),
      ...createdBetween(saleReturns.createdAt, from, to),
    ];
    if (query.customerId) {
      billConditions.push(eq(sales.customerId, query.customerId));
      returnConditions.push(eq(sales.customerId, query.customerId));
    }
    const sum = (column: PgColumn | SQL, filter?: SQL) =>
      filter
        ? sql<string>`coalesce(sum(${column}) filter (where ${filter}), 0)::numeric(14,2)`
        : sql<string>`coalesce(sum(${column}), 0)::numeric(14,2)`;
    const isRefund = sql`${saleReturns.kind} = 'refund'`;
    const isVoid = sql`${saleReturns.kind} = 'void'`;
    const [[bills], [returns]] = await Promise.all([
      this.db
        .select({
          billCount: count(),
          salesTotal: sum(sales.total),
          discountTotal: sum(sales.discountTotal),
          roundOffTotal: sum(sales.roundOff),
          cash: sum(sales.paidCash),
          card: sum(sales.paidCard),
          credit: sum(sales.creditAmount),
          cost: sum(sales.costTotal),
        })
        .from(sales)
        .where(and(...billConditions, isNull(sales.voidedAt))),
      this.db
        .select({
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
        })
        .from(saleReturns)
        .innerJoin(sales, eq(sales.id, saleReturns.saleId))
        .where(and(...returnConditions)),
    ]);
    const net = (taken: string, back: string) =>
      fromCents(toCents(taken) - toCents(back));
    const costTotal = fromCents(
      toCents(bills.cost) - toCents(returns.restocked) + toCents(returns.lost),
    );
    const showProfit = canSeeProfit(principal);
    return {
      from,
      to,
      billCount: bills.billCount,
      salesTotal: bills.salesTotal,
      discountTotal: bills.discountTotal,
      roundOffTotal: bills.roundOffTotal,
      voidCount: returns.voidCount,
      refundCount: returns.refundCount,
      refundTotal: returns.refundTotal,
      cashTotal: net(bills.cash, returns.cash),
      cardTotal: net(bills.card, returns.card),
      creditTotal: net(bills.credit, returns.credit),
      costTotal: showProfit ? costTotal : null,
      profit: showProfit
        ? fromCents(
            toCents(bills.salesTotal) -
              toCents(returns.refundTotal) -
              toCents(costTotal),
          )
        : null,
    };
  }

  /** A bill with its items and the batches they came from. */
  async detail(principal: Principal, id: string): Promise<SaleDetail> {
    const [row] = await this.summaryQuery(this.db)
      .where(eq(sales.id, id))
      .limit(1);
    if (!row || !canSeeSale(principal, row.shopId, row.cashierId))
      throw ApiError.notFound('Bill not found');

    const [extra] = await this.db
      .select({
        cashTendered: sales.cashTendered,
        changeDue: sales.changeDue,
        cardReference: sales.cardReference,
        note: sales.note,
        customerBalance: customers.balance,
      })
      .from(sales)
      .leftJoin(customers, eq(customers.id, sales.customerId))
      .where(eq(sales.id, id));
    const itemRows = await this.db
      .select()
      .from(saleItems)
      .where(eq(saleItems.saleId, id))
      .orderBy(asc(saleItems.lineNo));
    const parts = itemRows.length
      ? await this.db
          .select({
            saleItemId: stockMovements.saleItemId,
            batchId: stockBatches.id,
            number: stockBatches.number,
            quantity: stockMovements.quantity,
          })
          .from(stockMovements)
          .innerJoin(stockBatches, eq(stockBatches.id, stockMovements.batchId))
          .where(
            and(
              inArray(
                stockMovements.saleItemId,
                itemRows.map((item) => item.id),
              ),
              eq(stockMovements.type, 'sale'),
            ),
          )
          .orderBy(asc(stockBatches.receivedAt), asc(stockBatches.number))
      : [];
    const [credit] = await this.db
      .select({ balanceAfter: customerEntries.balanceAfter })
      .from(customerEntries)
      .where(
        and(eq(customerEntries.saleId, id), eq(customerEntries.type, 'sale')),
      )
      .limit(1);
    const showProfit = canSeeProfit(principal);
    const [returned, returns] = await Promise.all([
      returnedQuantities(
        this.db,
        itemRows.map((item) => item.id),
      ),
      saleReturnsOf(this.db, id, showProfit),
    ]);

    return {
      ...toSaleSummary(row, showProfit),
      ...extra,
      customerBalanceAfter: credit?.balanceAfter ?? null,
      returns,
      lines: itemRows.map((item) => ({
        id: item.id,
        lineNo: item.lineNo,
        productId: item.productId,
        productName: item.productName,
        unit: item.unit,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        retailPrice: item.retailPrice,
        gross: item.gross,
        discount: item.discount,
        total: item.total,
        costTotal: showProfit ? item.costTotal : null,
        batches: parts
          .filter((part) => part.saleItemId === item.id)
          .map((part) => ({
            batchId: part.batchId,
            number: part.number,
            quantity: fromThousandths(-toThousandths(part.quantity)),
          })),
        returnedQuantity: fromThousandths(returned.get(item.id) ?? 0),
      })),
    };
  }

  /** Records printing a bill again. Copies print marked DUPLICATE. */
  async reprint(
    principal: Principal,
    id: string,
    meta: RequestMeta,
  ): Promise<SaleDetail> {
    const sale = await this.detail(principal, id);
    const [updated] = await this.db
      .update(sales)
      .set({ reprintCount: sql`${sales.reprintCount} + 1` })
      .where(eq(sales.id, id))
      .returning({ reprintCount: sales.reprintCount });
    await this.audit.record({
      action: 'sale.reprinted',
      actorId: principal.userId,
      shopId: sale.shop.id,
      targetType: 'sale',
      targetId: id,
      metadata: {
        number: sale.number,
        total: sale.total,
        reprintCount: updated.reprintCount,
      },
      meta,
    });
    return { ...sale, reprintCount: updated.reprintCount };
  }

  private summaryQuery(db: DatabaseExecutor) {
    return db
      .select(saleSummaryColumns)
      .from(sales)
      .innerJoin(shops, eq(shops.id, sales.shopId))
      .leftJoin(schema.users, eq(schema.users.id, sales.createdBy))
      .leftJoin(customers, eq(customers.id, sales.customerId));
  }

  /** Conditions limiting bills to those the caller may see. */
  private visibleSales(
    principal: Principal,
    query: { shopId?: string; cashierId?: string; from?: string; to?: string },
  ): SQL[] {
    const conditions: SQL[] = createdBetween(
      sales.createdAt,
      query.from,
      query.to,
    );
    const shopId = readShopFilter(principal, query.shopId);
    if (shopId) conditions.push(eq(sales.shopId, shopId));
    if (!principal.permissions.has('sales:read-all'))
      conditions.push(eq(sales.createdBy, principal.userId));
    else if (query.cashierId)
      conditions.push(eq(sales.createdBy, query.cashierId));
    return conditions;
  }

  private async lockCustomer(
    tx: DatabaseExecutor,
    shopId: string,
    customerId: string,
  ) {
    const [customer] = await tx
      .select({ id: customers.id, balance: customers.balance })
      .from(customers)
      .where(and(eq(customers.id, customerId), eq(customers.shopId, shopId)))
      .for('update');
    if (!customer)
      throw ApiError.badRequest('VALIDATION_FAILED', 'Customer not found', [
        { path: 'customerId', message: 'Customer not found' },
      ]);
    return customer;
  }
}

/** Bills are made by shop staff, at their own shop. */
function tillShop(principal: Principal): string {
  if (!principal.shopId)
    throw ApiError.forbidden(
      'FORBIDDEN',
      'Billing is done at a shop. Sign in with a shop account to bill.',
    );
  return principal.shopId;
}
