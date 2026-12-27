import {
  formatGrnNumber,
  fromCents,
  type GoodsReceipt,
  type ReceiptHeading,
  toCents,
} from '@kyndex-pos/shared-contracts';
import { describePayment } from '../../../lib/payment-text';
import { formatDate } from '../../../lib/stock';
import {
  formatDateTime,
  formatMoney,
  formatQuantity,
} from '../../../components/ui';

/**
 * A GRN on paper: what was received from whom, for the supplier's copy and
 * the shop's file. Fits A4 and a receipt roll alike.
 */
export function GrnDocument({
  receipt,
  heading,
  printedAt,
}: {
  receipt: GoodsReceipt;
  /** The shop's name, address and phone, as on its bills. */
  heading: Pick<ReceiptHeading, 'name' | 'addressLines' | 'phone'>;
  printedAt: string;
}) {
  return (
    <div className="grn-paper">
      <header className="grn-paper__shop">
        <strong>{heading.name}</strong>
        {heading.addressLines.map((line) => (
          <div key={line}>{line}</div>
        ))}
        {heading.phone ? <div>Tel: {heading.phone}</div> : null}
      </header>
      <h1 className="grn-paper__title">Goods received note</h1>
      <dl className="grn-paper__facts">
        <div>
          <dt>GRN</dt>
          <dd>{formatGrnNumber(receipt.number)}</dd>
        </div>
        <div>
          <dt>Received</dt>
          <dd>{formatDate(receipt.receivedOn)}</dd>
        </div>
        <div>
          <dt>Supplier</dt>
          <dd>
            {receipt.supplier.name}
            {receipt.supplier.phone ? ` · ${receipt.supplier.phone}` : ''}
          </dd>
        </div>
        {receipt.supplierInvoiceNo ? (
          <div>
            <dt>Invoice</dt>
            <dd>{receipt.supplierInvoiceNo}</dd>
          </div>
        ) : null}
      </dl>
      <table className="grn-paper__items">
        <thead>
          <tr>
            <th>Item</th>
            <th className="num">Qty</th>
            <th className="num">Cost</th>
            <th className="num">Amount</th>
          </tr>
        </thead>
        <tbody>
          {receipt.lines.map((line) => (
            <tr key={line.id}>
              <td>
                {line.product.name}
                <div className="grn-paper__sub">
                  MRP {formatMoney(line.batch.retailPrice)} · Our{' '}
                  {formatMoney(line.batch.sellingPrice)}
                  {line.batch.expiryDate
                    ? ` · Exp ${formatDate(line.batch.expiryDate)}`
                    : ''}
                </div>
              </td>
              <td className="num">
                {formatQuantity(line.quantity)} {line.product.unit}
              </td>
              <td className="num">{formatMoney(line.buyingPrice)}</td>
              <td className="num">{formatMoney(line.total)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th colSpan={3}>
              Total ({receipt.lines.length}{' '}
              {receipt.lines.length === 1 ? 'item' : 'items'})
            </th>
            <th className="num">{formatMoney(receipt.total)}</th>
          </tr>
          {receipt.payments.map((payment, index) => (
            <tr key={payment.cheque?.id ?? index} className="grn-paper__paid">
              <td colSpan={3}>Paid: {describePayment(payment)}</td>
              <td className="num">{formatMoney(payment.amount)}</td>
            </tr>
          ))}
          {receipt.payments.length > 0 ? (
            <tr>
              <th colSpan={3}>On credit</th>
              <th className="num">
                {formatMoney(
                  fromCents(toCents(receipt.total) - toCents(receipt.paid)),
                )}
              </th>
            </tr>
          ) : null}
        </tfoot>
      </table>
      {receipt.note ? <p className="grn-paper__note">{receipt.note}</p> : null}
      <div className="grn-paper__signatures">
        <div>Received by</div>
        <div>Checked by</div>
      </div>
      <footer className="grn-paper__footer">
        Entered by {receipt.createdBy?.fullName ?? '—'} on{' '}
        {formatDateTime(receipt.createdAt)} · Printed{' '}
        {formatDateTime(printedAt)}
      </footer>
    </div>
  );
}
