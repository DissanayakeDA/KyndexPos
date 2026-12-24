import type { Metadata } from 'next';
import Link from 'next/link';
import {
  type Customer,
  formatBillNumber,
  fromCents,
  listSalesQuerySchema,
  type Paginated,
  PAYMENT_METHOD_LABELS,
  PAYMENT_METHODS,
  PRICE_TIER_LABELS,
  type SaleSummary,
  type SalesSummary,
  toCents,
  type UserSummary,
} from '@kyndex-pos/shared-contracts';
import { formatBillTime } from '../../../components/receipt';
import { PaymentBadge, SaleStatusBadge } from '../../../components/sales';
import {
  AccessDenied,
  formatMoney,
  PageHeader,
  Pagination,
  withQuery,
} from '../../../components/ui';
import { apiFetch } from '../../../lib/api/client';
import { can, getCurrentUser } from '../../../lib/auth/session';
import { formatDate, todayIso } from '../../../lib/stock';

export const metadata: Metadata = { title: 'Sales' };

export default async function SalesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await getCurrentUser();
  if (!can(user, 'sales:read-own')) return <AccessDenied />;
  const seesAll = can(user, 'sales:read-all');

  const raw = Object.fromEntries(
    Object.entries(await searchParams).map(([key, value]) => [
      key,
      Array.isArray(value) ? value[0] : value || undefined,
    ]),
  );
  const parsed = listSalesQuerySchema.safeParse(raw);
  const query = parsed.success ? parsed.data : listSalesQuerySchema.parse({});
  // Today's bills, unless a range, a bill number or a customer is asked for.
  const today = todayIso();
  const allTime = Boolean(query.number || query.customerId);
  const from = allTime ? query.from : (query.from ?? query.to ?? today);
  const to = allTime ? query.to : (query.to ?? today);
  const filters = { ...query, from, to };

  const [result, summary, cashiers, customer] = await Promise.all([
    apiFetch<Paginated<SaleSummary>>('/api/v1/sales', {
      query: { ...filters },
    }),
    apiFetch<SalesSummary>('/api/v1/sales/summary', {
      query: {
        from: from ?? '2000-01-01',
        to: to ?? today,
        shopId: query.shopId,
        cashierId: query.cashierId,
        customerId: query.customerId,
      },
    }),
    seesAll && can(user, 'users:read')
      ? apiFetch<Paginated<UserSummary>>('/api/v1/users', {
          query: { pageSize: 100 },
        }).then((page) =>
          page.items.filter((member) => member.role !== 'super_admin'),
        )
      : Promise.resolve([]),
    query.customerId
      ? apiFetch<Customer>(
          `/api/v1/customers/${encodeURIComponent(query.customerId)}`,
        ).catch(() => null)
      : Promise.resolve(null),
  ]);
  const showProfit = summary.profit !== null;
  const range =
    !from && !to
      ? 'All time'
      : summary.from === summary.to
        ? summary.from === today
          ? 'Today'
          : formatDate(summary.from)
        : `${formatDate(summary.from)} – ${formatDate(summary.to)}`;

  return (
    <>
      <PageHeader
        title="Sales"
        description={
          customer
            ? `Bills of ${customer.name}.`
            : seesAll
              ? 'Every bill of the shop. Click a bill to see it or print it again.'
              : 'Your bills. Click a bill to see it or print it again.'
        }
        actions={
          can(user, 'sales:create') && user.shop ? (
            <Link href="/pos" className="button">
              New bill
            </Link>
          ) : null
        }
      />
      <div className="stack">
        <div className="tile-grid tile-grid--compact sales-summary">
          <SummaryTile
            label={`Sales · ${range}`}
            value={formatMoney(summary.salesTotal)}
            sub={`${summary.billCount} ${summary.billCount === 1 ? 'bill' : 'bills'}${summary.voidCount > 0 ? ', voided bills left out' : ''}`}
          />
          <SummaryTile
            label="Refunds"
            value={formatMoney(summary.refundTotal)}
            sub={
              summary.refundCount === 0 && summary.voidCount === 0
                ? 'nothing given back'
                : [
                    summary.refundCount > 0
                      ? `${summary.refundCount} ${summary.refundCount === 1 ? 'refund' : 'refunds'}`
                      : null,
                    summary.voidCount > 0
                      ? `${summary.voidCount} ${summary.voidCount === 1 ? 'bill' : 'bills'} voided`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')
            }
          />
          {showProfit ? (
            <SummaryTile
              label="Profit"
              value={formatMoney(summary.profit)}
              sub={`after refunds, ${formatMoney(summary.discountTotal)} discounts and ${formatMoney(summary.roundOffTotal)} waived`}
            />
          ) : (
            <SummaryTile
              label="Discounts and waived"
              value={formatMoney(
                fromCents(
                  toCents(summary.discountTotal) +
                    toCents(summary.roundOffTotal),
                ),
              )}
              sub={`${formatMoney(summary.roundOffTotal)} waived by round off`}
            />
          )}
          <SummaryTile
            label="Cash and card"
            value={formatMoney(
              fromCents(
                toCents(summary.cashTotal) + toCents(summary.cardTotal),
              ),
            )}
            sub={`${formatMoney(summary.cashTotal)} cash · ${formatMoney(summary.cardTotal)} card${summary.refundCount > 0 ? ', less refunds' : ''}`}
          />
          <SummaryTile
            label="On credit"
            value={formatMoney(summary.creditTotal)}
            sub={
              summary.refundCount > 0
                ? 'left owing by customers, less refunds'
                : 'left owing by customers'
            }
          />
        </div>

        <div className="card">
          <form className="filters" method="get">
            {query.customerId ? (
              <input type="hidden" name="customerId" value={query.customerId} />
            ) : null}
            <label className="filters__date">
              <span className="muted">From</span>
              <input
                className="input"
                type="date"
                name="from"
                defaultValue={from ?? ''}
                max={today}
              />
            </label>
            <label className="filters__date">
              <span className="muted">To</span>
              <input
                className="input"
                type="date"
                name="to"
                defaultValue={to ?? ''}
                max={today}
              />
            </label>
            <select
              className="select"
              name="paymentMethod"
              defaultValue={query.paymentMethod ?? ''}
              aria-label="Payment"
            >
              <option value="">All payments</option>
              {PAYMENT_METHODS.map((method) => (
                <option key={method} value={method}>
                  {PAYMENT_METHOD_LABELS[method]}
                </option>
              ))}
            </select>
            <select
              className="select"
              name="priceTier"
              defaultValue={query.priceTier ?? ''}
              aria-label="Prices"
            >
              <option value="">Retail and wholesale</option>
              <option value="retail">Retail</option>
              <option value="wholesale">Wholesale</option>
            </select>
            <select
              className="select"
              name="status"
              defaultValue={query.status ?? ''}
              aria-label="Status"
            >
              <option value="">All bills</option>
              <option value="refunded">With refunds</option>
              <option value="voided">Voided</option>
            </select>
            {cashiers.length > 0 ? (
              <select
                className="select"
                name="cashierId"
                defaultValue={query.cashierId ?? ''}
                aria-label="Cashier"
              >
                <option value="">Everyone</option>
                {cashiers.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.fullName}
                  </option>
                ))}
              </select>
            ) : null}
            <input
              className="input"
              type="search"
              name="number"
              inputMode="numeric"
              placeholder="Bill number"
              defaultValue={query.number ?? ''}
              aria-label="Bill number"
              style={{ minWidth: 130, width: 130 }}
            />
            <button type="submit" className="button button--secondary">
              Show
            </button>
            <Link
              href="/sales"
              className="muted"
              style={{ fontSize: 13, alignSelf: 'center' }}
            >
              Today
            </Link>
          </form>

          {result.items.length === 0 ? (
            <div className="empty">
              No bills
              {range === 'Today' && !query.number ? ' yet today' : ' found'}.
            </div>
          ) : (
            <div className="table-wrap">
              <table className="table table--clickable">
                <thead>
                  <tr>
                    <th>Bill</th>
                    <th>Time</th>
                    <th>Customer</th>
                    {seesAll ? <th>Cashier</th> : null}
                    <th className="num">Items</th>
                    <th>Payment</th>
                    <th className="num">Total</th>
                    <th className="num">Owing</th>
                    {showProfit ? <th className="num">Profit</th> : null}
                  </tr>
                </thead>
                <tbody>
                  {result.items.map((sale) => {
                    const href = `/sales/${sale.id}`;
                    return (
                      <tr key={sale.id}>
                        <td>
                          <Link href={href} className="table__primary row-link">
                            {formatBillNumber(sale.number)}
                          </Link>
                          {sale.priceTier === 'wholesale' ||
                          sale.voidedAt ||
                          toCents(sale.refundedTotal) > 0 ? (
                            <div className="table__sub row" style={{ gap: 4 }}>
                              {sale.priceTier === 'wholesale' ? (
                                <span className="badge badge--accent">
                                  {PRICE_TIER_LABELS.wholesale}
                                </span>
                              ) : null}
                              <SaleStatusBadge sale={sale} />
                            </div>
                          ) : null}
                        </td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          {formatBillTime(sale.createdAt)}
                        </td>
                        <td>
                          {sale.customer ? (
                            sale.customer.name
                          ) : (
                            <span className="muted">Walk-in</span>
                          )}
                        </td>
                        {seesAll ? (
                          <td>
                            {sale.cashier?.fullName ?? (
                              <span className="muted">—</span>
                            )}
                          </td>
                        ) : null}
                        <td className="num">{sale.itemCount}</td>
                        <td>
                          <PaymentBadge method={sale.paymentMethod} />
                          {sale.reprintCount > 0 ? (
                            <div className="muted table__sub">
                              Reprinted {sale.reprintCount}×
                            </div>
                          ) : null}
                        </td>
                        <td className="num table__primary">
                          <span className={sale.voidedAt ? 'sale-voided' : ''}>
                            {formatMoney(sale.total)}
                          </span>
                          {!sale.voidedAt && toCents(sale.refundedTotal) > 0 ? (
                            <div className="table__sub change--out">
                              −{formatMoney(sale.refundedTotal)} refunded
                            </div>
                          ) : null}
                        </td>
                        <td className="num">
                          {toCents(sale.creditAmount) > 0 ? (
                            <span className="change--out">
                              {formatMoney(sale.creditAmount)}
                            </span>
                          ) : (
                            <span className="muted">—</span>
                          )}
                        </td>
                        {showProfit ? (
                          <td className="num">
                            <span
                              className={sale.voidedAt ? 'sale-voided' : ''}
                            >
                              {formatMoney(sale.profit)}
                            </span>
                            {!sale.voidedAt &&
                            toCents(sale.refundedTotal) > 0 ? (
                              <div className="muted table__sub">
                                before refunds
                              </div>
                            ) : null}
                          </td>
                        ) : null}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <Pagination
            page={result.page}
            pageSize={result.pageSize}
            total={result.total}
            hrefFor={(page) =>
              withQuery('/sales', {
                from: query.from,
                to: query.to,
                paymentMethod: query.paymentMethod,
                priceTier: query.priceTier,
                cashierId: query.cashierId,
                customerId: query.customerId,
                number: query.number,
                status: query.status,
                page,
              })
            }
          />
        </div>
      </div>
    </>
  );
}

function SummaryTile({
  label,
  value,
  sub,
}: {
  label: string;
  value: string;
  sub: string;
}) {
  return (
    <div className="card metric">
      <div className="metric__label">{label}</div>
      <div className="metric__value">{value}</div>
      <div className="muted" style={{ fontSize: 12 }}>
        {sub}
      </div>
    </div>
  );
}
