import { fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import type {
  BestSellers,
  BusyDay,
  BusyHour,
  Permission,
  ProfitFigures,
  SalesAnalysis,
  StockAlerts,
  TrendPoint,
} from '@kyndex-pos/shared-contracts';
import AnalysisPage from '../src/app/(app)/analysis/page';
import { PeriodPicker } from '../src/app/(app)/analysis/period-picker';
import BestSellersPage from '../src/app/(app)/analysis/products/page';
import StockAlertsPage from '../src/app/(app)/analysis/stock/page';
import { ColumnChart } from '../src/components/column-chart';
import {
  axisNumber,
  bucketLabel,
  dayText,
  hourText,
  labelStep,
  niceTicks,
  percentText,
  periodText,
  presetLabel,
  shortDate,
} from '../src/lib/analysis';

const push = vi.fn();
const currentUser = vi.fn();
const apiFetch = vi.fn();
vi.mock('../src/lib/auth/session', () => ({
  getCurrentUser: () => currentUser(),
  can: (user: { permissions: string[] }, ...needed: string[]) =>
    needed.every((permission) => user.permissions.includes(permission)),
}));
vi.mock('../src/lib/api/client', () => ({
  apiFetch: (path: string, options?: unknown) => apiFetch(path, options),
}));
vi.mock('../src/lib/stock', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/lib/stock')>()),
  todayIso: () => '2026-12-27',
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...props
  }: {
    href: string;
    children: ReactNode;
  }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

beforeEach(() => {
  push.mockReset();
  apiFetch.mockReset();
  currentUser.mockReset();
});

const shop = { id: 'shop-1', name: 'Main Street', slug: 'main-street' };
const admin = (permissions: Permission[] = ['reports:read']) => ({
  id: 'u1',
  role: 'admin',
  fullName: 'Kamala Perera',
  email: null,
  username: 'kamala',
  shop,
  permissions,
});
const superAdmin = { ...admin(), role: 'super_admin', shop: null };

const THIN = '\u2009';

describe('analysis text', () => {
  it('writes dates, periods and hours', () => {
    expect(shortDate('2026-12-21')).toBe('21 Dec');
    expect(dayText('2026-12-21')).toBe('Mon 21 Dec 2026');
    expect(periodText({ from: '2026-12-21', to: '2026-12-27' })).toBe(
      '21–27 Dec 2026',
    );
    expect(periodText({ from: '2026-12-28', to: '2027-01-03' })).toBe(
      `28 Dec 2026${THIN}–${THIN}3 Jan 2027`,
    );
    expect(periodText({ from: '2026-12-21', to: '2026-12-21' })).toBe(
      'Mon 21 Dec 2026',
    );
    expect(hourText(8)).toBe('08:00–09:00');
    expect(hourText(23)).toBe('23:00–00:00');
  });

  it('names a period after its quick choice', () => {
    expect(
      presetLabel({ from: '2026-12-21', to: '2026-12-27' }, '2026-12-27'),
    ).toBe('Last 7 days');
    expect(
      presetLabel({ from: '2026-12-20', to: '2026-12-27' }, '2026-12-27'),
    ).toBeNull();
  });

  it('labels each kind of trend bucket', () => {
    const period = { from: '2026-12-24', to: '2027-01-12' };
    expect(bucketLabel('08', 'hour', period)).toEqual({
      tick: '08',
      label: '08:00–09:00',
    });
    expect(bucketLabel('2026-12-25', 'day', period)).toEqual({
      tick: '25 Dec',
      label: 'Fri 25 Dec 2026',
    });
    expect(bucketLabel('2026-12-21', 'week', period)).toEqual({
      tick: '24 Dec',
      label: 'Week of 24–27 Dec 2026',
    });
    expect(bucketLabel('2026-12', 'month', period)).toEqual({
      tick: 'Dec',
      label: 'December 2026',
    });
  });

  it('picks round axis values with zero', () => {
    expect(niceTicks(0, 7300)).toEqual([0, 2000, 4000, 6000, 8000]);
    expect(niceTicks(0, 9000)).toEqual([0, 2500, 5000, 7500, 10000]);
    expect(niceTicks(-1200, 5000)).toEqual([-2000, 0, 2000, 4000, 6000]);
    expect(niceTicks(0, 3, { whole: true })).toEqual([0, 1, 2, 3]);
    expect(niceTicks(0, 0)).toEqual([0, 1]);
    expect(axisNumber(7500)).toBe('7,500');
    expect(axisNumber(12500)).toBe('12.5K');
    expect(axisNumber(1_500_000)).toBe('1.5M');
    expect(axisNumber(-2000)).toBe('−2,000');
    // On an axis up to 15,000, every figure is in thousands.
    expect(
      [0, 5000, 10000, 15000].map((tick) => axisNumber(tick, 15000)),
    ).toEqual(['0', '5K', '10K', '15K']);
    expect(labelStep(7)).toBe(1);
    expect(labelStep(24)).toBe(2);
    expect(labelStep(31)).toBe(3);
    expect(percentText(22.5)).toBe('22.5%');
    expect(percentText(-4.08)).toBe('−4.1%');
    // Too small to show is not shown as below zero.
    expect(percentText(-0.04)).toBe('0%');
    expect(percentText(null)).toBe('—');
  });
});

describe('ColumnChart', () => {
  const columns = [
    {
      tick: '21 Dec',
      label: 'Mon 21 Dec 2026',
      values: [1000, -200],
      notes: ['3 bills'],
    },
    { tick: '22 Dec', label: 'Tue 22 Dec 2026', values: [2500, 600] },
  ];

  it('reads each column with the arrow keys', () => {
    render(
      <ColumnChart
        title="Sales and profit by day"
        series={[
          { name: 'Sales', slot: 1 },
          { name: 'Profit', slot: 2 },
        ]}
        columns={columns}
        kind="money"
      />,
    );
    const plot = screen.getByRole('group', {
      name: /Sales and profit by day/,
    });
    const reading = screen.getByRole('status');
    expect(reading.textContent).toBe('');
    fireEvent.keyDown(plot, { key: 'ArrowRight' });
    expect(reading.textContent).toBe(
      'Mon 21 Dec 2026, Sales Rs 1,000.00, Profit −Rs 200.00, 3 bills',
    );
    fireEvent.keyDown(plot, { key: 'End' });
    expect(reading.textContent).toBe(
      'Tue 22 Dec 2026, Sales Rs 2,500.00, Profit Rs 600.00',
    );
    fireEvent.blur(plot);
    expect(reading.textContent).toBe('');
  });

  it('draws a legend for two series and bars below zero downwards', () => {
    const { container } = render(
      <ColumnChart
        title="Sales and profit"
        series={[
          { name: 'Sales', slot: 1 },
          { name: 'Profit', slot: 2 },
        ]}
        columns={columns}
        kind="money"
        highlight={1}
      />,
    );
    expect(container.querySelector('.chart__legend')?.textContent).toBe(
      'SalesProfit',
    );
    expect(container.querySelectorAll('.chart__bar--below')).toHaveLength(1);
    expect(container.querySelector('.chart__label')?.textContent).toBe(
      'Rs 2,500.00',
    );
    // Pointing at a column shows its tooltip beside it.
    const [first] = container.querySelectorAll('.chart__column');
    fireEvent.pointerEnter(first as Element);
    expect(container.querySelector('.chart__tooltip-title')?.textContent).toBe(
      'Mon 21 Dec 2026',
    );
  });

  it('leaves out the legend for one series', () => {
    const { container } = render(
      <ColumnChart
        title="Bills"
        series={[{ name: 'Bills', slot: 1 }]}
        columns={[{ tick: '08', label: '08:00–09:00', values: [3] }]}
        kind="number"
      />,
    );
    expect(container.querySelector('.chart__legend')).toBeNull();
  });
});

describe('PeriodPicker', () => {
  const week = { from: '2026-12-21', to: '2026-12-27' };

  it('offers quick choices that keep the page’s other choices', () => {
    render(
      <PeriodPicker
        path="/analysis/products"
        period={week}
        today="2026-12-27"
        keep={{ by: 'profit' }}
      />,
    );
    const lastWeek = screen.getByRole('link', { name: 'Last 7 days' });
    expect(lastWeek.getAttribute('aria-current')).toBe('true');
    expect(
      screen.getByRole('link', { name: 'Today' }).getAttribute('href'),
    ).toBe('/analysis/products?by=profit&from=2026-12-27&to=2026-12-27');
    expect(
      screen.getByRole('link', { name: 'Today' }).getAttribute('aria-current'),
    ).toBeNull();
  });

  it('shows one day or a range of dates', () => {
    render(<PeriodPicker path="/analysis" period={week} today="2026-12-27" />);
    expect(
      (screen.getByRole('radio', { name: 'Date range' }) as HTMLInputElement)
        .checked,
    ).toBe(true);

    fireEvent.change(screen.getByLabelText('From'), {
      target: { value: '2026-12-27' },
    });
    fireEvent.change(screen.getByLabelText('To'), {
      target: { value: '2026-12-01' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show' }));
    expect(screen.getByRole('alert').textContent).toBe(
      'The end date is before the start date',
    );
    expect(push).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('radio', { name: 'One day' }));
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.change(screen.getByLabelText('Date'), {
      target: { value: '2026-12-25' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show' }));
    expect(push).toHaveBeenCalledWith(
      '/analysis?from=2026-12-25&to=2026-12-25',
    );
  });

  it('lets a super admin pick a shop', () => {
    render(
      <PeriodPicker
        path="/analysis"
        period={week}
        today="2026-12-27"
        shops={[{ id: 'shop-1', name: 'Main Street' }]}
      />,
    );
    fireEvent.change(screen.getByRole('combobox', { name: 'Shop' }), {
      target: { value: 'shop-1' },
    });
    expect(push).toHaveBeenCalledWith(
      '/analysis?from=2026-12-21&to=2026-12-27&shopId=shop-1',
    );
  });
});

/* ── The pages ─────────────────────────────────────────────────────────────── */

const figures = (overrides: Partial<ProfitFigures> = {}): ProfitFigures => ({
  billCount: 40,
  salesTotal: '100000.00',
  discountTotal: '1500.00',
  roundOffTotal: '20.00',
  refundCount: 2,
  refundTotal: '2000.00',
  voidCount: 1,
  costTotal: '70000.00',
  profit: '28000.00',
  expenses: '1500.00',
  ...overrides,
});

const DAYS = [
  ['2026-12-21', 4, '12000.00', '3000.00'],
  ['2026-12-22', 5, '14000.00', '4000.00'],
  ['2026-12-23', 6, '13000.00', '3500.00'],
  ['2026-12-24', 5, '15000.00', '4500.00'],
  ['2026-12-25', 7, '16000.00', '4500.00'],
  ['2026-12-26', 9, '20000.00', '6000.00'],
  ['2026-12-27', 4, '10000.00', '2500.00'],
] as const;

const BILLS_BY_HOUR: Record<number, number> = {
  8: 2,
  9: 5,
  10: 9,
  11: 6,
  12: 4,
  13: 3,
  14: 3,
  15: 2,
  16: 2,
  17: 2,
  18: 1,
  19: 1,
};

const lastWeek: SalesAnalysis = {
  from: '2026-12-21',
  to: '2026-12-27',
  days: 7,
  figures: figures(),
  previous: {
    from: '2026-12-14',
    to: '2026-12-20',
    figures: figures({
      billCount: 32,
      salesTotal: '80000.00',
      refundCount: 0,
      refundTotal: '0.00',
      voidCount: 0,
      costTotal: '58000.00',
      profit: '22000.00',
      expenses: '1000.00',
    }),
  },
  trend: {
    unit: 'day',
    points: DAYS.map(([key, billCount, salesTotal, profit]): TrendPoint => ({
      key,
      billCount,
      salesTotal,
      refundTotal: key === '2026-12-22' ? '2000.00' : '0.00',
      profit,
    })),
  },
  hours: Array.from({ length: 24 }, (_, hour): BusyHour => ({
    hour,
    billCount: BILLS_BY_HOUR[hour] ?? 0,
    salesTotal: `${(BILLS_BY_HOUR[hour] ?? 0) * 2500}.00`,
  })),
  weekdays: DAYS.map(([, billCount, salesTotal], index): BusyDay => ({
    weekday: index + 1,
    days: 1,
    billCount,
    salesTotal,
  })),
};

function answer(responses: Record<string, unknown>) {
  apiFetch.mockImplementation(async (path: string) => {
    if (path in responses) return responses[path];
    if (path === '/api/v1/shops')
      return {
        items: [{ id: 'shop-1', name: 'Main Street' }],
        page: 1,
        pageSize: 100,
        total: 1,
      };
    throw new Error(`Unexpected request ${path}`);
  });
}

const text = (selector: string) =>
  document.querySelector(selector)?.textContent ?? null;

describe('AnalysisPage', () => {
  it('needs the analysis permission', async () => {
    currentUser.mockResolvedValue(admin(['sales:read-own']));
    render(await AnalysisPage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByText('You don’t have access to this page')).toBeTruthy();
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it('shows the last 7 days against the 7 before', async () => {
    currentUser.mockResolvedValue(admin());
    answer({ '/api/v1/analysis/sales': lastWeek });
    render(await AnalysisPage({ searchParams: Promise.resolve({}) }));

    expect(apiFetch).toHaveBeenCalledWith('/api/v1/analysis/sales', {
      query: { from: '2026-12-21', to: '2026-12-27' },
    });
    expect(text('.analysis-heading h2')).toBe('Last 7 days');
    expect(text('.analysis-heading p')).toBe(
      '21–27 Dec 2026. Compared with 14–20 Dec 2026, the 7 days before. Today is not over yet.',
    );
    expect(
      screen
        .getByRole('link', { name: 'Sales and profit' })
        .getAttribute('aria-current'),
    ).toBe('page');

    const tiles = [...document.querySelectorAll('.analysis-tiles .figure')].map(
      (tile) => tile.textContent,
    );
    expect(tiles).toEqual([
      'ProfitRs 28,000.00Up 27.3% from Rs 22,000.00',
      'SalesRs 100,000.00Up 25% from Rs 80,000.00',
      'Margin28.6%Up 1.1 points from 27.5%',
      'Bills40Up 25% from 32Average bill Rs 2,500.00, was Rs 2,500.00',
    ]);

    const statement = [...document.querySelectorAll('.statement__row')].map(
      (row) => row.textContent,
    );
    expect(statement).toEqual([
      'Sales 40 billsRs 100,000.00',
      'Less refunds given 2 refunds−Rs 2,000.00',
      'Less the cost of the stock sold−Rs 70,000.00',
      'ProfitRs 28,000.00',
      'Less shop expenses paid from the drawer−Rs 1,500.00',
      'Profit after these expensesRs 26,500.00',
    ]);
    expect(screen.getByText(/1 voided bill is left out/)).toBeTruthy();

    expect(screen.getByText('Sales and profit by day')).toBeTruthy();
    expect(
      screen.getByText('Best day: Sat 26 Dec 2026, Rs 20,000.00'),
    ).toBeTruthy();

    const busy = [...document.querySelectorAll('.busy__headline')].map(
      (line) => line.textContent,
    );
    expect(busy).toEqual([
      'Busiest from 10:00–11:00, with 9 bills: 22.5% of all bills.',
      'Busiest on Saturday, with 9 bills.',
    ]);
    // The hours chart runs from the first hour with bills to the last.
    const hours = screen
      .getByText('Show the hours as a table')
      .closest('details') as HTMLElement;
    const rows = within(hours).getAllByRole('row');
    expect(rows).toHaveLength(13);
    expect(rows[1]?.textContent).toBe('08:00–09:0020.3Rs 5,000.00');
    expect(rows.at(-1)?.textContent).toBe('19:00–20:0010.1Rs 2,500.00');
  });

  it('shows the dates asked for, or the last 7 days when they will not do', async () => {
    currentUser.mockResolvedValue(admin());
    answer({ '/api/v1/analysis/sales': lastWeek });
    render(
      await AnalysisPage({
        searchParams: Promise.resolve({ from: '2026-12-27', to: '2026-12-01' }),
      }),
    );
    expect(text('.alert')).toBe(
      'The end date is before the start date. Showing the last 7 days instead.',
    );
    expect(apiFetch).toHaveBeenCalledWith('/api/v1/analysis/sales', {
      query: { from: '2026-12-21', to: '2026-12-27' },
    });
  });

  it('shows one day by the hour, without the busy times', async () => {
    currentUser.mockResolvedValue(admin());
    const christmas: SalesAnalysis = {
      ...lastWeek,
      from: '2026-12-25',
      to: '2026-12-25',
      days: 1,
      previous: { ...lastWeek.previous, from: '2026-12-24', to: '2026-12-24' },
      trend: {
        unit: 'hour',
        points: Array.from({ length: 24 }, (_, hour): TrendPoint => ({
          key: String(hour).padStart(2, '0'),
          billCount: hour === 9 || hour === 11 ? 2 : 0,
          salesTotal: hour === 9 || hour === 11 ? '5000.00' : '0.00',
          refundTotal: '0.00',
          profit: hour === 9 || hour === 11 ? '1000.00' : '0.00',
        })),
      },
    };
    answer({ '/api/v1/analysis/sales': christmas });
    render(
      await AnalysisPage({
        searchParams: Promise.resolve({ from: '2026-12-25', to: '2026-12-25' }),
      }),
    );
    expect(text('.analysis-heading h2')).toBe('Fri 25 Dec 2026');
    expect(screen.getByText('Sales and profit by hour')).toBeTruthy();
    expect(screen.queryByText('Busy times')).toBeNull();
    // From 09:00 to 11:00: three hours, the quiet one between included.
    const table = screen
      .getByText('Show the figures as a table')
      .closest('details') as HTMLElement;
    expect(within(table).getAllByRole('row')).toHaveLength(4);
  });

  it('shows a loss with a minus sign, and busy weekdays as an average', async () => {
    currentUser.mockResolvedValue(admin());
    const fortnight: SalesAnalysis = {
      ...lastWeek,
      from: '2026-12-14',
      to: '2026-12-27',
      days: 14,
      figures: figures({ costTotal: '100000.00', profit: '-2000.00' }),
      previous: {
        from: '2026-11-30',
        to: '2026-12-13',
        figures: figures({ costTotal: '99000.00', profit: '-1000.00' }),
      },
      weekdays: lastWeek.weekdays.map((day) => ({
        ...day,
        days: 2,
        billCount: day.billCount * 2 - 1,
      })),
    };
    answer({ '/api/v1/analysis/sales': fortnight });
    render(
      await AnalysisPage({
        searchParams: Promise.resolve({ from: '2026-12-14', to: '2026-12-27' }),
      }),
    );

    const tiles = [...document.querySelectorAll('.analysis-tiles .figure')].map(
      (tile) => tile.textContent,
    );
    expect(tiles.slice(0, 3)).toEqual([
      'Profit−Rs 2,000.00Down from −Rs 1,000.00',
      'SalesRs 100,000.00Same as Rs 100,000.00',
      'Margin−2%Down 1 point from −1%',
    ]);
    const statement = [...document.querySelectorAll('.statement__row')].map(
      (row) => row.textContent,
    );
    expect(statement.slice(3)).toEqual([
      'Profit−Rs 2,000.00',
      'Less shop expenses paid from the drawer−Rs 1,500.00',
      'Profit after these expenses−Rs 3,500.00',
    ]);
    const busy = [...document.querySelectorAll('.busy__headline')].map(
      (line) => line.textContent,
    );
    // Two of each weekday: Saturdays had 17 bills between them.
    expect(busy[1]).toBe('Busiest on Saturdays, with an average of 8.5 bills.');
  });

  it('says so when nothing was sold', async () => {
    currentUser.mockResolvedValue(admin());
    const quiet: SalesAnalysis = {
      ...lastWeek,
      figures: figures({
        billCount: 0,
        salesTotal: '0.00',
        discountTotal: '0.00',
        roundOffTotal: '0.00',
        refundCount: 0,
        refundTotal: '0.00',
        voidCount: 0,
        costTotal: '0.00',
        profit: '0.00',
        expenses: '0.00',
      }),
      trend: {
        unit: 'day',
        points: lastWeek.trend.points.map((point) => ({
          ...point,
          billCount: 0,
          salesTotal: '0.00',
          refundTotal: '0.00',
          profit: '0.00',
        })),
      },
      hours: lastWeek.hours.map((hour) => ({
        ...hour,
        billCount: 0,
        salesTotal: '0.00',
      })),
    };
    answer({ '/api/v1/analysis/sales': quiet });
    render(await AnalysisPage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByText('No sales in this period.')).toBeTruthy();
    expect(screen.getByText('No bills in this period.')).toBeTruthy();
    expect(screen.getByText('No sales to work it out')).toBeTruthy();
  });

  it('lets a super admin look at one shop or all of them', async () => {
    currentUser.mockResolvedValue(superAdmin);
    answer({ '/api/v1/analysis/sales': lastWeek });
    render(
      await AnalysisPage({ searchParams: Promise.resolve({ shopId: 'nope' }) }),
    );
    expect(apiFetch).toHaveBeenCalledWith('/api/v1/shops', {
      query: { pageSize: 100 },
    });
    expect(text('.analysis-heading h2')).toBe('Last 7 days · All shops');
    expect(screen.getByRole('combobox', { name: 'Shop' })).toBeTruthy();
    // A shop that is not one shows them all, without a message.
    expect(document.querySelector('.alert')).toBeNull();
    expect(apiFetch).toHaveBeenCalledWith('/api/v1/analysis/sales', {
      query: { from: '2026-12-21', to: '2026-12-27' },
    });
  });
});

const bestSellers: BestSellers = {
  from: '2026-12-21',
  to: '2026-12-27',
  by: 'sales',
  productCount: 12,
  salesTotal: '100500.00',
  profit: '28100.00',
  items: [
    {
      rank: 1,
      product: {
        id: 'p1',
        name: 'Milk powder 400g',
        unit: 'pcs',
        category: 'Dairy',
        shop: { id: 'shop-1', name: 'Main Street' },
      },
      quantity: '20.000',
      salesTotal: '21000.00',
      costTotal: '19000.00',
      profit: '2000.00',
      stockQuantity: '0.000',
    },
    {
      rank: 2,
      product: {
        id: 'p2',
        name: 'Red raw rice',
        unit: 'kg',
        category: null,
        shop: { id: 'shop-1', name: 'Main Street' },
      },
      quantity: '52.500',
      salesTotal: '12600.00',
      costTotal: '11025.00',
      profit: '1575.00',
      stockQuantity: '40.000',
    },
  ],
};

describe('BestSellersPage', () => {
  it('ranks the products and keeps the dates when the ranking changes', async () => {
    currentUser.mockResolvedValue(admin());
    answer({ '/api/v1/analysis/best-sellers': bestSellers });
    render(await BestSellersPage({ searchParams: Promise.resolve({}) }));

    expect(apiFetch).toHaveBeenCalledWith('/api/v1/analysis/best-sellers', {
      query: { from: '2026-12-21', to: '2026-12-27', by: 'sales', limit: 20 },
    });
    expect(text('.analysis-heading p')).toBe(
      '21–27 Dec 2026. 12 products sold, for Rs 100,500.00 and Rs 28,100.00 profit.',
    );
    expect(
      screen
        .getByRole('link', { name: 'By sales' })
        .getAttribute('aria-current'),
    ).toBe('true');
    expect(
      screen.getByRole('link', { name: 'By profit' }).getAttribute('href'),
    ).toBe('/analysis/products?from=2026-12-21&to=2026-12-27&by=profit');

    const rows = screen
      .getAllByRole('row')
      .slice(1)
      .map((row) => row.textContent);
    expect(rows).toEqual([
      '1Milk powder 400gDairy20 pcsRs 21,000.00Rs 2,000.009.5%Out of stock',
      '2Red raw riceNo category52.5 kgRs 12,600.00Rs 1,575.0012.5%40 kg',
    ]);
    expect(
      screen
        .getByRole('link', { name: 'Milk powder 400g' })
        .getAttribute('href'),
    ).toBe('/products/p1');
    expect(
      screen
        .getByRole('columnheader', { name: 'Sales' })
        .getAttribute('aria-sort'),
    ).toBe('descending');
  });

  it('asks for the ranking the page shows', async () => {
    currentUser.mockResolvedValue(admin());
    answer({
      '/api/v1/analysis/best-sellers': { ...bestSellers, by: 'quantity' },
    });
    render(
      await BestSellersPage({
        searchParams: Promise.resolve({ by: 'quantity', from: '2026-12-01' }),
      }),
    );
    expect(apiFetch).toHaveBeenCalledWith('/api/v1/analysis/best-sellers', {
      query: {
        from: '2026-12-01',
        to: '2026-12-01',
        by: 'quantity',
        limit: 20,
      },
    });
    expect(
      screen.getByRole('link', { name: 'Today' }).getAttribute('href'),
    ).toBe('/analysis/products?by=quantity&from=2026-12-27&to=2026-12-27');
  });
});

const alerts = (overrides: Partial<StockAlerts> = {}): StockAlerts => ({
  today: '2026-12-27',
  counts: { out: 0, low: 2, expired: 1, expiring: 0 },
  out: [],
  low: [
    {
      id: 'p1',
      name: 'Milk powder 400g',
      unit: 'pcs',
      category: 'Dairy',
      shop: { id: 'shop-1', name: 'Main Street' },
      stockQuantity: '3.000',
      reorderLevel: '6.000',
      soldRecently: '60.000',
      lastSoldAt: '2026-12-27T04:30:00.000Z',
    },
    {
      id: 'p2',
      name: 'Tea 100g',
      unit: 'pcs',
      category: null,
      shop: { id: 'shop-1', name: 'Main Street' },
      stockQuantity: '5.000',
      reorderLevel: '5.000',
      soldRecently: '0.000',
      lastSoldAt: null,
    },
  ],
  expired: [
    {
      product: {
        id: 'p3',
        name: 'Yoghurt',
        unit: 'pcs',
        shop: { id: 'shop-1', name: 'Main Street' },
      },
      batch: { id: 'b1', number: 2, code: 'LOT-9' },
      expiryDate: '2026-12-20',
      quantityOnHand: '4.000',
      costValue: '320.00',
    },
  ],
  expiring: [],
  expiredValue: '320.00',
  expiringValue: '0.00',
  withReorderLevel: 8,
  ...overrides,
});

describe('StockAlertsPage', () => {
  it('opens the first list with alerts', async () => {
    currentUser.mockResolvedValue(admin());
    answer({ '/api/v1/analysis/stock-alerts': alerts() });
    render(await StockAlertsPage({ searchParams: Promise.resolve({}) }));

    expect(apiFetch).toHaveBeenCalledWith('/api/v1/analysis/stock-alerts', {
      query: {},
    });
    const tiles = screen.getByRole('navigation', { name: 'Stock alerts' });
    const low = within(tiles).getByRole('link', { name: /Low stock/ });
    expect(low.getAttribute('aria-current')).toBe('true');
    expect(low.getAttribute('href')).toBe('/analysis/stock?list=low');
    expect(screen.getByRole('heading', { name: 'Low stock' })).toBeTruthy();

    const rows = screen
      .getAllByRole('row')
      .slice(1)
      .map((row) => row.textContent);
    expect(rows[0]).toContain('Milk powder 400g');
    // 60 sold in 30 days is 2 a day: 3 left last a day.
    expect(rows[0]).toContain('1 day');
    expect(rows[1]).toContain('Never');
  });

  it('lists expired batches with links to them', async () => {
    currentUser.mockResolvedValue(admin());
    answer({ '/api/v1/analysis/stock-alerts': alerts() });
    render(
      await StockAlertsPage({
        searchParams: Promise.resolve({ list: 'expired' }),
      }),
    );
    expect(
      screen.getByRole('link', { name: /Batch 2/ }).getAttribute('href'),
    ).toBe('/products/p3/batches/b1');
    expect(within(screen.getByRole('table')).getByText('Expired')).toBeTruthy();
  });

  it('explains low stock before any product has a reorder level', async () => {
    currentUser.mockResolvedValue(admin());
    answer({
      '/api/v1/analysis/stock-alerts': alerts({
        counts: { out: 0, low: 0, expired: 0, expiring: 0 },
        low: [],
        expired: [],
        expiredValue: '0.00',
        withReorderLevel: 0,
      }),
    });
    render(
      await StockAlertsPage({ searchParams: Promise.resolve({ list: 'low' }) }),
    );
    expect(screen.getByText(/No product has a reorder level yet/)).toBeTruthy();
    expect(screen.getByText('No product is low on stock.')).toBeTruthy();
  });

  it('says when there is nothing to act on', async () => {
    currentUser.mockResolvedValue(admin());
    answer({
      '/api/v1/analysis/stock-alerts': alerts({
        counts: { out: 0, low: 0, expired: 0, expiring: 0 },
        low: [],
        expired: [],
        expiredValue: '0.00',
      }),
    });
    render(await StockAlertsPage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByText(/Nothing to act on/)).toBeTruthy();
  });
});
