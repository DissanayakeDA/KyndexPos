import { IconChartBar, IconClock, IconReportMoney } from '@tabler/icons-react';
import type { Metadata } from 'next';
import {
  type BusyDay,
  type BusyHour,
  fromCents,
  marginPercent,
  type Period,
  type ProfitFigures,
  type SalesAnalysis,
  toCents,
  type TrendPoint,
} from '@kyndex-pos/shared-contracts';
import {
  type ChartColumn,
  ColumnChart,
} from '../../../components/column-chart';
import { CardTitle } from '../../../components/dashboard';
import { formatSigned } from '../../../components/drawer';
import {
  AccessDenied,
  Alert,
  formatMoney,
  PageHeader,
} from '../../../components/ui';
import { apiFetch } from '../../../lib/api/client';
import {
  bucketLabel,
  decimalText,
  hourText,
  percentText,
  periodText,
  presetLabel,
  TREND_UNIT_TEXT,
  WEEKDAY_NAMES,
} from '../../../lib/analysis';
import { can, getCurrentUser } from '../../../lib/auth/session';
import { todayIso } from '../../../lib/stock';
import { PeriodPicker } from './period-picker';
import {
  AnalysisTabs,
  Change,
  FigureTile,
  readChoice,
  readQuery,
  type SearchParams,
  shopsFor,
} from './shared';

export const metadata: Metadata = { title: 'Analysis' };

const plural = (count: number, one: string, many = `${one}s`) =>
  `${count.toLocaleString('en-GB')} ${count === 1 ? one : many}`;

const count = (value: number) => value.toLocaleString('en-GB');

/** Money from cents, with "−" before an amount below zero. */
const money = (cents: number) => formatSigned(fromCents(cents));

export default async function AnalysisPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const user = await getCurrentUser();
  if (!can(user, 'reports:read')) return <AccessDenied />;

  const today = todayIso();
  const choice = readChoice(await readQuery(searchParams), today);
  const [analysis, shops] = await Promise.all([
    apiFetch<SalesAnalysis>('/api/v1/analysis/sales', {
      query: { ...choice.period, shopId: choice.shopId },
    }),
    shopsFor(user),
  ]);
  const period: Period = { from: analysis.from, to: analysis.to };
  const preset = presetLabel(period, today);
  const shopName = shops?.find((shop) => shop.id === choice.shopId)?.name;

  return (
    <>
      <PageHeader
        title="Analysis"
        description={
          user.shop
            ? `How ${user.shop.name} is doing: profit, sales over time, busy hours, best sellers and stock alerts.`
            : 'How the shops are doing: profit, sales over time, busy hours, best sellers and stock alerts.'
        }
      />
      <div className="stack analysis">
        <AnalysisTabs current="sales" period={period} shopId={choice.shopId} />
        <div className="card">
          <PeriodPicker
            path="/analysis"
            period={period}
            today={today}
            shopId={choice.shopId}
            shops={shops}
          />
        </div>
        {choice.problem ? (
          <Alert tone="warn">
            {choice.problem}. Showing the last 7 days instead.
          </Alert>
        ) : null}

        <div className="analysis-heading">
          <h2>
            {preset ?? periodText(period)}
            {shops ? (
              <span className="muted"> · {shopName ?? 'All shops'}</span>
            ) : null}
          </h2>
          <p className="muted">
            {preset ? `${periodText(period)}. ` : ''}
            Compared with {periodText(analysis.previous)}, the{' '}
            {analysis.days === 1 ? 'day' : `${count(analysis.days)} days`}{' '}
            before.
            {period.to >= today ? ' Today is not over yet.' : ''}
          </p>
        </div>

        <ProfitTiles
          figures={analysis.figures}
          before={analysis.previous.figures}
        />
        <ProfitStatement figures={analysis.figures} />
        <TrendCard analysis={analysis} period={period} />
        {analysis.days > 1 ? <BusyCard analysis={analysis} /> : null}
      </div>
    </>
  );
}

function ProfitTiles({
  figures,
  before,
}: {
  figures: ProfitFigures;
  before: ProfitFigures;
}) {
  const margin = marginPercent(figures);
  const marginBefore = marginPercent(before);
  const average = (sums: ProfitFigures) =>
    sums.billCount > 0
      ? Math.round(toCents(sums.salesTotal) / sums.billCount)
      : null;
  const averageBill = average(figures);
  const averageBefore = average(before);

  return (
    <div className="tile-grid tile-grid--compact analysis-tiles">
      <FigureTile
        hero
        label="Profit"
        value={formatSigned(figures.profit)}
        sub={
          <Change
            now={toCents(figures.profit)}
            before={toCents(before.profit)}
            format={money}
          />
        }
      />
      <FigureTile
        label="Sales"
        value={formatMoney(figures.salesTotal)}
        sub={
          <Change
            now={toCents(figures.salesTotal)}
            before={toCents(before.salesTotal)}
            format={money}
          />
        }
      />
      <FigureTile
        label="Margin"
        value={percentText(margin)}
        sub={
          margin === null || marginBefore === null ? (
            <span className="muted">
              {margin === null
                ? 'No sales to work it out'
                : 'No sales before to compare with'}
            </span>
          ) : (
            <Change
              now={margin}
              before={marginBefore}
              format={percentText}
              points
            />
          )
        }
      />
      <FigureTile
        label="Bills"
        value={count(figures.billCount)}
        sub={
          <>
            <Change
              now={figures.billCount}
              before={before.billCount}
              format={count}
            />
            <span className="muted">
              Average bill {averageBill === null ? '—' : money(averageBill)}
              {averageBefore !== null && averageBill !== null
                ? `, was ${money(averageBefore)}`
                : ''}
            </span>
          </>
        }
      />
    </div>
  );
}

function ProfitStatement({ figures }: { figures: ProfitFigures }) {
  const afterExpenses = toCents(figures.profit) - toCents(figures.expenses);
  const waived =
    toCents(figures.discountTotal) > 0 || toCents(figures.roundOffTotal) > 0;
  return (
    <section className="card" aria-labelledby="statement-title">
      <div className="card__header">
        <CardTitle icon={IconReportMoney}>
          <span id="statement-title">How the profit is worked out</span>
        </CardTitle>
      </div>
      <div className="card__body statement-layout">
        <dl className="statement">
          <div className="statement__row">
            <dt>
              Sales{' '}
              <span className="muted">{plural(figures.billCount, 'bill')}</span>
            </dt>
            <dd>{formatMoney(figures.salesTotal)}</dd>
          </div>
          <div className="statement__row">
            <dt>
              Less refunds given{' '}
              <span className="muted">
                {plural(figures.refundCount, 'refund')}
              </span>
            </dt>
            <dd>−{formatMoney(figures.refundTotal)}</dd>
          </div>
          <div className="statement__row">
            <dt>Less the cost of the stock sold</dt>
            <dd>−{formatMoney(figures.costTotal)}</dd>
          </div>
          <div className="statement__row statement__row--total">
            <dt>Profit</dt>
            <dd>{formatSigned(figures.profit)}</dd>
          </div>
          <div className="statement__row">
            <dt>Less shop expenses paid from the drawer</dt>
            <dd>−{formatMoney(figures.expenses)}</dd>
          </div>
          <div className="statement__row statement__row--total">
            <dt>Profit after these expenses</dt>
            <dd>{money(afterExpenses)}</dd>
          </div>
        </dl>
        <ul className="statement__notes muted">
          <li>
            Sales are what the bills came to
            {waived
              ? `, after ${formatMoney(figures.discountTotal)} of discounts and ${formatMoney(figures.roundOffTotal)} waived by round off`
              : ''}
            .
          </li>
          <li>
            {figures.voidCount > 0
              ? `${plural(figures.voidCount, 'voided bill')} ${figures.voidCount === 1 ? 'is' : 'are'} left out. `
              : 'Voided bills are left out. '}
            Refunds and voids count on the day they were made.
          </li>
          <li>
            The cost is what the stock sold cost the shop to buy. Stock that
            went back on the shelves after a refund comes off it, and stock of
            voided bills that could not go back is added.
          </li>
          <li>
            Shop expenses are cash taken out of the drawer for expenses. Costs
            paid in other ways, such as rent or wages, are not included.
          </li>
        </ul>
      </div>
    </section>
  );
}

/** The columns from the first to the last that pass `active`. */
function cropped<T>(items: T[], active: (item: T) => boolean): T[] {
  const first = items.findIndex(active);
  if (first === -1) return [];
  const last = items.findLastIndex(active);
  return items.slice(first, last + 1);
}

/** The first of the biggest. */
function biggest<T>(items: T[], value: (item: T) => number): number {
  let best = -1;
  items.forEach((item, index) => {
    if (best === -1 || value(item) > value(items[best] as T)) best = index;
  });
  return best;
}

function TrendCard({
  analysis,
  period,
}: {
  analysis: SalesAnalysis;
  period: Period;
}) {
  const { unit } = analysis.trend;
  const moved = (point: TrendPoint) =>
    point.billCount > 0 ||
    toCents(point.refundTotal) !== 0 ||
    toCents(point.profit) !== 0;
  const points =
    unit === 'hour'
      ? cropped(analysis.trend.points, moved)
      : analysis.trend.points.some(moved)
        ? analysis.trend.points
        : [];
  const columns: ChartColumn[] = points.map((point) => {
    const label = bucketLabel(point.key, unit, period);
    return {
      ...label,
      values: [Number(point.salesTotal), Number(point.profit)],
      notes: [
        plural(point.billCount, 'bill'),
        ...(toCents(point.refundTotal) > 0
          ? [`${formatMoney(point.refundTotal)} refunded`]
          : []),
      ],
    };
  });
  const best = biggest(points, (point) => toCents(point.salesTotal));
  const bestPoint = points[best];
  const title = `Sales and profit ${TREND_UNIT_TEXT[unit]}`;

  return (
    <section className="card" aria-labelledby="trend-title">
      <div className="card__header">
        <CardTitle icon={IconChartBar}>
          <span id="trend-title">{title}</span>
        </CardTitle>
        {bestPoint && bestPoint.billCount > 0 ? (
          <span className="muted analysis-note">
            Best {unit}: {bucketLabel(bestPoint.key, unit, period).label},{' '}
            {formatMoney(bestPoint.salesTotal)}
          </span>
        ) : null}
      </div>
      <div className="card__body">
        {columns.length === 0 ? (
          <div className="empty">No sales in this period.</div>
        ) : (
          <>
            <ColumnChart
              title={title}
              series={[
                { name: 'Sales', slot: 1 },
                { name: 'Profit', slot: 2 },
              ]}
              columns={columns}
              kind="money"
              highlight={best}
            />
            <details className="chart-table">
              <summary>Show the figures as a table</summary>
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>{unit === 'hour' ? 'Hour' : 'Period'}</th>
                      <th className="num">Bills</th>
                      <th className="num">Sales</th>
                      <th className="num">Refunds</th>
                      <th className="num">Profit</th>
                    </tr>
                  </thead>
                  <tbody>
                    {points.map((point, index) => (
                      <tr key={point.key}>
                        <td>{columns[index]?.label}</td>
                        <td className="num">{count(point.billCount)}</td>
                        <td className="num">{formatMoney(point.salesTotal)}</td>
                        <td className="num">
                          {formatMoney(point.refundTotal)}
                        </td>
                        <td className="num">{formatSigned(point.profit)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          </>
        )}
      </div>
    </section>
  );
}

function BusyCard({ analysis }: { analysis: SalesAnalysis }) {
  const hours = cropped(analysis.hours, (hour) => hour.billCount > 0);
  const totalBills = analysis.hours.reduce(
    (sum, hour) => sum + hour.billCount,
    0,
  );
  const busiestHour = hours[biggest(hours, (hour) => hour.billCount)];
  const showDays = analysis.days >= 7;
  const daily = (day: BusyDay) => (day.days > 0 ? day.billCount / day.days : 0);
  const busiestDay = analysis.weekdays[biggest(analysis.weekdays, daily)];

  return (
    <section className="card" aria-labelledby="busy-title">
      <div className="card__header">
        <CardTitle icon={IconClock}>
          <span id="busy-title">Busy times</span>
        </CardTitle>
        <span className="muted analysis-note">
          Bills by the time they were made, voided bills left out
        </span>
      </div>
      <div className="card__body">
        {totalBills === 0 || !busiestHour ? (
          <div className="empty">No bills in this period.</div>
        ) : (
          <div className={showDays ? 'analysis-grid' : undefined}>
            <BusyHours
              hours={hours}
              busiest={busiestHour}
              totalBills={totalBills}
              days={analysis.days}
            />
            {showDays && busiestDay ? (
              <BusyWeekdays
                weekdays={analysis.weekdays}
                busiest={busiestDay}
                daily={daily}
              />
            ) : null}
          </div>
        )}
      </div>
    </section>
  );
}

function BusyHours({
  hours,
  busiest,
  totalBills,
  days,
}: {
  hours: BusyHour[];
  busiest: BusyHour;
  totalBills: number;
  days: number;
}) {
  return (
    <div className="busy">
      <h3 className="busy__title">Hours of the day</h3>
      <p className="busy__headline">
        Busiest from <strong>{hourText(busiest.hour)}</strong>, with{' '}
        {plural(busiest.billCount, 'bill')}:{' '}
        {percentText((busiest.billCount / totalBills) * 100)} of all bills.
      </p>
      <ColumnChart
        title="Bills in each hour of the day"
        series={[{ name: 'Bills', slot: 1 }]}
        columns={hours.map((hour) => ({
          tick: String(hour.hour).padStart(2, '0'),
          label: hourText(hour.hour),
          values: [hour.billCount],
          notes: [
            `${formatMoney(hour.salesTotal)} sales`,
            `About ${decimalText(hour.billCount / days)} a day`,
          ],
        }))}
        kind="number"
        highlight={hours.indexOf(busiest)}
      />
      <details className="chart-table">
        <summary>Show the hours as a table</summary>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Hour</th>
                <th className="num">Bills</th>
                <th className="num">A day</th>
                <th className="num">Sales</th>
              </tr>
            </thead>
            <tbody>
              {hours.map((hour) => (
                <tr key={hour.hour}>
                  <td>{hourText(hour.hour)}</td>
                  <td className="num">{count(hour.billCount)}</td>
                  <td className="num">{decimalText(hour.billCount / days)}</td>
                  <td className="num">{formatMoney(hour.salesTotal)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}

function BusyWeekdays({
  weekdays,
  busiest,
  daily,
}: {
  weekdays: BusyDay[];
  busiest: BusyDay;
  daily: (day: BusyDay) => number;
}) {
  const name = (day: BusyDay) => WEEKDAY_NAMES[day.weekday - 1] ?? '';
  const averageSales = (day: BusyDay) =>
    day.days > 0
      ? formatMoney(fromCents(Math.round(toCents(day.salesTotal) / day.days)))
      : formatMoney('0');
  const average = decimalText(daily(busiest));
  return (
    <div className="busy">
      <h3 className="busy__title">Days of the week</h3>
      <p className="busy__headline">
        {busiest.days === 1 ? (
          <>
            Busiest on <strong>{name(busiest)}</strong>, with{' '}
            {plural(busiest.billCount, 'bill')}.
          </>
        ) : (
          <>
            Busiest on <strong>{name(busiest)}s</strong>, with an average of{' '}
            {average} {average === '1' ? 'bill' : 'bills'}.
          </>
        )}
      </p>
      <ColumnChart
        title="Bills on an average day of each day of the week"
        series={[{ name: 'Bills a day', slot: 1 }]}
        columns={weekdays.map((day) => ({
          tick: name(day).slice(0, 3),
          label: name(day),
          values: [daily(day)],
          notes: [
            `${plural(day.billCount, 'bill')} on ${plural(day.days, name(day))}`,
            `${averageSales(day)} sales a day`,
          ],
        }))}
        kind="number"
        highlight={weekdays.indexOf(busiest)}
      />
      <details className="chart-table">
        <summary>Show the days as a table</summary>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Day</th>
                <th className="num">Bills a day</th>
                <th className="num">Sales a day</th>
                <th className="num">Days</th>
              </tr>
            </thead>
            <tbody>
              {weekdays.map((day) => (
                <tr key={day.weekday}>
                  <td>{name(day)}</td>
                  <td className="num">{decimalText(daily(day))}</td>
                  <td className="num">{averageSales(day)}</td>
                  <td className="num">{count(day.days)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
