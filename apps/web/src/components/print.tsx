'use client';

import { type ReactNode, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';

const noSubscription = () => () => undefined;

/** True in the browser, false while rendering on the server. */
function useInBrowser(): boolean {
  return useSyncExternalStore(
    noSubscription,
    () => true,
    () => false,
  );
}

/**
 * Renders its children only on paper. They are placed outside the app, and the
 * print styles hide everything else, so a receipt prints alone at 80mm.
 */
export function PrintArea({ children }: { children: ReactNode }) {
  const inBrowser = useInBrowser();
  return inBrowser
    ? createPortal(<div className="print-root">{children}</div>, document.body)
    : null;
}

/** Opens the print dialog once the page has drawn what is to be printed. */
export function printSoon(): void {
  requestAnimationFrame(() => requestAnimationFrame(() => window.print()));
}
