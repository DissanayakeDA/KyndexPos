import { z } from 'zod';
import { calendarDateSchema } from './stock';

/*
 * Cheques the shop issues (to suppliers) and receives (from customers). A
 * cheque counts as paid when it is handed over: if it bounces or is cancelled,
 * its amount is owed again.
 */

export const CHEQUE_DIRECTIONS = ['issued', 'received'] as const;
export type ChequeDirection = (typeof CHEQUE_DIRECTIONS)[number];

export const CHEQUE_STATUSES = [
  /** Not banked or not cleared yet. */
  'pending',
  'cleared',
  'bounced',
  'cancelled',
] as const;
export type ChequeStatus = (typeof CHEQUE_STATUSES)[number];

export const CHEQUE_STATUS_LABELS: Record<ChequeStatus, string> = {
  pending: 'Not cleared yet',
  cleared: 'Cleared',
  bounced: 'Bounced',
  cancelled: 'Cancelled',
};

export const chequeNumberSchema = z
  .string()
  .trim()
  .min(1, 'Enter the cheque number')
  .regex(/^\d{1,12}$/, 'Enter the cheque number in digits only');

export const bankNameSchema = z
  .string()
  .trim()
  .min(1, 'Enter the bank')
  .max(80, 'Bank must be at most 80 characters');

/** A cheque's details, as written on it. */
export const chequeDetailsSchema = z.object({
  number: chequeNumberSchema,
  bank: bankNameSchema,
  /** The date written on the cheque. Later than today for a post-dated cheque. */
  chequeDate: calendarDateSchema('the cheque date'),
});
export type ChequeDetails = z.infer<typeof chequeDetailsSchema>;

/** `YYYY-MM-DD` moved by whole months, as a calendar date. */
function addMonths(date: string, months: number): string {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(Date.UTC(year ?? 0, (month ?? 1) - 1 + months, day ?? 1))
    .toISOString()
    .slice(0, 10);
}

/** Banks in Sri Lanka do not accept a cheque more than 6 months after its date. */
export const CHEQUE_VALID_MONTHS = 6;

/**
 * What is wrong with a cheque dated `chequeDate` handed over on `paidOn`, or
 * null. Post-dated cheques are fine, up to a year ahead.
 */
export function chequeDateProblem(
  chequeDate: string,
  paidOn: string,
): string | null {
  if (chequeDate < addMonths(paidOn, -CHEQUE_VALID_MONTHS))
    return `The cheque is dated more than ${CHEQUE_VALID_MONTHS} months before it was given. Banks will not accept it.`;
  if (chequeDate > addMonths(paidOn, 12))
    return 'Check the cheque date: it is more than a year ahead';
  return null;
}

export interface ChequeSummary {
  id: string;
  number: string;
  bank: string;
  chequeDate: string;
  amount: string;
  status: ChequeStatus;
}
