import { and, eq, isNull } from 'drizzle-orm';
import { type DatabaseExecutor, schema } from '@kyndex-pos/api-database';
import { ApiError } from '../../common/errors/api-error';
import type { Principal } from '../auth/principal';

const { cashShifts, users } = schema;

/**
 * Cashiers use the till only on their own shift: with no shift open they start
 * one first, and while another cashier's shift is open they wait for it to
 * end. So each shift's cash is the cash of the cashier whose shift it is.
 * Those who manage the drawer (`cash:manage`) may at any time.
 *
 * Writes call it in their transaction after `lockDrawer`, which holds the
 * drawer so no shift starts or ends meanwhile. Writes an admin approves with
 * their PIN may also call it before, outside the transaction, so a cashier
 * off shift is told so before the PIN is checked.
 *
 * `doing` ends the message, as in "…before you can bill".
 */
export async function assertOnShift(
  db: DatabaseExecutor,
  principal: Principal,
  shopId: string,
  doing: string,
): Promise<void> {
  if (principal.permissions.has('cash:manage')) return;
  const [open] = await db
    .select({ cashierId: cashShifts.openedBy, cashierName: users.fullName })
    .from(cashShifts)
    .leftJoin(users, eq(users.id, cashShifts.openedBy))
    .where(and(eq(cashShifts.shopId, shopId), isNull(cashShifts.closedAt)))
    .limit(1);
  if (!open)
    throw ApiError.conflict(
      'SHIFT_REQUIRED',
      `Start your shift first: count the cash in the drawer, then you can ${doing}.`,
    );
  if (open.cashierId !== principal.userId)
    throw ApiError.conflict(
      'OTHER_SHIFT_OPEN',
      open.cashierName
        ? `${open.cashierName}’s shift is open on this drawer. ${open.cashierName} or an admin needs to end it before you can ${doing}.`
        : `Another cashier’s shift is open on this drawer. An admin needs to end it before you can ${doing}.`,
    );
}
