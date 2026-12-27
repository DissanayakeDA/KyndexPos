import {
  IconAlertTriangle,
  IconCalendarX,
  IconHourglassLow,
  IconPackageOff,
  type Icon,
} from '@tabler/icons-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import {
  daysOfStockLeft,
  EXPIRY_SOON_DAYS,
  SALES_RATE_DAYS,
  STOCK_ALERT_KINDS,
  STOCK_ALERT_LABELS,
  type StockAlertBatch,
  type StockAlertKind,
  type StockAlertProduct,
  type StockAlerts,
  stockAlertsQuerySchema,
} from '@kyndex-pos/shared-contracts';
import { BatchName, ExpiryDate } from '../../../../components/stock';
import {
  AccessDenied,
  Alert,
  formatDateTime,
  formatMoney,
  formatQuantity,
  PageHeader,
  withQuery,
} from '../../../../components/ui';
import { apiFetch } from '../../../../lib/api/client';
import { can, getCurrentUser } from '../../../../lib/auth/session';
import {
  AnalysisTabs,
  readQuery,
  type SearchParams,
  shopsFor,
} from '../shared';

export const metadata: Metadata = { title: 'Stock alerts' };

const KIND_ICONS: Record<StockAlertKind, Icon> = {
  out: IconPackageOff,
  low: IconAlertTriangle,
  expired: IconCalendarX,
  expiring: IconHourglassLow,
};

/** Red for stock that cannot be sold, yellow for stock to act on soon. */
const KIND_TONES: Record<StockAlertKind, 'down' | 'warn'> = {
  out: 'down',
  low: 'warn',
  expired: 'down',
  expiring: 'warn',
};

export default async function StockAlertsPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const user = await getCurrentUser();
  if (!can(user, 'reports:read')) return <AccessDenied />;

  const query = await readQuery(searchParams);
  const parsed = stockAlertsQuerySchema.safeParse({ shopId: query['shopId'] });
  const shopId = parsed.success ? parsed.data.shopId : undefined;
  const [alerts, shops] = await Promise.all([
    apiFetch<StockAlerts>('/api/v1/analysis/stock-alerts', {
      query: { shopId },
    }),
    shopsFor(user),
  ]);
  const asked = STOCK_ALERT_KINDS.find((kind) => kind === query['list']);
  const list: StockAlertKind =
    asked ?? STOCK_ALERT_KINDS.find((kind) => alerts.counts[kind] > 0) ?? 'out';
  const showShop = Boolean(shops) && !shopId;
  const total = STOCK_ALERT_KINDS.reduce(
    (sum, kind) => sum + alerts.counts[kind],
    0,
  );

  return (
    <>
      <PageHeader
        title="Analysis"
        description="Stock to act on: products that ran out or are running low, and batches that expired or expire soon."
      />
      <div className="stack analysis">
        <AnalysisTabs current="stock" shopId={shopId} />
        {shops ? (
          <div className="card">
            <form className="filters filters--flat" method="get">
              <select
                className="select"
                name="shopId"
                defaultValue={shopId ?? ''}
                aria-label="Shop"
              >
                <option value="">All shops</option>
                {shops.map((shop) => (
                  <option key={shop.id} value={shop.id}>
                    {shop.name}
                  </option>
                ))}
              </select>
              <button type="submit" className="button button--secondary">
                Show
              </button>
            </form>
          </div>
        ) : null}

        <nav className="alert-tiles" aria-label="Stock alerts">
          {STOCK_ALERT_KINDS.map((kind) => {
            const KindIcon = KIND_ICONS[kind];
            const count = alerts.counts[kind];
            const value =
              kind === 'expired'
                ? alerts.expiredValue
                : kind === 'expiring'
                  ? alerts.expiringValue
                  : null;
            return (
              <Link
                key={kind}
                href={withQuery('/analysis/stock', { shopId, list: kind })}
                className={`card alert-tile${kind === list ? ' alert-tile--on' : ''}${count > 0 ? ` alert-tile--${KIND_TONES[kind]}` : ''}`}
                aria-current={kind === list ? 'true' : undefined}
              >
                <span className="alert-tile__icon" aria-hidden="true">
                  <KindIcon size={20} stroke={1.75} />
                </span>
                <span className="alert-tile__text">
                  <span className="alert-tile__label">
                    {STOCK_ALERT_LABELS[kind]}
                  </span>
                  <span className="alert-tile__value">
                    {count.toLocaleString('en-GB')}
                    <span className="alert-tile__unit">
                      {kind === 'out' || kind === 'low'
                        ? count === 1
                          ? ' product'
                          : ' products'
                        : count === 1
                          ? ' batch'
                          : ' batches'}
                    </span>
                  </span>
                  <span className="alert-tile__sub muted">
                    {tileNote(kind, count, value)}
                  </span>
                </span>
              </Link>
            );
          })}
        </nav>

        {total === 0 && alerts.withReorderLevel > 0 ? (
          <div className="card">
            <div className="empty">
              Nothing to act on: no product is out of stock or low, and no stock
              on hand has expired or expires within {EXPIRY_SOON_DAYS} days.
            </div>
          </div>
        ) : (
          <section className="card" aria-labelledby="alert-list-title">
            <div className="card__header">
              <h2 id="alert-list-title" className="card__title">
                {STOCK_ALERT_LABELS[list]}
              </h2>
              <span className="muted analysis-note">{LIST_NOTES[list]}</span>
            </div>
            {list === 'low' && alerts.withReorderLevel === 0 ? (
              <div className="card__body analysis-hint">
                <Alert tone="info">
                  No product has a reorder level yet, so none can show as low.
                  Set one on a product’s page, under Edit, or fill the Reorder
                  level column of the Excel sheet when you import products.
                </Alert>
              </div>
            ) : null}
            {list === 'out' || list === 'low' ? (
              <ProductAlerts
                items={alerts[list]}
                low={list === 'low'}
                showShop={showShop}
              />
            ) : (
              <BatchAlerts
                items={alerts[list]}
                today={alerts.today}
                showShop={showShop}
              />
            )}
            {alerts.counts[list] > alerts[list].length ? (
              <p className="muted analysis-footnote">
                Showing the first {alerts[list].length.toLocaleString('en-GB')}{' '}
                of {alerts.counts[list].toLocaleString('en-GB')}.
              </p>
            ) : null}
          </section>
        )}
        {alerts.withReorderLevel === 0 && list !== 'low' ? (
          <p className="muted analysis-footnote">
            Products show as low stock once they have a reorder level. No
            product has one yet: set it on a product’s page, under Edit.
          </p>
        ) : null}
      </div>
    </>
  );
}

/** The line under a tile's count. */
function tileNote(
  kind: StockAlertKind,
  count: number,
  value: string | null,
): string {
  switch (kind) {
    case 'out':
      return count > 0 ? 'none left to sell' : 'every product has stock';
    case 'low':
      return 'at or below their reorder level';
    case 'expired':
      return count > 0
        ? `${formatMoney(value)} at cost, still on hand`
        : 'nothing on hand has expired';
    case 'expiring':
      return count > 0
        ? `within ${EXPIRY_SOON_DAYS} days, ${formatMoney(value)} at cost`
        : `nothing expires within ${EXPIRY_SOON_DAYS} days`;
  }
}

const LIST_NOTES: Record<StockAlertKind, string> = {
  out: 'Those that sold most lately first',
  low: 'Lowest against the reorder level first',
  expired: 'Longest expired first',
  expiring: 'Soonest to expire first',
};

function ProductAlerts({
  items,
  low,
  showShop,
}: {
  items: StockAlertProduct[];
  low: boolean;
  showShop: boolean;
}) {
  if (items.length === 0)
    return (
      <div className="empty">
        {low ? 'No product is low on stock.' : 'No product is out of stock.'}
      </div>
    );
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>Product</th>
            {showShop ? <th>Shop</th> : null}
            <th className="num">In stock</th>
            <th className="num">Reorder level</th>
            <th className="num">Sold in {SALES_RATE_DAYS} days</th>
            {low ? <th className="num">Lasts about</th> : null}
            <th>Last sold</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => {
            const days = low
              ? daysOfStockLeft(item.stockQuantity, item.soldRecently)
              : null;
            return (
              <tr key={item.id}>
                <td>
                  <Link
                    href={`/products/${item.id}`}
                    className="table__primary"
                  >
                    {item.name}
                  </Link>
                  <div className="muted table__sub">
                    {item.category ?? 'No category'}
                  </div>
                </td>
                {showShop ? <td>{item.shop.name}</td> : null}
                <td className="num">
                  {Number(item.stockQuantity) <= 0 ? (
                    <span className="badge badge--down">
                      {Number(item.stockQuantity) < 0
                        ? `${formatQuantity(item.stockQuantity)} ${item.unit}`
                        : 'None'}
                    </span>
                  ) : (
                    <span className="badge badge--warn">
                      {formatQuantity(item.stockQuantity)} {item.unit}
                    </span>
                  )}
                </td>
                <td className="num">
                  {item.reorderLevel === null ? (
                    <span className="muted">—</span>
                  ) : (
                    <>
                      {formatQuantity(item.reorderLevel)}{' '}
                      <span className="muted">{item.unit}</span>
                    </>
                  )}
                </td>
                <td className="num">
                  {Number(item.soldRecently) > 0 ? (
                    <>
                      {formatQuantity(item.soldRecently)}{' '}
                      <span className="muted">{item.unit}</span>
                    </>
                  ) : (
                    <span className="muted">None</span>
                  )}
                </td>
                {low ? (
                  <td className="num">
                    {days === null ? (
                      <span className="muted">—</span>
                    ) : days === 0 ? (
                      'Under a day'
                    ) : (
                      `${days.toLocaleString('en-GB')} ${days === 1 ? 'day' : 'days'}`
                    )}
                  </td>
                ) : null}
                <td>
                  {item.lastSoldAt ? (
                    formatDateTime(item.lastSoldAt)
                  ) : (
                    <span className="muted">Never</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function BatchAlerts({
  items,
  today,
  showShop,
}: {
  items: StockAlertBatch[];
  today: string;
  showShop: boolean;
}) {
  if (items.length === 0) return <div className="empty">No batches here.</div>;
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>Product</th>
            {showShop ? <th>Shop</th> : null}
            <th>Batch</th>
            <th>Expires</th>
            <th className="num">On hand</th>
            <th className="num">At cost</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.batch.id}>
              <td>
                <Link
                  href={`/products/${item.product.id}`}
                  className="table__primary"
                >
                  {item.product.name}
                </Link>
              </td>
              {showShop ? <td>{item.product.shop.name}</td> : null}
              <td>
                <Link
                  href={`/products/${item.product.id}/batches/${item.batch.id}`}
                >
                  <BatchName
                    number={item.batch.number}
                    code={item.batch.code}
                  />
                </Link>
              </td>
              <td>
                <ExpiryDate date={item.expiryDate} today={today} />
              </td>
              <td className="num">
                {formatQuantity(item.quantityOnHand)}{' '}
                <span className="muted">{item.product.unit}</span>
              </td>
              <td className="num">{formatMoney(item.costValue)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
