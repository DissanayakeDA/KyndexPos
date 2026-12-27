'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useState, useTransition } from 'react';
import {
  countedCents,
  fromCents,
  type ReceiptSettings,
  type Shift,
  type ShiftReport,
  toCents,
} from '@kyndex-pos/shared-contracts';
import { DenominationCounter } from '../../../../../components/denomination-counter';
import {
  DifferenceBadge,
  DrawerBreakdown,
} from '../../../../../components/drawer';
import { PrintArea, printSoon } from '../../../../../components/print';
import {
  formatBillTime,
  ShiftReportSlip,
} from '../../../../../components/receipt';
import { Alert, formatMoney } from '../../../../../components/ui';
import { type CountTexts, readCounts } from '../../../../../lib/shifts';
import { endShiftAction } from '../../actions';

/**
 * Ending a shift: count the drawer. Cashiers count blind; those who manage
 * the drawer also see what should be there so far (`shift.figures`). Once it
 * has ended, the shift report prints, and then the shift's page opens.
 */
export function EndForm({
  shift,
  cancelHref,
  settings,
}: {
  shift: Shift;
  cancelHref: string;
  /** The shop's receipt settings, for the report's heading. */
  settings: ReceiptSettings | null;
}) {
  const router = useRouter();
  const [clientRef] = useState(() => crypto.randomUUID());
  const [texts, setTexts] = useState<CountTexts>({});
  const [note, setNote] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [printing, setPrinting] = useState<{
    report: ShiftReport;
    printedAt: string;
  } | null>(null);
  const [pending, startTransition] = useTransition();

  const { counts } = readCounts(texts);
  const counted = fromCents(countedCents(counts));
  const figures = shift.figures;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    const { problems } = readCounts(texts);
    if (Object.keys(problems).length > 0) {
      setFieldErrors(problems);
      setError('Check the highlighted fields');
      return;
    }
    startTransition(async () => {
      const result = await endShiftAction(shift.id, {
        clientRef,
        counts,
        note: note.trim() || undefined,
      });
      if (!result.ok) {
        setError(result.error);
        setFieldErrors(result.fieldErrors ?? {});
        router.refresh();
        return;
      }
      const showShift = () =>
        router.push(`/shifts/${encodeURIComponent(shift.id)}?ended=1`);
      const { report } = result.data;
      // Not read: the shift's page can print it.
      if (!report) {
        showShift();
        return;
      }
      setPrinting({ report, printedAt: new Date().toISOString() });
      printSoon(showShift);
    });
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
        {figures ? (
          <>
            <p className="muted drawer-summary__since">
              So far in this shift, since {formatBillTime(shift.openedAt)}.
            </p>
            <DrawerBreakdown
              openingLabel="Cash at the start"
              opening={shift.opening}
              flows={figures}
              expected={figures.expected}
            />
          </>
        ) : (
          <>
            <p className="muted drawer-summary__since">
              Count every note and coin, and leave it all in the drawer: it is
              the next shift’s cash at the start.
            </p>
            <dl className="drawer-sums">
              <div>
                <dt>Cash at the start</dt>
                <dd>{formatMoney(shift.opening)}</dd>
              </div>
            </dl>
          </>
        )}

        <div className="drawer-result">
          <div>
            <span className="muted">Counted</span>
            <strong>{formatMoney(counted)}</strong>
          </div>
          {figures ? (
            <div>
              <span className="muted">Difference</span>
              <DifferenceBadge
                difference={fromCents(
                  toCents(counted) - toCents(figures.expected),
                )}
              />
            </div>
          ) : null}
        </div>

        <div className="field">
          <label htmlFor="shift-note">Note (optional)</label>
          <input
            id="shift-note"
            className="input"
            autoComplete="off"
            maxLength={300}
            placeholder="Anything the next shift or an admin should know"
            value={note}
            aria-invalid={fieldErrors['note'] ? true : undefined}
            onChange={(event) => setNote(event.target.value)}
          />
          {fieldErrors['note'] ? (
            <span className="field__error">{fieldErrors['note']}</span>
          ) : null}
        </div>

        {error ? <Alert tone="error">{error}</Alert> : null}
        <div className="row drawer-summary__actions">
          <Link href={cancelHref} className="button button--secondary">
            Cancel
          </Link>
          <button
            type="submit"
            className="button"
            disabled={pending || printing !== null}
          >
            {pending
              ? 'Ending…'
              : printing
                ? 'Printing…'
                : 'End shift and print'}
          </button>
        </div>
      </div>
      {printing ? (
        <PrintArea>
          <ShiftReportSlip
            report={printing.report}
            settings={settings}
            printedAt={printing.printedAt}
          />
        </PrintArea>
      ) : null}
    </form>
  );
}
