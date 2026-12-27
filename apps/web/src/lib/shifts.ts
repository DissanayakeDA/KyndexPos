import {
  CASH_DENOMINATIONS,
  type DenominationCounts,
  type DenominationKey,
  type Permission,
  type ShiftStatus,
} from '@kyndex-pos/shared-contracts';

interface ShiftUser {
  id: string;
  permissions: readonly Permission[];
}

/**
 * Whether the user may use the till now. Cashiers bill only on their own
 * shift; those who manage the drawer (`cash:manage`) may at any time.
 */
export type TillAccess =
  | { kind: 'open' }
  /** No shift is open: the cashier starts one first. */
  | { kind: 'start' }
  /** Another cashier's shift is open. */
  | { kind: 'other'; cashierName: string | null };

export function tillAccess(user: ShiftUser, status: ShiftStatus): TillAccess {
  if (user.permissions.includes('cash:manage')) return { kind: 'open' };
  if (!status.open) return { kind: 'start' };
  if (status.open.cashier?.id === user.id) return { kind: 'open' };
  return { kind: 'other', cashierName: status.open.cashier?.fullName ?? null };
}

export interface ShiftLink {
  href: string;
  label: 'Start shift' | 'End shift';
}

/**
 * The till's link to start the user's shift, or to end it. None while another
 * cashier's shift is open: that is ended from Shifts.
 */
export function shiftLink(
  user: ShiftUser,
  status: ShiftStatus,
): ShiftLink | null {
  if (!status.open) return { href: '/shifts/start', label: 'Start shift' };
  if (status.open.cashier?.id === user.id)
    return {
      href: `/shifts/${encodeURIComponent(status.open.id)}/end`,
      label: 'End shift',
    };
  return null;
}

/** How many of each note and coin, as typed. */
export type CountTexts = Partial<Record<DenominationKey, string>>;

/** How many of a note typed, or null while it is not a whole number. */
export function typedCount(text: string): number | null {
  const trimmed = text.trim();
  if (trimmed === '') return 0;
  return /^\d{1,6}$/.test(trimmed) ? Number(trimmed) : null;
}

/**
 * The notes and coins typed, those there are any of, and a problem for each
 * that is not a whole number, by field (`counts.100`).
 */
export function readCounts(texts: CountTexts): {
  counts: DenominationCounts;
  problems: Record<string, string>;
} {
  const counts: DenominationCounts = {};
  const problems: Record<string, string> = {};
  for (const value of CASH_DENOMINATIONS) {
    const many = typedCount(texts[`${value}`] ?? '');
    if (many === null) problems[`counts.${value}`] = 'Enter a whole number';
    else if (many > 0) counts[`${value}`] = many;
  }
  return { counts, problems };
}
