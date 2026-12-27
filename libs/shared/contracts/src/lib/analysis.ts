import { z } from 'zod';
import { toCents } from './money';
import type { ProductUnit } from './products';

/*
 * Analysis: how a shop is doing over a period of days, for people who read
 * reports. Takings and profit are worked out as on the Sales page and the
 * dashboard: voided bills are left out, refunds count on the day they were
 * made, and stock that went back on the shelves comes off the cost.
 */

/** The longest period looked at in one go: a year, leap day included. */
export const ANALYSIS_MAX_DAYS = 366;

/** Batches expiring within this many days show as expiring soon. */
export const EXPIRY_SOON_DAYS = 30;

/** A product's rate of sale is what it sold in this many days, today included. */
export const SALES_RATE_DAYS = 30;

/** Rows each stock alert list returns. The counts cover every row. */
export const STOCK_ALERT_ROWS = 100;

/* ── Days ──────────────────────────────────────────────────────────────────── */

const DAY_MS = 86_400_000;

const dayTime = (date: string) => Date.parse(`${date}T00:00:00Z`);

/** A date moved by `days` days: `addDays('2026-12-27', -6)` is `2026-12-21`. */
export function addDays(date: string, days: number): string {
  return new Date(dayTime(date) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Days from `from` to `to`, both included: 1 for a single day. */
export function daysInPeriod(from: string, to: string): number {
  return Math.round((dayTime(to) - dayTime(from)) / DAY_MS) + 1;
}

/** The day of the week, 1 for Monday to 7 for Sunday, as Postgres' `isodow`. */
export function isoWeekday(date: string): number {
  const day = new Date(dayTime(date)).getUTCDay();
  return day === 0 ? 7 : day;
}

/** The Monday of a date's week. */
export function weekStart(date: string): string {
  return addDays(date, 1 - isoWeekday(date));
}

/** Dates in the shop's time zone, `YYYY-MM-DD`, both included. */
export interface Period {
  from: string;
  to: string;
}

/** The period of the same length just before: the day before, the week before. */
export function previousPeriod(period: Period): Period {
  const days = daysInPeriod(period.from, period.to);
  return { from: addDays(period.from, -days), to: addDays(period.from, -1) };
}

/** Shown when no dates are asked for: the last 7 days, today included. */
export function defaultPeriod(today: string): Period {
  return { from: addDays(today, -6), to: today };
}

export interface PeriodPreset extends Period {
  label: string;
}

/** Quick choices for the date picker. */
export function periodPresets(today: string): PeriodPreset[] {
  const firstOfMonth = `${today.slice(0, 7)}-01`;
  const endOfLastMonth = addDays(firstOfMonth, -1);
  const yesterday = addDays(today, -1);
  return [
    { label: 'Today', from: today, to: today },
    { label: 'Yesterday', from: yesterday, to: yesterday },
    { label: 'Last 7 days', ...defaultPeriod(today) },
    { label: 'Last 30 days', from: addDays(today, -29), to: today },
    { label: 'This month', from: firstOfMonth, to: today },
    {
      label: 'Last month',
      from: `${endOfLastMonth.slice(0, 7)}-01`,
      to: endOfLastMonth,
    },
  ];
}

/** How many Mondays, Tuesdays … Sundays the period has, Monday first. */
export function weekdayCounts(period: Period): number[] {
  const days = daysInPeriod(period.from, period.to);
  const first = isoWeekday(period.from);
  const counts = [0, 0, 0, 0, 0, 0, 0];
  for (let index = 0; index < 7; index += 1) {
    // One of each day every whole week, and the first few again in a part week.
    counts[(first - 1 + index) % 7] +=
      Math.floor(days / 7) + (index < days % 7 ? 1 : 0);
  }
  return counts;
}

/* ── Sales trend ───────────────────────────────────────────────────────────── */

export const TREND_UNITS = ['hour', 'day', 'week', 'month'] as const;
export type TrendUnit = (typeof TREND_UNITS)[number];

/**
 * How finely the sales trend splits a period: by hour for one day, by day up
 * to a month, by week up to four months, then by month.
 */
export function trendUnit(period: Period): TrendUnit {
  const days = daysInPeriod(period.from, period.to);
  if (days === 1) return 'hour';
  if (days <= 31) return 'day';
  if (days <= 120) return 'week';
  return 'month';
}

function nextMonth(month: string): string {
  const [year = 0, number = 1] = month.split('-').map(Number);
  return number === 12
    ? `${year + 1}-01`
    : `${year}-${String(number + 1).padStart(2, '0')}`;
}

/**
 * Every bucket of a period, in order, keyed as the API keys them: hours `00`
 * to `23`, days `YYYY-MM-DD`, weeks by their Monday `YYYY-MM-DD`, and months
 * `YYYY-MM`.
 */
export function trendKeys(period: Period, unit: TrendUnit): string[] {
  const keys: string[] = [];
  if (unit === 'hour') {
    for (let hour = 0; hour < 24; hour += 1)
      keys.push(String(hour).padStart(2, '0'));
  } else if (unit === 'day') {
    for (let day = period.from; day <= period.to; day = addDays(day, 1))
      keys.push(day);
  } else if (unit === 'week') {
    for (
      let week = weekStart(period.from);
      week <= period.to;
      week = addDays(week, 7)
    )
      keys.push(week);
  } else {
    const last = period.to.slice(0, 7);
    for (let month = period.from.slice(0, 7); month <= last;) {
      keys.push(month);
      month = nextMonth(month);
    }
  }
  return keys;
}

/**
 * The days a week or month bucket covers within the period: a week that
 * starts before the period begins on its first day.
 */
export function bucketPeriod(
  key: string,
  unit: 'week' | 'month',
  period: Period,
): Period {
  const start = unit === 'week' ? key : `${key}-01`;
  const end =
    unit === 'week' ? addDays(key, 6) : addDays(`${nextMonth(key)}-01`, -1);
  return {
    from: start < period.from ? period.from : start,
    to: end > period.to ? period.to : end,
  };
}

/* ── Queries ───────────────────────────────────────────────────────────────── */

const dateSchema = z.iso.date({ error: 'Enter a date' });

const periodFields = {
  /** Dates in the shop's time zone, both included. Default: the last 7 days. */
  from: dateSchema.optional(),
  to: dateSchema.optional(),
  /** Super admins only: one shop. Without it, every shop. */
  shopId: z.uuid().optional(),
};

function checkPeriod(
  value: { from?: string; to?: string },
  ctx: z.RefinementCtx,
): void {
  if (!value.from || !value.to) return;
  if (value.to < value.from)
    ctx.addIssue({
      code: 'custom',
      path: ['to'],
      message: 'The end date is before the start date',
    });
  else if (daysInPeriod(value.from, value.to) > ANALYSIS_MAX_DAYS)
    ctx.addIssue({
      code: 'custom',
      path: ['to'],
      message: `Choose a period of ${ANALYSIS_MAX_DAYS} days or less`,
    });
}

export const analysisQuerySchema = z
  .object(periodFields)
  .superRefine(checkPeriod);
export type AnalysisQuery = z.infer<typeof analysisQuerySchema>;

/** The period a query asks for: one day when one date is given, the last 7 days when none. */
export function resolvePeriod(
  query: { from?: string; to?: string },
  today: string,
): Period {
  if (!query.from && !query.to) return defaultPeriod(today);
  const from = query.from ?? query.to ?? today;
  return { from, to: query.to ?? from };
}

export const BEST_SELLER_MEASURES = ['sales', 'quantity', 'profit'] as const;
export type BestSellerMeasure = (typeof BEST_SELLER_MEASURES)[number];

export const BEST_SELLER_MEASURE_LABELS: Record<BestSellerMeasure, string> = {
  sales: 'Sales',
  quantity: 'Quantity sold',
  profit: 'Profit',
};

export const bestSellersQuerySchema = z
  .object({
    ...periodFields,
    by: z.enum(BEST_SELLER_MEASURES).default('sales'),
    limit: z.coerce.number().int().min(1).max(50).default(10),
  })
  .superRefine(checkPeriod);
export type BestSellersQuery = z.infer<typeof bestSellersQuerySchema>;

export const stockAlertsQuerySchema = z.object({
  /** Super admins only: one shop. Without it, every shop. */
  shopId: z.uuid().optional(),
});
export type StockAlertsQuery = z.infer<typeof stockAlertsQuerySchema>;

/* ── Responses ─────────────────────────────────────────────────────────────── */

/** Takings and profit of a period, worked out as on the Sales page. */
export interface ProfitFigures {
  /** Bills not voided. */
  billCount: number;
  /** Takings: bill totals, after discounts and amounts waived. */
  salesTotal: string;
  discountTotal: string;
  /** Waived by round off. */
  roundOffTotal: string;
  refundCount: number;
  /** Given back by refunds made in the period. */
  refundTotal: string;
  /** Bills voided in the period. */
  voidCount: number;
  /**
   * Cost of the stock sold, less stock refunded back to the shelves, plus
   * stock of voided bills that could not go back.
   */
  costTotal: string;
  /** Takings less refunds less cost. */
  profit: string;
  /**
   * Cash taken out of the drawer for shop expenses, such as lunch, tea or
   * transport. Not taken off `profit`: the shop may pay other costs elsewhere.
   */
  expenses: string;
}

/** One bucket of the sales trend: an hour, a day, a week or a month. */
export interface TrendPoint {
  /** As `trendKeys` gives it. */
  key: string;
  billCount: number;
  salesTotal: string;
  refundTotal: string;
  profit: string;
}

/** Bills made in one hour of the day, over the whole period. */
export interface BusyHour {
  /** 0 to 23, shop time. */
  hour: number;
  billCount: number;
  salesTotal: string;
}

/** Bills made on one day of the week, over the whole period. */
export interface BusyDay {
  /** 1 for Monday to 7 for Sunday. */
  weekday: number;
  /** How many of this day the period has, to average over. */
  days: number;
  billCount: number;
  salesTotal: string;
}

export interface SalesAnalysis {
  from: string;
  to: string;
  /** Days in the period, both ends included. */
  days: number;
  figures: ProfitFigures;
  /** The period of the same length just before, to compare with. */
  previous: Period & { figures: ProfitFigures };
  trend: { unit: TrendUnit; points: TrendPoint[] };
  /** All 24 hours, midnight first. */
  hours: BusyHour[];
  /** All 7 days, Monday first. */
  weekdays: BusyDay[];
}

export interface BestSeller {
  rank: number;
  product: {
    id: string;
    name: string;
    unit: ProductUnit;
    category: string | null;
    shop: { id: string; name: string };
  };
  /** Sold on bills of the period, less refunds made in it, in the product's unit. */
  quantity: string;
  /** Item totals after item discounts, less refunds. Before amounts waived off whole bills. */
  salesTotal: string;
  /** What the stock sold cost, less stock refunded back to the shelves. */
  costTotal: string;
  profit: string;
  /** Stock on hand now. */
  stockQuantity: string;
}

export interface BestSellers extends Period {
  by: BestSellerMeasure;
  /** Different products sold in the period. */
  productCount: number;
  /** Of every product sold, to give each one's share. */
  salesTotal: string;
  profit: string;
  items: BestSeller[];
}

export const STOCK_ALERT_KINDS = ['out', 'low', 'expired', 'expiring'] as const;
export type StockAlertKind = (typeof STOCK_ALERT_KINDS)[number];

export const STOCK_ALERT_LABELS: Record<StockAlertKind, string> = {
  out: 'Out of stock',
  low: 'Low stock',
  expired: 'Expired',
  expiring: 'Expiring soon',
};

/** A product that has run out, or is at or below its reorder level. */
export interface StockAlertProduct {
  id: string;
  name: string;
  unit: ProductUnit;
  category: string | null;
  shop: { id: string; name: string };
  stockQuantity: string;
  reorderLevel: string | null;
  /** Sold in the last SALES_RATE_DAYS days, on bills not voided. */
  soldRecently: string;
  /** When it was last sold. Null when it never was. */
  lastSoldAt: string | null;
}

/** A batch on hand that has expired or expires within EXPIRY_SOON_DAYS days. */
export interface StockAlertBatch {
  product: {
    id: string;
    name: string;
    unit: ProductUnit;
    shop: { id: string; name: string };
  };
  batch: { id: string; number: number; code: string | null };
  expiryDate: string;
  quantityOnHand: string;
  /** The stock on hand at its buying price. */
  costValue: string;
}

export interface StockAlerts {
  /** The shop's date the alerts are worked out for. */
  today: string;
  /** Every alert of each kind; the lists hold at most STOCK_ALERT_ROWS. */
  counts: Record<StockAlertKind, number>;
  out: StockAlertProduct[];
  /** Lowest against its reorder level first. */
  low: StockAlertProduct[];
  /** Longest expired first. */
  expired: StockAlertBatch[];
  /** Soonest to expire first. */
  expiring: StockAlertBatch[];
  /** Cost of all the expired stock on hand, and of all expiring soon. */
  expiredValue: string;
  expiringValue: string;
  /** Products with a reorder level: without any, nothing shows as low. */
  withReorderLevel: number;
}

/* ── Working with the figures ──────────────────────────────────────────────── */

/** Profit as a share of the takings after refunds, in %. Null when nothing was taken. */
export function marginPercent(figures: {
  salesTotal: string;
  refundTotal: string;
  profit: string;
}): number | null {
  const net = toCents(figures.salesTotal) - toCents(figures.refundTotal);
  if (net <= 0) return null;
  return (toCents(figures.profit) / net) * 100;
}

/** The change from `before` to `now`, in %. Null when `before` was not above zero. */
export function percentChange(now: number, before: number): number | null {
  if (!(before > 0)) return null;
  return ((now - before) / before) * 100;
}

/** Whole days the stock lasts at its rate of sale. Null when it has not sold lately. */
export function daysOfStockLeft(
  stockQuantity: string,
  soldRecently: string,
): number | null {
  const sold = Number(soldRecently);
  if (!(sold > 0)) return null;
  return Math.floor(Number(stockQuantity) / (sold / SALES_RATE_DAYS));
}
