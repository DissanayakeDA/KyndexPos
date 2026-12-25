import {
  defaultReceiptSettings,
  formatBillNumber,
  formatReturnNumber,
  fromCents,
  multiplyCents,
  PAYMENT_METHOD_LABELS,
  type ReceiptHeading,
  type ReceiptLanguage,
  type ReceiptSettings,
  receiptHeading,
  type SaleDetail,
  type SaleReturn,
  type SaleReturnKind,
  SHOP_TIME_ZONE,
  sumMoney,
  toCents,
} from '@kyndex-pos/shared-contracts';
import { code128 } from '../lib/code128';

const AMOUNT = new Intl.NumberFormat('en-LK', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const QUANTITY = new Intl.NumberFormat('en-LK', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 3,
});
const DATE = new Intl.DateTimeFormat('en-CA', {
  timeZone: SHOP_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
const TIME = new Intl.DateTimeFormat('en-GB', {
  timeZone: SHOP_TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

const amount = (value: string) => AMOUNT.format(Number(value));
const rupees = (value: string) => `Rs.${amount(value)}`;
const printDate = (value: string) => DATE.format(new Date(value));
const printTime = (value: string) => TIME.format(new Date(value));

/** The software's own line, at the foot of every bill and slip. */
const SOFTWARE_CREDIT = ['Software by KyndexPos', 'Tel : 0772 484 930'];

/** A bill's date and time as shown in the app: in the shop's time zone. */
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

/** The words printed on bills and slips, in each language a shop can pick. */
interface Labels {
  billNo: string;
  returnNo: string;
  date: string;
  time: string;
  cashier: string;
  payment: string;
  customer: string;
  walkIn: string;
  mrp: string;
  ourPrice: string;
  wholesalePrice: string;
  quantity: string;
  amount: string;
  discount: string;
  itemCount: string;
  subtotal: string;
  discounts: string;
  roundOff: string;
  total: string;
  paymentMethod: string;
  paid: string;
  cash: string;
  card: string;
  change: string;
  onCredit: string;
  owed: string;
  saved: string;
  wholesale: string;
  voided: string;
  duplicate: string;
  duplicateCopy: string;
  printed: string;
  voidedNote: string;
  refundedNote: (amount: string) => string;
  kinds: Record<SaleReturnKind, string>;
  forBill: string;
  by: string;
  approvedBy: string;
  back: string;
  items: string;
  roundOffKept: string;
  givenBack: string;
  toCard: string;
  offAccount: string;
  reason: string;
}

const LABELS: Record<ReceiptLanguage, Labels> = {
  si: {
    billNo: 'අංකය',
    returnNo: 'අංකය',
    date: 'දිනය',
    time: 'වේලාව',
    cashier: 'පරිශීලකයා',
    payment: 'ගෙවීම',
    customer: 'ගනුදෙනුකරු',
    walkIn: 'Walk-in Customer',
    mrp: 'මිල',
    ourPrice: 'අපේ මිල',
    wholesalePrice: 'තොග මිල',
    quantity: 'ප්‍රමාණය',
    amount: 'වටිනාකම',
    discount: 'වට්ටම',
    itemCount: 'භාණ්ඩ ගණන',
    subtotal: 'එකතුව',
    discounts: 'වට්ටම්',
    roundOff: 'වට කිරීම',
    total: 'මුළු මුදල',
    paymentMethod: 'ගෙවීම් ක්‍රමය',
    paid: 'ගෙවූ මුදල',
    cash: 'මුදල්',
    card: 'කාඩ්පත',
    change: 'ඉතිරි මුදල',
    onCredit: 'ණයට',
    owed: 'ගෙවිය යුතු ශේෂය',
    saved: 'ඔබ ඉතිරි කළ මුදල',
    wholesale: 'තොග මිලට',
    voided: 'අවලංගුයි',
    duplicate: 'අනුපිටපත',
    duplicateCopy: 'අනුපිටපත',
    printed: 'මුද්‍රණය',
    voidedNote: 'මෙම බිල අවලංගු කර ඇත',
    refundedNote: (value) => `ආපසු දුන් මුදල ${value}`,
    kinds: { void: 'අවලංගු කිරීම', refund: 'ආපසු ගැනීම' },
    forBill: 'බිල් අංකය',
    by: 'කළේ',
    approvedBy: 'අනුමත කළේ',
    back: 'ආපසු',
    items: 'භාණ්ඩ',
    roundOffKept: 'වට කිරීම',
    givenBack: 'ආපසු දුන් මුදල',
    toCard: 'කාඩ්පතට',
    offAccount: 'ගිණුමෙන් අඩු කළ',
    reason: 'හේතුව',
  },
  en: {
    billNo: 'Bill no',
    returnNo: 'Slip no',
    date: 'Date',
    time: 'Time',
    cashier: 'Cashier',
    payment: 'Payment',
    customer: 'Customer',
    walkIn: 'Walk-in Customer',
    mrp: 'MRP',
    ourPrice: 'Our price',
    wholesalePrice: 'Wholesale',
    quantity: 'Qty',
    amount: 'Amount',
    discount: 'Discount',
    itemCount: 'Items',
    subtotal: 'Subtotal',
    discounts: 'Discounts',
    roundOff: 'Round off',
    total: 'Total',
    paymentMethod: 'Payment method',
    paid: 'Paid',
    cash: 'Cash',
    card: 'Card',
    change: 'Change',
    onCredit: 'On credit',
    owed: 'Balance owed',
    saved: 'You saved',
    wholesale: 'Wholesale',
    voided: 'VOIDED',
    duplicate: 'DUPLICATE',
    duplicateCopy: 'Duplicate copy',
    printed: 'printed',
    voidedNote: 'This bill was voided',
    refundedNote: (value) => `${value} given back by refunds`,
    kinds: { void: 'VOID', refund: 'REFUND' },
    forBill: 'For bill',
    by: 'By',
    approvedBy: 'Approved by',
    back: 'back',
    items: 'Items',
    roundOffKept: 'Round off kept',
    givenBack: 'Given back',
    toCard: 'To card',
    offAccount: 'Off the account',
    reason: 'Reason',
  },
};

type ReceiptShop = { id: string; name: string };

function headingFor(
  shop: ReceiptShop,
  settings: ReceiptSettings | null | undefined,
): ReceiptHeading {
  return receiptHeading(settings ?? defaultReceiptSettings(shop));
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

/** "Label : value", two to a line at the top of a bill. */
function Pair({ label, value }: { label: string; value: string }) {
  return (
    <div className="receipt__pair">
      <span className="receipt__pair-label">{label}</span> : {value}
    </div>
  );
}

/** The shop's logo, name, address and phone. */
function ShopHeading({ heading }: { heading: ReceiptHeading }) {
  return (
    <>
      {heading.logo ? (
        // A data URL from the shop's settings: there is nothing to optimise.
        // eslint-disable-next-line @next/next/no-img-element
        <img className="receipt__logo" src={heading.logo} alt="" />
      ) : null}
      <div className="receipt__shop">{heading.name}</div>
      {heading.addressLines.map((line, index) => (
        <div key={index}>{line}</div>
      ))}
      {heading.phone ? <div>Tel : {heading.phone}</div> : null}
    </>
  );
}

function SoftwareCredit() {
  return (
    <div className="receipt__credit">
      {SOFTWARE_CREDIT.map((line) => (
        <div key={line}>{line}</div>
      ))}
    </div>
  );
}

/** A Code 128 barcode, for scanners: two pixels a module. */
export function Barcode({ value }: { value: string }) {
  const quiet = 10;
  const bars = code128(value).reduce<{
    x: number;
    rects: [number, number][];
  }>(
    (drawn, width, index) => ({
      x: drawn.x + width,
      rects: index % 2 === 0 ? [...drawn.rects, [drawn.x, width]] : drawn.rects,
    }),
    { x: quiet, rects: [] },
  );
  const total = bars.x + quiet;
  return (
    <svg
      className="receipt__barcode"
      viewBox={`0 0 ${total} 40`}
      width={total * 2}
      height={44}
      preserveAspectRatio="none"
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      {bars.rects.map(([x, width]) => (
        <rect key={x} x={x} y={0} width={width} height={40} />
      ))}
    </svg>
  );
}

/**
 * A bill as printed on an 80mm receipt printer, with the shop's own logo,
 * name, address and greeting. Copies printed again are marked DUPLICATE, so
 * they cannot pass for the original.
 */
export function Receipt({
  sale,
  settings,
  duplicate = false,
  printedAt,
}: {
  sale: SaleDetail;
  /** The shop's receipt settings. Without them the bill prints the defaults. */
  settings?: ReceiptSettings | null;
  duplicate?: boolean;
  /** When a duplicate was printed. */
  printedAt?: string;
}) {
  const heading = headingFor(sale.shop, settings);
  const t = LABELS[heading.language];
  const saved = savedAgainstMrp(sale);
  const paidByCash = toCents(sale.paidCash) > 0;
  const paidByCard = toCents(sale.paidCard) > 0;
  const onCredit = toCents(sale.creditAmount) > 0;
  const method = PAYMENT_METHOD_LABELS[sale.paymentMethod].toUpperCase();
  const number = formatBillNumber(sale.number);
  return (
    <article
      className="receipt"
      lang={heading.language}
      aria-label={`Bill ${number}`}
    >
      <header className="receipt__head">
        <ShopHeading heading={heading} />
        {sale.voidedAt ? (
          <div className="receipt__duplicate">{t.voided}</div>
        ) : null}
        {duplicate ? (
          <div className="receipt__duplicate">{t.duplicate}</div>
        ) : null}
        {sale.priceTier === 'wholesale' ? (
          <div className="receipt__tag">{t.wholesale}</div>
        ) : null}
      </header>

      <div className="receipt__rule" />
      <div className="receipt__pairs">
        <Pair label={t.billNo} value={number} />
        <Pair label={t.date} value={printDate(sale.createdAt)} />
        <Pair label={t.time} value={printTime(sale.createdAt)} />
        <Pair label={t.cashier} value={sale.cashier?.fullName ?? '—'} />
        <Pair label={t.payment} value={method} />
        <Pair
          label={t.customer}
          value={
            sale.customer
              ? `${sale.customer.name}${sale.customer.phone ? ` (${sale.customer.phone})` : ''}`
              : t.walkIn
          }
        />
      </div>

      <div className="receipt__rule" />
      <div className="receipt__cols receipt__cols--head">
        <span>{t.mrp}</span>
        <span>
          {sale.priceTier === 'wholesale' ? t.wholesalePrice : t.ourPrice}
        </span>
        <span>{t.quantity}</span>
        <span>{t.amount}</span>
      </div>
      <div className="receipt__rule" />
      <div className="receipt__items">
        {sale.lines.map((line) => (
          <div key={line.id} className="receipt__item">
            <div className="receipt__item-name">{line.productName}</div>
            <div className="receipt__cols">
              <span>{amount(line.retailPrice)}</span>
              <span>{amount(line.unitPrice)}</span>
              <span>x {QUANTITY.format(Number(line.quantity))}</span>
              <span>{amount(line.gross)}</span>
            </div>
            {toCents(line.discount) > 0 ? (
              <Row
                label={`  ${t.discount}`}
                value={`−${amount(line.discount)}`}
              />
            ) : null}
          </div>
        ))}
      </div>

      <div className="receipt__rule" />
      <Row label={t.itemCount} value={String(sale.itemCount)} />
      <div className="receipt__rule" />

      {toCents(sale.discountTotal) > 0 || toCents(sale.roundOff) > 0 ? (
        <Row label={t.subtotal} value={rupees(sale.subtotal)} />
      ) : null}
      {toCents(sale.discountTotal) > 0 ? (
        <Row label={t.discounts} value={`−${amount(sale.discountTotal)}`} />
      ) : null}
      {toCents(sale.roundOff) > 0 ? (
        <Row label={t.roundOff} value={`−${amount(sale.roundOff)}`} />
      ) : null}
      <Row label={`${t.total} :`} value={rupees(sale.total)} strong />
      <Row label={t.paymentMethod} value={method} />
      {paidByCard ? (
        <Row
          label={
            sale.cardReference ? `${t.card} (${sale.cardReference})` : t.card
          }
          value={rupees(sale.paidCard)}
        />
      ) : null}
      {paidByCash ? (
        <>
          <Row
            label={paidByCard ? t.cash : t.paid}
            value={rupees(sale.cashTendered)}
          />
          <Row label={t.change} value={rupees(sale.changeDue)} />
        </>
      ) : null}
      {onCredit ? (
        <>
          <Row label={t.onCredit} value={rupees(sale.creditAmount)} />
          {sale.customerBalanceAfter !== null ? (
            <Row
              label={t.owed}
              value={rupees(sale.customerBalanceAfter)}
              strong
            />
          ) : null}
        </>
      ) : null}
      {toCents(saved) > 0 ? (
        <div className="receipt__saved">
          {t.saved} {rupees(saved)}
        </div>
      ) : null}

      <div className="receipt__rule" />
      <div className="receipt__code">
        <Barcode value={number} />
        <div>{number}</div>
      </div>
      <div className="receipt__rule" />

      <footer className="receipt__foot">
        <div className="receipt__greeting">
          {heading.greetingLines.map((line, index) => (
            <div key={index}>{line}</div>
          ))}
        </div>
        {toCents(sale.refundedTotal) > 0 ? (
          <div className="receipt__duplicate-note">
            {sale.voidedAt
              ? t.voidedNote
              : t.refundedNote(rupees(sale.refundedTotal))}
          </div>
        ) : null}
        {duplicate ? (
          <div className="receipt__duplicate-note">
            {t.duplicateCopy}
            {printedAt
              ? ` · ${t.printed} ${printDate(printedAt)} ${printTime(printedAt)}`
              : ''}
          </div>
        ) : null}
        <SoftwareCredit />
      </footer>
    </article>
  );
}

/**
 * The slip for a void or refund, for the customer and the till drawer: what
 * came back, how much was given back and how.
 */
export function ReturnSlip({
  sale,
  saleReturn,
  settings,
  duplicate = false,
  printedAt,
}: {
  sale: SaleDetail;
  saleReturn: SaleReturn;
  /** The shop's receipt settings. Without them the slip prints the defaults. */
  settings?: ReceiptSettings | null;
  duplicate?: boolean;
  /** When a duplicate was printed. */
  printedAt?: string;
}) {
  const heading = headingFor(sale.shop, settings);
  const t = LABELS[heading.language];
  const itemsAmount = sumMoney(saleReturn.items.map((item) => item.amount));
  const keptBack = toCents(itemsAmount) - toCents(saleReturn.amount);
  const number = formatReturnNumber(saleReturn.number);
  return (
    <article
      className="receipt"
      lang={heading.language}
      aria-label={`${saleReturn.kind === 'void' ? 'Void' : 'Refund'} ${number}`}
    >
      <header className="receipt__head">
        <ShopHeading heading={heading} />
        <div className="receipt__duplicate">{t.kinds[saleReturn.kind]}</div>
        {duplicate ? (
          <div className="receipt__duplicate">{t.duplicate}</div>
        ) : null}
      </header>

      <div className="receipt__rule" />
      <div className="receipt__pairs">
        <Pair label={t.returnNo} value={number} />
        <Pair label={t.date} value={printDate(saleReturn.createdAt)} />
        <Pair label={t.time} value={printTime(saleReturn.createdAt)} />
        {saleReturn.createdBy ? (
          <Pair label={t.by} value={saleReturn.createdBy.fullName} />
        ) : null}
      </div>
      <div className="receipt__meta">
        <div>
          {t.forBill} {formatBillNumber(sale.number)} ·{' '}
          {printDate(sale.createdAt)} {printTime(sale.createdAt)}
        </div>
        {saleReturn.approvedBy ? (
          <div>
            {t.approvedBy}: {saleReturn.approvedBy.fullName}
          </div>
        ) : null}
        {sale.customer ? (
          <div>
            {t.customer}: {sale.customer.name}
            {sale.customer.phone ? ` (${sale.customer.phone})` : ''}
          </div>
        ) : null}
      </div>

      <div className="receipt__rule" />
      <div className="receipt__items">
        {saleReturn.items.map((item) => (
          <div key={item.saleItemId} className="receipt__item">
            <div className="receipt__item-name">{item.productName}</div>
            <Row
              label={`  ${QUANTITY.format(Number(item.quantity))} ${item.unit} ${t.back}`}
              value={amount(item.amount)}
            />
          </div>
        ))}
      </div>
      <div className="receipt__rule" />

      {keptBack > 0 ? (
        <>
          <Row label={t.items} value={rupees(itemsAmount)} />
          <Row
            label={t.roundOffKept}
            value={`−${amount(fromCents(keptBack))}`}
          />
        </>
      ) : null}
      <Row
        label={`${t.givenBack} :`}
        value={rupees(saleReturn.amount)}
        strong
      />
      {toCents(saleReturn.cashBack) > 0 ? (
        <Row label={t.cash} value={rupees(saleReturn.cashBack)} />
      ) : null}
      {toCents(saleReturn.cardBack) > 0 ? (
        <Row label={t.toCard} value={rupees(saleReturn.cardBack)} />
      ) : null}
      {toCents(saleReturn.creditBack) > 0 ? (
        <>
          <Row label={t.offAccount} value={rupees(saleReturn.creditBack)} />
          {saleReturn.customerBalanceAfter !== null ? (
            <Row
              label={t.owed}
              value={rupees(saleReturn.customerBalanceAfter)}
              strong
            />
          ) : null}
        </>
      ) : null}

      <div className="receipt__rule" />
      <footer className="receipt__foot">
        <div>
          {t.reason}: {saleReturn.reason}
        </div>
        {duplicate ? (
          <div className="receipt__duplicate-note">
            {t.duplicateCopy}
            {printedAt
              ? ` · ${t.printed} ${printDate(printedAt)} ${printTime(printedAt)}`
              : ''}
          </div>
        ) : null}
        <SoftwareCredit />
      </footer>
    </article>
  );
}
