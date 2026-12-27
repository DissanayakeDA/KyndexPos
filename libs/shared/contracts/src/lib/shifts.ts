import { z } from 'zod';
import type { CashMovement } from './cash';
import {
  type DenominationCounts,
  denominationCountsSchema,
  type DrawerFlows,
} from './drawer';
import { type Paginated, paginationQuerySchema } from './pagination';

/**
 * A cashier's shift at the till. It starts with the cash in the drawer: the
 * cashier counts it, or takes over what the cashier before counted at the end
 * of their shift. It ends with a count of the drawer, which is checked against
 * what should be there: the cash at the start, plus cash that came in, less
 * cash that went out. That count is the next shift's cash at the start.
 *
 * One shift is open at a time per shop. Cashiers bill only on their own shift;
 * those who manage the drawer (`cash:manage`) may at any time. Cashiers count
 * blind: only those who manage the drawer see what should have been there.
 */

export const startShiftRequestSchema = z
  .object({
    /** Made by the screen for each start, so one sent twice starts once. */
    clientRef: z.uuid(),
    /** How many of each note and coin are in the drawer at the start. */
    counts: denominationCountsSchema.optional(),
    /**
     * Start with what this shift counted at its end, without counting again.
     * Only for the last shift, when it ended today and no cash moved since.
     */
    takeOverFrom: z.uuid().optional(),
  })
  .refine(
    (request) =>
      (request.counts === undefined) !== (request.takeOverFrom === undefined),
    {
      path: ['counts'],
      message: 'Count the drawer, or start with the last count',
    },
  );
export type StartShiftRequest = z.infer<typeof startShiftRequestSchema>;
export type StartShiftInput = z.input<typeof startShiftRequestSchema>;

export const endShiftRequestSchema = z.object({
  /** Made by the screen for each end, so one sent twice ends once. */
  clientRef: z.uuid(),
  /** How many of each note and coin are in the drawer at the end. */
  counts: denominationCountsSchema,
  note: z
    .string()
    .trim()
    .max(300, 'Note must be at most 300 characters')
    .optional(),
});
export type EndShiftRequest = z.infer<typeof endShiftRequestSchema>;
export type EndShiftInput = z.input<typeof endShiftRequestSchema>;

export const listShiftsQuerySchema = paginationQuerySchema.extend({
  /** Super admins only. */
  shopId: z.uuid().optional(),
  /** Those who manage the drawer: one cashier's shifts. */
  userId: z.uuid().optional(),
});
export type ListShiftsQuery = z.infer<typeof listShiftsQuerySchema>;

/* ── Responses ─────────────────────────────────────────────────────────────── */

export interface ShiftPerson {
  id: string;
  fullName: string;
}

/**
 * What should be in the drawer, and the count less that: above zero is over,
 * below zero is short. Only for those who manage the drawer.
 */
export interface ShiftFigures extends DrawerFlows {
  expected: string;
  /** Null while the shift is open: it has not been counted yet. */
  difference: string | null;
}

export interface Shift {
  id: string;
  shop: { id: string; name: string };
  /** The cashier whose shift it is. */
  cashier: ShiftPerson | null;
  openedAt: string;
  /** The cash in the drawer at the start. */
  opening: string;
  openingCounts: DenominationCounts;
  /** Started with the last shift's count, without counting again. */
  takenOver: boolean;
  /**
   * Only for those who manage the drawer: what the last shift counted plus
   * cash moved since, and the count at the start less that. Null for a shop's
   * first shift.
   */
  openingCheck: { expected: string; difference: string } | null;
  closedAt: string | null;
  closedBy: ShiftPerson | null;
  /** The cash counted at the end. */
  counted: string | null;
  closingCounts: DenominationCounts | null;
  note: string | null;
  /**
   * Only for those who manage the drawer: so far while the shift is open (in
   * a list, null until it ends), and against the count once it has ended.
   */
  figures: ShiftFigures | null;
}

export type ShiftList = Paginated<Shift>;

/* ── The shift report ─────────────────────────────────────────────────────── */

/** The bills saved on the drawer during a shift, those voided since included. */
export interface ShiftBills {
  count: number;
  /** What they came to, after discounts and round off. */
  total: string;
  discounts: string;
  /** Waived off bills, such as 151 → 150. */
  roundOff: string;
  /** How they were paid: these add up to `total`. */
  cash: string;
  card: string;
  /** Left owing on customers' accounts. */
  credit: string;
}

/** Voids and refunds made during a shift, of bills from any day. */
export interface ShiftReturns {
  voids: number;
  voidsAmount: string;
  refunds: number;
  refundsAmount: string;
  /** How the money went back: these add up to the two amounts. */
  cash: string;
  card: string;
  /** Taken off customers' accounts. */
  credit: string;
}

/** Money paid on accounts during a shift. */
export interface ShiftPayments {
  /** Customers paying what they owe: in cash, into the drawer… */
  customersCash: string;
  /** …and by card. */
  customersCard: string;
  /** Paid to suppliers in cash, from the drawer. */
  suppliersCash: string;
}

/**
 * An ended shift's report, to print: what happened on the drawer from its
 * start to its end. As on screen, `shift.figures` (what should have been in
 * the drawer, and over or short) is only for those who manage the drawer.
 */
export interface ShiftReport {
  shift: Shift;
  bills: ShiftBills;
  returns: ShiftReturns;
  payments: ShiftPayments;
  /** Cash put in and taken out, in the order it happened. */
  movements: CashMovement[];
}

/** The till's drawer now: whose shift is open, or how the next one can start. */
export interface ShiftStatus {
  shop: { id: string; name: string };
  open: {
    id: string;
    cashier: ShiftPerson | null;
    openedAt: string;
  } | null;
  /**
   * When no shift is open: the last shift's count at its end, if the next
   * shift can start with it without counting (it ended today, and no cash
   * came in or went out since).
   */
  takeOver: {
    shiftId: string;
    cashier: ShiftPerson | null;
    closedAt: string;
    counted: string;
  } | null;
}
