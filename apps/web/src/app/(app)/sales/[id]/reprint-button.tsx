'use client';

import { IconPrinter } from '@tabler/icons-react';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import type {
  ReceiptSettings,
  SaleDetail,
  SaleReturn,
} from '@kyndex-pos/shared-contracts';
import { PrintArea, printSoon } from '../../../../components/print';
import { Receipt, ReturnSlip } from '../../../../components/receipt';
import { reprintSaleAction } from '../../pos/actions';

/** Prints the bill again, marked DUPLICATE, and records that it was reprinted. */
export function ReprintButton({
  saleId,
  settings,
}: {
  saleId: string;
  settings: ReceiptSettings | null;
}) {
  const router = useRouter();
  const [copy, setCopy] = useState<{
    sale: SaleDetail;
    printedAt: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const reprint = () =>
    startTransition(async () => {
      const result = await reprintSaleAction(saleId);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setError(null);
      setCopy({ sale: result.data, printedAt: new Date().toISOString() });
      printSoon(() => setCopy(null));
      router.refresh();
    });

  return (
    <>
      <button
        type="button"
        className="button"
        onClick={reprint}
        disabled={pending}
      >
        <IconPrinter size={16} stroke={1.75} aria-hidden="true" />
        {pending ? 'Preparing…' : 'Reprint'}
      </button>
      {error ? (
        <span className="field__error" role="alert">
          {error}
        </span>
      ) : null}
      {copy ? (
        <PrintArea>
          <Receipt
            sale={copy.sale}
            settings={settings}
            duplicate
            printedAt={copy.printedAt}
          />
        </PrintArea>
      ) : null}
    </>
  );
}

/** Prints a void or refund slip again, marked DUPLICATE. */
export function ReturnSlipButton({
  sale,
  saleReturn,
  settings,
  label,
}: {
  sale: SaleDetail;
  saleReturn: SaleReturn;
  settings: ReceiptSettings | null;
  /** For screen readers: which slip. */
  label: string;
}) {
  const [printedAt, setPrintedAt] = useState<string | null>(null);
  return (
    <>
      <button
        type="button"
        className="icon-button"
        title="Print slip"
        aria-label={`Print slip ${label}`}
        onClick={() => {
          setPrintedAt(new Date().toISOString());
          printSoon(() => setPrintedAt(null));
        }}
      >
        <IconPrinter size={16} stroke={1.75} aria-hidden="true" />
      </button>
      {printedAt ? (
        <PrintArea>
          <ReturnSlip
            sale={sale}
            saleReturn={saleReturn}
            settings={settings}
            duplicate
            printedAt={printedAt}
          />
        </PrintArea>
      ) : null}
    </>
  );
}
