import {
  IconMinus,
  IconTrendingDown,
  IconTrendingUp,
} from '@tabler/icons-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import {
  analysisQuerySchema,
  type CurrentUser,
  defaultPeriod,
  type Paginated,
  type Period,
  percentChange,
  resolvePeriod,
  type ShopSummary,
  stockAlertsQuerySchema,
} from '@kyndex-pos/shared-contracts';
import { withQuery } from '../../../components/ui';
import { decimalText } from '../../../lib/analysis';
import { apiFetch } from '../../../lib/api/client';

export type SearchParams = Promise<
  Record<string, string | string[] | undefined>
>;

/** The page's query, one value per name. */
export async function readQuery(
  searchParams: SearchParams,
): Promise<Record<string, string | undefined>> {
  return Object.fromEntries(
    Object.entries(await searchParams).map(([key, value]) => [
      key,
      Array.isArray(value) ? value[0] : value || undefined,
    ]),
  );
}

export interface AnalysisChoice {
  period: Period;
  shopId?: string;
  /** Why the dates asked for could not be shown. */
  problem?: string;
}

/** The dates and shop asked for, or the last 7 days when they will not do. */
export function readChoice(
  query: Record<string, string | undefined>,
  today: string,
): AnalysisChoice {
  // A shop that is not one shows every shop; it is not worth a message.
  const shop = stockAlertsQuerySchema.safeParse({ shopId: query['shopId'] });
  const shopId = shop.success ? shop.data.shopId : undefined;
  const dates = analysisQuerySchema.safeParse({
    from: query['from'],
    to: query['to'],
  });
  if (dates.success)
    return { period: resolvePeriod(dates.data, today), shopId };
  return {
    period: defaultPeriod(today),
    shopId,
    problem: dates.error.issues[0]?.message ?? 'Those dates could not be shown',
  };
}

/** Super admins see one shop or all of them: the shops to choose from. */
export async function shopsFor(
  user: CurrentUser,
): Promise<{ id: string; name: string }[] | null> {
  if (user.shop) return null;
  const page = await apiFetch<Paginated<ShopSummary>>('/api/v1/shops', {
    query: { pageSize: 100 },
  });
  return page.items.map((shop) => ({ id: shop.id, name: shop.name }));
}

const TABS = [
  { key: 'sales', path: '/analysis', label: 'Sales and profit', dated: true },
  {
    key: 'products',
    path: '/analysis/products',
    label: 'Best sellers',
    dated: true,
  },
  {
    key: 'stock',
    path: '/analysis/stock',
    label: 'Stock alerts',
    dated: false,
  },
] as const;

/** The analysis pages. The dates carry over to the pages that use them. */
export function AnalysisTabs({
  current,
  period,
  shopId,
}: {
  current: (typeof TABS)[number]['key'];
  period?: Period;
  shopId?: string;
}) {
  return (
    <nav className="tabs" aria-label="Analysis">
      {TABS.map((tab) => (
        <Link
          key={tab.key}
          href={withQuery(tab.path, {
            from: tab.dated ? period?.from : undefined,
            to: tab.dated ? period?.to : undefined,
            shopId,
          })}
          className={`tabs__tab${tab.key === current ? ' tabs__tab--on' : ''}`}
          aria-current={tab.key === current ? 'page' : undefined}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}

/**
 * How a figure moved since the period before: "Up 12.5% from Rs 8,000.00".
 * The arrow and the words carry it, the colour only helps. With `points`, the
 * change is the difference itself, for figures that are already percentages.
 */
export function Change({
  now,
  before,
  format,
  points = false,
}: {
  now: number;
  before: number;
  format: (value: number) => string;
  points?: boolean;
}) {
  const percent = points ? now - before : percentChange(now, before);
  const same = now === before || (percent !== null && Math.abs(percent) < 0.05);
  if (same)
    return (
      <span className="delta">
        <IconMinus size={14} stroke={2} aria-hidden="true" />
        {now === before ? 'Same as' : 'About the same as'} {format(before)}
      </span>
    );
  const up = now > before;
  const Arrow = up ? IconTrendingUp : IconTrendingDown;
  const amount = percent === null ? null : decimalText(Math.abs(percent));
  const unit = !points ? '%' : amount === '1' ? ' point' : ' points';
  const size = amount === null ? '' : ` ${amount}${unit}`;
  return (
    <span className={`delta delta--${up ? 'up' : 'down'}`}>
      <Arrow size={14} stroke={2} aria-hidden="true" />
      {up ? 'Up' : 'Down'}
      {size} from {format(before)}
    </span>
  );
}

/** A figure in a white card: label, value and a line under it. */
export function FigureTile({
  label,
  value,
  sub,
  hero = false,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  /** The figure the page leads with. */
  hero?: boolean;
}) {
  return (
    <div className={`card metric figure${hero ? ' figure--hero' : ''}`}>
      <div className="metric__label">{label}</div>
      <div className="metric__value">{value}</div>
      {sub ? <div className="figure__sub">{sub}</div> : null}
    </div>
  );
}
