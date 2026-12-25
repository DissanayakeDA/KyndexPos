'use client';

import { IconPrinter } from '@tabler/icons-react';
import Link from 'next/link';
import { type FormEvent, useRef, useState, useTransition } from 'react';
import {
  type Approver,
  formatBillNumber,
  formatReturnNumber,
  fromCents,
  fromThousandths,
  planReturn,
  type ReceiptSettings,
  type SaleDetail,
  type SaleLine,
  type SaleReturn,
  type SaleReturnKind,
  toCents,
  toThousandths,
} from '@kyndex-pos/shared-contracts';
import { PrintArea, printSoon } from '../../../../../components/print';
import { ReturnSlip } from '../../../../../components/receipt';
import {
  Alert,
  formatMoney,
  formatQuantity,
} from '../../../../../components/ui';
import { checkQuantity } from '../../../pos/till-math';
import { createReturnAction } from '../../actions';

interface RowState {
  /** What is coming back. Blank: nothing of this item. */
  quantity: string;
  /** Back on the shelf, or damaged and written off. */
  restock: boolean;
}

/** What is left to give back of a line, as typed: "1", "1.5", not "1.500". */
function leftOf(line: SaleLine): string {
  const [whole, fraction = ''] = fromThousandths(
    Math.max(
      toThousandths(line.quantity) - toThousandths(line.returnedQuantity),
      0,
    ),
  ).split('.');
  const digits = fraction.replace(/0+$/, '');
  return digits ? `${whole}.${digits}` : `${whole}`;
}

/** The quantity typed for a line, checked. Null when nothing of it comes back. */
function checkRow(
  line: SaleLine,
  row: RowState,
): { quantity: string } | { error: string } | null {
  if (!row.quantity.trim()) return null;
  const checked = checkQuantity(row.quantity, line.unit);
  if ('error' in checked) return checked;
  const left = leftOf(line);
  if (toThousandths(checked.quantity) > toThousandths(left))
    return { error: `Only ${formatQuantity(left)} left to give back` };
  return checked;
}

/** The newest return of a bill: the one just saved. */
function newest(returns: readonly SaleReturn[]): SaleReturn | undefined {
  return returns.reduce<SaleReturn | undefined>(
    (latest, back) => (!latest || back.number > latest.number ? back : latest),
    undefined,
  );
}

/**
 * Voids a bill or refunds items of it. Shows, as the quantities are typed,
 * what goes back and how: off the customer's account first, then as cash and
 * card the way the bill was paid. Prints the slip once it is saved.
 */
export function ReturnForm({
  sale,
  kind,
  approvers,
  settings,
}: {
  sale: SaleDetail;
  kind: SaleReturnKind;
  /** What the shop prints on its slips. */
  settings: ReceiptSettings | null;
  /** Admins who can approve, when the user needs approval. Null otherwise. */
  approvers: Approver[] | null;
}) {
  const isVoid = kind === 'void';
  const [approverId, setApproverId] = useState(() =>
    approvers?.length === 1 ? (approvers[0]?.id ?? '') : '',
  );
  const [pin, setPin] = useState('');
  const pinRef = useRef<HTMLInputElement>(null);
  const [clientRef] = useState(() => crypto.randomUUID());
  const [rows, setRows] = useState<Record<string, RowState>>(() =>
    Object.fromEntries(
      sale.lines.map((line) => [
        line.id,
        { quantity: isVoid ? leftOf(line) : '', restock: true },
      ]),
    ),
  );
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [done, setDone] = useState<{
    sale: SaleDetail;
    saleReturn: SaleReturn;
  } | null>(null);
  const [slip, setSlip] = useState<{
    duplicate: boolean;
    printedAt?: string;
  } | null>(null);
  const [pending, startTransition] = useTransition();

  const checks = sale.lines.map((line) => ({
    line,
    checked: checkRow(line, rows[line.id] ?? { quantity: '', restock: true }),
  }));
  const chosen = checks.flatMap(({ line, checked }) =>
    checked && 'quantity' in checked
      ? [{ line, quantity: checked.quantity }]
      : [],
  );
  const rowErrors = checks.some(
    ({ checked }) => checked !== null && 'error' in checked,
  );
  const plan =
    chosen.length > 0
      ? planReturn(
          sale,
          chosen.map(({ line, quantity }) => ({
            saleItemId: line.id,
            quantity,
          })),
        )
      : null;

  const setRow = (lineId: string, change: Partial<RowState>) => {
    setRows((current) => ({
      ...current,
      [lineId]: {
        ...(current[lineId] ?? { quantity: '', restock: true }),
        ...change,
      },
    }));
    setFieldErrors(({ [lineId]: _dropped, ...rest }) => rest);
  };

  const takeEverything = () => {
    setRows((current) =>
      Object.fromEntries(
        sale.lines.map((line) => [
          line.id,
          {
            restock: current[line.id]?.restock ?? true,
            quantity: toThousandths(leftOf(line)) > 0 ? leftOf(line) : '',
          },
        ]),
      ),
    );
    setFieldErrors({});
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (rowErrors) {
      setError('Check the quantities marked in red');
      return;
    }
    if (!plan) {
      setError('Enter what is coming back');
      return;
    }
    if (approvers) {
      const missing: Record<string, string> = {};
      if (!approverId) missing['approval.approverId'] = 'Choose the admin';
      if (!/^\d{4,6}$/.test(pin))
        missing['approval.pin'] = 'The admin types their PIN';
      if (Object.keys(missing).length > 0) {
        setFieldErrors(missing);
        setError('An admin must approve this with their PIN');
        return;
      }
    }
    const items = chosen.map(({ line, quantity }) => ({
      saleItemId: line.id,
      quantity,
      restock: rows[line.id]?.restock ?? true,
    }));
    const approval = approvers ? { approverId, pin } : undefined;
    // The PIN is used once: never kept on screen after it is sent.
    setPin('');
    startTransition(async () => {
      const result = await createReturnAction(sale.id, {
        clientRef,
        kind,
        reason,
        items,
        expectedAmount: plan.amount,
        approval,
      });
      if (!result.ok) {
        setError(result.error);
        if (result.fieldErrors?.['approval.pin']) pinRef.current?.focus();
        // Item errors come back by position: show them on their rows.
        const mapped: Record<string, string> = {};
        for (const [key, message] of Object.entries(result.fieldErrors ?? {})) {
          const match = /^items\.(\d+)\./.exec(key);
          const lineId = match
            ? items[Number(match[1])]?.saleItemId
            : undefined;
          mapped[lineId ?? key] = message;
        }
        setFieldErrors(mapped);
        return;
      }
      const saleReturn = newest(result.data.returns);
      if (!saleReturn) {
        setError(
          'Saved, but the slip could not be shown. Print it from the bill.',
        );
        return;
      }
      setError(null);
      setDone({ sale: result.data, saleReturn });
      setSlip({ duplicate: false });
      printSoon();
    });
  };

  if (done)
    return (
      <ReturnDone
        sale={done.sale}
        saleReturn={done.saleReturn}
        settings={settings}
        slip={slip}
        onPrintAgain={() => {
          setSlip({ duplicate: true, printedAt: new Date().toISOString() });
          printSoon();
        }}
      />
    );

  const customerName = sale.customer?.name ?? 'the customer';
  const balanceAfter =
    plan && sale.customerBalance !== null
      ? fromCents(toCents(sale.customerBalance) - toCents(plan.creditBack))
      : null;

  return (
    <form className="sale-layout" onSubmit={submit} noValidate>
      <div className="stack">
        <div className="card">
          <div className="card__header">
            <h2>{isVoid ? 'Everything on the bill' : 'What is coming back'}</h2>
            {isVoid ? null : (
              <button
                type="button"
                className="button button--secondary return-everything"
                onClick={takeEverything}
              >
                Everything left
              </button>
            )}
          </div>
          <div className="table-wrap">
            <table className="table return-table">
              <thead>
                <tr>
                  <th>Item</th>
                  <th className="num">Sold</th>
                  <th className="num">Coming back</th>
                  <th>Goes to</th>
                  <th className="num">Amount</th>
                </tr>
              </thead>
              <tbody>
                {checks.map(({ line, checked }) => {
                  const row = rows[line.id] ?? { quantity: '', restock: true };
                  const left = leftOf(line);
                  const nothingLeft = toThousandths(left) === 0;
                  const message =
                    (checked && 'error' in checked ? checked.error : null) ??
                    fieldErrors[line.id];
                  const amount = plan?.items.find(
                    (item) => item.saleItemId === line.id,
                  )?.amount;
                  const inputId = `return-qty-${line.id}`;
                  return (
                    <tr
                      key={line.id}
                      className={nothingLeft ? 'return-row--done' : undefined}
                    >
                      <td>
                        <label htmlFor={inputId} className="table__primary">
                          {line.productName}
                        </label>
                        <div className="muted table__sub">
                          {formatMoney(line.total)} on the bill
                          {toThousandths(line.returnedQuantity) > 0
                            ? ` · ${formatQuantity(line.returnedQuantity)} ${line.unit} back already`
                            : ''}
                        </div>
                      </td>
                      <td className="num">
                        {formatQuantity(line.quantity)} {line.unit}
                      </td>
                      <td className="num">
                        {nothingLeft ? (
                          <span className="muted">All back</span>
                        ) : isVoid ? (
                          <span id={inputId}>
                            {formatQuantity(left)} {line.unit}
                          </span>
                        ) : (
                          <div className="return-qty">
                            <input
                              id={inputId}
                              className="input"
                              inputMode="decimal"
                              autoComplete="off"
                              placeholder="0"
                              value={row.quantity}
                              aria-invalid={message ? true : undefined}
                              aria-describedby={
                                message ? `${inputId}-error` : undefined
                              }
                              onChange={(event) =>
                                setRow(line.id, {
                                  quantity: event.target.value,
                                })
                              }
                            />
                            <button
                              type="button"
                              className="button button--secondary"
                              onClick={() =>
                                setRow(line.id, { quantity: left })
                              }
                              aria-label={`All ${formatQuantity(left)} ${line.unit} of ${line.productName}`}
                            >
                              All
                            </button>
                          </div>
                        )}
                        {message ? (
                          <div
                            id={`${inputId}-error`}
                            className="field__error"
                            role="alert"
                          >
                            {message}
                          </div>
                        ) : null}
                      </td>
                      <td>
                        {nothingLeft ? null : (
                          <select
                            className="select"
                            aria-label={`Where ${line.productName} goes`}
                            value={row.restock ? 'stock' : 'damaged'}
                            onChange={(event) =>
                              setRow(line.id, {
                                restock: event.target.value === 'stock',
                              })
                            }
                          >
                            <option value="stock">Back to stock</option>
                            <option value="damaged">
                              Damaged, don&apos;t restock
                            </option>
                          </select>
                        )}
                      </td>
                      <td className="num">
                        {amount ? (
                          <span className="table__primary">
                            {formatMoney(amount)}
                          </span>
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {fieldErrors['items'] ? (
            <div className="card__body">
              <span className="field__error" role="alert">
                {fieldErrors['items']}
              </span>
            </div>
          ) : null}
        </div>

        <div className="card">
          <div className="card__body field">
            <label htmlFor="return-reason">Reason</label>
            <textarea
              id="return-reason"
              className="input"
              maxLength={300}
              required
              placeholder={
                isVoid
                  ? 'For example: billed by mistake'
                  : 'For example: damaged pack, wrong size'
              }
              value={reason}
              aria-invalid={fieldErrors['reason'] ? true : undefined}
              aria-describedby={
                fieldErrors['reason']
                  ? 'return-reason-error'
                  : 'return-reason-hint'
              }
              onChange={(event) => {
                setReason(event.target.value);
                setFieldErrors(({ reason: _dropped, ...rest }) => rest);
              }}
            />
            {fieldErrors['reason'] ? (
              <span
                id="return-reason-error"
                className="field__error"
                role="alert"
              >
                {fieldErrors['reason']}
              </span>
            ) : (
              <span id="return-reason-hint" className="field__hint">
                Printed on the slip and kept in the activity log.
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="card return-summary">
        <div className="card__header">
          <h2>Given back</h2>
        </div>
        <div className="card__body stack">
          {plan ? (
            <dl className="details details--compact">
              <dt>Items</dt>
              <dd className="num">{formatMoney(plan.itemsAmount)}</dd>
              {toCents(plan.keptBack) > 0 ? (
                <>
                  <dt>Round off kept</dt>
                  <dd className="num change--out">
                    −{formatMoney(plan.keptBack)}
                  </dd>
                </>
              ) : null}
              <dt>Given back</dt>
              <dd className="num return-summary__total">
                {formatMoney(plan.amount)}
              </dd>
              {toCents(plan.cashBack) > 0 ? (
                <>
                  <dt>Cash</dt>
                  <dd className="num">{formatMoney(plan.cashBack)}</dd>
                </>
              ) : null}
              {toCents(plan.cardBack) > 0 ? (
                <>
                  <dt>To card</dt>
                  <dd className="num">{formatMoney(plan.cardBack)}</dd>
                </>
              ) : null}
              {toCents(plan.creditBack) > 0 ? (
                <>
                  <dt>Off account</dt>
                  <dd className="num">{formatMoney(plan.creditBack)}</dd>
                </>
              ) : null}
            </dl>
          ) : (
            <p className="muted">Enter how much of each item is coming back.</p>
          )}
          {plan && toCents(plan.keptBack) > 0 ? (
            <p className="field__hint">
              The round off was not paid on the bill, so it is not given back.
            </p>
          ) : null}
          {plan && toCents(plan.creditBack) > 0 && balanceAfter !== null ? (
            <p className="field__hint">
              {customerName} will owe {formatMoney(balanceAfter)}.
            </p>
          ) : null}
          {plan && toCents(plan.cardBack) > 0 ? (
            <p className="field__hint">
              Give the card part back on the card machine.
            </p>
          ) : null}
          {approvers ? (
            <fieldset className="return-approval">
              <legend>Admin approval</legend>
              {approvers.length === 0 ? (
                <Alert tone="warn">
                  No admin of this shop has an approval PIN yet. An admin sets
                  one on their Account page.
                </Alert>
              ) : (
                <>
                  <div className="field">
                    <label htmlFor="approval-admin">Admin</label>
                    <select
                      id="approval-admin"
                      className="select"
                      value={approverId}
                      aria-invalid={
                        fieldErrors['approval.approverId'] ? true : undefined
                      }
                      onChange={(event) => {
                        setApproverId(event.target.value);
                        setFieldErrors(
                          ({ 'approval.approverId': _dropped, ...rest }) =>
                            rest,
                        );
                      }}
                    >
                      <option value="">Choose the admin…</option>
                      {approvers.map((approver) => (
                        <option key={approver.id} value={approver.id}>
                          {approver.fullName}
                        </option>
                      ))}
                    </select>
                    {fieldErrors['approval.approverId'] ? (
                      <span className="field__error" role="alert">
                        {fieldErrors['approval.approverId']}
                      </span>
                    ) : null}
                  </div>
                  <div className="field">
                    <label htmlFor="approval-pin">Admin PIN</label>
                    <input
                      ref={pinRef}
                      id="approval-pin"
                      className="input return-approval__pin"
                      type="password"
                      inputMode="numeric"
                      autoComplete="off"
                      maxLength={6}
                      value={pin}
                      aria-invalid={
                        fieldErrors['approval.pin'] ? true : undefined
                      }
                      aria-describedby="approval-pin-hint"
                      onChange={(event) => {
                        setPin(event.target.value.replace(/\D/g, ''));
                        setFieldErrors(
                          ({ 'approval.pin': _dropped, ...rest }) => rest,
                        );
                      }}
                    />
                    {fieldErrors['approval.pin'] ? (
                      <span className="field__error" role="alert">
                        {fieldErrors['approval.pin']}
                      </span>
                    ) : null}
                    <span id="approval-pin-hint" className="field__hint">
                      The admin types it. It is checked once and not kept here.
                    </span>
                  </div>
                </>
              )}
            </fieldset>
          ) : null}
          {error ? <Alert tone="error">{error}</Alert> : null}
          <button
            type="submit"
            className={`button button--block ${isVoid ? 'button--danger' : ''}`}
            disabled={pending || !plan || approvers?.length === 0}
          >
            {pending
              ? 'Saving…'
              : isVoid
                ? `Void bill${plan ? ` · ${formatMoney(plan.amount)}` : ''}`
                : `Refund${plan ? ` ${formatMoney(plan.amount)}` : ''}`}
          </button>
          <p className="field__hint">
            {isVoid
              ? `Bill ${formatBillNumber(sale.number)} is cancelled and its stock handled as chosen. This cannot be undone.`
              : 'This cannot be undone. A slip prints once it is saved.'}
          </p>
        </div>
      </div>
    </form>
  );
}

/** After saving: what to hand over, the slip, and the way back. */
function ReturnDone({
  sale,
  saleReturn,
  settings,
  slip,
  onPrintAgain,
}: {
  sale: SaleDetail;
  saleReturn: SaleReturn;
  settings: ReceiptSettings | null;
  slip: { duplicate: boolean; printedAt?: string } | null;
  onPrintAgain: () => void;
}) {
  const number = formatReturnNumber(saleReturn.number);
  return (
    <div className="sale-layout">
      <div className="card">
        <div className="card__body stack">
          <Alert tone="success">
            {saleReturn.kind === 'void'
              ? `Bill ${formatBillNumber(sale.number)} was voided (${number}).`
              : `Refund ${number} was saved.`}
          </Alert>
          <dl className="details">
            <dt>Given back</dt>
            <dd className="return-summary__total">
              {formatMoney(saleReturn.amount)}
            </dd>
            {toCents(saleReturn.cashBack) > 0 ? (
              <>
                <dt>Hand over in cash</dt>
                <dd>
                  <strong>{formatMoney(saleReturn.cashBack)}</strong>
                </dd>
              </>
            ) : null}
            {toCents(saleReturn.cardBack) > 0 ? (
              <>
                <dt>Back to the card</dt>
                <dd>
                  <strong>{formatMoney(saleReturn.cardBack)}</strong>
                  <span className="muted"> · on the card machine</span>
                </dd>
              </>
            ) : null}
            {toCents(saleReturn.creditBack) > 0 ? (
              <>
                <dt>Off the account</dt>
                <dd>
                  {formatMoney(saleReturn.creditBack)}
                  {saleReturn.customerBalanceAfter !== null
                    ? ` · ${sale.customer?.name ?? 'The customer'} now owes ${formatMoney(saleReturn.customerBalanceAfter)}`
                    : ''}
                </dd>
              </>
            ) : null}
            <dt>Reason</dt>
            <dd>{saleReturn.reason}</dd>
            {saleReturn.approvedBy ? (
              <>
                <dt>Approved by</dt>
                <dd>{saleReturn.approvedBy.fullName}</dd>
              </>
            ) : null}
          </dl>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="button" onClick={onPrintAgain}>
              <IconPrinter size={16} stroke={1.75} aria-hidden="true" />
              Print slip again
            </button>
            <Link
              href={`/sales/${sale.id}`}
              className="button button--secondary"
            >
              Back to bill
            </Link>
            <Link href="/sales" className="button button--secondary">
              Sales
            </Link>
          </div>
        </div>
      </div>
      <div className="card">
        <div className="card__header">
          <h2>Slip</h2>
          <span className="muted" style={{ fontSize: 13 }}>
            Copies say DUPLICATE
          </span>
        </div>
        <div className="receipt-paper">
          <ReturnSlip sale={sale} saleReturn={saleReturn} settings={settings} />
        </div>
      </div>
      {slip ? (
        <PrintArea>
          <ReturnSlip
            sale={sale}
            saleReturn={saleReturn}
            settings={settings}
            duplicate={slip.duplicate}
            printedAt={slip.printedAt}
          />
        </PrintArea>
      ) : null}
    </div>
  );
}
