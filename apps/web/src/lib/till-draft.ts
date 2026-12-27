import {
  type Customer,
  PAYMENT_METHODS,
  PRICE_TIERS,
  type PriceTier,
  shopDate,
} from '@kyndex-pos/shared-contracts';
import type { PaymentFields, TillLine } from '../app/(app)/pos/till-math';

/*
 * The bills open on the till, kept in the browser tab while the cashier goes
 * to another page, so they are still there when they come back. A cashier can
 * put a bill aside (the customer went back for something) and ring up the next
 * one. Session storage: it lasts as long as the tab, survives a reload, and is
 * never sent anywhere. Each user and shop has their own, and signing out
 * clears them all.
 */

const PREFIX = 'kyndex:till-draft:';
const VERSION = 2;

/** How many bills a cashier can have open at once. */
export const MAX_OPEN_BILLS = 5;

/** What is on a bill. */
export interface TillDraft {
  /** Kept, so a bill sent just before leaving is not saved twice. */
  clientRef: string;
  tier: PriceTier;
  lines: TillLine[];
  customer: Customer | null;
  roundOffText: string;
  payment: PaymentFields;
  cardReference: string;
}

/** A bill open on the till: the one on screen, or one put aside. */
export interface OpenBill {
  id: string;
  /** Shown as "Bill 1", "Bill 2": the lowest number free when it was opened. */
  number: number;
  /** Null when nothing is on it yet, or it has just been sold. */
  draft: TillDraft | null;
  /** When it last changed, to drop it on a later shop day. */
  savedAt: string;
}

export interface OpenBills {
  /** Never empty. */
  bills: OpenBill[];
  /** The bill on screen. */
  activeId: string;
}

interface Stored extends OpenBills {
  version: number;
}

/** Where a user's bills are kept, at their shop. */
export function tillDraftKey(userId: string, shopId: string): string {
  return `${PREFIX}${userId}:${shopId}`;
}

export function isEmptyBill(bill: OpenBill): boolean {
  return !bill.draft || bill.draft.lines.length === 0;
}

/** One empty bill, for a till with nothing open. */
export function freshBills(id: string, now = new Date()): OpenBills {
  return {
    bills: [{ id, number: 1, draft: null, savedAt: now.toISOString() }],
    activeId: id,
  };
}

export function activeBill(open: OpenBills): OpenBill {
  return open.bills.find((bill) => bill.id === open.activeId) ?? open.bills[0];
}

/** A new bill can be opened while there is room and the one on screen has items. */
export function canOpenBill(open: OpenBills): boolean {
  return open.bills.length < MAX_OPEN_BILLS && !isEmptyBill(activeBill(open));
}

/** Puts the bill on screen aside and opens an empty one. */
export function openBill(
  open: OpenBills,
  id: string,
  now = new Date(),
): OpenBills {
  if (!canOpenBill(open)) return open;
  const used = new Set(open.bills.map((bill) => bill.number));
  let number = 1;
  while (used.has(number)) number += 1;
  return {
    bills: [
      ...open.bills,
      { id, number, draft: null, savedAt: now.toISOString() },
    ],
    activeId: id,
  };
}

/** Shows another open bill. The one left is closed if nothing is on it. */
export function switchBill(open: OpenBills, id: string): OpenBills {
  const current = activeBill(open);
  if (id === current.id || !open.bills.some((bill) => bill.id === id))
    return open;
  return {
    bills: isEmptyBill(current)
      ? open.bills.filter((bill) => bill.id !== current.id)
      : open.bills,
    activeId: id,
  };
}

/** Records what is on a bill now. */
export function updateBill(
  open: OpenBills,
  id: string,
  draft: TillDraft | null,
  now = new Date(),
): OpenBills {
  return {
    ...open,
    bills: open.bills.map((bill) =>
      bill.id === id ? { ...bill, draft, savedAt: now.toISOString() } : bill,
    ),
  };
}

function storage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    // Storage can be turned off in the browser. The till works without it.
    return null;
  }
}

function looksLikeDraft(value: unknown): value is TillDraft {
  if (typeof value !== 'object' || value === null) return false;
  const draft = value as Partial<TillDraft>;
  return (
    typeof draft.clientRef === 'string' &&
    PRICE_TIERS.includes(draft.tier as PriceTier) &&
    Array.isArray(draft.lines) &&
    draft.lines.every(
      (line) =>
        typeof line?.key === 'string' &&
        typeof line.unitPrice === 'string' &&
        typeof line.quantity === 'string' &&
        typeof line.discountText === 'string' &&
        typeof line.product?.id === 'string' &&
        Array.isArray(line.product.batches),
    ) &&
    typeof draft.roundOffText === 'string' &&
    typeof draft.cardReference === 'string' &&
    PAYMENT_METHODS.includes(draft.payment?.method as never) &&
    (draft.customer === null || typeof draft.customer?.id === 'string')
  );
}

function looksLikeBill(value: unknown): value is OpenBill {
  if (typeof value !== 'object' || value === null) return false;
  const bill = value as Partial<OpenBill>;
  return (
    typeof bill.id === 'string' &&
    Number.isInteger(bill.number) &&
    (bill.number ?? 0) > 0 &&
    typeof bill.savedAt === 'string' &&
    (bill.draft === null || looksLikeDraft(bill.draft))
  );
}

function looksLikeStored(value: unknown): value is Stored {
  if (typeof value !== 'object' || value === null) return false;
  const stored = value as Partial<Stored>;
  return (
    stored.version === VERSION &&
    typeof stored.activeId === 'string' &&
    Array.isArray(stored.bills) &&
    stored.bills.every(looksLikeBill)
  );
}

/**
 * The bills left open in this tab, or one empty bill (with `freshId`) when
 * there are none. Bills from an earlier shop day are dropped, and so are empty
 * ones put aside; anything that does not read as bills is ignored.
 */
export function loadOpenBills(
  key: string,
  freshId: string,
  now = new Date(),
): OpenBills {
  const store = storage();
  const text = store?.getItem(key);
  if (!store || !text) return freshBills(freshId, now);
  try {
    const value: unknown = JSON.parse(text);
    if (!looksLikeStored(value)) throw new Error('Not bills');
    const today = shopDate(now);
    const bills = value.bills
      .filter(
        (bill) =>
          shopDate(bill.savedAt) === today &&
          (bill.id === value.activeId || !isEmptyBill(bill)),
      )
      .slice(0, MAX_OPEN_BILLS);
    if (bills.length === 0) throw new Error('Nothing open');
    return {
      bills,
      activeId: bills.some((bill) => bill.id === value.activeId)
        ? value.activeId
        : bills[0].id,
    };
  } catch {
    store.removeItem(key);
    return freshBills(freshId, now);
  }
}

/** Keeps the open bills, or forgets them when nothing is on any of them. */
export function saveOpenBills(key: string, open: OpenBills): void {
  const store = storage();
  if (!store) return;
  try {
    if (open.bills.every(isEmptyBill)) store.removeItem(key);
    else
      store.setItem(
        key,
        JSON.stringify({ ...open, version: VERSION } satisfies Stored),
      );
  } catch {
    // Full or blocked storage: the bills are still on screen, just not kept.
  }
}

/** Forgets every kept bill in this tab. On sign-out. */
export function forgetTillDrafts(): void {
  const store = storage();
  if (!store) return;
  const keys = Array.from({ length: store.length }, (_, index) =>
    store.key(index),
  ).filter((key): key is string => key?.startsWith(PREFIX) ?? false);
  for (const key of keys) store.removeItem(key);
}
