import {
  bucketPeriod,
  type Period,
  periodPresets,
  type TrendUnit,
} from '@kyndex-pos/shared-contracts';

/** Dates here are shop dates, `YYYY-MM-DD`: formatted at UTC so they never shift. */
const at = (date: string) => new Date(`${date}T00:00:00Z`);

const SHORT_DATE = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});
const DATE = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});
const DAY = new Intl.DateTimeFormat('en-GB', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});
const MONTH = new Intl.DateTimeFormat('en-GB', {
  month: 'short',
  timeZone: 'UTC',
});
const MONTH_YEAR = new Intl.DateTimeFormat('en-GB', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

export const WEEKDAY_NAMES = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
] as const;

/** "21 Dec". */
export function shortDate(date: string): string {
  return SHORT_DATE.format(at(date));
}

/** "Mon 21 Dec 2026". */
export function dayText(date: string): string {
  return DAY.format(at(date)).replace(',', '');
}

/** "21–27 Dec 2026", "28 Dec 2026 – 3 Jan 2027", or one day as `dayText`. */
export function periodText(period: Period): string {
  if (period.from === period.to) return dayText(period.from);
  return DATE.formatRange(at(period.from), at(period.to));
}

/** The quick choice a period matches, such as "Last 7 days". */
export function presetLabel(period: Period, today: string): string | null {
  return (
    periodPresets(today).find(
      (preset) => preset.from === period.from && preset.to === period.to,
    )?.label ?? null
  );
}

/** "08:00–09:00". */
export function hourText(hour: number): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(hour)}:00–${pad((hour + 1) % 24)}:00`;
}

export interface BucketLabel {
  /** Under its column. */
  tick: string;
  /** In the tooltip and the table. */
  label: string;
}

/** Labels for a sales trend bucket, keyed as `trendKeys` keys it. */
export function bucketLabel(
  key: string,
  unit: TrendUnit,
  period: Period,
): BucketLabel {
  switch (unit) {
    case 'hour':
      return { tick: key, label: hourText(Number(key)) };
    case 'day':
      return { tick: shortDate(key), label: dayText(key) };
    case 'week': {
      const days = bucketPeriod(key, 'week', period);
      return {
        tick: shortDate(days.from),
        label: `Week of ${periodText(days)}`,
      };
    }
    case 'month':
      return {
        tick: MONTH.format(at(`${key}-01`)),
        label: MONTH_YEAR.format(at(`${key}-01`)),
      };
  }
}

/** What each trend bucket is, for titles: "by day". */
export const TREND_UNIT_TEXT: Record<TrendUnit, string> = {
  hour: 'by hour',
  day: 'by day',
  week: 'by week',
  month: 'by month',
};

/** Every how many columns gets a label under it, keeping to about `most` labels. */
export function labelStep(count: number, most = 12): number {
  return Math.max(1, Math.ceil(count / most));
}

/**
 * Round values for an axis from `min` to `max`, zero always included:
 * 0, 2,500, 5,000, 7,500. With `whole`, steps are whole numbers, for counts.
 */
export function niceTicks(
  min: number,
  max: number,
  { target = 4, whole = false }: { target?: number; whole?: boolean } = {},
): number[] {
  const low = Math.min(0, min);
  const high = Math.max(0, max);
  if (high - low <= 0) return [0, 1];
  const rough = (high - low) / target;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const multiples = whole ? [1, 2, 5, 10] : [1, 2, 2.5, 5, 10];
  let step =
    (multiples.find((multiple) => multiple * magnitude >= rough) ?? 10) *
    magnitude;
  if (whole) step = Math.max(1, Math.round(step));
  // From the step at or below the lowest value to the first at or above the
  // highest, so every bar fits.
  const first = Math.floor(low / step) * step;
  const ticks: number[] = [];
  for (let index = 0; ; index += 1) {
    // Round off floating point drift: 0.30000000000000004 is 0.3.
    const tick = Number((first + index * step).toPrecision(12));
    ticks.push(tick);
    if (tick >= high) break;
  }
  return ticks;
}

const WHOLE = new Intl.NumberFormat('en-LK', { maximumFractionDigits: 0 });
const ONE_DECIMAL = new Intl.NumberFormat('en-LK', {
  maximumFractionDigits: 1,
});

/**
 * Axis figures: in full under 10,000, then 12K and 1.5M. `top` is the axis'
 * largest figure, so every figure on it is written the same way: 5K, 10K, 15K.
 */
export function axisNumber(value: number, top = Math.abs(value)): string {
  const sign = value < 0 ? '−' : '';
  const size = Math.abs(value);
  if (size === 0) return '0';
  if (top < 10_000) return sign + WHOLE.format(size);
  if (top < 1_000_000) return `${sign}${ONE_DECIMAL.format(size / 1000)}K`;
  return `${sign}${ONE_DECIMAL.format(size / 1_000_000)}M`;
}

/** A number with up to one decimal: "6.5", "12". */
export function decimalText(value: number): string {
  return ONE_DECIMAL.format(value);
}

/** "23.4%" or "−5%", or a dash when there is nothing to divide. */
export function percentText(value: number | null): string {
  if (value === null) return '—';
  const size = ONE_DECIMAL.format(Math.abs(value));
  return `${value < 0 && size !== '0' ? '−' : ''}${size}%`;
}
