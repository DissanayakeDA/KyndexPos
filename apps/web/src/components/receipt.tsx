import {
  formatBillNumber,
  fromCents,
  multiplyCents,
  PAYMENT_METHOD_LABELS,
  type SaleDetail,
  SHOP_TIME_ZONE,
  toCents,
} from '@kyndex-pos/shared-contracts';

const AMOUNT = new Intl.NumberFormat('en-LK', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const QUANTITY = new Intl.NumberFormat('en-LK', { maximumFractionDigits: 3 });

const amount = (value: string) => AMOUNT.format(Number(value));

/** A bill's date and time as printed: in the shop's time zone. */
export function formatBillTime(value: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: SHOP_TIME_ZONE,
  }).format(new Date(value));
}

/** What the customer saved against the MRP, on retail bills. */
export function savedAgainstMrp(sale: SaleDetail): string {
  if (sale.priceTier !== 'retail') return '0.00';
  const mrp = sale.lines.reduce(
    (sum, line) => sum + multiplyCents(line.quantity, line.retailPrice),
    0,
  );
  return fromCents(Math.max(mrp - toCents(sale.total), 0));
}

function Row({
  label,
  value,
  strong = false,
}: {
  label: string;
  value: string;
  strong?: boolean;
}) {
  return (
    <div className={`receipt__row${strong ? ' receipt__row--strong' : ''}`}>
      <span>{label}</span>
      <span>{value}</span>
    </div>
  );
}

/**
 * A bill as printed on an 80mm receipt printer. Copies printed again are
 * marked DUPLICATE, so they cannot pass for the original.
 */
export function Receipt({
  sale,
  duplicate = false,
  printedAt,
}: {
  sale: SaleDetail;
  duplicate?: boolean;
  /** When a duplicate was printed. */
  printedAt?: string;
}) {
  const saved = savedAgainstMrp(sale);
  const paidByCash = toCents(sale.paidCash) > 0;
  const paidByCard = toCents(sale.paidCard) > 0;
  const onCredit = toCents(sale.creditAmount) > 0;
  return (
    <article
      className="receipt"
      aria-label={`Bill ${formatBillNumber(sale.number)}`}
    >
      <header className="receipt__head">
        <div className="receipt__shop">{sale.shop.name}</div>
        {duplicate ? <div className="receipt__duplicate">DUPLICATE</div> : null}
        {sale.priceTier === 'wholesale' ? (
          <div className="receipt__tag">Wholesale</div>
        ) : null}
      </header>

      <div className="receipt__meta">
        <Row
          label={`Bill ${formatBillNumber(sale.number)}`}
          value={formatBillTime(sale.createdAt)}
        />
        {sale.cashier ? <div>Cashier: {sale.cashier.fullName}</div> : null}
        {sale.customer ? (
          <div>
            Customer: {sale.customer.name}
            {sale.customer.phone ? ` (${sale.customer.phone})` : ''}
          </div>
        ) : null}
      </div>

      <div className="receipt__rule" />
      <div className="receipt__items">
        {sale.lines.map((line) => (
          <div key={line.id} className="receipt__item">
            <div className="receipt__item-name">{line.productName}</div>
            <Row
              label={`  ${QUANTITY.format(Number(line.quantity))} ${line.unit} × ${amount(line.unitPrice)}`}
              value={amount(line.gross)}
            />
            {toCents(line.discount) > 0 ? (
              <Row label="  Discount" value={`−${amount(line.discount)}`} />
            ) : null}
          </div>
        ))}
      </div>
      <div className="receipt__rule" />

      {toCents(sale.discountTotal) > 0 || toCents(sale.roundOff) > 0 ? (
        <Row label="Subtotal" value={amount(sale.subtotal)} />
      ) : null}
      {toCents(sale.discountTotal) > 0 ? (
        <Row label="Discounts" value={`−${amount(sale.discountTotal)}`} />
      ) : null}
      {toCents(sale.roundOff) > 0 ? (
        <Row label="Round off" value={`−${amount(sale.roundOff)}`} />
      ) : null}
      <Row label="TOTAL" value={`Rs ${amount(sale.total)}`} strong />

      <div className="receipt__rule" />
      <div className="receipt__meta">
        <div>
          Paid by {PAYMENT_METHOD_LABELS[sale.paymentMethod].toLowerCase()}
        </div>
      </div>
      {paidByCard ? (
        <Row
          label={sale.cardReference ? `Card (${sale.cardReference})` : 'Card'}
          value={amount(sale.paidCard)}
        />
      ) : null}
      {paidByCash ? (
        <>
          <Row label="Cash" value={amount(sale.cashTendered)} />
          {toCents(sale.changeDue) > 0 ? (
            <Row label="Change" value={amount(sale.changeDue)} strong />
          ) : null}
        </>
      ) : null}
      {onCredit ? (
        <>
          <Row label="On credit" value={amount(sale.creditAmount)} />
          {sale.customerBalanceAfter !== null ? (
            <Row
              label="Balance owed"
              value={amount(sale.customerBalanceAfter)}
              strong
            />
          ) : null}
        </>
      ) : null}

      <div className="receipt__rule" />
      <footer className="receipt__foot">
        {toCents(saved) > 0 ? (
          <div className="receipt__saved">You saved Rs {amount(saved)}</div>
        ) : null}
        <div>
          {sale.itemCount} {sale.itemCount === 1 ? 'item' : 'items'}
        </div>
        <div>Thank you, come again!</div>
        {duplicate ? (
          <div className="receipt__duplicate-note">
            Duplicate copy
            {printedAt ? ` · printed ${formatBillTime(printedAt)}` : ''}
          </div>
        ) : null}
      </footer>
    </article>
  );
}
