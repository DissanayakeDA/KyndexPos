import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  boolean,
  check,
  index,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import type { DenominationCounts } from '@kyndex-pos/shared-contracts';
import { primaryId } from './columns';
import { shops } from './shops';
import { users } from './users';

const money = () => numeric({ precision: 14, scale: 2 });
const moment = () => timestamp({ withTimezone: true, mode: 'date' });

/**
 * Cashiers' shifts at the till. A shift starts with the cash in the drawer,
 * counted or taken over from the shift before, and ends with a count. At the
 * end it keeps what came in and went out during the shift, and what should
 * have been in the drawer, so later changes do not move it. One shift is open
 * at a time per shop, and each follows the one before.
 */
export const cashShifts = pgTable(
  'cash_shifts',
  {
    id: primaryId(),
    shopId: uuid()
      .notNull()
      .references(() => shops.id, { onDelete: 'restrict' }),
    /** The shift this one follows. Null for the shop's first shift. */
    previousShiftId: uuid().references((): AnyPgColumn => cashShifts.id, {
      onDelete: 'restrict',
    }),
    openedAt: moment().notNull(),
    /** The cashier whose shift it is. */
    openedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    /** The cash in the drawer at the start. */
    opening: money().notNull(),
    /** How many of each note and coin, at the start. */
    openingCounts: jsonb().$type<DenominationCounts>().notNull(),
    /** Started with the last shift's count, without counting again. */
    takenOver: boolean().notNull().default(false),
    /**
     * What should have been in the drawer at the start: what the last shift
     * counted, plus cash moved since. Null for the shop's first shift.
     */
    openingExpected: money(),
    /** Made by the screen for each start, so one sent twice starts once. */
    openClientRef: uuid().notNull(),
    closedAt: moment(),
    closedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    /** How many of each note and coin, at the end. */
    closingCounts: jsonb().$type<DenominationCounts>(),
    salesCash: money(),
    refundsCash: money(),
    customerPayments: money(),
    supplierPayments: money(),
    cashIn: money(),
    cashOut: money(),
    /** What should have been in the drawer at the end. Can be below zero. */
    expected: money(),
    /** The cash counted at the end: the next shift's cash at the start. */
    counted: money(),
    note: text(),
    /** Made by the screen for each end, so one sent twice ends once. */
    closeClientRef: uuid(),
  },
  (t) => [
    uniqueIndex('cash_shifts_shop_open_client_ref_key').on(
      t.shopId,
      t.openClientRef,
    ),
    uniqueIndex('cash_shifts_shop_close_client_ref_key').on(
      t.shopId,
      t.closeClientRef,
    ),
    // One shift open at a time per shop; each shift follows one shift, and a
    // shop has one first shift.
    uniqueIndex('cash_shifts_shop_open_key')
      .on(t.shopId)
      .where(sql`${t.closedAt} is null`),
    uniqueIndex('cash_shifts_previous_key')
      .on(t.previousShiftId)
      .where(sql`${t.previousShiftId} is not null`),
    uniqueIndex('cash_shifts_shop_first_key')
      .on(t.shopId)
      .where(sql`${t.previousShiftId} is null`),
    index('cash_shifts_shop_opened_idx').on(t.shopId, t.openedAt),
    index('cash_shifts_opened_by_idx').on(t.openedBy, t.openedAt),
    // Everything about the end is there once the shift has ended, and none of
    // it before.
    check(
      'cash_shifts_ended_together',
      sql`num_nulls(${t.closedAt}, ${t.closingCounts}, ${t.salesCash}, ${t.refundsCash}, ${t.customerPayments}, ${t.supplierPayments}, ${t.cashIn}, ${t.cashOut}, ${t.expected}, ${t.counted}, ${t.closeClientRef}) in (0, 11)`,
    ),
    check(
      'cash_shifts_amounts_not_negative',
      sql`${t.opening} >= 0 and ${t.salesCash} >= 0 and ${t.refundsCash} >= 0 and ${t.customerPayments} >= 0 and ${t.supplierPayments} >= 0 and ${t.cashIn} >= 0 and ${t.cashOut} >= 0 and ${t.counted} >= 0`,
    ),
    check(
      'cash_shifts_expected_adds_up',
      sql`${t.expected} = ${t.opening} + ${t.salesCash} - ${t.refundsCash} + ${t.customerPayments} - ${t.supplierPayments} + ${t.cashIn} - ${t.cashOut}`,
    ),
    check('cash_shifts_in_order', sql`${t.closedAt} >= ${t.openedAt}`),
    // The first shift has nothing to check its start against; the others do.
    check(
      'cash_shifts_opening_check',
      sql`(${t.previousShiftId} is null) = (${t.openingExpected} is null)`,
    ),
    check(
      'cash_shifts_taken_over_from_previous',
      sql`not ${t.takenOver} or ${t.previousShiftId} is not null`,
    ),
  ],
);

export type CashShiftRow = typeof cashShifts.$inferSelect;
