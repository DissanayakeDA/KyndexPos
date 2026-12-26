import { z } from 'zod';
import { approvalSchema } from './approvals';
import { toCents } from './money';
import { type Paginated, paginationQuerySchema } from './pagination';
import { moneySchema } from './products';

/**
 * Cash put into the till's drawer or taken out of it other than by bills:
 * change for the float, lunch paid from the drawer, cash the owner takes.
 * Admins (and cashiers given `cash:manage`) do it on their own; other cashiers
 * need an admin of the shop to approve with their PIN.
 */

export const CASH_MOVEMENT_TYPES = ['in', 'out'] as const;
export type CashMovementType = (typeof CASH_MOVEMENT_TYPES)[number];

export const CASH_MOVEMENT_TYPE_LABELS: Record<CashMovementType, string> = {
  in: 'Cash in',
  out: 'Cash out',
};

export const CASH_MOVEMENT_REASONS = [
  'float',
  'expense',
  'owner',
  'bank_deposit',
  'other',
] as const;
export type CashMovementReason = (typeof CASH_MOVEMENT_REASONS)[number];

export const CASH_MOVEMENT_REASON_LABELS: Record<CashMovementReason, string> = {
  float: 'Float or change',
  expense: 'Shop expense',
  owner: 'Owner or admin',
  bank_deposit: 'Bank deposit',
  other: 'Other',
};

/** The reasons that fit each way, in the order the form shows them. */
export const CASH_REASONS_BY_TYPE: Record<
  CashMovementType,
  readonly CashMovementReason[]
> = {
  in: ['float', 'owner', 'other'],
  out: ['expense', 'owner', 'bank_deposit', 'other'],
};

/** What each reason covers, shown under the choice. */
export const CASH_REASON_HINTS: Record<
  CashMovementType,
  Partial<Record<CashMovementReason, string>>
> = {
  in: {
    float:
      'Notes and coins put in to give change, at the start of the day or later.',
    owner: 'Cash the owner or an admin puts in.',
    other: 'Say what it is in the note.',
  },
  out: {
    expense: 'Lunch, tea, transport or small things bought for the shop.',
    owner: 'Cash the owner or an admin takes, for themselves or the business.',
    bank_deposit: 'Cash taken to the bank.',
    other: 'Say what it is in the note.',
  },
};

export function reasonFits(
  type: CashMovementType,
  reason: CashMovementReason,
): boolean {
  return CASH_REASONS_BY_TYPE[type].includes(reason);
}

export const cashNoteSchema = z
  .string('Say what it was for')
  .trim()
  .min(3, 'Say what it was for, in a few words')
  .max(200, 'Note must be at most 200 characters');

export const recordCashMovementRequestSchema = z
  .object({
    /** Made by the screen for each movement, so one sent twice is saved once. */
    clientRef: z.uuid(),
    type: z.enum(CASH_MOVEMENT_TYPES, { error: 'Choose cash in or cash out' }),
    reason: z.enum(CASH_MOVEMENT_REASONS, { error: 'Choose the reason' }),
    amount: moneySchema('the amount').refine(
      (value) => toCents(value) > 0,
      'Enter the amount above zero',
    ),
    note: cashNoteSchema,
    /**
     * An admin's approval, for cashiers who may not move cash on their own.
     * Ignored for those who may.
     */
    approval: approvalSchema.optional(),
  })
  .superRefine((request, ctx) => {
    if (!reasonFits(request.type, request.reason))
      ctx.addIssue({
        code: 'custom',
        path: ['reason'],
        message:
          request.type === 'in'
            ? 'Choose a reason for cash in'
            : 'Choose a reason for cash out',
      });
  });
export type RecordCashMovementRequest = z.infer<
  typeof recordCashMovementRequestSchema
>;
export type RecordCashMovementInput = z.input<
  typeof recordCashMovementRequestSchema
>;

const dateSchema = z.iso.date({ error: 'Enter a date' });

export const listCashMovementsQuerySchema = paginationQuerySchema.extend({
  /** Dates in the shop's time zone, inclusive. */
  from: dateSchema.optional(),
  to: dateSchema.optional(),
  type: z.enum(CASH_MOVEMENT_TYPES).optional(),
  reason: z.enum(CASH_MOVEMENT_REASONS).optional(),
  /** Who recorded it. Only for people who see every movement. */
  userId: z.uuid().optional(),
  /** Super admins only. */
  shopId: z.uuid().optional(),
});
export type ListCashMovementsQuery = z.infer<
  typeof listCashMovementsQuerySchema
>;

/* ── Responses ─────────────────────────────────────────────────────────────── */

export interface CashMovement {
  id: string;
  shop: { id: string; name: string };
  type: CashMovementType;
  reason: CashMovementReason;
  /** Always above zero: `type` says which way it went. */
  amount: string;
  note: string;
  createdAt: string;
  createdBy: { id: string; fullName: string } | null;
  /** The admin who approved it with their PIN, when a cashier recorded it. */
  approvedBy: { id: string; fullName: string } | null;
}

/** Totals of every movement that matches the filters, not just this page. */
export interface CashMovementTotals {
  cashIn: string;
  cashOut: string;
  countIn: number;
  countOut: number;
}

export interface CashMovementList extends Paginated<CashMovement> {
  totals: CashMovementTotals;
}
