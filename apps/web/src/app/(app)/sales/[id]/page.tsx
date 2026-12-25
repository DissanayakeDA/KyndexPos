import { IconArrowBackUp, IconBan } from '@tabler/icons-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import {
  formatBillNumber,
  formatReturnNumber,
  PRICE_TIER_LABELS,
  profitAfterReturns,
  SALE_RETURN_KIND_LABELS,
  type SaleReturn,
  sumMoney,
  toCents,
  toThousandths,
} from '@kyndex-pos/shared-contracts';
import {
  formatBillTime,
  Receipt,
  savedAgainstMrp,
} from '../../../../components/receipt';
import {
  hasItemsToReturn,
  PaymentBadge,
  returnAccess,
  SaleStatusBadge,
  voidableToday,
} from '../../../../components/sales';
import {
  AccessDenied,
  Alert,
  formatMoney,
  formatQuantity,
  PageHeader,
} from '../../../../components/ui';
import { can, getCurrentUser } from '../../../../lib/auth/session';
import { loadReceiptSettings } from '../../../../lib/receipt-settings';
import { loadSale } from './load';
import { ReprintButton, ReturnSlipButton } from './reprint-button';

/** How a return went back: "Cash Rs 100.00 · Card Rs 200.00". */
function returnSplit(back: SaleReturn): string {
  return [
    toCents(back.cashBack) > 0 ? `Cash ${formatMoney(back.cashBack)}` : null,
    toCents(back.cardBack) > 0 ? `Card ${formatMoney(back.cardBack)}` : null,
    toCents(back.creditBack) > 0
      ? `Off account ${formatMoney(back.creditBack)}`
      : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

export const metadata: Metadata = { title: 'Bill' };

export default async function SalePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await getCurrentUser();
  if (!can(user, 'sales:read-own')) return <AccessDenied />;
  const { id } = await params;
  const sale = await loadSale(id);
  const receipt = await loadReceiptSettings(sale.shop.id);
  const showProfit = sale.profit !== null;
  const saved = savedAgainstMrp(sale);
  // Cashiers can start one too: an admin approves it with their PIN.
  const canReturn = returnAccess(user) !== null;
  const hasReturns = sale.returns.length > 0;
  const voided = sale.returns.find((back) => back.kind === 'void');
  const restockedCost = sumMoney(
    sale.returns.map((back) => back.restockedCost ?? '0'),
  );
  const profit =
    sale.costTotal !== null && hasReturns
      ? profitAfterReturns({ ...sale, costTotal: sale.costTotal })
      : sale.profit;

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
            {canReturn && hasItemsToReturn(sale) ? (
              <Link
                href={`/sales/${sale.id}/return`}
                className="button button--secondary"
              >
                <IconArrowBackUp size={16} stroke={1.75} aria-hidden="true" />
                Refund
              </Link>
            ) : null}
            {canReturn && voidableToday(sale) ? (
              <Link
                href={`/sales/${sale.id}/return?kind=void`}
                className="button button--danger"
              >
                <IconBan size={16} stroke={1.75} aria-hidden="true" />
                Void bill
              </Link>
            ) : null}
            <ReprintButton saleId={sale.id} settings={receipt} />
          </>
        }
      />
      {voided ? (
        <div style={{ marginBottom: 16 }}>
          <Alert tone="warn">
            Voided {formatBillTime(voided.createdAt)}
            {voided.createdBy ? ` by ${voided.createdBy.fullName}` : ''}:{' '}
            {voided.reason}. {formatMoney(voided.amount)} was given back.
          </Alert>
        </div>
      ) : null}
      <div className="sale-layout">
        <div className="stack">
          <div className="card">
            <div className="card__header">
              <h2>Items</h2>
              <span className="row" style={{ gap: 8 }}>
                <SaleStatusBadge sale={sale} />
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
                    {hasReturns ? <th className="num">Back</th> : null}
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
                      {hasReturns ? (
                        <td className="num">
                          {toThousandths(line.returnedQuantity) > 0 ? (
                            <span className="change--out">
                              {formatQuantity(line.returnedQuantity)}{' '}
                              {line.unit}
                            </span>
                          ) : (
                            <span className="muted">—</span>
                          )}
                        </td>
                      ) : null}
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
                <dd
                  className={`table__primary${sale.voidedAt ? ' sale-voided' : ''}`}
                >
                  {formatMoney(sale.total)}
                </dd>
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
                {toCents(sale.refundedTotal) > 0 ? (
                  <>
                    <dt>{sale.voidedAt ? 'Voided' : 'Refunded'}</dt>
                    <dd className="change--out">
                      −{formatMoney(sale.refundedTotal)}
                    </dd>
                  </>
                ) : null}
                {showProfit ? (
                  <>
                    <dt>Cost of stock</dt>
                    <dd>{formatMoney(sale.costTotal)}</dd>
                    {toCents(restockedCost) > 0 ? (
                      <>
                        <dt>Back to stock</dt>
                        <dd className="change--in">
                          −{formatMoney(restockedCost)}
                        </dd>
                      </>
                    ) : null}
                    <dt>{hasReturns ? 'Profit after returns' : 'Profit'}</dt>
                    <dd
                      className={
                        toCents(profit ?? '0') < 0 ? 'change--out' : 'text-ok'
                      }
                    >
                      <strong>{formatMoney(profit)}</strong>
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

          {hasReturns ? (
            <div className="card">
              <div className="card__header">
                <h2>Voids and refunds</h2>
              </div>
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>No.</th>
                      <th>When</th>
                      <th>Items</th>
                      <th className="num">Given back</th>
                      <th>
                        <span className="visually-hidden">Slip</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {sale.returns.map((back) => (
                      <tr key={back.id}>
                        <td>
                          <span className="table__primary">
                            {formatReturnNumber(back.number)}
                          </span>
                          <div className="muted table__sub">
                            {SALE_RETURN_KIND_LABELS[back.kind]}
                          </div>
                        </td>
                        <td>
                          {formatBillTime(back.createdAt)}
                          {back.createdBy ? (
                            <div className="muted table__sub">
                              {back.createdBy.fullName}
                              {back.approvedBy
                                ? `, approved by ${back.approvedBy.fullName}`
                                : ''}
                            </div>
                          ) : null}
                        </td>
                        <td>
                          {back.items
                            .map(
                              (item) =>
                                `${item.productName} × ${formatQuantity(item.quantity)}${item.restock ? '' : ' (damaged)'}`,
                            )
                            .join(', ')}
                          <div className="muted table__sub">{back.reason}</div>
                        </td>
                        <td className="num">
                          <span className="table__primary">
                            {formatMoney(back.amount)}
                          </span>
                          <div className="muted table__sub">
                            {returnSplit(back)}
                          </div>
                        </td>
                        <td className="table__actions">
                          <ReturnSlipButton
                            sale={sale}
                            saleReturn={back}
                            settings={receipt}
                            label={formatReturnNumber(back.number)}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}
        </div>

        <div className="card">
          <div className="card__header">
            <h2>Preview</h2>
            <span className="muted" style={{ fontSize: 13 }}>
              Reprints say DUPLICATE
            </span>
          </div>
          <div className="receipt-paper">
            <Receipt sale={sale} settings={receipt} />
          </div>
        </div>
      </div>
    </>
  );
}
