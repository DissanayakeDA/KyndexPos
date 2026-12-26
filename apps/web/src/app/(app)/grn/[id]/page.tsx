import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  defaultReceiptSettings,
  formatGrnNumber,
  fromCents,
  type GoodsReceipt,
  receiptHeading,
  toCents,
} from '@kyndex-pos/shared-contracts';
import { BatchName, ExpiryDate } from '../../../../components/stock';
import {
  AccessDenied,
  Alert,
  formatDateTime,
  formatMoney,
  formatQuantity,
  PageHeader,
} from '../../../../components/ui';
import { apiFetch, ApiRequestError } from '../../../../lib/api/client';
import { can, getCurrentUser } from '../../../../lib/auth/session';
import { describePayment } from '../../../../lib/payment-text';
import { loadReceiptSettings } from '../../../../lib/receipt-settings';
import { formatDate } from '../../../../lib/stock';
import { PrintGrnButton } from '../print-grn-button';

export const metadata: Metadata = { title: 'GRN' };

async function loadGrn(id: string): Promise<GoodsReceipt> {
  try {
    return await apiFetch<GoodsReceipt>(
      `/api/v1/goods-receipts/${encodeURIComponent(id)}`,
    );
  } catch (error) {
    if (
      error instanceof ApiRequestError &&
      (error.status === 404 || error.status === 400)
    )
      notFound();
    throw error;
  }
}

export default async function GrnPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const user = await getCurrentUser();
  if (!can(user, 'suppliers:read')) return <AccessDenied />;
  const { id } = await params;
  const search = await searchParams;
  const receipt = await loadGrn(id);
  const settings =
    (await loadReceiptSettings(receipt.shop.id)) ??
    defaultReceiptSettings(receipt.shop);
  const { name, addressLines, phone } = receiptHeading(settings);
  const canReceive = can(user, 'inventory:receive') && user.shop !== null;
  const paid = toCents(receipt.paid);
  const owedForGrn = fromCents(toCents(receipt.total) - paid);

  return (
    <>
      <PageHeader
        title={formatGrnNumber(receipt.number)}
        description={`Goods received from ${receipt.supplier.name} on ${formatDate(receipt.receivedOn)}`}
        actions={
          <>
            <Link href="/grn" className="button button--secondary">
              Back
            </Link>
            <Link
              href={`/suppliers/${receipt.supplier.id}`}
              className="button button--secondary"
            >
              Supplier
            </Link>
            {canReceive ? (
              <Link
                href={`/grn/new?supplierId=${receipt.supplier.id}`}
                className="button button--secondary"
              >
                New GRN
              </Link>
            ) : null}
            <PrintGrnButton
              receipt={receipt}
              heading={{ name, addressLines, phone }}
            />
          </>
        }
      />
      <div className="stack">
        {search['created'] ? (
          <Alert tone="success">
            {formatGrnNumber(receipt.number)} saved. {receipt.lines.length}{' '}
            {receipt.lines.length === 1 ? 'item was' : 'items were'} received
            into stock.{' '}
            {paid === 0
              ? `${formatMoney(receipt.total)} was added to what the shop owes ${receipt.supplier.name}.`
              : toCents(owedForGrn) === 0
                ? `${formatMoney(receipt.paid)} was paid in full: nothing was added to what the shop owes.`
                : `${formatMoney(receipt.paid)} was paid, and ${formatMoney(owedForGrn)} was added to what the shop owes ${receipt.supplier.name}.`}
          </Alert>
        ) : null}

        <div className="card">
          <div className="card__body">
            <dl className="details-grid">
              <div>
                <dt>Supplier</dt>
                <dd>
                  <Link href={`/suppliers/${receipt.supplier.id}`}>
                    {receipt.supplier.name}
                  </Link>
                  {receipt.supplier.phone ? (
                    <div className="muted">{receipt.supplier.phone}</div>
                  ) : null}
                </dd>
              </div>
              <div>
                <dt>Supplier’s invoice</dt>
                <dd>
                  {receipt.supplierInvoiceNo ?? (
                    <span className="muted">—</span>
                  )}
                </dd>
              </div>
              <div>
                <dt>Received</dt>
                <dd>{formatDate(receipt.receivedOn)}</dd>
              </div>
              <div>
                <dt>Entered by</dt>
                <dd>
                  {receipt.createdBy?.fullName ?? '—'}
                  <div className="muted">
                    {formatDateTime(receipt.createdAt)}
                  </div>
                </dd>
              </div>
              <div>
                <dt>Total</dt>
                <dd>
                  <strong>{formatMoney(receipt.total)}</strong>
                </dd>
              </div>
              <div>
                <dt>Paid with it</dt>
                <dd>{paid === 0 ? 'Nothing' : formatMoney(receipt.paid)}</dd>
              </div>
              <div>
                <dt>Added to what is owed</dt>
                <dd>{formatMoney(owedForGrn)}</dd>
              </div>
            </dl>
            {receipt.note ? (
              <p className="muted" style={{ marginTop: 12 }}>
                {receipt.note}
              </p>
            ) : null}
          </div>
        </div>

        <div className="card">
          <div className="card__header">
            <h2>Items received</h2>
            <span className="muted">
              Each item is a new batch, sold at its own prices.
            </span>
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Item</th>
                  <th className="num">Quantity</th>
                  <th className="num">Buying price</th>
                  <th className="num">Wholesale</th>
                  <th className="num">MRP</th>
                  <th className="num">Our price</th>
                  <th>Expiry</th>
                  <th className="num">Amount</th>
                </tr>
              </thead>
              <tbody>
                {receipt.lines.map((line) => (
                  <tr key={line.id}>
                    <td className="muted">{line.lineNo}</td>
                    <td>
                      <Link
                        href={`/products/${line.product.id}`}
                        className="table__primary"
                      >
                        {line.product.name}
                      </Link>
                      <div className="muted table__sub">
                        <Link
                          href={`/products/${line.product.id}/batches/${line.batch.id}`}
                        >
                          <BatchName
                            number={line.batch.number}
                            code={line.batch.code}
                          />
                        </Link>
                      </div>
                    </td>
                    <td className="num">
                      {formatQuantity(line.quantity)} {line.product.unit}
                    </td>
                    <td className="num">{formatMoney(line.buyingPrice)}</td>
                    <td className="num">
                      {formatMoney(line.batch.wholesalePrice)}
                    </td>
                    <td className="num">
                      {formatMoney(line.batch.retailPrice)}
                    </td>
                    <td className="num">
                      {formatMoney(line.batch.sellingPrice)}
                    </td>
                    <td>
                      <ExpiryDate date={line.batch.expiryDate} />
                    </td>
                    <td className="num">{formatMoney(line.total)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th colSpan={8}>Total</th>
                  <th className="num">{formatMoney(receipt.total)}</th>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        {receipt.payments.length > 0 ? (
          <div className="card">
            <div className="card__header">
              <h2>Paid when the goods came</h2>
            </div>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>How</th>
                    <th className="num">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {receipt.payments.map((payment, index) => (
                    <tr key={payment.cheque?.id ?? index}>
                      <td>{describePayment(payment, { status: true })}</td>
                      <td className="num">{formatMoney(payment.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}
      </div>
    </>
  );
}
