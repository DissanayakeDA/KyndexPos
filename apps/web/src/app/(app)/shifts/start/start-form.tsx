'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useState, useTransition } from 'react';
import {
  countedCents,
  fromCents,
  type ShiftStatus,
  type StartShiftInput,
  toCents,
} from '@kyndex-pos/shared-contracts';
import { DenominationCounter } from '../../../../components/denomination-counter';
import { differenceText } from '../../../../components/drawer';
import { formatBillTime } from '../../../../components/receipt';
import { Alert, formatMoney } from '../../../../components/ui';
import { type CountTexts, readCounts } from '../../../../lib/shifts';
import { startShiftAction } from '../actions';

/**
 * Starting a shift: count the drawer, or, when nothing moved since the last
 * shift ended today, start with what was counted then.
 */
export function StartForm({ takeOver }: { takeOver: ShiftStatus['takeOver'] }) {
  const router = useRouter();
  const [clientRef] = useState(() => crypto.randomUUID());
  const [texts, setTexts] = useState<CountTexts>({});
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const { counts } = readCounts(texts);
  const counted = fromCents(countedCents(counts));
  const typed = Object.keys(counts).length > 0;
  const lastName = takeOver?.cashier?.fullName ?? null;

  const send = (input: StartShiftInput) => {
    setError(null);
    startTransition(async () => {
      const result = await startShiftAction(input);
      if (!result.ok) {
        setError(result.error);
        setFieldErrors(result.fieldErrors ?? {});
        // Cash may have moved, or a shift started: fetch the drawer again.
        router.refresh();
        return;
      }
      router.push('/pos');
    });
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const { problems } = readCounts(texts);
    if (Object.keys(problems).length > 0) {
      setFieldErrors(problems);
      setError('Check the highlighted fields');
      return;
    }
    send({ clientRef, counts });
  };

  return (
    <form className="drawer-layout" onSubmit={submit} noValidate>
      <DenominationCounter
        title="Count the cash"
        texts={texts}
        fieldErrors={fieldErrors}
        onChange={(key, text) => {
          setTexts((current) => ({ ...current, [key]: text }));
          setFieldErrors((current) => {
            const next = { ...current };
            delete next[`counts.${key}`];
            return next;
          });
        }}
      />

      <div className="card card__body drawer-summary">
        {takeOver ? (
          <div className="shift-takeover">
            <p>
              {lastName ? `${lastName} counted` : 'The last shift counted'}{' '}
              <strong>{formatMoney(takeOver.counted)}</strong> at the end of
              {lastName ? ' their' : ' the'} shift,{' '}
              {formatBillTime(takeOver.closedAt)}. No cash has come in or gone
              out since.
            </p>
            <button
              type="button"
              className="button"
              disabled={pending}
              onClick={() =>
                send({ clientRef, takeOverFrom: takeOver.shiftId })
              }
            >
              Start with {formatMoney(takeOver.counted)}
            </button>
            <p className="muted shift-takeover__or">
              Or count the drawer yourself, and start with what you count.
            </p>
          </div>
        ) : (
          <p className="muted drawer-summary__since">
            Count every note and coin in the drawer: it is the cash your shift
            starts with.
          </p>
        )}

        <div className="drawer-result">
          <div>
            <span className="muted">Counted</span>
            <strong>{formatMoney(counted)}</strong>
          </div>
          {takeOver && typed ? (
            <div>
              <span className="muted">
                Against {lastName ? `${lastName}’s` : 'the last'} count
              </span>
              <span>
                {differenceText(
                  fromCents(toCents(counted) - toCents(takeOver.counted)),
                )}
              </span>
            </div>
          ) : null}
        </div>

        {error ? <Alert tone="error">{error}</Alert> : null}
        <div className="row drawer-summary__actions">
          <Link href="/shifts" className="button button--secondary">
            Cancel
          </Link>
          <button
            type="submit"
            className={takeOver ? 'button button--secondary' : 'button'}
            disabled={pending}
          >
            {pending
              ? 'Starting…'
              : takeOver
                ? 'Start with my count'
                : 'Start shift'}
          </button>
        </div>
      </div>
    </form>
  );
}
