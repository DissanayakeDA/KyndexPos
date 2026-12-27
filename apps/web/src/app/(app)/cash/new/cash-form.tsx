'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useRef, useState, useTransition } from 'react';
import {
  type Approver,
  CASH_MOVEMENT_REASON_LABELS,
  CASH_MOVEMENT_TYPE_LABELS,
  CASH_REASON_HINTS,
  CASH_REASONS_BY_TYPE,
  type CashMovementReason,
  type CashMovementType,
  moneySchema,
  reasonFits,
  recordCashMovementRequestSchema,
} from '@kyndex-pos/shared-contracts';
import { ApprovalFields } from '../../../../components/approval-fields';
import { Alert, formatMoney } from '../../../../components/ui';
import { firstApprover, missingApproval } from '../../../../lib/approval';
import { issueMap } from '../../../../lib/issues';
import { recordCashMovementAction } from '../actions';

/** Cash out first: it is what the till needs most often. */
const TYPES: readonly CashMovementType[] = ['out', 'in'];

const amountSchema = moneySchema('the amount');

/** The amount typed, as "900.00", or null while it is not an amount. */
function typedAmount(text: string): string | null {
  const parsed = amountSchema.safeParse(text.trim());
  return parsed.success && Number(parsed.data) > 0 ? parsed.data : null;
}

/**
 * Cash put into the drawer or taken out of it. Cashiers who may not do it on
 * their own get an admin's approval box: the admin picks their name and types
 * their PIN on this screen.
 */
export function CashForm({
  initialType,
  approvers,
}: {
  initialType: CashMovementType;
  /** Admins who can approve, when the user needs approval. Null otherwise. */
  approvers: Approver[] | null;
}) {
  const router = useRouter();
  const [clientRef] = useState(() => crypto.randomUUID());
  const [type, setType] = useState(initialType);
  const [reason, setReason] = useState<CashMovementReason>(
    () => CASH_REASONS_BY_TYPE[initialType][0] ?? 'other',
  );
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [approverId, setApproverId] = useState(() => firstApprover(approvers));
  const [pin, setPin] = useState('');
  const pinRef = useRef<HTMLInputElement>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const value = typedAmount(amount);
  const isOut = type === 'out';
  const drop = (...keys: string[]) =>
    setFieldErrors((current) => {
      const next = { ...current };
      for (const key of keys) delete next[key];
      return next;
    });

  const chooseType = (next: CashMovementType) => {
    setType(next);
    if (!reasonFits(next, reason))
      setReason(CASH_REASONS_BY_TYPE[next][0] ?? 'other');
    drop('type', 'reason');
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    const fields = { clientRef, type, reason, amount: amount.trim(), note };
    const checked = recordCashMovementRequestSchema.safeParse(fields);
    const problems = {
      ...(checked.success ? {} : issueMap(checked.error.issues)),
      ...(approvers ? missingApproval(approverId, pin) : {}),
    };
    if (Object.keys(problems).length > 0) {
      setFieldErrors(problems);
      setError(
        Object.keys(problems).every((key) => key.startsWith('approval.'))
          ? 'An admin must approve this with their PIN'
          : 'Check the highlighted fields',
      );
      return;
    }
    const approval = approvers ? { approverId, pin } : undefined;
    // The PIN is used once: never kept on screen after it is sent.
    setPin('');
    startTransition(async () => {
      const result = await recordCashMovementAction({ ...fields, approval });
      if (!result.ok) {
        setError(result.error);
        setFieldErrors(result.fieldErrors ?? {});
        if (result.fieldErrors?.['approval.pin']) pinRef.current?.focus();
        return;
      }
      router.push(`/cash?recorded=${encodeURIComponent(result.data.id)}`);
    });
  };

  const hint = CASH_REASON_HINTS[type][reason];
  return (
    <form className="card card__body cash-form" onSubmit={submit} noValidate>
      <div
        className="till-tier till-tier--wrap"
        role="group"
        aria-label="Cash in or out"
      >
        {TYPES.map((option) => (
          <button
            key={option}
            type="button"
            className="till-tier__option"
            aria-pressed={type === option}
            onClick={() => chooseType(option)}
          >
            {CASH_MOVEMENT_TYPE_LABELS[option]}
          </button>
        ))}
      </div>

      <div className="field">
        <label htmlFor="cash-amount">
          {isOut ? 'Amount taken out' : 'Amount put in'}
        </label>
        <input
          id="cash-amount"
          className="input cash-form__amount"
          inputMode="decimal"
          autoComplete="off"
          autoFocus
          placeholder="0.00"
          value={amount}
          aria-invalid={fieldErrors['amount'] ? true : undefined}
          onChange={(event) => {
            setAmount(event.target.value);
            drop('amount');
          }}
        />
        {fieldErrors['amount'] ? (
          <span className="field__error">{fieldErrors['amount']}</span>
        ) : null}
      </div>

      <div className="field">
        <span className="field__label" id="cash-reason-label">
          Reason
        </span>
        <div
          className="till-tier till-tier--wrap"
          role="group"
          aria-labelledby="cash-reason-label"
        >
          {CASH_REASONS_BY_TYPE[type].map((option) => (
            <button
              key={option}
              type="button"
              className="till-tier__option"
              aria-pressed={reason === option}
              onClick={() => {
                setReason(option);
                drop('reason');
              }}
            >
              {CASH_MOVEMENT_REASON_LABELS[option]}
            </button>
          ))}
        </div>
        {fieldErrors['reason'] ? (
          <span className="field__error">{fieldErrors['reason']}</span>
        ) : hint ? (
          <span className="field__hint">{hint}</span>
        ) : null}
      </div>

      <div className="field">
        <label htmlFor="cash-note">What it was for</label>
        <input
          id="cash-note"
          className="input"
          autoComplete="off"
          maxLength={200}
          placeholder={
            isOut ? 'For example: lunch for 3 staff' : 'For example: change'
          }
          value={note}
          aria-invalid={fieldErrors['note'] ? true : undefined}
          onChange={(event) => {
            setNote(event.target.value);
            drop('note');
          }}
        />
        {fieldErrors['note'] ? (
          <span className="field__error">{fieldErrors['note']}</span>
        ) : (
          <span className="field__hint">
            Shown in the list of cash in and out, and in the activity log.
          </span>
        )}
      </div>

      {approvers ? (
        <ApprovalFields
          approvers={approvers}
          approverId={approverId}
          pin={pin}
          errors={fieldErrors}
          pinRef={pinRef}
          onApproverChange={(id) => {
            setApproverId(id);
            drop('approval.approverId');
          }}
          onPinChange={(digits) => {
            setPin(digits);
            drop('approval.pin');
          }}
        />
      ) : null}

      {error ? <Alert tone="error">{error}</Alert> : null}

      <div className="row cash-form__actions">
        <Link href="/cash" className="button button--secondary">
          Cancel
        </Link>
        <button
          type="submit"
          className="button"
          disabled={pending || approvers?.length === 0}
        >
          {pending
            ? 'Saving…'
            : `${isOut ? 'Take out' : 'Put in'}${value ? ` ${formatMoney(value)}` : ''}`}
        </button>
      </div>
      <p className="field__hint">
        A movement cannot be changed once saved. To put a mistake right, record
        one the other way and say why.
      </p>
    </form>
  );
}
