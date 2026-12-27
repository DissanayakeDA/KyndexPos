'use client';

import { IconPrinter } from '@tabler/icons-react';
import { useState, useTransition } from 'react';
import type {
  ReceiptSettings,
  ShiftReport,
} from '@kyndex-pos/shared-contracts';
import { PrintArea, printSoon } from '../../../../components/print';
import { ShiftReportSlip } from '../../../../components/receipt';
import { shiftReportAction } from '../actions';

/**
 * Prints an ended shift's report again. Read afresh each time: a cashier's
 * copy leaves out what should have been in the drawer, as on screen.
 */
export function PrintShiftReportButton({
  shiftId,
  settings,
}: {
  shiftId: string;
  settings: ReceiptSettings | null;
}) {
  const [copy, setCopy] = useState<{
    report: ShiftReport;
    printedAt: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const print = () =>
    startTransition(async () => {
      const result = await shiftReportAction(shiftId);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setError(null);
      setCopy({ report: result.data, printedAt: new Date().toISOString() });
      printSoon(() => setCopy(null));
    });

  return (
    <>
      <button
        type="button"
        className="button button--secondary"
        onClick={print}
        disabled={pending}
      >
        <IconPrinter size={16} stroke={1.75} aria-hidden="true" />
        {pending ? 'Preparing…' : 'Print report'}
      </button>
      {error ? (
        <span className="field__error" role="alert">
          {error}
        </span>
      ) : null}
      {copy ? (
        <PrintArea>
          <ShiftReportSlip
            report={copy.report}
            settings={settings}
            printedAt={copy.printedAt}
          />
        </PrintArea>
      ) : null}
    </>
  );
}
