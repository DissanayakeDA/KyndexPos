'use client';

import { IconSearch, IconTrash } from '@tabler/icons-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  type KeyboardEvent,
  type RefObject,
  useEffect,
  useRef,
  useState,
  useTransition,
} from 'react';
import {
  createGoodsReceiptRequestSchema,
  fromCents,
  GOODS_RECEIPT_MAX_LINES,
  type ProductSummary,
  toCents,
} from '@kyndex-pos/shared-contracts';
import { Alert, formatMoney, formatQuantity } from '../../../components/ui';
import {
  draftTotal,
  emptyGrnDraft,
  type GrnDraft,
  type GrnLine,
  grnRequest,
  lineAmount,
  lineFromProduct,
  loadGrnDraft,
  saveGrnDraft,
} from '../../../lib/grn-draft';
import { issueMap } from '../../../lib/issues';
import { revealOption, stepOption } from '../../../lib/listbox';
import {
  emptyPayment,
  PAYMENT_CHOICE_LABELS,
  paidAmount,
  type PaymentDraft,
} from '../../../lib/supplier-payment';
import { useInBrowser } from '../../../lib/use-in-browser';
import { PaymentFields } from '../suppliers/payment-fields';
import { createGoodsReceiptAction, searchGrnProductsAction } from './actions';

export interface GrnFormProps {
  /** Where the draft is kept in session storage. */
  draftKey: string;
  suppliers: { id: string; name: string }[];
  /** The supplier to start a new GRN with. */
  supplierId?: string;
  /** Today in the shop, `YYYY-MM-DD`: the default and latest date received. */
  today: string;
  /** People who may not see costs get no buying price from the product. */
  canSeeCost: boolean;
  canAddProducts: boolean;
  canAddSuppliers: boolean;
  /** May record what was paid with the GRN. Otherwise all of it is owed. */
  canPay: boolean;
}

/** Enters a delivery: the supplier, their invoice, and every item on it. */
export function GrnForm(props: GrnFormProps) {
  // The draft is in session storage, which only the browser has.
  return useInBrowser() ? (
    <GrnEditor {...props} />
  ) : (
    <div className="card">
      <div className="empty">Loading…</div>
    </div>
  );
}

const PRICE_COLUMNS = [
  ['buyingPrice', 'Buying price'],
  ['wholesalePrice', 'Wholesale'],
  ['retailPrice', 'MRP'],
  ['sellingPrice', 'Our price'],
] as const;

function startDraft({
  draftKey,
  suppliers,
  supplierId,
  today,
}: GrnFormProps): GrnDraft {
  const saved = loadGrnDraft(sessionStorage, draftKey);
  if (saved && saved.lines.length > 0) return saved;
  const known = (id: string | undefined) =>
    id && suppliers.some((supplier) => supplier.id === id) ? id : undefined;
  const only = suppliers.length === 1 ? suppliers[0]?.id : undefined;
  const draft = saved ?? emptyGrnDraft(crypto.randomUUID(), '', today);
  return {
    ...draft,
    supplierId: known(supplierId) ?? known(draft.supplierId) ?? only ?? '',
  };
}

function GrnEditor(props: GrnFormProps) {
  const {
    draftKey,
    suppliers,
    today,
    canSeeCost,
    canAddProducts,
    canAddSuppliers,
    canPay,
  } = props;
  const router = useRouter();
  const [draft, setDraft] = useState(() => startDraft(props));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [duplicate, setDuplicate] = useState<ProductSummary | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [pending, startTransition] = useTransition();
  const searchRef = useRef<HTMLInputElement>(null);
  /** The line whose quantity takes the focus once it is on the page. */
  const focusLine = useRef<string | null>(null);

  useEffect(() => {
    saveGrnDraft(sessionStorage, draftKey, draft);
  }, [draftKey, draft]);

  useEffect(() => {
    const key = focusLine.current;
    if (!key) return;
    focusLine.current = null;
    document.getElementById(`grn-quantity-${key}`)?.focus();
  });

  const clearError = (key: string) =>
    setErrors((current) => {
      if (!(key in current)) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });

  const setField = (
    field: 'supplierId' | 'supplierInvoiceNo' | 'receivedOn' | 'note',
    value: string,
  ) => {
    setDraft((current) => ({ ...current, [field]: value }));
    clearError(field);
  };

  const setPayment = (patch: Partial<PaymentDraft>) => {
    setDraft((current) => ({
      ...current,
      payment: { ...current.payment, ...patch },
    }));
    setErrors((current) =>
      Object.fromEntries(
        Object.entries(current).filter(([key]) => !key.startsWith('payment')),
      ),
    );
  };

  const setLine = (index: number, field: keyof GrnLine, value: string) => {
    setDraft((current) => ({
      ...current,
      lines: current.lines.map((line, at) =>
        at === index ? { ...line, [field]: value } : line,
      ),
    }));
    clearError(`lines.${index}.${field}`);
  };

  const removeLine = (index: number) => {
    setDraft((current) => ({
      ...current,
      lines: current.lines.filter((_, at) => at !== index),
    }));
    // Errors are by line number, which changes for the lines after it.
    setErrors({});
  };

  const addLine = (product: ProductSummary) => {
    if (draft.lines.length >= GOODS_RECEIPT_MAX_LINES) {
      setMessage(
        `A GRN takes at most ${GOODS_RECEIPT_MAX_LINES} items. Save this one and enter the rest in another GRN.`,
      );
      return;
    }
    const line = lineFromProduct(product, crypto.randomUUID());
    focusLine.current = line.key;
    setDraft((current) => ({ ...current, lines: [...current.lines, line] }));
    setDuplicate(null);
    clearError('lines');
  };

  const pick = (product: ProductSummary) => {
    const existing = draft.lines.find((line) => line.productId === product.id);
    if (!existing) return addLine(product);
    // Scanning an item twice is usually a mistake; a second batch is not.
    setDuplicate(product);
    document.getElementById(`grn-quantity-${existing.key}`)?.focus();
  };

  const backToSearch = () => searchRef.current?.focus();

  const clear = () => {
    setDraft(emptyGrnDraft(crypto.randomUUID(), draft.supplierId, today));
    setErrors({});
    setMessage(null);
    setDuplicate(null);
    setConfirmClear(false);
    backToSearch();
  };

  const save = () => {
    // Someone who may not pay suppliers saves it all as owed.
    const input = grnRequest(
      canPay ? draft : { ...draft, payment: emptyPayment() },
    );
    const parsed = createGoodsReceiptRequestSchema.safeParse(input);
    if (!parsed.success) {
      setErrors(issueMap(parsed.error.issues));
      setMessage('Check the highlighted fields');
      return;
    }
    setMessage(null);
    startTransition(async () => {
      const result = await createGoodsReceiptAction(input);
      if (!result.ok) {
        setErrors(result.fieldErrors ?? {});
        setMessage(result.error);
        return;
      }
      sessionStorage.removeItem(draftKey);
      router.push(`/grn/${result.data.id}?created=1`);
    });
  };

  const supplier = suppliers.find((option) => option.id === draft.supplierId);
  const supplierName = supplier?.name ?? 'the supplier';
  const total = draftTotal(draft.lines);
  const payment = canPay ? draft.payment : emptyPayment();
  const paid = paidAmount(payment, total);
  /** What the GRN adds to what is owed; null while the amount paid is unclear. */
  const owedAdded =
    payment.method === 'credit'
      ? total
      : paid !== null && toCents(paid) <= toCents(total)
        ? fromCents(toCents(total) - toCents(paid))
        : null;
  const lineError = (index: number, field: string) =>
    errors[`lines.${index}.${field}`];

  return (
    <div className="stack">
      {message ? <Alert tone="error">{message}</Alert> : null}

      <div className="card">
        <div className="card__body">
          <div className="form-grid">
            <div className="field">
              <label htmlFor="grn-supplier">Supplier</label>
              <select
                id="grn-supplier"
                className="input"
                value={draft.supplierId}
                aria-invalid={errors['supplierId'] ? true : undefined}
                onChange={(event) => setField('supplierId', event.target.value)}
              >
                <option value="">Choose the supplier…</option>
                {suppliers.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.name}
                  </option>
                ))}
              </select>
              {errors['supplierId'] ? (
                <span className="field__error">{errors['supplierId']}</span>
              ) : suppliers.length === 0 ? (
                <span className="field__hint">
                  No suppliers yet.{' '}
                  {canAddSuppliers ? (
                    <Link href="/suppliers/new">Add one first.</Link>
                  ) : (
                    'Ask an admin to add them.'
                  )}
                </span>
              ) : null}
            </div>
            <div className="field">
              <label htmlFor="grn-invoice">
                Supplier’s invoice number (optional)
              </label>
              <input
                id="grn-invoice"
                className="input"
                autoComplete="off"
                spellCheck={false}
                maxLength={60}
                value={draft.supplierInvoiceNo}
                aria-invalid={errors['supplierInvoiceNo'] ? true : undefined}
                onChange={(event) =>
                  setField('supplierInvoiceNo', event.target.value)
                }
              />
              {errors['supplierInvoiceNo'] ? (
                <span className="field__error">
                  {errors['supplierInvoiceNo']}
                </span>
              ) : (
                <span className="field__hint">
                  An invoice can be entered only once.
                </span>
              )}
            </div>
            <div className="field">
              <label htmlFor="grn-received-on">Date received</label>
              <input
                id="grn-received-on"
                className="input"
                type="date"
                max={today}
                value={draft.receivedOn}
                aria-invalid={errors['receivedOn'] ? true : undefined}
                onChange={(event) => setField('receivedOn', event.target.value)}
              />
              {errors['receivedOn'] ? (
                <span className="field__error">{errors['receivedOn']}</span>
              ) : null}
            </div>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card__header">
          <h2>Items received</h2>
          <span className="muted">
            {draft.lines.length === 1
              ? '1 item'
              : `${draft.lines.length} items`}
          </span>
        </div>
        <div className="card__body grn-search-row">
          <ProductSearch
            inputRef={searchRef}
            onPick={pick}
            canSeeCost={canSeeCost}
          />
          {canAddProducts ? (
            <Link
              href="/products/new"
              target="_blank"
              className="button button--secondary"
            >
              New product
            </Link>
          ) : null}
        </div>
        {duplicate ? (
          <div className="grn-notice">
            <Alert tone="info">
              <strong>{duplicate.name}</strong> is already on the list.{' '}
              <button
                type="button"
                className="link-button"
                onClick={() => addLine(duplicate)}
              >
                Add another line
              </button>{' '}
              for stock with another expiry date or price, or{' '}
              <button
                type="button"
                className="link-button"
                onClick={() => {
                  setDuplicate(null);
                  backToSearch();
                }}
              >
                keep one line
              </button>
              .
            </Alert>
          </div>
        ) : null}
        {errors['lines'] ? (
          <div className="grn-notice">
            <span className="field__error">{errors['lines']}</span>
          </div>
        ) : null}

        {draft.lines.length === 0 ? (
          <div className="empty">
            Scan or search each item on the supplier’s invoice.
          </div>
        ) : (
          <div className="table-wrap">
            <table className="table grn-lines">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Item</th>
                  <th className="num">Quantity</th>
                  {PRICE_COLUMNS.map(([, label]) => (
                    <th key={label} className="num">
                      {label}
                    </th>
                  ))}
                  <th>Expiry (optional)</th>
                  <th className="num">Amount</th>
                  <th>
                    <span className="visually-hidden">Remove</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {draft.lines.map((line, index) => {
                  const amount = lineAmount(line);
                  return (
                    <tr key={line.key}>
                      <td className="muted">{index + 1}</td>
                      <td className="grn-lines__item">
                        <div className="table__primary">{line.name}</div>
                        <div className="muted table__sub">
                          {line.barcode ?? 'No barcode'} · {line.unit}
                        </div>
                        {lineError(index, 'productId') ? (
                          <span className="field__error">
                            {lineError(index, 'productId')}
                          </span>
                        ) : null}
                      </td>
                      <LineCell
                        id={`grn-quantity-${line.key}`}
                        label={`Quantity of ${line.name} (${line.unit})`}
                        value={line.quantity}
                        error={lineError(index, 'quantity')}
                        onChange={(value) => setLine(index, 'quantity', value)}
                        onEnter={backToSearch}
                      />
                      {PRICE_COLUMNS.map(([field, label]) => (
                        <LineCell
                          key={field}
                          id={`grn-${field}-${line.key}`}
                          label={`${label} of ${line.name}`}
                          value={line[field]}
                          error={lineError(index, field)}
                          onChange={(value) => setLine(index, field, value)}
                          onEnter={backToSearch}
                        />
                      ))}
                      <LineCell
                        id={`grn-expiry-${line.key}`}
                        label={`Expiry date of ${line.name}`}
                        type="date"
                        value={line.expiryDate}
                        error={lineError(index, 'expiryDate')}
                        onChange={(value) =>
                          setLine(index, 'expiryDate', value)
                        }
                        onEnter={backToSearch}
                      />
                      <td className="num grn-lines__amount">
                        {amount === null ? (
                          <span className="muted">—</span>
                        ) : (
                          formatMoney(amount)
                        )}
                      </td>
                      <td>
                        <button
                          type="button"
                          className="icon-button"
                          aria-label={`Remove ${line.name}`}
                          title="Remove"
                          onClick={() => removeLine(index)}
                        >
                          <IconTrash size={16} stroke={1.75} aria-hidden />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="grn-footer">
          <div className="field grn-footer__note">
            <label htmlFor="grn-note">Note (optional)</label>
            <textarea
              id="grn-note"
              className="input"
              rows={2}
              maxLength={500}
              value={draft.note}
              onChange={(event) => setField('note', event.target.value)}
            />
            {errors['note'] ? (
              <span className="field__error">{errors['note']}</span>
            ) : null}
          </div>
          <div className="grn-footer__total">
            <div className="metric__label">Total</div>
            <div className="metric__value">{formatMoney(total)}</div>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card__header">
          <h2>Payment</h2>
        </div>
        <div className="card__body grn-payment">
          <div>
            {canPay ? (
              <PaymentFields
                idPrefix="grn-pay"
                value={draft.payment}
                onChange={setPayment}
                due={total}
                fullLabel="Pay the full total"
                allowCredit
                chequeDate={draft.receivedOn || today}
                errors={errors}
              />
            ) : (
              <p className="muted">
                The total is added to what the shop owes {supplierName}. Someone
                allowed to pay suppliers records payments from the supplier’s
                account.
              </p>
            )}
          </div>
          <div className="grn-payment__summary">
            <dl className="grn-summary">
              <div>
                <dt>Total</dt>
                <dd>{formatMoney(total)}</dd>
              </div>
              {payment.method === 'credit' ? null : (
                <div>
                  <dt>Paid now · {PAYMENT_CHOICE_LABELS[payment.method]}</dt>
                  <dd>{paid === null ? '—' : `− ${formatMoney(paid)}`}</dd>
                </div>
              )}
              <div className="grn-summary__owed">
                <dt>Added to what the shop owes {supplierName}</dt>
                <dd>{owedAdded === null ? '—' : formatMoney(owedAdded)}</dd>
              </div>
            </dl>
            <div className="row">
              {confirmClear ? (
                <>
                  <span className="muted">Clear every item?</span>
                  <button
                    type="button"
                    className="button button--danger"
                    onClick={clear}
                  >
                    Yes, clear
                  </button>
                  <button
                    type="button"
                    className="button button--secondary"
                    onClick={() => setConfirmClear(false)}
                  >
                    No
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="button button--secondary"
                  disabled={pending || draft.lines.length === 0}
                  onClick={() => setConfirmClear(true)}
                >
                  Clear
                </button>
              )}
              <button
                type="button"
                className="button button--success"
                disabled={pending || draft.lines.length === 0}
                aria-busy={pending}
                onClick={save}
              >
                {pending ? 'Saving…' : 'Save GRN'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** An input in a line of the GRN. Enter goes back to the search, for the next item. */
function LineCell({
  id,
  label,
  value,
  error,
  type = 'text',
  onChange,
  onEnter,
}: {
  id: string;
  label: string;
  value: string;
  error?: string;
  type?: 'text' | 'date';
  onChange: (value: string) => void;
  onEnter: () => void;
}) {
  return (
    <td className="grn-cell">
      <input
        id={id}
        className={`input grn-input ${type === 'date' ? 'grn-input--date' : ''}`}
        type={type}
        inputMode={type === 'text' ? 'decimal' : undefined}
        autoComplete="off"
        aria-label={label}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            onEnter();
          }
        }}
      />
      {error ? (
        <span id={`${id}-error`} className="field__error grn-cell__error">
          {error}
        </span>
      ) : null}
    </td>
  );
}

/** Finds products by name or barcode. Enter adds a scanned barcode straight away. */
function ProductSearch({
  inputRef,
  onPick,
  canSeeCost,
}: {
  inputRef: RefObject<HTMLInputElement | null>;
  onPick: (product: ProductSummary) => void;
  canSeeCost: boolean;
}) {
  const [text, setText] = useState('');
  const [results, setResults] = useState<ProductSummary[]>([]);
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
      void searchGrnProductsAction(query).then((result) => {
        if (latest.current !== query) return;
        if (result.ok) {
          setResults(result.data);
          setActive(0);
          setError(null);
        } else setError(result.error);
      });
    }, 200);
    return () => clearTimeout(timer);
  }, [text]);

  const pick = (product: ProductSummary) => {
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
      const fresh = await searchGrnProductsAction(query);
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
    <div className="till-search">
      <IconSearch
        className="till-search__icon"
        size={18}
        stroke={1.75}
        aria-hidden="true"
      />
      <input
        ref={inputRef}
        className="input till-search__input"
        placeholder="Scan barcode or type product name"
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
          {shown.map((product, index) => (
            <li key={product.id} role="none">
              <button
                type="button"
                role="option"
                className="till-result"
                aria-selected={index === active}
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => setActive(index)}
                onClick={() => pick(product)}
              >
                <span>
                  <span className="till-result__name">{product.name}</span>
                  <span className="muted till-result__sub">
                    {product.barcode ?? 'No barcode'} ·{' '}
                    {formatQuantity(product.stockQuantity)} {product.unit} in
                    stock
                  </span>
                </span>
                <span className="num">
                  {canSeeCost && product.buyingPrice !== null
                    ? `Cost ${formatMoney(product.buyingPrice)}`
                    : formatMoney(product.sellingPrice)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
