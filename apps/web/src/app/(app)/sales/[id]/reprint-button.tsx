'use client';

import { IconPrinter } from '@tabler/icons-react';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import type { SaleDetail } from '@kyndex-pos/shared-contracts';
import { PrintArea, printSoon } from '../../../../components/print';
import { Receipt } from '../../../../components/receipt';
import { reprintSaleAction } from '../../pos/actions';

/** Prints the bill again, marked DUPLICATE, and records that it was reprinted. */
export function ReprintButton({ saleId }: { saleId: string }) {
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
      printSoon();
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
          <Receipt sale={copy.sale} duplicate printedAt={copy.printedAt} />
        </PrintArea>
      ) : null}
    </>
  );
}
