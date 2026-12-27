import { Injectable } from '@nestjs/common';
import { and, count, desc, eq, type SQL, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import {
  type Database,
  type DatabaseExecutor,
  InjectDatabase,
  schema,
} from '@kyndex-pos/api-database';
import {
  type Approver,
  type CashMovement,
  type CashMovementList,
  type CashMovementType,
  type ListCashMovementsQuery,
  type RecordCashMovementRequest,
} from '@kyndex-pos/shared-contracts';
import { ApiError } from '../../common/errors/api-error';
import { toLimitOffset } from '../../common/http/pagination';
import type { RequestMeta } from '../../common/http/request-meta';
import { ApprovalsService } from '../approvals/approvals.service';
import { AuditService } from '../audit/audit.service';
import { canAccessShop, type Principal } from '../auth/principal';
import { lockDrawer } from '../shifts/drawer-flows';
import { assertOnShift } from '../shifts/on-shift';
import { readShopFilter } from '../products/shop-scope';
import { createdBetween } from '../sales/sales.service';

const { cashMovements, shops, users } = schema;
const approvers = alias(users, 'approvers');

const AUDIT_ACTION = {
  in: 'cash.put_in',
  out: 'cash.taken_out',
} as const satisfies Record<CashMovementType, string>;

const columns = {
  id: cashMovements.id,
  shopId: cashMovements.shopId,
  shopName: shops.name,
  type: cashMovements.type,
  reason: cashMovements.reason,
  amount: cashMovements.amount,
  note: cashMovements.note,
  createdAt: cashMovements.createdAt,
  createdById: cashMovements.createdBy,
  createdByName: users.fullName,
  approvedById: cashMovements.approvedBy,
  approvedByName: approvers.fullName,
};

/** People who move cash on their own see the whole shop's; others their own. */
function seesAll(principal: Principal): boolean {
  return principal.permissions.has('cash:manage');
}

/**
 * Cash put into the drawer or taken out of it other than by bills. Admins, and
 * cashiers given `cash:manage`, record it on their own; cashiers who bill need
 * an admin of the shop to approve each one with their PIN.
 */
@Injectable()
export class CashService {
  constructor(
    @InjectDatabase() private readonly db: Database,
    private readonly audit: AuditService,
    private readonly approvals: ApprovalsService,
  ) {}

  async list(
    principal: Principal,
    query: ListCashMovementsQuery,
  ): Promise<CashMovementList> {
    assertCanUse(principal);
    const conditions: SQL[] = createdBetween(
      cashMovements.createdAt,
      query.from,
      query.to,
    );
    const shopId = readShopFilter(principal, query.shopId);
    if (shopId) conditions.push(eq(cashMovements.shopId, shopId));
    if (!seesAll(principal))
      conditions.push(eq(cashMovements.createdBy, principal.userId));
    else if (query.userId)
      conditions.push(eq(cashMovements.createdBy, query.userId));
    if (query.type) conditions.push(eq(cashMovements.type, query.type));
    if (query.reason) conditions.push(eq(cashMovements.reason, query.reason));
    const where = conditions.length ? and(...conditions) : undefined;
    const { limit, offset } = toLimitOffset(query);

    const sumOf = (type: CashMovementType) =>
      sql<string>`coalesce(sum(${cashMovements.amount}) filter (where ${cashMovements.type} = ${type}), 0)::numeric(14,2)::text`;
    const countOf = (type: CashMovementType) =>
      sql<number>`(count(*) filter (where ${cashMovements.type} = ${type}))::int`;
    const [rows, [totals]] = await Promise.all([
      this.select(this.db)
        .where(where)
        .orderBy(desc(cashMovements.createdAt), desc(cashMovements.id))
        .limit(limit)
        .offset(offset),
      this.db
        .select({
          total: count(),
          cashIn: sumOf('in'),
          cashOut: sumOf('out'),
          countIn: countOf('in'),
          countOut: countOf('out'),
        })
        .from(cashMovements)
        .where(where),
    ]);
    return {
      items: rows.map(toMovement),
      page: query.page,
      pageSize: query.pageSize,
      total: totals.total,
      totals: {
        cashIn: totals.cashIn,
        cashOut: totals.cashOut,
        countIn: totals.countIn,
        countOut: totals.countOut,
      },
    };
  }

  async get(principal: Principal, id: string): Promise<CashMovement> {
    assertCanUse(principal);
    const [row] = await this.select(this.db)
      .where(eq(cashMovements.id, id))
      .limit(1);
    if (
      !row ||
      !canAccessShop(principal, row.shopId) ||
      (!seesAll(principal) && row.createdById !== principal.userId)
    )
      throw ApiError.notFound('Cash movement not found');
    return toMovement(row);
  }

  /**
   * Records cash put in or taken out. Sending the same movement again (same
   * `clientRef`) returns the one already saved.
   */
  async record(
    principal: Principal,
    input: RecordCashMovementRequest,
    meta: RequestMeta,
  ): Promise<CashMovement> {
    const shopId = principal.shopId;
    if (!shopId)
      throw ApiError.forbidden(
        'FORBIDDEN',
        'Cash is moved at a shop. Sign in with a shop account.',
      );
    assertCanUse(principal);

    // Cashiers who may not move cash on their own need an admin's PIN.
    // Checked first and on its own, so wrong PINs count even if the movement
    // is refused afterwards.
    let approver: Approver | null = null;
    if (!seesAll(principal)) {
      // Off shift, the cashier is told so before an admin's PIN is asked for.
      await assertOnShift(
        this.db,
        principal,
        shopId,
        'put cash in or take it out',
      );
      if (!input.approval)
        throw ApiError.forbidden(
          'APPROVAL_REQUIRED',
          'An admin must approve this with their PIN',
        );
      approver = await this.approvals.verify(
        principal,
        input.approval,
        {
          action: AUDIT_ACTION[input.type],
          targetType: 'cash_movement',
          targetId: input.clientRef,
        },
        meta,
      );
    }

    const id = await this.db.transaction(async (tx) => {
      // Falls wholly inside a shift or outside it. Movements hold the drawer
      // while they save, so none with this `clientRef` is saved meanwhile.
      const { now } = await lockDrawer(tx, shopId);
      // Sent before: return what was saved then, if it is the same movement.
      const [existing] = await tx
        .select({
          id: cashMovements.id,
          type: cashMovements.type,
          amount: cashMovements.amount,
        })
        .from(cashMovements)
        .where(
          and(
            eq(cashMovements.shopId, shopId),
            eq(cashMovements.clientRef, input.clientRef),
          ),
        )
        .limit(1);
      if (existing) {
        if (existing.type !== input.type || existing.amount !== input.amount)
          throw ApiError.conflict(
            'CONFLICT',
            'This was already saved as a different movement. Reload the page and enter it again.',
          );
        return existing.id;
      }
      await assertOnShift(tx, principal, shopId, 'put cash in or take it out');
      const [saved] = await tx
        .insert(cashMovements)
        .values({
          shopId,
          createdAt: now,
          type: input.type,
          reason: input.reason,
          amount: input.amount,
          note: input.note,
          clientRef: input.clientRef,
          createdBy: principal.userId,
          approvedBy: approver?.id ?? null,
        })
        .returning({ id: cashMovements.id });
      await this.audit.record(
        {
          action: AUDIT_ACTION[input.type],
          actorId: principal.userId,
          shopId,
          targetType: 'cash_movement',
          targetId: saved.id,
          metadata: {
            reason: input.reason,
            amount: input.amount,
            note: input.note,
            ...(approver
              ? { approvedBy: approver.id, approverName: approver.fullName }
              : {}),
          },
          meta,
        },
        tx,
      );
      return saved.id;
    });
    return this.get(principal, id);
  }

  private select(db: DatabaseExecutor) {
    return selectCashMovements(db);
  }
}

/** Cash movements with their shop and people, for `toMovement`. */
export function selectCashMovements(db: DatabaseExecutor) {
  return db
    .select(columns)
    .from(cashMovements)
    .innerJoin(shops, eq(shops.id, cashMovements.shopId))
    .leftJoin(users, eq(users.id, cashMovements.createdBy))
    .leftJoin(approvers, eq(approvers.id, cashMovements.approvedBy));
}

/** Cash in and out is for people at the till, and those who may move cash. */
function assertCanUse(principal: Principal): void {
  if (
    !principal.permissions.has('cash:manage') &&
    !principal.permissions.has('sales:create')
  )
    throw ApiError.forbidden(
      'FORBIDDEN',
      'You do not have access to cash in and out',
    );
}

export function toMovement(row: {
  id: string;
  shopId: string;
  shopName: string;
  type: CashMovementType;
  reason: CashMovement['reason'];
  amount: string;
  note: string;
  createdAt: Date;
  createdById: string | null;
  createdByName: string | null;
  approvedById: string | null;
  approvedByName: string | null;
}): CashMovement {
  return {
    id: row.id,
    shop: { id: row.shopId, name: row.shopName },
    type: row.type,
    reason: row.reason,
    amount: row.amount,
    note: row.note,
    createdAt: row.createdAt.toISOString(),
    createdBy:
      row.createdById && row.createdByName
        ? { id: row.createdById, fullName: row.createdByName }
        : null,
    approvedBy:
      row.approvedById && row.approvedByName
        ? { id: row.approvedById, fullName: row.approvedByName }
        : null,
  };
}
