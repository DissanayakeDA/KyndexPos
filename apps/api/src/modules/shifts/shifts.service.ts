import { Injectable } from '@nestjs/common';
import { and, count, desc, eq, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import {
  type Database,
  type DatabaseExecutor,
  InjectDatabase,
  schema,
} from '@kyndex-pos/api-database';
import {
  anyCashMoved,
  countedCents,
  type DenominationCounts,
  type DrawerFlows,
  type EndShiftRequest,
  expectedInDrawer,
  fromCents,
  type ListShiftsQuery,
  nonZeroCounts,
  type Shift,
  type ShiftFigures,
  type ShiftList,
  type ShiftPerson,
  type ShiftReport,
  type ShiftStatus,
  type StartShiftRequest,
  toCents,
} from '@kyndex-pos/shared-contracts';
import { ApiError } from '../../common/errors/api-error';
import { mapDatabaseError } from '../../common/errors/db-errors';
import { toLimitOffset } from '../../common/http/pagination';
import type { RequestMeta } from '../../common/http/request-meta';
import { AuditService } from '../audit/audit.service';
import { canAccessShop, type Principal } from '../auth/principal';
import { readShopFilter } from '../products/shop-scope';
import { drawerClock, drawerFlows, lockDrawer } from './drawer-flows';
import {
  billsDuring,
  movementsDuring,
  paymentsDuring,
  returnsDuring,
} from './shift-report';

const { cashShifts, shops, users } = schema;
const closers = alias(users, 'closers');

const columns = {
  id: cashShifts.id,
  shopId: cashShifts.shopId,
  shopName: shops.name,
  openedAt: cashShifts.openedAt,
  cashierId: cashShifts.openedBy,
  cashierName: users.fullName,
  opening: cashShifts.opening,
  openingCounts: cashShifts.openingCounts,
  takenOver: cashShifts.takenOver,
  openingExpected: cashShifts.openingExpected,
  closedAt: cashShifts.closedAt,
  closedById: cashShifts.closedBy,
  closedByName: closers.fullName,
  closingCounts: cashShifts.closingCounts,
  salesCash: cashShifts.salesCash,
  refundsCash: cashShifts.refundsCash,
  customerPayments: cashShifts.customerPayments,
  supplierPayments: cashShifts.supplierPayments,
  cashIn: cashShifts.cashIn,
  cashOut: cashShifts.cashOut,
  expected: cashShifts.expected,
  counted: cashShifts.counted,
  note: cashShifts.note,
  closeClientRef: cashShifts.closeClientRef,
};

/**
 * Those who manage the drawer see what should have been in it, and end any
 * cashier's shift. Cashiers count blind, and see only their own shifts.
 */
function managesDrawer(principal: Principal): boolean {
  return principal.permissions.has('cash:manage');
}

/** Shifts are worked at a shop's till: a super admin has no drawer. */
function tillShop(principal: Principal): string {
  if (!principal.shopId)
    throw ApiError.forbidden(
      'FORBIDDEN',
      'Shifts are worked at a shop. Sign in with a shop account.',
    );
  return principal.shopId;
}

/**
 * Cashiers' shifts at the till. A shift starts with the cash in the drawer,
 * counted, or taken over from the shift before when nothing moved since, and
 * ends with a count, which is checked against what should be there.
 */
@Injectable()
export class ShiftsService {
  constructor(
    @InjectDatabase() private readonly db: Database,
    private readonly audit: AuditService,
  ) {}

  /** Whose shift is open on the shop's drawer, or how the next one can start. */
  async status(principal: Principal): Promise<ShiftStatus> {
    const shopId = tillShop(principal);
    const [shop] = await this.db
      .select({ name: shops.name })
      .from(shops)
      .where(eq(shops.id, shopId));
    const status: ShiftStatus = {
      shop: { id: shopId, name: shop?.name ?? '' },
      open: null,
      takeOver: null,
    };
    const last = await this.last(this.db, shopId);
    if (!last) return status;
    const end = endOf(last);
    if (!end)
      return {
        ...status,
        open: {
          id: last.id,
          cashier: person(last.cashierId, last.cashierName),
          openedAt: last.openedAt.toISOString(),
        },
      };

    // The next shift can start with this count only if it is today's and no
    // cash came in or went out since: then the drawer still holds it.
    const { dayStart } = await drawerClock(this.db);
    if (end.closedAt < dayStart) return status;
    if (anyCashMoved(await drawerFlows(this.db, shopId, end.closedAt)))
      return status;
    return {
      ...status,
      takeOver: {
        shiftId: last.id,
        cashier: person(last.cashierId, last.cashierName),
        closedAt: end.closedAt.toISOString(),
        counted: end.counted,
      },
    };
  }

  async list(principal: Principal, query: ListShiftsQuery): Promise<ShiftList> {
    const conditions: SQL[] = [];
    const shopId = readShopFilter(principal, query.shopId);
    if (shopId) conditions.push(eq(cashShifts.shopId, shopId));
    if (!managesDrawer(principal))
      conditions.push(eq(cashShifts.openedBy, principal.userId));
    else if (query.userId)
      conditions.push(eq(cashShifts.openedBy, query.userId));
    const where = conditions.length ? and(...conditions) : undefined;
    const { limit, offset } = toLimitOffset(query);
    const [rows, [{ total }]] = await Promise.all([
      this.select(this.db)
        .where(where)
        .orderBy(desc(cashShifts.openedAt))
        .limit(limit)
        .offset(offset),
      this.db.select({ total: count() }).from(cashShifts).where(where),
    ]);
    const sees = managesDrawer(principal);
    return {
      items: rows.map((row) => toShift(row, sees, null)),
      page: query.page,
      pageSize: query.pageSize,
      total,
    };
  }

  async get(principal: Principal, id: string): Promise<Shift> {
    const row = await this.visible(principal, id);
    const sees = managesDrawer(principal);
    // While it is open, what should be in the drawer so far.
    const live =
      sees && !row.closedAt
        ? await drawerFlows(this.db, row.shopId, row.openedAt)
        : null;
    return toShift(row, sees, live);
  }

  /**
   * An ended shift's report, to print: the bills, voids and refunds, payments,
   * and cash in and out on the drawer from its start to its end. As on screen,
   * only those who manage the drawer see what should have been there. Not for
   * an open shift: cashiers count blind, and the cash so far would tell them.
   */
  async report(principal: Principal, id: string): Promise<ShiftReport> {
    const row = await this.visible(principal, id);
    if (!row.closedAt)
      throw ApiError.conflict(
        'SHIFT_NOT_ENDED',
        'The shift report is ready once the shift has ended.',
      );
    const span = {
      shopId: row.shopId,
      from: row.openedAt,
      until: row.closedAt,
    };
    const [bills, returns, payments, movements] = await Promise.all([
      billsDuring(this.db, span),
      returnsDuring(this.db, span),
      paymentsDuring(this.db, span),
      movementsDuring(this.db, span),
    ]);
    return {
      shift: toShift(row, managesDrawer(principal), null),
      bills,
      returns,
      payments,
      movements,
    };
  }

  /**
   * Starts the caller's shift, with the drawer counted or, if nothing moved
   * since the last shift ended today, with that shift's count. Sending the
   * same start again (same `clientRef`) returns the shift already started.
   */
  async start(
    principal: Principal,
    input: StartShiftRequest,
    meta: RequestMeta,
  ): Promise<Shift> {
    const shopId = tillShop(principal);
    let id: string;
    try {
      id = await this.db.transaction(async (tx) => {
        // Every write that moves cash holds the drawer while it saves, and so
        // does this: each falls wholly before the shift starts, or in it.
        const { now, dayStart } = await lockDrawer(tx, shopId);
        const [existing] = await tx
          .select({ id: cashShifts.id })
          .from(cashShifts)
          .where(
            and(
              eq(cashShifts.shopId, shopId),
              eq(cashShifts.openClientRef, input.clientRef),
            ),
          )
          .limit(1);
        if (existing) return existing.id;

        const last = await this.last(tx, shopId);
        const lastEnd = last ? endOf(last) : null;
        if (last && !lastEnd)
          throw ApiError.conflict(
            'SHIFT_ALREADY_OPEN',
            last.cashierId === principal.userId
              ? 'Your shift is already open.'
              : `${last.cashierName ?? 'Another cashier'}’s shift is open on this drawer. It needs to end before you start yours.`,
          );
        // What should be in the drawer now: the last count, plus cash that
        // came in or went out since. The count at the start is checked
        // against it.
        const since = lastEnd
          ? await drawerFlows(tx, shopId, lastEnd.closedAt, now)
          : null;
        const openingExpected =
          lastEnd && since ? expectedInDrawer(lastEnd.counted, since) : null;

        let opening: string;
        let openingCounts: DenominationCounts;
        const takenOver = input.takeOverFrom !== undefined;
        if (takenOver) {
          if (
            !last ||
            !lastEnd ||
            last.id !== input.takeOverFrom ||
            lastEnd.closedAt < dayStart
          )
            throw ApiError.conflict(
              'DRAWER_CHANGED',
              'That is no longer the drawer’s last count today. Count the drawer to start your shift.',
            );
          if (since && anyCashMoved(since))
            throw ApiError.conflict(
              'DRAWER_CHANGED',
              'Cash came in or went out of the drawer since that count. Count the drawer to start your shift.',
            );
          opening = lastEnd.counted;
          openingCounts = lastEnd.closingCounts;
        } else {
          const counts = input.counts ?? {};
          opening = fromCents(countedCents(counts));
          openingCounts = nonZeroCounts(counts);
        }

        const [saved] = await tx
          .insert(cashShifts)
          .values({
            shopId,
            previousShiftId: last?.id ?? null,
            openedAt: now,
            openedBy: principal.userId,
            opening,
            openingCounts,
            takenOver,
            openingExpected,
            openClientRef: input.clientRef,
          })
          .returning({ id: cashShifts.id });
        await this.audit.record(
          {
            action: 'shift.started',
            actorId: principal.userId,
            shopId,
            targetType: 'shift',
            targetId: saved.id,
            metadata: {
              opening,
              takenOver,
              ...(openingExpected === null
                ? {}
                : {
                    expected: openingExpected,
                    difference: difference(opening, openingExpected),
                  }),
            },
            meta,
          },
          tx,
        );
        return saved.id;
      });
    } catch (error) {
      throw mapDatabaseError(error);
    }
    return this.get(principal, id);
  }

  /**
   * Ends a shift with a count of the drawer, against what should be there:
   * the cash at the start, plus cash that came in, less cash that went out.
   * Cashiers end their own; those who manage the drawer, anyone's. Sending
   * the same end again (same `clientRef`) changes nothing.
   */
  async end(
    principal: Principal,
    id: string,
    input: EndShiftRequest,
    meta: RequestMeta,
  ): Promise<Shift> {
    const shopId = tillShop(principal);
    try {
      await this.db.transaction(async (tx) => {
        // No cash write is half-saved while the drawer is added up.
        const { now } = await lockDrawer(tx, shopId);
        const [shift] = await this.select(tx)
          .where(and(eq(cashShifts.id, id), eq(cashShifts.shopId, shopId)))
          .limit(1);
        if (!shift) throw ApiError.notFound('Shift not found');
        if (!managesDrawer(principal) && shift.cashierId !== principal.userId)
          throw ApiError.forbidden(
            'FORBIDDEN',
            shift.cashierName
              ? `This is ${shift.cashierName}’s shift. Only ${shift.cashierName} or an admin can end it.`
              : 'This is another cashier’s shift. Only an admin can end it.',
          );
        if (shift.closedAt) {
          if (shift.closeClientRef === input.clientRef) return;
          throw ApiError.conflict(
            'SHIFT_ENDED',
            'This shift has already ended.',
          );
        }

        const flows = await drawerFlows(tx, shopId, shift.openedAt, now);
        const expected = expectedInDrawer(shift.opening, flows);
        const counted = fromCents(countedCents(input.counts));
        await tx
          .update(cashShifts)
          .set({
            closedAt: now,
            closedBy: principal.userId,
            closingCounts: nonZeroCounts(input.counts),
            ...flows,
            expected,
            counted,
            note: input.note || null,
            closeClientRef: input.clientRef,
          })
          .where(eq(cashShifts.id, id));
        await this.audit.record(
          {
            action: 'shift.ended',
            actorId: principal.userId,
            shopId,
            targetType: 'shift',
            targetId: id,
            metadata: {
              cashier: shift.cashierName,
              opening: shift.opening,
              expected,
              counted,
              difference: difference(counted, expected),
              note: input.note || null,
            },
            meta,
          },
          tx,
        );
      });
    } catch (error) {
      throw mapDatabaseError(error);
    }
    return this.get(principal, id);
  }

  /**
   * The shop's last shift: open, or the one the next shift follows. Shifts
   * follow one another, so it is the one that started last.
   */
  private async last(db: DatabaseExecutor, shopId: string) {
    const [row] = await this.select(db)
      .where(eq(cashShifts.shopId, shopId))
      .orderBy(desc(cashShifts.openedAt))
      .limit(1);
    return row ?? null;
  }

  /**
   * A shift the caller may see: at a shop they can reach, and their own
   * unless they manage the drawer. Others' are not found, not refused.
   */
  private async visible(principal: Principal, id: string): Promise<ShiftRow> {
    const [row] = await this.select(this.db)
      .where(eq(cashShifts.id, id))
      .limit(1);
    if (
      !row ||
      !canAccessShop(principal, row.shopId) ||
      (!managesDrawer(principal) && row.cashierId !== principal.userId)
    )
      throw ApiError.notFound('Shift not found');
    return row;
  }

  private select(db: DatabaseExecutor) {
    return selectShifts(db);
  }
}

function selectShifts(db: DatabaseExecutor) {
  return db
    .select(columns)
    .from(cashShifts)
    .innerJoin(shops, eq(shops.id, cashShifts.shopId))
    .leftJoin(users, eq(users.id, cashShifts.openedBy))
    .leftJoin(closers, eq(closers.id, cashShifts.closedBy));
}

type ShiftRow = Awaited<ReturnType<typeof selectShifts>>[number];

/** The count at a shift's end, once it has ended. */
function endOf(row: ShiftRow) {
  return row.closedAt && row.counted !== null && row.closingCounts
    ? {
        closedAt: row.closedAt,
        counted: row.counted,
        closingCounts: row.closingCounts,
      }
    : null;
}

/** The cash a shift ended with came in and went out, as saved at its end. */
function savedFlows(row: ShiftRow): DrawerFlows | null {
  const {
    salesCash,
    refundsCash,
    customerPayments,
    supplierPayments,
    cashIn,
    cashOut,
  } = row;
  return salesCash !== null &&
    refundsCash !== null &&
    customerPayments !== null &&
    supplierPayments !== null &&
    cashIn !== null &&
    cashOut !== null
    ? {
        salesCash,
        refundsCash,
        customerPayments,
        supplierPayments,
        cashIn,
        cashOut,
      }
    : null;
}

/** Counted less what should be there: above zero is over, below is short. */
function difference(counted: string, expected: string): string {
  return fromCents(toCents(counted) - toCents(expected));
}

function person(
  id: string | null,
  fullName: string | null,
): ShiftPerson | null {
  return id && fullName ? { id, fullName } : null;
}

/**
 * `sees`: the caller manages the drawer, so sees what should have been there.
 * `live`: for an open shift, the cash moved so far.
 */
function toShift(
  row: ShiftRow,
  sees: boolean,
  live: DrawerFlows | null,
): Shift {
  let figures: ShiftFigures | null = null;
  if (sees) {
    const saved = savedFlows(row);
    if (row.closedAt && saved && row.expected !== null && row.counted !== null)
      figures = {
        ...saved,
        expected: row.expected,
        difference: difference(row.counted, row.expected),
      };
    else if (!row.closedAt && live)
      figures = {
        ...live,
        expected: expectedInDrawer(row.opening, live),
        difference: null,
      };
  }
  return {
    id: row.id,
    shop: { id: row.shopId, name: row.shopName },
    cashier: person(row.cashierId, row.cashierName),
    openedAt: row.openedAt.toISOString(),
    opening: row.opening,
    openingCounts: row.openingCounts,
    takenOver: row.takenOver,
    openingCheck:
      sees && row.openingExpected !== null
        ? {
            expected: row.openingExpected,
            difference: difference(row.opening, row.openingExpected),
          }
        : null,
    closedAt: row.closedAt?.toISOString() ?? null,
    closedBy: person(row.closedById, row.closedByName),
    counted: row.counted,
    closingCounts: row.closingCounts,
    note: row.note,
    figures,
  };
}
