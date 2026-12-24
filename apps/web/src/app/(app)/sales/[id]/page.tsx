import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  formatBillNumber,
  PRICE_TIER_LABELS,
  type SaleDetail,
  toCents,
} from '@kyndex-pos/shared-contracts';
import {
  formatBillTime,
  Receipt,
  savedAgainstMrp,
} from '../../../../components/receipt';
import { PaymentBadge } from '../../../../components/sales';
import {
  AccessDenied,
  formatMoney,
  formatQuantity,
  PageHeader,
} from '../../../../components/ui';
import { apiFetch, ApiRequestError } from '../../../../lib/api/client';
import { can, getCurrentUser } from '../../../../lib/auth/session';
import { ReprintButton } from './reprint-button';

export const metadata: Metadata = { title: 'Bill' };

export default async function SalePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await getCurrentUser();
  if (!can(user, 'sales:read-own')) return <AccessDenied />;
  const { id } = await params;
  let sale: SaleDetail;
  try {
    sale = await apiFetch<SaleDetail>(
      `/api/v1/sales/${encodeURIComponent(id)}`,
    );
  } catch (error) {
    if (
      error instanceof ApiRequestError &&
      (error.status === 404 || error.status === 400)
    )
      notFound();
    throw error;
  }
  const showProfit = sale.profit !== null;
  const saved = savedAgainstMrp(sale);

  return (
    <>
      <PageHeader
        title={`Bill ${formatBillNumber(sale.number)}`}
        description={`${formatBillTime(sale.createdAt)}${sale.cashier ? ` · ${sale.cashier.fullName}` : ''}`}
        actions={
          <>
            <Link href="/sales" className="button button--secondary">
              Back to sales
            </Link>
            <ReprintButton saleId={sale.id} />
          </>
        }
      />
      <div className="sale-layout">
        <div className="stack">
          <div className="card">
            <div className="card__header">
              <h2>Items</h2>
              <span className="row" style={{ gap: 8 }}>
                {sale.priceTier === 'wholesale' ? (
                  <span className="badge badge--accent">
                    {PRICE_TIER_LABELS.wholesale} prices
                  </span>
                ) : null}
                <PaymentBadge method={sale.paymentMethod} />
              </span>
            </div>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Item</th>
                    <th className="num">Qty</th>
                    <th className="num">Price</th>
                    <th className="num">Discount</th>
                    <th className="num">Amount</th>
                    {showProfit ? <th className="num">Cost</th> : null}
                  </tr>
                </thead>
                <tbody>
                  {sale.lines.map((line) => (
                    <tr key={line.id}>
                      <td className="muted">{line.lineNo}</td>
                      <td>
                        <Link
                          href={`/products/${line.productId}`}
                          className="table__primary"
                        >
                          {line.productName}
                        </Link>
                        <div className="muted table__sub">
                          {line.batches
                            .map((batch) =>
                              line.batches.length > 1
                                ? `Batch ${batch.number} × ${formatQuantity(batch.quantity)}`
                                : `Batch ${batch.number}`,
                            )
                            .join(' · ')}
                        </div>
                      </td>
                      <td className="num">
                        {formatQuantity(line.quantity)} {line.unit}
                      </td>
                      <td className="num">{formatMoney(line.unitPrice)}</td>
                      <td className="num">
                        {toCents(line.discount) > 0 ? (
                          <span className="change--out">
                            −{formatMoney(line.discount)}
                          </span>
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
                      <td className="num table__primary">
                        {formatMoney(line.total)}
                      </td>
                      {showProfit ? (
                        <td className="num muted">
                          {formatMoney(line.costTotal)}
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card">
            <div className="card__header">
              <h2>Payment</h2>
            </div>
            <div className="card__body">
              <dl className="details">
                <dt>Items</dt>
                <dd>{formatMoney(sale.subtotal)}</dd>
                {toCents(sale.discountTotal) > 0 ? (
                  <>
                    <dt>Item discounts</dt>
                    <dd className="change--out">
                      −{formatMoney(sale.discountTotal)}
                    </dd>
                  </>
                ) : null}
                {toCents(sale.roundOff) > 0 ? (
                  <>
                    <dt>Waived (round off)</dt>
                    <dd className="change--out">
                      −{formatMoney(sale.roundOff)}
                    </dd>
                  </>
                ) : null}
                <dt>Total</dt>
                <dd className="table__primary">{formatMoney(sale.total)}</dd>
                {toCents(sale.paidCash) > 0 ? (
                  <>
                    <dt>Cash</dt>
                    <dd>
                      {formatMoney(sale.paidCash)}
                      {toCents(sale.changeDue) > 0
                        ? ` (received ${formatMoney(sale.cashTendered)}, change ${formatMoney(sale.changeDue)})`
                        : ''}
                    </dd>
                  </>
                ) : null}
                {toCents(sale.paidCard) > 0 ? (
                  <>
                    <dt>Card</dt>
                    <dd>
                      {formatMoney(sale.paidCard)}
                      {sale.cardReference ? ` · ${sale.cardReference}` : ''}
                    </dd>
                  </>
                ) : null}
                {toCents(sale.creditAmount) > 0 ? (
                  <>
                    <dt>On credit</dt>
                    <dd className="change--out">
                      {formatMoney(sale.creditAmount)}
                      {sale.customerBalanceAfter !== null
                        ? ` · owed ${formatMoney(sale.customerBalanceAfter)} after this bill`
                        : ''}
                    </dd>
                  </>
                ) : null}
                <dt>Customer</dt>
                <dd>
                  {sale.customer ? (
                    can(user, 'customers:read') ? (
                      <Link href={`/customers/${sale.customer.id}`}>
                        {sale.customer.name}
                      </Link>
                    ) : (
                      sale.customer.name
                    )
                  ) : (
                    <span className="muted">Walk-in</span>
                  )}
                </dd>
                {showProfit ? (
                  <>
                    <dt>Cost of stock</dt>
                    <dd>{formatMoney(sale.costTotal)}</dd>
                    <dt>Profit</dt>
                    <dd
                      className={
                        toCents(sale.profit ?? '0') < 0
                          ? 'change--out'
                          : 'text-ok'
                      }
                    >
                      <strong>{formatMoney(sale.profit)}</strong>
                    </dd>
                  </>
                ) : null}
                {toCents(saved) > 0 ? (
                  <>
                    <dt>Customer saved</dt>
                    <dd>{formatMoney(saved)} against the MRP</dd>
                  </>
                ) : null}
                <dt>Printed</dt>
                <dd>
                  {sale.reprintCount === 0
                    ? 'Once (the original)'
                    : `Original, then ${sale.reprintCount} ${sale.reprintCount === 1 ? 'duplicate' : 'duplicates'}`}
                </dd>
                {sale.note ? (
                  <>
                    <dt>Note</dt>
                    <dd>{sale.note}</dd>
                  </>
                ) : null}
              </dl>
            </div>
          </div>
        </div>

        <div className="card">
          <div className="card__header">
            <h2>Preview</h2>
            <span className="muted" style={{ fontSize: 13 }}>
              Reprints say DUPLICATE
            </span>
          </div>
          <div className="receipt-paper">
            <Receipt sale={sale} />
          </div>
        </div>
      </div>
    </>
  );
}
