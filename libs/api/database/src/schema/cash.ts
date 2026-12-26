import { sql } from 'drizzle-orm';
import {
  check,
  index,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import {
  CASH_MOVEMENT_TYPES,
  CASH_REASONS_BY_TYPE,
} from '@kyndex-pos/shared-contracts';
import { primaryId } from './columns';
import { cashMovementReasonEnum, cashMovementTypeEnum } from './enums';
import { shops } from './shops';
import { users } from './users';

/** `('float','owner','other')`: the reasons that fit one way, as SQL. */
const reasonsSql = (type: (typeof CASH_MOVEMENT_TYPES)[number]) =>
  sql.raw(`(${CASH_REASONS_BY_TYPE[type].map((r) => `'${r}'`).join(', ')})`);

/**
 * Cash put into the drawer or taken out of it other than by bills. Never
 * changed once saved: a mistake is put right with a movement the other way.
 */
export const cashMovements = pgTable(
  'cash_movements',
  {
    id: primaryId(),
    shopId: uuid()
      .notNull()
      .references(() => shops.id, { onDelete: 'restrict' }),
    type: cashMovementTypeEnum().notNull(),
    reason: cashMovementReasonEnum().notNull(),
    /** Always above zero: `type` says which way it went. */
    amount: numeric({ precision: 14, scale: 2 }).notNull(),
    /** What it was for, in the words of whoever recorded it. */
    note: text().notNull(),
    /** Made by the screen for each movement, so one sent twice is saved once. */
    clientRef: uuid().notNull(),
    createdBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    /** The admin who approved it with their PIN, when a cashier recorded it. */
    approvedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp({ withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex('cash_movements_shop_client_ref_key').on(t.shopId, t.clientRef),
    index('cash_movements_shop_created_idx').on(t.shopId, t.createdAt),
    index('cash_movements_created_by_idx').on(t.createdBy),
    check('cash_movements_amount_positive', sql`${t.amount} > 0`),
    check(
      'cash_movements_reason_fits',
      sql`(${t.type} = 'in' and ${t.reason} in ${reasonsSql('in')}) or (${t.type} = 'out' and ${t.reason} in ${reasonsSql('out')})`,
    ),
  ],
);

export type CashMovementRow = typeof cashMovements.$inferSelect;
