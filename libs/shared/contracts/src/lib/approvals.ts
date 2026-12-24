import { z } from 'zod';

/**
 * Admin approval at the till. Cashiers who may not void or refund on their own
 * can still do it when an admin of the shop approves with their approval PIN.
 * The PIN is only for approving: it does not sign anyone in.
 */

/** Wrong PINs in a row before the PIN locks. */
export const APPROVAL_PIN_MAX_TRIES = 5;
/** How long a PIN stays locked after too many wrong tries. */
export const APPROVAL_PIN_LOCK_MINUTES = 15;

export const APPROVAL_PIN_HINT =
  '4 to 6 digits. Not one digit repeated (1111) or a run like 1234.';

/** One digit repeated, or digits counting up or down by one (1234, 9876). */
export function isWeakPin(pin: string): boolean {
  const digits = [...pin].map(Number);
  const steps = digits.slice(1).map((digit, index) => digit - digits[index]);
  return (
    steps.every((step) => step === 0) ||
    steps.every((step) => step === 1) ||
    steps.every((step) => step === -1)
  );
}

const pinFormat = z
  .string('Enter a PIN')
  .regex(/^\d{4,6}$/, 'Use 4 to 6 digits');

/** A new PIN: also refuses ones that are easy to guess. */
export const approvalPinSchema = pinFormat.refine(
  (pin) => !isWeakPin(pin),
  'Too easy to guess. Avoid 1111 or 1234.',
);

export const setApprovalPinRequestSchema = z.object({
  pin: approvalPinSchema,
  /** The admin's sign-in password, so a session left open cannot set a PIN. */
  currentPassword: z
    .string('Enter your password')
    .min(1, 'Enter your password'),
});
export type SetApprovalPinRequest = z.infer<typeof setApprovalPinRequestSchema>;

/** Sent with a void or refund by a cashier who needs an admin's approval. */
export const approvalSchema = z.object({
  approverId: z.uuid('Choose the admin who approves'),
  pin: z
    .string('Enter the admin’s PIN')
    .regex(/^\d{4,6}$/, 'Enter the admin’s 4 to 6 digit PIN'),
});
export type Approval = z.infer<typeof approvalSchema>;

/** An admin who can approve at the till: one with a PIN set. */
export interface Approver {
  id: string;
  fullName: string;
}

/** The signed-in user's approval PIN, for their account page. */
export interface ApprovalPinStatus {
  /** Only shop admins approve. */
  canApprove: boolean;
  set: boolean;
  setAt: string | null;
  /** Wrong PINs typed since it was last used or changed. */
  failures: number;
  /** Set while locked after too many wrong tries. */
  lockedUntil: string | null;
}
