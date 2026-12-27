import { Injectable } from '@nestjs/common';
import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  type SQL,
  sql,
} from 'drizzle-orm';
import {
  type Database,
  InjectDatabase,
  schema,
} from '@kyndex-pos/api-database';
import {
  addDays,
  type AnalysisQuery,
  type BestSeller,
  type BestSellers,
  type BestSellersQuery,
  type BusyDay,
  type BusyHour,
  daysInPeriod,
  EXPIRY_SOON_DAYS,
  fromCents,
  fromThousandths,
  type Period,
  previousPeriod,
  type ProfitFigures,
  resolvePeriod,
  type SalesAnalysis,
  SALES_RATE_DAYS,
  SHOP_TIME_ZONE,
  STOCK_ALERT_ROWS,
  type StockAlertBatch,
  type StockAlertProduct,
  type StockAlerts,
  type StockAlertsQuery,
  toCents,
  toThousandths,
  type TrendPoint,
  type TrendUnit,
  trendKeys,
  trendUnit,
  weekdayCounts,
} from '@kyndex-pos/shared-contracts';
import type { Principal } from '../auth/principal';
import { readShopFilter } from '../products/shop-scope';
import {
  costOf,
  NO_BILLS,
  NO_RETURNS,
  profitOf,
  type SalesSums,
  salesSums,
  salesSumsBy,
} from '../sales/sales-figures';
import { createdBetween, shopToday } from '../sales/sales.service';

const {
  cashMovements,
  productCategories,
  products,
  saleItems,
  saleReturnItems,
  saleReturns,
  sales,
  shops,
  stockBatches,
} = schema;

const isRefund = sql`${saleReturns.kind} = 'refund'`;
const isVoid = sql`${saleReturns.kind} = 'void'`;
/** In the shop's time zone. A literal, so GROUP BY sees the same expression. */
const localTime = sql`(${sales.createdAt} at time zone ${sql.raw(`'${SHOP_TIME_ZONE}'`)})`;

function toFigures(sums: SalesSums, expenses: string): ProfitFigures {
  return {
    billCount: sums.bills.billCount,
    salesTotal: sums.bills.salesTotal,
    discountTotal: sums.bills.discountTotal,
    roundOffTotal: sums.bills.roundOffTotal,
    refundCount: sums.returns.refundCount,
    refundTotal: sums.returns.refundTotal,
    voidCount: sums.returns.voidCount,
    costTotal: costOf(sums),
    profit: profitOf(sums),
    expenses,
  };
}

/**
 * How a shop is doing: takings and profit over any period, the sales trend,
 * busy hours, best sellers and stock alerts. For people who read reports, it
 * covers the whole shop, whoever made each bill. A super admin sees one shop,
 * or every shop together.
 */
@Injectable()
export class AnalysisService {
  constructor(@InjectDatabase() private readonly db: Database) {}

  async sales(
    principal: Principal,
    query: AnalysisQuery,
  ): Promise<SalesAnalysis> {
    const period = resolvePeriod(query, shopToday());
    const shopId = readShopFilter(principal, query.shopId);
    const previous = previousPeriod(period);
    const unit = trendUnit(period);
    const [figures, before, points, busy] = await Promise.all([
      this.figures(shopId, period),
      this.figures(shopId, previous),
      this.trend(shopId, period, unit),
      this.busy(shopId, period),
    ]);
    return {
      ...period,
      days: daysInPeriod(period.from, period.to),
      figures,
      previous: { ...previous, figures: before },
      trend: { unit, points },
      ...busy,
    };
  }

  /** Bills of the period, by when they were made. */
  private billsOf(shopId: string | undefined, period: Period): SQL[] {
    const conditions = createdBetween(sales.createdAt, period.from, period.to);
    if (shopId) conditions.push(eq(sales.shopId, shopId));
    return conditions;
  }

  /** Voids and refunds made in the period, whenever their bills were. */
  private returnsOf(shopId: string | undefined, period: Period): SQL[] {
    const conditions = createdBetween(
      saleReturns.createdAt,
      period.from,
      period.to,
    );
    if (shopId) conditions.push(eq(saleReturns.shopId, shopId));
    return conditions;
  }

  private async figures(
    shopId: string | undefined,
    period: Period,
  ): Promise<ProfitFigures> {
    const [sums, expenses] = await Promise.all([
      salesSums(
        this.db,
        this.billsOf(shopId, period),
        this.returnsOf(shopId, period),
      ),
      this.expenses(shopId, period),
    ]);
    return toFigures(sums, expenses);
  }

  /** Cash out of the drawer for shop expenses. Owner's takings and bank deposits are not expenses. */
  private async expenses(
    shopId: string | undefined,
    period: Period,
  ): Promise<string> {
    const conditions = [
      ...createdBetween(cashMovements.createdAt, period.from, period.to),
      eq(cashMovements.type, 'out'),
      eq(cashMovements.reason, 'expense'),
    ];
    if (shopId) conditions.push(eq(cashMovements.shopId, shopId));
    const [row] = await this.db
      .select({
        total: sql<string>`coalesce(sum(${cashMovements.amount}), 0)::numeric(14,2)`,
      })
      .from(cashMovements)
      .where(and(...conditions));
    return row?.total ?? '0.00';
  }

  /** Every bucket of the period, those without sales too. */
  private async trend(
    shopId: string | undefined,
    period: Period,
    unit: TrendUnit,
  ): Promise<TrendPoint[]> {
    const byKey = await salesSumsBy(
      this.db,
      unit,
      this.billsOf(shopId, period),
      this.returnsOf(shopId, period),
    );
    return trendKeys(period, unit).map((key) => {
      const sums = byKey.get(key) ?? { bills: NO_BILLS, returns: NO_RETURNS };
      return {
        key,
        billCount: sums.bills.billCount,
        salesTotal: sums.bills.salesTotal,
        refundTotal: sums.returns.refundTotal,
        profit: profitOf(sums),
      };
    });
  }

  /** Bills by hour of the day and by day of the week, voided ones left out. */
  private async busy(
    shopId: string | undefined,
    period: Period,
  ): Promise<{ hours: BusyHour[]; weekdays: BusyDay[] }> {
    const weekday = sql<number>`extract(isodow from ${localTime})::int`;
    const hour = sql<number>`extract(hour from ${localTime})::int`;
    const rows = await this.db
      .select({
        weekday,
        hour,
        billCount: count(),
        salesTotal: sql<string>`coalesce(sum(${sales.total}), 0)::numeric(14,2)`,
      })
      .from(sales)
      .where(and(...this.billsOf(shopId, period), isNull(sales.voidedAt)))
      .groupBy(weekday, hour);

    const hours = Array.from({ length: 24 }, () => ({ bills: 0, cents: 0 }));
    const days = Array.from({ length: 7 }, () => ({ bills: 0, cents: 0 }));
    for (const row of rows) {
      const cents = toCents(row.salesTotal);
      const atHour = hours[row.hour];
      const onDay = days[row.weekday - 1];
      if (atHour) {
        atHour.bills += row.billCount;
        atHour.cents += cents;
      }
      if (onDay) {
        onDay.bills += row.billCount;
        onDay.cents += cents;
      }
    }
    const occurrences = weekdayCounts(period);
    return {
      hours: hours.map((at, index) => ({
        hour: index,
        billCount: at.bills,
        salesTotal: fromCents(at.cents),
      })),
      weekdays: days.map((on, index) => ({
        weekday: index + 1,
        days: occurrences[index] ?? 0,
        billCount: on.bills,
        salesTotal: fromCents(on.cents),
      })),
    };
  }

  /**
   * The products that sold best in the period: what bills of the period sold,
   * less what refunds made in it gave back. Voided bills are left out, and
   * stock of voided bills that could not go back counts as a cost.
   */
  async bestSellers(
    principal: Principal,
    query: BestSellersQuery,
  ): Promise<BestSellers> {
    const period = resolvePeriod(query, shopToday());
    const shopId = readShopFilter(principal, query.shopId);
    const [sold, back] = await Promise.all([
      this.db
        .select({
          productId: saleItems.productId,
          quantity: sql<string>`sum(${saleItems.quantity})::numeric(14,3)`,
          salesTotal: sql<string>`sum(${saleItems.total})::numeric(14,2)`,
          costTotal: sql<string>`sum(${saleItems.costTotal})::numeric(14,2)`,
        })
        .from(saleItems)
        .innerJoin(sales, eq(sales.id, saleItems.saleId))
        .where(and(...this.billsOf(shopId, period), isNull(sales.voidedAt)))
        .groupBy(saleItems.productId),
      this.db
        .select({
          productId: saleItems.productId,
          quantity: sql<string>`coalesce(sum(${saleReturnItems.quantity}) filter (where ${isRefund}), 0)::numeric(14,3)`,
          amount: sql<string>`coalesce(sum(${saleReturnItems.amount}) filter (where ${isRefund}), 0)::numeric(14,2)`,
          restocked: sql<string>`coalesce(sum(${saleReturnItems.costTotal}) filter (where ${isRefund} and ${saleReturnItems.restock}), 0)::numeric(14,2)`,
          lost: sql<string>`coalesce(sum(${saleReturnItems.costTotal}) filter (where ${isVoid} and not ${saleReturnItems.restock}), 0)::numeric(14,2)`,
        })
        .from(saleReturnItems)
        .innerJoin(saleReturns, eq(saleReturns.id, saleReturnItems.returnId))
        .innerJoin(saleItems, eq(saleItems.id, saleReturnItems.saleItemId))
        .where(and(...this.returnsOf(shopId, period)))
        .groupBy(saleItems.productId),
    ]);

    const net = new Map<
      string,
      { quantity: number; sales: number; cost: number }
    >();
    for (const row of sold)
      net.set(row.productId, {
        quantity: toThousandths(row.quantity),
        sales: toCents(row.salesTotal),
        cost: toCents(row.costTotal),
      });
    for (const row of back) {
      const entry = net.get(row.productId) ?? {
        quantity: 0,
        sales: 0,
        cost: 0,
      };
      entry.quantity -= toThousandths(row.quantity);
      entry.sales -= toCents(row.amount);
      entry.cost += toCents(row.lost) - toCents(row.restocked);
      net.set(row.productId, entry);
    }
    // Sold in the period: products only refunded or voided are left out.
    const ranked = [...net.entries()]
      .filter(([, entry]) => entry.quantity > 0)
      .map(([productId, entry]) => ({
        productId,
        ...entry,
        profit: entry.sales - entry.cost,
      }))
      .sort((a, b) => {
        const measure = (entry: typeof a) =>
          query.by === 'quantity'
            ? entry.quantity
            : query.by === 'profit'
              ? entry.profit
              : entry.sales;
        return (
          measure(b) - measure(a) ||
          b.sales - a.sales ||
          a.productId.localeCompare(b.productId)
        );
      });
    const top = ranked.slice(0, query.limit);
    const details = top.length
      ? await this.db
          .select({
            id: products.id,
            name: products.name,
            unit: products.unit,
            category: productCategories.name,
            shopId: shops.id,
            shopName: shops.name,
            stockQuantity: products.stockQuantity,
          })
          .from(products)
          .innerJoin(shops, eq(shops.id, products.shopId))
          .leftJoin(
            productCategories,
            eq(productCategories.id, products.categoryId),
          )
          .where(
            inArray(
              products.id,
              top.map((entry) => entry.productId),
            ),
          )
      : [];
    const byId = new Map(details.map((product) => [product.id, product]));

    const items: BestSeller[] = [];
    for (const entry of top) {
      const product = byId.get(entry.productId);
      if (!product) continue;
      items.push({
        rank: items.length + 1,
        product: {
          id: product.id,
          name: product.name,
          unit: product.unit,
          category: product.category,
          shop: { id: product.shopId, name: product.shopName },
        },
        quantity: fromThousandths(entry.quantity),
        salesTotal: fromCents(entry.sales),
        costTotal: fromCents(entry.cost),
        profit: fromCents(entry.profit),
        stockQuantity: product.stockQuantity,
      });
    }
    return {
      ...period,
      by: query.by,
      productCount: ranked.length,
      salesTotal: fromCents(ranked.reduce((total, e) => total + e.sales, 0)),
      profit: fromCents(ranked.reduce((total, e) => total + e.profit, 0)),
      items,
    };
  }

  /**
   * Products out of stock or at or below their reorder level, and batches on
   * hand that have expired or expire within EXPIRY_SOON_DAYS days, as of now.
   */
  async stockAlerts(
    principal: Principal,
    query: StockAlertsQuery,
  ): Promise<StockAlerts> {
    const today = shopToday();
    const shopId = readShopFilter(principal, query.shopId);
    const productShop = shopId ? [eq(products.shopId, shopId)] : [];
    const batchShop = shopId ? [eq(stockBatches.shopId, shopId)] : [];
    const since = addDays(today, 1 - SALES_RATE_DAYS);

    const soldRecently = sql<string>`coalesce((select sum(si.quantity) from sale_items si join sales s on s.id = si.sale_id where si.product_id = ${products.id} and s.voided_at is null and s.created_at >= (${since}::date)::timestamp at time zone ${SHOP_TIME_ZONE}), 0)::numeric(14,3)`;
    const productAlerts = (where: SQL[], order: SQL[]) =>
      this.db
        .select({
          id: products.id,
          name: products.name,
          unit: products.unit,
          category: productCategories.name,
          shopId: shops.id,
          shopName: shops.name,
          stockQuantity: products.stockQuantity,
          reorderLevel: products.reorderLevel,
          soldRecently,
          // ISO time, as the API gives every other moment.
          lastSoldAt: sql<
            string | null
          >`(select to_char(max(s.created_at) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') from sale_items si join sales s on s.id = si.sale_id where si.product_id = ${products.id} and s.voided_at is null)`,
          total: sql<number>`(count(*) over ())::int`,
        })
        .from(products)
        .innerJoin(shops, eq(shops.id, products.shopId))
        .leftJoin(
          productCategories,
          eq(productCategories.id, products.categoryId),
        )
        .where(and(...productShop, ...where))
        .orderBy(...order, asc(products.name), asc(products.id))
        .limit(STOCK_ALERT_ROWS);

    const batchAlerts = (where: SQL[]) =>
      this.db
        .select({
          productId: products.id,
          productName: products.name,
          unit: products.unit,
          shopId: shops.id,
          shopName: shops.name,
          batchId: stockBatches.id,
          number: stockBatches.number,
          code: stockBatches.code,
          expiryDate: stockBatches.expiryDate,
          quantityOnHand: stockBatches.quantityOnHand,
          costValue: sql<string>`(${stockBatches.quantityOnHand} * ${stockBatches.buyingPrice})::numeric(14,2)`,
          total: sql<number>`(count(*) over ())::int`,
          totalValue: sql<string>`(sum(${stockBatches.quantityOnHand} * ${stockBatches.buyingPrice}) over ())::numeric(14,2)`,
        })
        .from(stockBatches)
        .innerJoin(products, eq(products.id, stockBatches.productId))
        .innerJoin(shops, eq(shops.id, stockBatches.shopId))
        .where(
          and(
            ...batchShop,
            gt(stockBatches.quantityOnHand, '0'),
            isNotNull(stockBatches.expiryDate),
            ...where,
          ),
        )
        .orderBy(
          asc(stockBatches.expiryDate),
          asc(products.name),
          asc(stockBatches.number),
        )
        .limit(STOCK_ALERT_ROWS);

    const [out, low, expired, expiring, [withLevel]] = await Promise.all([
      productAlerts([lte(products.stockQuantity, '0')], [desc(soldRecently)]),
      productAlerts(
        [
          isNotNull(products.reorderLevel),
          gt(products.stockQuantity, '0'),
          lte(products.stockQuantity, products.reorderLevel),
        ],
        [sql`${products.stockQuantity} / ${products.reorderLevel}`],
      ),
      batchAlerts([lt(stockBatches.expiryDate, today)]),
      batchAlerts([
        gte(stockBatches.expiryDate, today),
        lte(stockBatches.expiryDate, addDays(today, EXPIRY_SOON_DAYS)),
      ]),
      this.db
        .select({ total: count() })
        .from(products)
        .where(and(...productShop, isNotNull(products.reorderLevel))),
    ]);

    const toProduct = (row: (typeof out)[number]): StockAlertProduct => ({
      id: row.id,
      name: row.name,
      unit: row.unit,
      category: row.category,
      shop: { id: row.shopId, name: row.shopName },
      stockQuantity: row.stockQuantity,
      reorderLevel: row.reorderLevel,
      soldRecently: row.soldRecently,
      lastSoldAt: row.lastSoldAt,
    });
    const toBatch = (row: (typeof expired)[number]): StockAlertBatch => ({
      product: {
        id: row.productId,
        name: row.productName,
        unit: row.unit,
        shop: { id: row.shopId, name: row.shopName },
      },
      batch: { id: row.batchId, number: row.number, code: row.code },
      expiryDate: row.expiryDate ?? '',
      quantityOnHand: row.quantityOnHand,
      costValue: row.costValue,
    });
    return {
      today,
      counts: {
        out: out[0]?.total ?? 0,
        low: low[0]?.total ?? 0,
        expired: expired[0]?.total ?? 0,
        expiring: expiring[0]?.total ?? 0,
      },
      out: out.map(toProduct),
      low: low.map(toProduct),
      expired: expired.map(toBatch),
      expiring: expiring.map(toBatch),
      expiredValue: expired[0]?.totalValue ?? '0.00',
      expiringValue: expiring[0]?.totalValue ?? '0.00',
      withReorderLevel: withLevel?.total ?? 0,
    };
  }
}
