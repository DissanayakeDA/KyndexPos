import { z } from 'zod';
import { fromCents, toCents } from './money';

/**
 * The cash in the till's drawer: the notes and coins it is counted in, and
 * the cash that comes in and goes out of it. What should be in the drawer is
 * what was there at the start, plus cash that came in, less cash that went
 * out. Shifts (see `./shifts`) count it at their start and end.
 */

/** Sri Lankan notes, largest first. */
export const CASH_NOTES = [5000, 1000, 500, 100, 50, 20] as const;
/** Sri Lankan coins, largest first. */
export const CASH_COINS = [10, 5, 2, 1] as const;
export const CASH_DENOMINATIONS = [...CASH_NOTES, ...CASH_COINS] as const;
export type CashDenomination = (typeof CASH_DENOMINATIONS)[number];
export type DenominationKey = `${CashDenomination}`;

/** How many of each note and coin, for example `{ "5000": 3, "100": 12 }`. */
export type DenominationCounts = Partial<Record<DenominationKey, number>>;

const DENOMINATION_KEYS = CASH_DENOMINATIONS.map(String) as [
  DenominationKey,
  ...DenominationKey[],
];

export const denominationCountsSchema = z.partialRecord(
  z.enum(DENOMINATION_KEYS),
  z
    .number('Enter how many')
    .int('Enter a whole number')
    .min(0, 'Enter how many, or leave it empty')
    .max(100_000, 'Check this number'),
);

/** The cash counted, in cents, from how many of each note and coin. */
export function countedCents(counts: DenominationCounts): number {
  return CASH_DENOMINATIONS.reduce(
    (sum, value) => sum + value * 100 * (counts[`${value}`] ?? 0),
    0,
  );
}

/** The notes and coins there are any of, to keep with a count. */
export function nonZeroCounts(counts: DenominationCounts): DenominationCounts {
  const kept: DenominationCounts = {};
  for (const value of CASH_DENOMINATIONS) {
    const many = counts[`${value}`] ?? 0;
    if (many > 0) kept[`${value}`] = many;
  }
  return kept;
}

/** Cash that came into the drawer or went out of it in a period. */
export interface DrawerFlows {
  /** Cash taken on bills, after change was given. */
  salesCash: string;
  /** Cash given back by voids and refunds. */
  refundsCash: string;
  /** Cash customers paid off their accounts. */
  customerPayments: string;
  /** Cash paid to suppliers, with a GRN or from their account. */
  supplierPayments: string;
  /** Cash put in: float, change, cash from the owner. */
  cashIn: string;
  /** Cash taken out: expenses, cash the owner took, bank deposits. */
  cashOut: string;
}

export const NO_FLOWS: DrawerFlows = {
  salesCash: '0.00',
  refundsCash: '0.00',
  customerPayments: '0.00',
  supplierPayments: '0.00',
  cashIn: '0.00',
  cashOut: '0.00',
};

/** What came in less what went out, in cents. Can be below zero. */
export function netFlowCents(flows: DrawerFlows): number {
  return (
    toCents(flows.salesCash) -
    toCents(flows.refundsCash) +
    toCents(flows.customerPayments) -
    toCents(flows.supplierPayments) +
    toCents(flows.cashIn) -
    toCents(flows.cashOut)
  );
}

/** Whether any cash came in or went out at all. */
export function anyCashMoved(flows: DrawerFlows): boolean {
  return (Object.keys(NO_FLOWS) as (keyof DrawerFlows)[]).some(
    (key) => toCents(flows[key]) !== 0,
  );
}

/** What should be in the drawer: what was there at the start plus the net flow. */
export function expectedInDrawer(opening: string, flows: DrawerFlows): string {
  return fromCents(toCents(opening) + netFlowCents(flows));
}
