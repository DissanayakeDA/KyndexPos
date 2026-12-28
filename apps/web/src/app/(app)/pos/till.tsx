'use client';

import {
  IconCash,
  IconClockPlay,
  IconClockStop,
  IconCreditCard,
  IconEraser,
  IconMinus,
  IconPlus,
  IconPrinter,
  IconSearch,
  IconTrash,
  IconX,
} from '@tabler/icons-react';
import Link from 'next/link';
import {
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  useTransition,
} from 'react';
import {
  allowsFractions,
  CREDIT_METHODS,
  type Customer,
  formatBillNumber,
  fromCents,
  fromThousandths,
  MAX_ROUND_OFF,
  PAYMENT_METHOD_LABELS,
  PAYMENT_METHODS,
  type PaymentMethod,
  paymentIssues,
  type PriceTier,
  priceOptions,
  PRICE_TIER_LABELS,
  type SaleCatalogItem,
  type ReceiptSettings,
  type SaleDetail,
  splitPayment,
  suggestedRoundOff,
  toCents,
  toThousandths,
} from '@kyndex-pos/shared-contracts';
import { PrintArea, printSoon } from '../../../components/print';
import { Receipt } from '../../../components/receipt';
import { formatMoney, formatQuantity } from '../../../components/ui';
import {
  activeBill,
  canOpenBill,
  isEmptyBill,
  loadOpenBills,
  MAX_OPEN_BILLS,
  openBill,
  type OpenBills,
  saveOpenBills,
  switchBill,
  type TillDraft,
  updateBill,
} from '../../../lib/till-draft';
import { revealOption, stepOption } from '../../../lib/listbox';
import type { ShiftLink } from '../../../lib/shifts';
import { useInBrowser } from '../../../lib/use-in-browser';
import {
  completeSaleAction,
  reprintSaleAction,
  searchCatalogAction,
} from './actions';
import { CustomerPicker } from './customer-picker';
import {
  billFor,
  type CashShortfallMove,
  cashShortfallMove,
  checkQuantity,
  type PaymentFields,
  paymentFor,
  parseMoneyInput,
  quickCashAmounts,
  repriceLine,
  retailPriceFor,
  stockLeftFor,
  type TillLine,
} from './till-math';

const EMPTY_PAYMENT: PaymentFields = {
  method: 'cash',
  cashReceived: '',
  cardAmount: '',
  cashNow: '',
};

const newRef = () => crypto.randomUUID();

interface TillOptions {
  canDiscount: boolean;
  canPickCustomer: boolean;
  canAddCustomer: boolean;
  /** What the shop prints on its bills. */
  receipt: ReceiptSettings | null;
}

interface TillProps extends TillOptions {
  /** Where the open bills are kept in this tab: see `tillDraftKey`. */
  draftKey: string;
  /** To start the user's shift, or end it. */
  shift: ShiftLink | null;
}

/**
 * The till: ring up a bill, take payment, print the receipt. Drawn in the
 * browser only, because the bills left open on it are kept in the browser tab.
 */
export function Till(props: TillProps) {
  return useInBrowser() ? (
    <TillBills {...props} />
  ) : (
    <div className="till" aria-busy="true" />
  );
}

/**
 * The bills open on the till. One is on screen; the others wait, put aside
 * while the customer fetches something, until the cashier switches back.
 */
function TillBills({ draftKey, shift, ...options }: TillProps) {
  const [open, setOpen] = useState<OpenBills>(() =>
    loadOpenBills(draftKey, newRef()),
  );
  const active = activeBill(open);

  useEffect(() => {
    saveOpenBills(draftKey, open);
  }, [draftKey, open]);

  const newBill = () => setOpen((current) => openBill(current, newRef()));

  return (
    // A new screen for each bill: switching starts it from what was kept.
    <TillScreen
      key={active.id}
      {...options}
      initial={active.draft}
      onDraft={(draft) =>
        setOpen((current) => updateBill(current, active.id, draft))
      }
      onNewBill={newBill}
      renderBills={(locked) => (
        <BillTabs
          open={open}
          locked={locked}
          onSwitch={(id) => setOpen((current) => switchBill(current, id))}
          onNew={newBill}
          shift={shift}
        />
      )}
    />
  );
}

/** The open bills, to switch between, and the button that opens another. */
function BillTabs({
  open,
  locked,
  onSwitch,
  onNew,
  shift,
}: {
  open: OpenBills;
  /** While a sale is saving or its receipt is up. */
  locked: boolean;
  onSwitch: (id: string) => void;
  onNew: () => void;
  shift: ShiftLink | null;
}) {
  const canOpen = canOpenBill(open);
  return (
    <div className="till-bills" role="group" aria-label="Open bills">
      {open.bills.map((bill) => {
        const { draft } = bill;
        const current = bill.id === open.activeId;
        return (
          <button
            key={bill.id}
            type="button"
            className="till-bills__tab"
            aria-pressed={current}
            disabled={locked && !current}
            onClick={() => onSwitch(bill.id)}
          >
            <span className="till-bills__name">
              Bill {bill.number}
              {draft?.customer ? ` · ${draft.customer.name}` : ''}
            </span>
            <span className="till-bills__sum">
              {draft && !isEmptyBill(bill)
                ? formatMoney(
                    billFor(draft.lines, draft.roundOffText).totals.total,
                  )
                : 'Empty'}
            </span>
          </button>
        );
      })}
      <button
        type="button"
        className="button button--secondary till-bills__new"
        onClick={onNew}
        disabled={locked || !canOpen}
        title={
          open.bills.length >= MAX_OPEN_BILLS
            ? `At most ${MAX_OPEN_BILLS} bills can be open at once`
            : canOpen
              ? 'Put this bill aside and start another'
              : 'Add an item to this bill first'
        }
      >
        <IconPlus size={16} stroke={1.75} aria-hidden="true" />
        New bill (F4)
      </button>
      {/* Open bills are kept in this tab, so they are here on coming back. */}
      <Link
        href="/cash/new"
        className="button button--secondary till-bills__cash"
        title="Put cash into the drawer or take it out"
      >
        <IconCash size={16} stroke={1.75} aria-hidden="true" />
        Cash in/out
      </Link>
      {shift ? (
        <Link
          href={shift.href}
          className="button button--secondary till-bills__shift"
          title={
            shift.label === 'End shift'
              ? 'Count the drawer and end your shift'
              : 'Count the drawer and start your shift'
          }
        >
          {shift.label === 'End shift' ? (
            <IconClockStop size={16} stroke={1.75} aria-hidden="true" />
          ) : (
            <IconClockPlay size={16} stroke={1.75} aria-hidden="true" />
          )}
          {shift.label}
        </Link>
      ) : null}
    </div>
  );
}

interface TillScreenProps extends TillOptions {
  /** What was on the bill when it was last on screen. */
  initial: TillDraft | null;
  /** Called with what is on the bill as it changes; null once it is sold. */
  onDraft: (draft: TillDraft | null) => void;
  onNewBill: () => void;
  renderBills: (locked: boolean) => ReactNode;
}

function TillScreen({
  canDiscount,
  canPickCustomer,
  canAddCustomer,
  receipt,
  initial,
  onDraft,
  onNewBill,
  renderBills,
}: TillScreenProps) {
  const [clientRef, setClientRef] = useState(
    () => initial?.clientRef ?? newRef(),
  );
  const [tier, setTier] = useState<PriceTier>(initial?.tier ?? 'retail');
  const [lines, setLines] = useState<TillLine[]>(initial?.lines ?? []);
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const [customer, setCustomer] = useState<Customer | null>(
    initial?.customer ?? null,
  );
  const [roundOffText, setRoundOffText] = useState(initial?.roundOffText ?? '');
  const [payment, setPayment] = useState<PaymentFields>(
    initial?.payment ?? EMPTY_PAYMENT,
  );
  const [cardReference, setCardReference] = useState(
    initial?.cardReference ?? '',
  );
  /** Why the payment method changed by itself, until the cashier changes it. */
  const [paymentNote, setPaymentNote] = useState<string | null>(null);
  const [picking, setPicking] = useState<SaleCatalogItem | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [serverError, setServerError] = useState<{
    message: string;
    fields: Record<string, string>;
  } | null>(null);
  const [completed, setCompleted] = useState<SaleDetail | null>(null);
  const [printing, setPrinting] = useState<{
    sale: SaleDetail;
    duplicate: boolean;
    printedAt?: string;
  } | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [saving, startSaving] = useTransition();
  const searchInput = useRef<HTMLInputElement>(null);

  const { rows, totals, roundOffValid } = useMemo(
    () => billFor(lines, roundOffText),
    [lines, roundOffText],
  );
  const total = totals.total;
  const paymentRead = paymentFor(total, payment, customer?.id);
  const issues =
    'payment' in paymentRead ? paymentIssues(total, paymentRead.payment) : [];
  const split =
    'payment' in paymentRead ? splitPayment(total, paymentRead.payment) : null;
  const suggestion = suggestedRoundOff(totals.beforeRoundOff);
  const roundOffError = !roundOffValid
    ? 'Enter an amount'
    : toCents(totals.roundOff) > toCents(MAX_ROUND_OFF)
      ? `At most Rs ${MAX_ROUND_OFF}`
      : toCents(total) < 0
        ? 'More than the bill'
        : undefined;
  const stockProblems = rows.map((row) => {
    if (row.errors.quantity) return undefined;
    const left = stockLeftFor(row.line, lines, tier);
    return toThousandths(row.quantity) > left
      ? left > 0
        ? `Only ${formatQuantity(fromThousandths(left))} left at this price`
        : 'None left at this price'
      : undefined;
  });
  const lineProblems = rows.some(
    (row, index) =>
      row.errors.quantity || row.errors.discount || stockProblems[index],
  );
  // A cash bill without enough cash moves to credit or partial payment when
  // completed, where the till may give credit. Otherwise the cash must be typed.
  const cashMove = canPickCustomer ? cashShortfallMove(total, payment) : null;
  const cashMissing =
    payment.method === 'cash' &&
    toCents(total) > 0 &&
    parseMoneyInput(payment.cashReceived) === null;
  const cashHint =
    lines.length === 0
      ? undefined
      : cashMove?.method === 'credit'
        ? 'No cash entered. Complete sale will make this a credit bill.'
        : cashMove?.method === 'partial'
          ? `${formatMoney(fromCents(toCents(total) - toCents(cashMove.cashNow)))} short. Complete sale will make this a partial payment.`
          : cashMissing
            ? 'Enter the cash the customer gave.'
            : undefined;
  const ready =
    lines.length > 0 &&
    !lineProblems &&
    !roundOffError &&
    'payment' in paymentRead &&
    (cashMove !== null || (issues.length === 0 && !cashMissing)) &&
    !saving;

  const focusSearch = () => searchInput.current?.focus();

  /** Adds one of a product at a price, or asks which price when there is a choice. */
  const addProduct = (product: SaleCatalogItem, unitPrice?: string) => {
    const options = priceOptions(product.batches, tier);
    if (options.length === 0) {
      setNotice(`${product.name} is out of stock`);
      return;
    }
    if (!unitPrice && options.length > 1) {
      setPicking(product);
      return;
    }
    const price = unitPrice ?? options[0].unitPrice;
    setNotice(null);
    setServerError(null);
    const same = lines.find(
      (line) => line.product.id === product.id && line.unitPrice === price,
    );
    if (same) {
      const checked = checkQuantity(same.quantity, product.unit);
      const quantity =
        'quantity' in checked
          ? String(
              Number(fromThousandths(toThousandths(checked.quantity) + 1000)),
            )
          : '1';
      setLines(
        lines.map((line) =>
          line.key === same.key ? { ...line, product, quantity } : line,
        ),
      );
    } else {
      const key = crypto.randomUUID();
      setLines([
        ...lines,
        { key, product, unitPrice: price, quantity: '1', discountText: '' },
      ]);
      // Items sold by weight usually need the quantity typed straight away.
      setFocusKey(allowsFractions(product.unit) ? key : null);
    }
    setPicking(null);
  };

  const updateLine = (key: string, change: Partial<TillLine>) =>
    setLines((current) =>
      current.map((line) => (line.key === key ? { ...line, ...change } : line)),
    );

  const switchTier = (next: PriceTier) => {
    if (next === tier) return;
    setLines((current) => current.map((line) => repriceLine(line, tier, next)));
    setTier(next);
  };

  const resetBill = () => {
    setClientRef(newRef());
    setTier('retail');
    setLines([]);
    setCustomer(null);
    setRoundOffText('');
    setPayment(EMPTY_PAYMENT);
    setCardReference('');
    setPaymentNote(null);
    setPicking(null);
    setNotice(null);
    setServerError(null);
    setCompleted(null);
    setConfirmClear(false);
    requestAnimationFrame(() => searchInput.current?.focus());
  };

  /** Turns a cash bill short of cash into credit or partial payment. Saves nothing. */
  const moveCashPayment = (move: CashShortfallMove) => {
    setPayment({ ...EMPTY_PAYMENT, ...move });
    setPaymentNote(
      move.method === 'credit'
        ? 'No cash was entered, so this is now a credit bill.'
        : `${formatMoney(move.cashNow)} is less than the bill, so this is now a partial payment.`,
    );
    if (!customer)
      requestAnimationFrame(() =>
        document.getElementById('till-customer')?.focus(),
      );
  };

  const complete = () => {
    if (!ready || !('payment' in paymentRead)) return;
    if (cashMove) {
      moveCashPayment(cashMove);
      return;
    }
    const { payment: paid } = paymentRead;
    startSaving(async () => {
      const result = await completeSaleAction({
        clientRef,
        priceTier: tier,
        customerId: customer?.id,
        lines: rows.map((row) => ({
          productId: row.line.product.id,
          unitPrice: row.line.unitPrice,
          quantity: row.quantity,
          discount: row.discount,
        })),
        roundOff: totals.roundOff,
        paymentMethod: paid.method,
        cashAmount: paid.cashAmount,
        cardAmount: paid.cardAmount,
        cashTendered: paid.cashTendered,
        cardReference:
          toCents(paid.cardAmount) > 0
            ? cardReference.trim() || undefined
            : undefined,
        expectedTotal: total,
      });
      if (!result.ok) {
        setServerError({
          message: result.error,
          fields: result.fieldErrors ?? {},
        });
        return;
      }
      setServerError(null);
      setCompleted(result.data);
      setPrinting({ sale: result.data, duplicate: false });
      printSoon();
    });
  };

  const reprint = () => {
    if (!completed) return;
    startSaving(async () => {
      const result = await reprintSaleAction(completed.id);
      if (!result.ok) {
        setServerError({ message: result.error, fields: {} });
        return;
      }
      setCompleted(result.data);
      setPrinting({
        sale: result.data,
        duplicate: true,
        printedAt: new Date().toISOString(),
      });
      printSoon();
    });
  };

  // Keep the bill as it changes; forget it once it is sold.
  const reportDraft = useEffectEvent(onDraft);
  useEffect(() => {
    reportDraft(
      completed
        ? null
        : {
            clientRef,
            tier,
            lines,
            customer,
            roundOffText,
            payment,
            cardReference,
          },
    );
  }, [
    completed,
    clientRef,
    tier,
    lines,
    customer,
    roundOffText,
    payment,
    cardReference,
  ]);

  const onShortcut = useEffectEvent((event: globalThis.KeyboardEvent) => {
    if (event.key === 'F2') {
      event.preventDefault();
      focusSearch();
    } else if (event.key === 'F4') {
      event.preventDefault();
      if (!completed && !saving) onNewBill();
    } else if (event.key === 'F9') {
      event.preventDefault();
      if (!completed) complete();
      else if (!saving) resetBill();
    } else if (event.key === 'Escape') {
      // Closing the receipt panel starts the next sale, as New sale does.
      if (completed && !saving) resetBill();
      else setPicking(null);
    }
  });

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => onShortcut(event);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const needsCustomer = CREDIT_METHODS.includes(payment.method);
  const issueFor = (path: string) =>
    issues.find((issue) => issue.path === path)?.message;
  const owedAfter =
    customer && split && toCents(split.credit) > 0
      ? fromCents(toCents(customer.balance) + toCents(split.credit))
      : null;

  return (
    <div className="till">
      <section className="card till__bill" aria-label="Bill">
        {renderBills(saving || completed !== null)}
        <div className="till__toolbar">
          <ProductSearch
            inputRef={searchInput}
            onPick={(product) => addProduct(product)}
            tier={tier}
          />
          <div className="till-tier" role="group" aria-label="Prices">
            {(['retail', 'wholesale'] as const).map((option) => (
              <button
                key={option}
                type="button"
                className="till-tier__option"
                aria-pressed={tier === option}
                onClick={() => switchTier(option)}
              >
                {PRICE_TIER_LABELS[option]}
              </button>
            ))}
          </div>
        </div>
        {notice ? (
          <div className="alert alert--warn till__notice" role="status">
            {notice}
          </div>
        ) : null}

        <div className="till__lines">
          {lines.length === 0 ? (
            <div className="empty">
              Scan a barcode or search for a product to start the bill.
              <div className="muted" style={{ fontSize: 13, marginTop: 6 }}>
                F2 search · F9 complete sale
              </div>
            </div>
          ) : (
            <table className="table till-table">
              <thead>
                <tr>
                  <th style={{ width: 32 }}>#</th>
                  <th>Item</th>
                  <th className="num">Retail (MRP)</th>
                  <th className="num">Price</th>
                  <th style={{ width: 150 }}>Qty</th>
                  {canDiscount ? (
                    <th style={{ width: 130 }}>Discount</th>
                  ) : null}
                  <th className="num">Amount</th>
                  <th style={{ width: 44 }}>
                    <span className="visually-hidden">Remove</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, index) => {
                  const { line } = row;
                  const options = priceOptions(line.product.batches, tier);
                  const retailPrice = retailPriceFor(line, tier);
                  const fieldError = (name: string) =>
                    serverError?.fields[`lines.${index}.${name}`];
                  const quantityError =
                    row.errors.quantity ??
                    stockProblems[index] ??
                    fieldError('quantity');
                  const discountError =
                    row.errors.discount ?? fieldError('discount');
                  const whole = !allowsFractions(line.product.unit);
                  const step = (delta: number) => {
                    const next = toThousandths(row.quantity) + delta * 1000;
                    if (next > 0)
                      updateLine(line.key, {
                        quantity: String(Number(fromThousandths(next))),
                      });
                  };
                  return (
                    <tr key={line.key}>
                      <td className="muted">{index + 1}</td>
                      <td>
                        <div className="table__primary">
                          {line.product.name}
                        </div>
                        {line.product.sinhalaName ? (
                          <div className="muted table__sub" lang="si">
                            {line.product.sinhalaName}
                          </div>
                        ) : null}
                        {options.length > 1 ? (
                          <div className="muted table__sub">
                            {options.length} prices in stock
                          </div>
                        ) : null}
                      </td>
                      <td className="num">
                        {retailPrice ? formatMoney(retailPrice) : '—'}
                      </td>
                      <td className="num">
                        {options.length > 1 ? (
                          <select
                            className="select till-price"
                            value={line.unitPrice}
                            aria-label={`Price of ${line.product.name}`}
                            onChange={(event) =>
                              updateLine(line.key, {
                                unitPrice: event.target.value,
                              })
                            }
                          >
                            {options.map((option) => (
                              <option
                                key={option.unitPrice}
                                value={option.unitPrice}
                              >
                                {formatMoney(option.unitPrice)} (
                                {formatQuantity(option.quantityOnHand)} left)
                              </option>
                            ))}
                          </select>
                        ) : (
                          formatMoney(line.unitPrice)
                        )}
                      </td>
                      <td>
                        <div className="till-qty">
                          {whole ? (
                            <button
                              type="button"
                              className="icon-button"
                              onClick={() => step(-1)}
                              aria-label={`One less ${line.product.name}`}
                            >
                              <IconMinus
                                size={14}
                                stroke={2}
                                aria-hidden="true"
                              />
                            </button>
                          ) : null}
                          <input
                            className="input till-qty__input"
                            value={line.quantity}
                            inputMode="decimal"
                            aria-label={`Quantity of ${line.product.name}`}
                            aria-invalid={quantityError ? true : undefined}
                            autoFocus={focusKey === line.key}
                            onFocus={(event) => event.target.select()}
                            onChange={(event) =>
                              updateLine(line.key, {
                                quantity: event.target.value,
                              })
                            }
                            onKeyDown={(event) => {
                              if (event.key === 'Enter') focusSearch();
                            }}
                          />
                          {whole ? (
                            <button
                              type="button"
                              className="icon-button"
                              onClick={() => step(1)}
                              aria-label={`One more ${line.product.name}`}
                            >
                              <IconPlus
                                size={14}
                                stroke={2}
                                aria-hidden="true"
                              />
                            </button>
                          ) : (
                            <span className="muted">{line.product.unit}</span>
                          )}
                        </div>
                        {quantityError ? (
                          <span className="field__error">{quantityError}</span>
                        ) : null}
                      </td>
                      {canDiscount ? (
                        <td>
                          <div className="till-qty">
                            <input
                              className="input"
                              value={line.discountText}
                              placeholder="Rs or %"
                              aria-label={`Discount on ${line.product.name}`}
                              aria-invalid={discountError ? true : undefined}
                              onChange={(event) =>
                                updateLine(line.key, {
                                  discountText: event.target.value,
                                })
                              }
                              onKeyDown={(event) => {
                                if (event.key === 'Enter') focusSearch();
                              }}
                            />
                            {line.discountText ? (
                              <button
                                type="button"
                                className="icon-button"
                                onClick={() =>
                                  updateLine(line.key, { discountText: '' })
                                }
                                aria-label={`Clear discount on ${line.product.name}`}
                                title="Clear discount"
                              >
                                <IconEraser
                                  size={14}
                                  stroke={1.75}
                                  aria-hidden="true"
                                />
                              </button>
                            ) : null}
                          </div>
                          {discountError ? (
                            <span className="field__error">
                              {discountError}
                            </span>
                          ) : toCents(row.discount) > 0 &&
                            line.discountText.includes('%') ? (
                            <span className="field__hint">
                              −{formatMoney(row.discount)}
                            </span>
                          ) : null}
                        </td>
                      ) : null}
                      <td className="num">
                        <div className="table__primary">
                          {formatMoney(totals.lines[index].total)}
                        </div>
                        {toCents(row.discount) > 0 ? (
                          <div className="muted table__sub">
                            <s>{formatMoney(row.gross)}</s>
                          </div>
                        ) : null}
                      </td>
                      <td>
                        <button
                          type="button"
                          className="icon-button icon-button--danger"
                          onClick={() =>
                            setLines((current) =>
                              current.filter((other) => other.key !== line.key),
                            )
                          }
                          aria-label={`Remove ${line.product.name}`}
                          title="Remove item"
                        >
                          <IconTrash
                            size={16}
                            stroke={1.75}
                            aria-hidden="true"
                          />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        <div className="till__footer">
          <span className="muted">
            {lines.length} {lines.length === 1 ? 'item' : 'items'}
            {tier === 'wholesale' ? ' · wholesale prices' : ''}
          </span>
          <span className="spacer" />
          {lines.length > 0 ? (
            confirmClear ? (
              <>
                <span className="muted">Clear the whole bill?</span>
                <button
                  type="button"
                  className="button button--danger"
                  onClick={resetBill}
                >
                  Yes, clear
                </button>
                <button
                  type="button"
                  className="button button--secondary"
                  onClick={() => setConfirmClear(false)}
                >
                  Keep
                </button>
              </>
            ) : (
              <button
                type="button"
                className="button button--secondary"
                onClick={() => setConfirmClear(true)}
              >
                <IconX size={16} stroke={1.75} aria-hidden="true" />
                Clear bill
              </button>
            )
          ) : null}
        </div>
      </section>

      {/* Its own box on wide screens; on narrow ones the payment panel and the
          Complete sale bar stand alone, so the bar can stay on screen. */}
      <div className="card till__checkout">
        <aside className="till__side" aria-label="Payment">
          {canPickCustomer ? (
            <div className="till__block">
              <div className="field__label">Customer</div>
              <CustomerPicker
                customer={customer}
                onChange={setCustomer}
                canAdd={canAddCustomer}
                error={
                  issueFor('customerId') && needsCustomer
                    ? issueFor('customerId')
                    : undefined
                }
              />
            </div>
          ) : null}

          <div className="till__block till-totals">
            <div className="till-totals__row">
              <span>Items</span>
              <span className="num">{formatMoney(totals.subtotal)}</span>
            </div>
            {toCents(totals.discountTotal) > 0 ? (
              <div className="till-totals__row">
                <span>Discounts</span>
                <span className="num change--out">
                  −{formatMoney(totals.discountTotal)}
                </span>
              </div>
            ) : null}
            {canDiscount ? (
              <div className="till-totals__row">
                <span>Round off</span>
                <span className="till-roundoff">
                  {/* Offered again when the bill changes after rounding. */}
                  {toCents(suggestion) > 0 && suggestion !== totals.roundOff ? (
                    <button
                      type="button"
                      className="button button--secondary till-roundoff__button"
                      onClick={() => setRoundOffText(suggestion)}
                      title={`Waive ${formatMoney(suggestion)} to make the bill a round Rs 10`}
                    >
                      −{formatMoney(suggestion)}
                    </button>
                  ) : null}
                  <input
                    className="input till-roundoff__input"
                    value={roundOffText}
                    placeholder="0.00"
                    inputMode="decimal"
                    aria-label="Amount waived"
                    aria-invalid={roundOffError ? true : undefined}
                    onChange={(event) => setRoundOffText(event.target.value)}
                  />
                  {roundOffText ? (
                    <button
                      type="button"
                      className="icon-button"
                      onClick={() => setRoundOffText('')}
                      aria-label="Clear the amount waived"
                      title="Clear round off"
                    >
                      <IconEraser size={14} stroke={1.75} aria-hidden="true" />
                    </button>
                  ) : null}
                </span>
              </div>
            ) : null}
            {roundOffError ? (
              <span className="field__error" style={{ textAlign: 'right' }}>
                {roundOffError}
              </span>
            ) : null}
            <div className="till-totals__total">
              <span>Total</span>
              <span className="num">{formatMoney(total)}</span>
            </div>
          </div>

          <div className="till__block">
            <div className="field__label">Payment</div>
            <div
              className="till-methods"
              role="radiogroup"
              aria-label="Payment method"
            >
              {PAYMENT_METHODS.map((method) => (
                <button
                  key={method}
                  type="button"
                  role="radio"
                  aria-checked={payment.method === method}
                  className="till-method"
                  disabled={CREDIT_METHODS.includes(method) && !canPickCustomer}
                  onClick={() => {
                    setPayment({ ...EMPTY_PAYMENT, method });
                    setPaymentNote(null);
                  }}
                >
                  {method === 'cash' ? (
                    <IconCash size={16} stroke={1.75} aria-hidden="true" />
                  ) : null}
                  {method === 'card' ? (
                    <IconCreditCard
                      size={16}
                      stroke={1.75}
                      aria-hidden="true"
                    />
                  ) : null}
                  {PAYMENT_METHOD_LABELS[method]}
                </button>
              ))}
            </div>
            <PaymentInputs
              method={payment.method}
              fields={payment}
              onChange={(change) => setPayment({ ...payment, ...change })}
              total={total}
              split={split}
              cardReference={cardReference}
              onCardReference={setCardReference}
              invalid={
                'invalid' in paymentRead ? paymentRead.invalid : undefined
              }
              issueFor={issueFor}
              cashHint={cashHint}
            />
            {paymentNote ? (
              <div className="alert alert--info" role="status">
                {paymentNote}{' '}
                {customer
                  ? 'Press Complete sale again to confirm.'
                  : 'Choose the customer, then press Complete sale.'}
              </div>
            ) : null}
            {needsCustomer && split ? (
              <div className="till-credit">
                {customer ? (
                  <>
                    <strong>{formatMoney(split.credit)}</strong> goes on{' '}
                    {customer.name}’s account.
                    {owedAfter ? (
                      <> They will owe {formatMoney(owedAfter)}.</>
                    ) : null}
                  </>
                ) : (
                  'Choose the customer who will owe the rest.'
                )}
              </div>
            ) : null}
          </div>
        </aside>

        <div className="till__pay">
          {serverError ? (
            <div className="alert alert--error" role="alert">
              {serverError.message}
            </div>
          ) : null}

          <button
            type="button"
            className="button button--success button--block till-complete"
            onClick={complete}
            disabled={!ready}
          >
            {saving ? 'Saving…' : `Complete sale · ${formatMoney(total)}`}
          </button>
        </div>
      </div>

      {picking ? (
        <PricePicker
          product={picking}
          tier={tier}
          onPick={(unitPrice) => addProduct(picking, unitPrice)}
          onClose={() => {
            setPicking(null);
            focusSearch();
          }}
        />
      ) : null}

      {completed ? (
        <div
          className="till-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Sale complete"
        >
          <div className="card till-done">
            <div className="till-done__title">
              Bill {formatBillNumber(completed.number)} saved
            </div>
            <div className="till-done__total">
              {formatMoney(completed.total)}
            </div>
            {toCents(completed.changeDue) > 0 ? (
              <div className="till-done__change">
                Change <strong>{formatMoney(completed.changeDue)}</strong>
              </div>
            ) : null}
            {toCents(completed.creditAmount) > 0 && completed.customer ? (
              <div className="muted">
                {formatMoney(completed.creditAmount)} on{' '}
                {completed.customer.name}’s account
                {completed.customerBalanceAfter
                  ? ` · owes ${formatMoney(completed.customerBalanceAfter)}`
                  : ''}
              </div>
            ) : null}
            {serverError ? (
              <div className="alert alert--error" role="alert">
                {serverError.message}
              </div>
            ) : null}
            <div className="row" style={{ justifyContent: 'center' }}>
              <button
                type="button"
                className="button button--secondary"
                onClick={reprint}
                disabled={saving}
              >
                <IconPrinter size={16} stroke={1.75} aria-hidden="true" />
                Print again (duplicate)
              </button>
              <button
                type="button"
                className="button"
                onClick={resetBill}
                autoFocus
              >
                New sale (F9)
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {printing ? (
        <PrintArea>
          <Receipt
            sale={printing.sale}
            settings={receipt}
            duplicate={printing.duplicate}
            printedAt={printing.printedAt}
          />
        </PrintArea>
      ) : null}
    </div>
  );
}

/** Searches products by name or barcode. Enter adds a scanned barcode straight away. */
function ProductSearch({
  inputRef,
  onPick,
  tier,
}: {
  inputRef: RefObject<HTMLInputElement | null>;
  onPick: (product: SaleCatalogItem) => void;
  tier: PriceTier;
}) {
  const [text, setText] = useState('');
  const [results, setResults] = useState<SaleCatalogItem[]>([]);
  const [active, setActive] = useState(0);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef('');
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const query = text.trim();
    latest.current = query;
    if (!query) return;
    const timer = setTimeout(() => {
      void searchCatalogAction(query).then((result) => {
        if (latest.current !== query) return;
        if (result.ok) {
          setResults(result.data);
          setActive(0);
          setError(null);
        } else setError(result.error);
      });
    }, 180);
    return () => clearTimeout(timer);
  }, [text]);

  const pick = (product: SaleCatalogItem) => {
    onPick(product);
    setText('');
    setResults([]);
    setOpen(false);
  };

  const onKeyDown = async (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const next = stepOption(active, event.key, results.length);
      setActive(next);
      revealOption(listRef.current, next);
    } else if (event.key === 'Escape') {
      setOpen(false);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const query = text.trim();
      if (!query) return;
      // A scanner types the barcode and presses Enter faster than the search runs.
      const fresh = await searchCatalogAction(query);
      if (!fresh.ok) {
        setError(fresh.error);
        return;
      }
      const exact = fresh.data.find((product) => product.barcode === query);
      if (exact) return pick(exact);
      if (open && results[active] && latest.current === query)
        return pick(results[active]);
      if (fresh.data.length === 1) return pick(fresh.data[0]);
      setResults(fresh.data);
      setActive(0);
      setOpen(true);
      if (fresh.data.length === 0) setError(`Nothing found for “${query}”`);
    }
  };

  const shown = text.trim() ? results : [];
  return (
    <div className="till-search till__search">
      <IconSearch
        className="till-search__icon"
        size={18}
        stroke={1.75}
        aria-hidden="true"
      />
      <input
        ref={inputRef}
        className="input till-search__input"
        placeholder="Scan barcode or type product name (F2)"
        aria-label="Find a product"
        value={text}
        autoFocus
        onChange={(event) => {
          setText(event.target.value);
          setOpen(true);
          setError(null);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(event) => void onKeyDown(event)}
      />
      {error ? <span className="field__error">{error}</span> : null}
      {open && shown.length > 0 ? (
        <ul
          ref={listRef}
          className="till-results"
          role="listbox"
          aria-label="Products"
        >
          {shown.map((product, index) => {
            const options = priceOptions(product.batches, tier);
            const out = options.length === 0;
            return (
              <li key={product.id} role="none">
                <button
                  type="button"
                  role="option"
                  className="till-result"
                  aria-selected={index === active}
                  disabled={out}
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseEnter={() => setActive(index)}
                  onClick={() => pick(product)}
                >
                  <span>
                    <span className="till-result__name">
                      {product.name}
                      {product.sinhalaName ? (
                        <span className="till-result__si" lang="si">
                          {product.sinhalaName}
                        </span>
                      ) : null}
                    </span>
                    <span className="muted till-result__sub">
                      {product.barcode ?? 'No barcode'} ·{' '}
                      {out
                        ? 'out of stock'
                        : `${formatQuantity(product.stockQuantity)} ${product.unit} in stock`}
                    </span>
                  </span>
                  <span className="num">
                    {options
                      .map((option) => formatMoney(option.unitPrice))
                      .join(' / ')}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}

/** Asks which price to sell at, when the product's stock is at more than one. */
function PricePicker({
  product,
  tier,
  onPick,
  onClose,
}: {
  product: SaleCatalogItem;
  tier: PriceTier;
  onPick: (unitPrice: string) => void;
  onClose: () => void;
}) {
  const options = priceOptions(product.batches, tier);
  return (
    <div
      className="till-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={`Price of ${product.name}`}
      onKeyDown={(event) => {
        const index = Number(event.key) - 1;
        if (options[index]) onPick(options[index].unitPrice);
      }}
    >
      <div className="card till-picker">
        <div className="till-picker__head">
          <div>
            <div className="till-done__title">{product.name}</div>
            <div className="muted">
              This stock is at more than one price. Which one is the customer
              buying?
            </div>
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={onClose}
            aria-label="Close"
          >
            <IconX size={16} stroke={1.75} aria-hidden="true" />
          </button>
        </div>
        <div className="till-picker__options">
          {options.map((option, index) => (
            <button
              key={option.unitPrice}
              type="button"
              className="till-picker__option"
              onClick={() => onPick(option.unitPrice)}
              autoFocus={index === 0}
            >
              <span className="till-picker__key">{index + 1}</span>
              <span className="till-picker__price">
                {formatMoney(option.unitPrice)}
              </span>
              <span className="muted">
                {formatQuantity(option.quantityOnHand)} {product.unit} left
                {tier === 'retail' && option.retailPrice !== option.unitPrice
                  ? ` · MRP ${formatMoney(option.retailPrice)}`
                  : ''}
                {index === 0 ? ' · oldest' : ''}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function PaymentInputs({
  method,
  fields,
  onChange,
  total,
  split,
  cardReference,
  onCardReference,
  invalid,
  issueFor,
  cashHint,
}: {
  method: PaymentMethod;
  fields: PaymentFields;
  onChange: (change: Partial<PaymentFields>) => void;
  total: string;
  split: ReturnType<typeof splitPayment> | null;
  cardReference: string;
  onCardReference: (value: string) => void;
  invalid?: keyof PaymentFields;
  issueFor: (path: string) => string | undefined;
  /** What Complete sale will do with the cash typed, on cash bills. */
  cashHint?: string;
}) {
  const money = (
    key: 'cashReceived' | 'cardAmount' | 'cashNow',
    label: string,
    error?: string,
    placeholder?: string,
  ) => (
    <div className="field">
      <label htmlFor={`till-${key}`}>{label}</label>
      <input
        id={`till-${key}`}
        className="input"
        inputMode="decimal"
        value={fields[key]}
        placeholder={placeholder}
        aria-invalid={invalid === key || error ? true : undefined}
        onChange={(event) => onChange({ [key]: event.target.value })}
      />
      {invalid === key ? (
        <span className="field__error">Enter an amount</span>
      ) : error ? (
        <span className="field__error">{error}</span>
      ) : null}
    </div>
  );
  const cardRef = (
    <div className="field">
      <label htmlFor="till-card-ref">Card slip reference (optional)</label>
      <input
        id="till-card-ref"
        className="input"
        value={cardReference}
        maxLength={40}
        placeholder="Approval code or last 4 digits"
        onChange={(event) => onCardReference(event.target.value)}
      />
    </div>
  );
  const cashDue =
    method === 'card_cash' && split
      ? split.cash
      : method === 'cash'
        ? total
        : null;
  const quick = cashDue ? quickCashAmounts(cashDue) : [];
  const change =
    split && toCents(split.change) > 0 ? (
      <div className="till-change">
        Change <strong>{formatMoney(split.change)}</strong>
      </div>
    ) : null;

  switch (method) {
    case 'cash':
      return (
        <div className="stack till-pay">
          {money(
            'cashReceived',
            'Cash received',
            cashHint ? undefined : issueFor('cashTendered'),
            'Amount the customer gave',
          )}
          {cashHint ? <div className="muted till-hint">{cashHint}</div> : null}
          <QuickCash
            amounts={quick}
            onPick={(value) => onChange({ cashReceived: value })}
          />
          {change}
        </div>
      );
    case 'card':
      return <div className="stack till-pay">{cardRef}</div>;
    case 'card_cash':
      return (
        <div className="stack till-pay">
          {money('cardAmount', 'Card amount', issueFor('cardAmount'))}
          {split && toCents(fields.cardAmount ? split.card : '0') > 0 ? (
            <div className="muted">Cash to pay: {formatMoney(split.cash)}</div>
          ) : null}
          {money(
            'cashReceived',
            'Cash received',
            issueFor('cashTendered') ?? issueFor('cashAmount'),
            split?.cash,
          )}
          <QuickCash
            amounts={quick}
            onPick={(value) => onChange({ cashReceived: value })}
          />
          {change}
          {cardRef}
        </div>
      );
    case 'credit':
      return (
        <div className="muted till-pay">
          {issueFor('cashAmount') ??
            'Nothing is paid now. The whole bill goes on the customer’s account.'}
        </div>
      );
    case 'partial':
      return (
        <div className="stack till-pay">
          <div className="form-grid form-grid--2">
            {money('cashNow', 'Cash now', issueFor('cashAmount'))}
            {money('cardAmount', 'Card now', issueFor('cardAmount'))}
          </div>
          {split && toCents(split.credit) > 0 ? (
            <div className="muted">Left owing: {formatMoney(split.credit)}</div>
          ) : null}
          {parseMoneyInput(fields.cardAmount) ? cardRef : null}
        </div>
      );
  }
}

function QuickCash({
  amounts,
  onPick,
}: {
  amounts: string[];
  onPick: (value: string) => void;
}) {
  if (amounts.length === 0) return null;
  return (
    <div className="till-quick" aria-label="Quick cash amounts">
      {amounts.map((value, index) => (
        <button
          key={value}
          type="button"
          className="button button--secondary"
          onClick={() => onPick(value)}
        >
          {index === 0 ? 'Exact' : formatMoney(value).replace('.00', '')}
        </button>
      ))}
    </div>
  );
}
