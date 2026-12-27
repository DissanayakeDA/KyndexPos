import { describe, expect, it } from 'vitest';
import {
  addDays,
  analysisQuerySchema,
  bestSellersQuerySchema,
  bucketPeriod,
  daysInPeriod,
  daysOfStockLeft,
  defaultPeriod,
  isoWeekday,
  marginPercent,
  percentChange,
  periodPresets,
  previousPeriod,
  resolvePeriod,
  trendKeys,
  trendUnit,
  weekdayCounts,
  weekStart,
} from './analysis';

const messages = (input: unknown) => {
  const result = analysisQuerySchema.safeParse(input);
  return result.success
    ? []
    : result.error.issues.map((issue) => issue.message);
};

describe('days', () => {
  it('moves dates across months, years and leap days', () => {
    expect(addDays('2026-12-27', -6)).toBe('2026-12-21');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29');
  });

  it('counts both ends of a period', () => {
    expect(daysInPeriod('2026-12-27', '2026-12-27')).toBe(1);
    expect(daysInPeriod('2026-12-01', '2026-12-31')).toBe(31);
    expect(daysInPeriod('2028-01-01', '2028-12-31')).toBe(366);
  });

  it('numbers the days of the week from Monday, as Postgres isodow', () => {
    expect(isoWeekday('2026-12-21')).toBe(1); // Monday
    expect(isoWeekday('2026-12-26')).toBe(6); // Saturday
    expect(isoWeekday('2026-12-27')).toBe(7); // Sunday
    expect(weekStart('2026-12-27')).toBe('2026-12-21');
    expect(weekStart('2026-12-21')).toBe('2026-12-21');
  });
});

describe('periods', () => {
  it('compares with the period of the same length just before', () => {
    expect(previousPeriod({ from: '2026-12-27', to: '2026-12-27' })).toEqual({
      from: '2026-12-26',
      to: '2026-12-26',
    });
    expect(previousPeriod({ from: '2026-12-21', to: '2026-12-27' })).toEqual({
      from: '2026-12-14',
      to: '2026-12-20',
    });
    // March has 31 days: the 31 days before it.
    expect(previousPeriod({ from: '2027-03-01', to: '2027-03-31' })).toEqual({
      from: '2027-01-29',
      to: '2027-02-28',
    });
  });

  it('shows the last 7 days by default, today included', () => {
    expect(defaultPeriod('2026-12-27')).toEqual({
      from: '2026-12-21',
      to: '2026-12-27',
    });
  });

  it('offers quick choices worked out from today', () => {
    expect(periodPresets('2027-01-05')).toEqual([
      { label: 'Today', from: '2027-01-05', to: '2027-01-05' },
      { label: 'Yesterday', from: '2027-01-04', to: '2027-01-04' },
      { label: 'Last 7 days', from: '2026-12-30', to: '2027-01-05' },
      { label: 'Last 30 days', from: '2026-12-07', to: '2027-01-05' },
      { label: 'This month', from: '2027-01-01', to: '2027-01-05' },
      { label: 'Last month', from: '2026-12-01', to: '2026-12-31' },
    ]);
  });

  it('counts each day of the week in a period', () => {
    // Monday 21 to Sunday 27 December: one of each.
    expect(weekdayCounts({ from: '2026-12-21', to: '2026-12-27' })).toEqual([
      1, 1, 1, 1, 1, 1, 1,
    ]);
    // Saturday 26 December to Monday 4 January 2027: 10 days.
    expect(weekdayCounts({ from: '2026-12-26', to: '2027-01-04' })).toEqual([
      2, 1, 1, 1, 1, 2, 2,
    ]);
    const counts = weekdayCounts({ from: '2026-01-01', to: '2026-12-31' });
    expect(counts.reduce((sum, count) => sum + count, 0)).toBe(365);
  });

  it('reads one date as that day, and none as the last 7 days', () => {
    const today = '2026-12-27';
    expect(resolvePeriod({}, today)).toEqual(defaultPeriod(today));
    expect(resolvePeriod({ from: '2026-12-01' }, today)).toEqual({
      from: '2026-12-01',
      to: '2026-12-01',
    });
    expect(resolvePeriod({ to: '2026-12-05' }, today)).toEqual({
      from: '2026-12-05',
      to: '2026-12-05',
    });
    expect(
      resolvePeriod({ from: '2026-12-01', to: '2026-12-05' }, today),
    ).toEqual({ from: '2026-12-01', to: '2026-12-05' });
  });
});

describe('analysisQuerySchema', () => {
  it('accepts no dates, one day or a range', () => {
    expect(messages({})).toEqual([]);
    expect(messages({ from: '2026-12-27', to: '2026-12-27' })).toEqual([]);
    expect(messages({ from: '2026-01-01', to: '2026-12-31' })).toEqual([]);
  });

  it('explains dates it cannot show', () => {
    expect(messages({ from: '2026-12-27', to: '2026-12-01' })).toEqual([
      'The end date is before the start date',
    ]);
    expect(messages({ from: '2025-01-01', to: '2026-12-31' })).toEqual([
      'Choose a period of 366 days or less',
    ]);
    expect(messages({ from: '27/12/2026' })).toEqual(['Enter a date']);
    expect(messages({ shopId: 'shop-1' })).toHaveLength(1);
  });

  it('ranks best sellers by sales unless asked otherwise', () => {
    expect(bestSellersQuerySchema.parse({})).toMatchObject({
      by: 'sales',
      limit: 10,
    });
    expect(
      bestSellersQuerySchema.parse({ by: 'profit', limit: '20' }),
    ).toMatchObject({ by: 'profit', limit: 20 });
    expect(bestSellersQuerySchema.safeParse({ by: 'name' }).success).toBe(
      false,
    );
    expect(bestSellersQuerySchema.safeParse({ limit: 51 }).success).toBe(false);
  });
});

describe('sales trend', () => {
  it('splits by hour for a day, by day for a month, then by week and month', () => {
    expect(trendUnit({ from: '2026-12-27', to: '2026-12-27' })).toBe('hour');
    expect(trendUnit({ from: '2026-12-26', to: '2026-12-27' })).toBe('day');
    expect(trendUnit({ from: '2026-12-01', to: '2026-12-31' })).toBe('day');
    expect(trendUnit({ from: '2026-11-30', to: '2026-12-31' })).toBe('week');
    expect(trendUnit({ from: '2026-09-03', to: '2026-12-31' })).toBe('week');
    expect(trendUnit({ from: '2026-09-02', to: '2026-12-31' })).toBe('month');
  });

  it('lists every bucket of the period, in order', () => {
    const day = { from: '2026-12-27', to: '2026-12-27' };
    expect(trendKeys(day, 'hour')).toHaveLength(24);
    expect(trendKeys(day, 'hour').slice(0, 2)).toEqual(['00', '01']);

    expect(trendKeys({ from: '2026-12-30', to: '2027-01-02' }, 'day')).toEqual([
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
    ]);

    // Weeks are keyed by their Monday, the first one before the period starts.
    expect(trendKeys({ from: '2026-12-24', to: '2027-01-12' }, 'week')).toEqual(
      ['2026-12-21', '2026-12-28', '2027-01-04', '2027-01-11'],
    );

    expect(
      trendKeys({ from: '2026-11-15', to: '2027-02-01' }, 'month'),
    ).toEqual(['2026-11', '2026-12', '2027-01', '2027-02']);
  });

  it('keeps a week or month bucket within the period', () => {
    const period = { from: '2026-12-24', to: '2027-01-12' };
    expect(bucketPeriod('2026-12-21', 'week', period)).toEqual({
      from: '2026-12-24',
      to: '2026-12-27',
    });
    expect(bucketPeriod('2027-01-11', 'week', period)).toEqual({
      from: '2027-01-11',
      to: '2027-01-12',
    });
    expect(bucketPeriod('2026-12', 'month', period)).toEqual({
      from: '2026-12-24',
      to: '2026-12-31',
    });
    expect(
      bucketPeriod('2028-02', 'month', {
        from: '2028-01-01',
        to: '2028-12-31',
      }),
    ).toEqual({ from: '2028-02-01', to: '2028-02-29' });
  });
});

describe('figures', () => {
  it('works out the margin on the takings after refunds', () => {
    expect(
      marginPercent({
        salesTotal: '1000.00',
        refundTotal: '200.00',
        profit: '200.00',
      }),
    ).toBe(25);
    expect(
      marginPercent({
        salesTotal: '0.00',
        refundTotal: '0.00',
        profit: '0.00',
      }),
    ).toBeNull();
    expect(
      marginPercent({
        salesTotal: '100.00',
        refundTotal: '100.00',
        profit: '-5.00',
      }),
    ).toBeNull();
  });

  it('gives a change only when there was something before', () => {
    expect(percentChange(150, 100)).toBe(50);
    expect(percentChange(50, 100)).toBe(-50);
    expect(percentChange(100, 0)).toBeNull();
    expect(percentChange(100, -20)).toBeNull();
  });

  it('works out how long stock lasts at its rate of sale', () => {
    // 60 sold in 30 days is 2 a day: 9 last 4 whole days.
    expect(daysOfStockLeft('9.000', '60.000')).toBe(4);
    expect(daysOfStockLeft('1.000', '60.000')).toBe(0);
    expect(daysOfStockLeft('9.000', '0.000')).toBeNull();
  });
});
