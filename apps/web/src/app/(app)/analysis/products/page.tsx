import { IconTrophy } from '@tabler/icons-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import {
  BEST_SELLER_MEASURES,
  type BestSeller,
  type BestSellerMeasure,
  type BestSellers,
  marginPercent,
  type Period,
  toCents,
} from '@kyndex-pos/shared-contracts';
import { CardTitle } from '../../../../components/dashboard';
import { formatSigned } from '../../../../components/drawer';
import {
  AccessDenied,
  Alert,
  formatMoney,
  formatQuantity,
  PageHeader,
  withQuery,
} from '../../../../components/ui';
import { apiFetch } from '../../../../lib/api/client';
import { percentText, periodText, presetLabel } from '../../../../lib/analysis';
import { can, getCurrentUser } from '../../../../lib/auth/session';
import { todayIso } from '../../../../lib/stock';
import { PeriodPicker } from '../period-picker';
import {
  AnalysisTabs,
  readChoice,
  readQuery,
  type SearchParams,
  shopsFor,
} from '../shared';

export const metadata: Metadata = { title: 'Best sellers' };

const MEASURE_CHIPS: Record<BestSellerMeasure, string> = {
  sales: 'By sales',
  quantity: 'By quantity',
  profit: 'By profit',
};

/** The figure the list is ranked by, to size each meter. */
function measureOf(item: BestSeller, by: BestSellerMeasure): number {
  if (by === 'quantity') return Number(item.quantity);
  return toCents(by === 'sales' ? item.salesTotal : item.profit);
}

export default async function BestSellersPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const user = await getCurrentUser();
  if (!can(user, 'reports:read')) return <AccessDenied />;

  const today = todayIso();
  const query = await readQuery(searchParams);
  const choice = readChoice(query, today);
  const by: BestSellerMeasure =
    BEST_SELLER_MEASURES.find((measure) => measure === query['by']) ?? 'sales';
  const [result, shops] = await Promise.all([
    apiFetch<BestSellers>('/api/v1/analysis/best-sellers', {
      query: { ...choice.period, shopId: choice.shopId, by, limit: 20 },
    }),
    shopsFor(user),
  ]);
  const period: Period = { from: result.from, to: result.to };
  const preset = presetLabel(period, today);
  const shopName = shops?.find((shop) => shop.id === choice.shopId)?.name;
  const top = Math.max(0, ...result.items.map((item) => measureOf(item, by)));
  const showShop = Boolean(shops) && !choice.shopId;
  const measureKeep = by === 'sales' ? undefined : by;

  return (
    <>
      <PageHeader
        title="Analysis"
        description="The products that sell best: by what they took, how many went, or the profit they made."
      />
      <div className="stack analysis">
        <AnalysisTabs
          current="products"
          period={period}
          shopId={choice.shopId}
        />
        <div className="card">
          <PeriodPicker
            path="/analysis/products"
            period={period}
            today={today}
            shopId={choice.shopId}
            shops={shops}
            keep={{ by: measureKeep }}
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
            {result.productCount === 0
              ? 'No products sold.'
              : `${result.productCount.toLocaleString('en-GB')} ${result.productCount === 1 ? 'product' : 'products'} sold, for ${formatMoney(result.salesTotal)} and ${formatSigned(result.profit)} profit.`}
          </p>
        </div>

        <section className="card" aria-labelledby="best-title">
          <div className="card__header">
            <CardTitle icon={IconTrophy}>
              <span id="best-title">
                Top {result.items.length > 0 ? result.items.length : ''}{' '}
                products
              </span>
            </CardTitle>
            <nav className="period__presets" aria-label="Rank products">
              {BEST_SELLER_MEASURES.map((measure) => (
                <Link
                  key={measure}
                  href={withQuery('/analysis/products', {
                    from: period.from,
                    to: period.to,
                    shopId: choice.shopId,
                    by: measure === 'sales' ? undefined : measure,
                  })}
                  className={`chip${measure === by ? ' chip--on' : ''}`}
                  aria-current={measure === by ? 'true' : undefined}
                >
                  {MEASURE_CHIPS[measure]}
                </Link>
              ))}
            </nav>
          </div>
          {result.items.length === 0 ? (
            <div className="empty">No products sold in this period.</div>
          ) : (
            <div className="table-wrap">
              <table className="table best-sellers">
                <thead>
                  <tr>
                    <th className="num" style={{ width: 1 }}>
                      #
                    </th>
                    <th>Product</th>
                    {showShop ? <th>Shop</th> : null}
                    <th
                      className="num"
                      aria-sort={by === 'quantity' ? 'descending' : undefined}
                    >
                      Sold
                    </th>
                    <th
                      className="num"
                      aria-sort={by === 'sales' ? 'descending' : undefined}
                    >
                      Sales
                    </th>
                    <th
                      className="num"
                      aria-sort={by === 'profit' ? 'descending' : undefined}
                    >
                      Profit
                    </th>
                    <th className="num">Margin</th>
                    <th className="num">In stock</th>
                  </tr>
                </thead>
                <tbody>
                  {result.items.map((item) => {
                    const meter =
                      top > 0
                        ? Math.max(0, (measureOf(item, by) / top) * 100)
                        : 0;
                    const cell = (measure: BestSellerMeasure, text: string) =>
                      measure === by ? (
                        <>
                          <span className="table__primary">{text}</span>
                          <span className="meter" aria-hidden="true">
                            <span
                              className="meter__bar"
                              style={{ width: `${meter}%` }}
                            />
                          </span>
                        </>
                      ) : (
                        text
                      );
                    const margin = marginPercent({
                      salesTotal: item.salesTotal,
                      refundTotal: '0',
                      profit: item.profit,
                    });
                    const out = Number(item.stockQuantity) <= 0;
                    return (
                      <tr key={item.product.id}>
                        <td className="num muted">{item.rank}</td>
                        <td>
                          <Link
                            href={`/products/${item.product.id}`}
                            className="table__primary"
                          >
                            {item.product.name}
                          </Link>
                          <div className="muted table__sub">
                            {item.product.category ?? 'No category'}
                          </div>
                        </td>
                        {showShop ? <td>{item.product.shop.name}</td> : null}
                        <td className="num">
                          {cell(
                            'quantity',
                            `${formatQuantity(item.quantity)} ${item.product.unit}`,
                          )}
                        </td>
                        <td className="num">
                          {cell('sales', formatMoney(item.salesTotal))}
                        </td>
                        <td className="num">
                          {cell('profit', formatSigned(item.profit))}
                        </td>
                        <td className="num">{percentText(margin)}</td>
                        <td className="num">
                          {out ? (
                            <span className="badge badge--down">
                              Out of stock
                            </span>
                          ) : (
                            <>
                              {formatQuantity(item.stockQuantity)}{' '}
                              <span className="muted">{item.product.unit}</span>
                            </>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {result.items.length > 0 ? (
            <p className="muted analysis-footnote">
              Sold, sales and profit are after refunds given in the period.
              Sales are the item totals after item discounts, before amounts
              waived off whole bills by round off, so they can come to a little
              more than the sales on the Sales and profit tab. Voided bills are
              left out.
            </p>
          ) : null}
        </section>
      </div>
    </>
  );
}
