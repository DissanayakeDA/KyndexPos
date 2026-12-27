'use client';

import { IconPrinter } from '@tabler/icons-react';
import { useState } from 'react';
import type {
  GoodsReceipt,
  ReceiptHeading,
} from '@kyndex-pos/shared-contracts';
import { PrintArea, printSoon } from '../../../components/print';
import { GrnDocument } from './grn-document';

/** Prints the GRN, for the supplier's copy and the shop's file. */
export function PrintGrnButton({
  receipt,
  heading,
}: {
  receipt: GoodsReceipt;
  heading: Pick<ReceiptHeading, 'name' | 'addressLines' | 'phone'>;
}) {
  const [printedAt, setPrintedAt] = useState<string | null>(null);
  return (
    <>
      <button
        type="button"
        className="button"
        onClick={() => {
          setPrintedAt(new Date().toISOString());
          printSoon(() => setPrintedAt(null));
        }}
      >
        <IconPrinter size={16} stroke={1.75} aria-hidden="true" />
        Print
      </button>
      {printedAt ? (
        <PrintArea>
          <GrnDocument
            receipt={receipt}
            heading={heading}
            printedAt={printedAt}
          />
        </PrintArea>
      ) : null}
    </>
  );
}
