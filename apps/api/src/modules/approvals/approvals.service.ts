import { Injectable } from '@nestjs/common';
import { and, asc, eq } from 'drizzle-orm';
import {
  type Database,
  InjectDatabase,
  schema,
} from '@kyndex-pos/api-database';
import {
  type Approval,
  APPROVAL_PIN_LOCK_MINUTES,
  APPROVAL_PIN_MAX_TRIES,
  type ApprovalPinStatus,
  type Approver,
  type SetApprovalPinRequest,
} from '@kyndex-pos/shared-contracts';
import { ApiError } from '../../common/errors/api-error';
import type { RequestMeta } from '../../common/http/request-meta';
import { AuditService } from '../audit/audit.service';
import { CognitoService } from '../auth/cognito/cognito.service';
import type { Principal } from '../auth/principal';
import { hashPin, verifyPin } from './pin-hash';

const { approvalPins, users } = schema;

/** What the approval is for, for the activity log. */
export interface ApprovalContext {
  action: string;
  targetType: string;
  targetId: string;
}

type Check =
  | { ok: true; approver: Approver }
  | {
      ok: false;
      approver: Approver;
      reason: 'wrong_pin' | 'locked';
      failures: number;
      lockedUntil: Date | null;
    };

const minutesUntil = (moment: Date, now: Date) =>
  Math.max(Math.ceil((moment.getTime() - now.getTime()) / 60_000), 1);

/**
 * Admin approval PINs. Shop admins set one on their account page; cashiers who
 * may not void or refund on their own need an admin to type it at the till.
 */
@Injectable()
export class ApprovalsService {
  constructor(
    @InjectDatabase() private readonly db: Database,
    private readonly cognito: CognitoService,
    private readonly audit: AuditService,
  ) {}

  /** Admins of the caller's shop who can approve now: active, with a PIN. */
  async approvers(principal: Principal): Promise<Approver[]> {
    if (!principal.shopId) return [];
    return this.db
      .select({ id: users.id, fullName: users.fullName })
      .from(users)
      .innerJoin(approvalPins, eq(approvalPins.userId, users.id))
      .where(
        and(
          eq(users.shopId, principal.shopId),
          eq(users.role, 'admin'),
          eq(users.status, 'active'),
        ),
      )
      .orderBy(asc(users.fullName));
  }

  async status(principal: Principal): Promise<ApprovalPinStatus> {
    const [row] = await this.db
      .select({
        setAt: approvalPins.setAt,
        failures: approvalPins.failures,
        lockedUntil: approvalPins.lockedUntil,
      })
      .from(approvalPins)
      .where(eq(approvalPins.userId, principal.userId))
      .limit(1);
    const lockedUntil =
      row?.lockedUntil && row.lockedUntil > new Date() ? row.lockedUntil : null;
    return {
      canApprove: canApprove(principal),
      set: Boolean(row),
      setAt: row?.setAt.toISOString() ?? null,
      failures: row?.failures ?? 0,
      lockedUntil: lockedUntil?.toISOString() ?? null,
    };
  }

  /**
   * Sets or changes the caller's PIN. Asks for their sign-in password, so a
   * session left open on the till cannot be used to set one.
   */
  async setPin(
    principal: Principal,
    { pin, currentPassword }: SetApprovalPinRequest,
    meta: RequestMeta,
  ): Promise<ApprovalPinStatus> {
    if (!canApprove(principal))
      throw ApiError.forbidden(
        'FORBIDDEN',
        'Only shop admins have an approval PIN',
      );
    await this.checkPassword(principal, currentPassword);
    const pinHash = await hashPin(pin);
    await this.db.transaction(async (tx) => {
      const [before] = await tx
        .select({ userId: approvalPins.userId })
        .from(approvalPins)
        .where(eq(approvalPins.userId, principal.userId));
      await tx
        .insert(approvalPins)
        .values({ userId: principal.userId, pinHash })
        .onConflictDoUpdate({
          target: approvalPins.userId,
          set: {
            pinHash,
            setAt: new Date(),
            failures: 0,
            lockedUntil: null,
            lastUsedAt: null,
          },
        });
      await this.audit.record(
        {
          action: 'approval_pin.set',
          actorId: principal.userId,
          shopId: principal.shopId,
          targetType: 'user',
          targetId: principal.userId,
          metadata: { changed: Boolean(before) },
          meta,
        },
        tx,
      );
    });
    return this.status(principal);
  }

  async removePin(
    principal: Principal,
    meta: RequestMeta,
  ): Promise<ApprovalPinStatus> {
    await this.db.transaction(async (tx) => {
      const removed = await tx
        .delete(approvalPins)
        .where(eq(approvalPins.userId, principal.userId))
        .returning({ userId: approvalPins.userId });
      if (removed.length === 0) return;
      await this.audit.record(
        {
          action: 'approval_pin.removed',
          actorId: principal.userId,
          shopId: principal.shopId,
          targetType: 'user',
          targetId: principal.userId,
          meta,
        },
        tx,
      );
    });
    return this.status(principal);
  }

  /**
   * Checks an admin's PIN for something the caller is doing. Returns the admin
   * when it is right. Wrong PINs are counted, and lock the PIN after a few in
   * a row, whatever happens to the request afterwards.
   */
  async verify(
    principal: Principal,
    approval: Approval,
    context: ApprovalContext,
    meta: RequestMeta,
  ): Promise<Approver> {
    const now = new Date();
    const check = await this.db.transaction(async (tx): Promise<Check> => {
      const [row] = await tx
        .select({
          pinHash: approvalPins.pinHash,
          failures: approvalPins.failures,
          lockedUntil: approvalPins.lockedUntil,
          fullName: users.fullName,
          role: users.role,
          status: users.status,
          shopId: users.shopId,
        })
        .from(approvalPins)
        .innerJoin(users, eq(users.id, approvalPins.userId))
        .where(eq(approvalPins.userId, approval.approverId))
        .for('update', { of: approvalPins })
        .limit(1);
      if (
        !row ||
        row.role !== 'admin' ||
        row.status !== 'active' ||
        !principal.shopId ||
        row.shopId !== principal.shopId
      )
        throw ApiError.badRequest(
          'VALIDATION_FAILED',
          'Choose an admin of this shop who has an approval PIN',
          [
            {
              path: 'approval.approverId',
              message: 'This admin cannot approve here',
            },
          ],
        );
      const approver = { id: approval.approverId, fullName: row.fullName };
      if (row.lockedUntil && row.lockedUntil > now)
        return {
          ok: false,
          approver,
          reason: 'locked',
          failures: row.failures,
          lockedUntil: row.lockedUntil,
        };

      if (await verifyPin(approval.pin, row.pinHash)) {
        await tx
          .update(approvalPins)
          .set({ failures: 0, lockedUntil: null, lastUsedAt: now })
          .where(eq(approvalPins.userId, approval.approverId));
        return { ok: true, approver };
      }
      const failures = row.failures + 1;
      const lockedUntil =
        failures % APPROVAL_PIN_MAX_TRIES === 0
          ? new Date(now.getTime() + APPROVAL_PIN_LOCK_MINUTES * 60_000)
          : null;
      await tx
        .update(approvalPins)
        .set({ failures, lockedUntil })
        .where(eq(approvalPins.userId, approval.approverId));
      return {
        ok: false,
        approver,
        reason: 'wrong_pin',
        failures,
        lockedUntil,
      };
    });

    if (check.ok) return check.approver;

    await this.audit.recordSafely({
      action: 'approval.denied',
      outcome: 'failure',
      actorId: principal.userId,
      shopId: principal.shopId,
      targetType: context.targetType,
      targetId: context.targetId,
      metadata: {
        for: context.action,
        approverId: check.approver.id,
        approverName: check.approver.fullName,
        reason: check.reason,
        failures: check.failures,
        lockedUntil: check.lockedUntil?.toISOString() ?? null,
      },
      meta,
    });

    const name = check.approver.fullName;
    if (check.lockedUntil) {
      const minutes = minutesUntil(check.lockedUntil, now);
      throw ApiError.badRequest(
        'APPROVAL_PIN_LOCKED',
        check.reason === 'locked'
          ? `${name}’s PIN is locked after too many wrong tries. Try again in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}, or ask another admin.`
          : `Wrong PIN. ${name}’s PIN is now locked for ${minutes} minutes.`,
        [{ path: 'approval.pin', message: 'PIN locked' }],
      );
    }
    const left =
      APPROVAL_PIN_MAX_TRIES - (check.failures % APPROVAL_PIN_MAX_TRIES);
    throw ApiError.badRequest(
      'APPROVAL_PIN_WRONG',
      `Wrong PIN for ${name}. ${left} ${left === 1 ? 'try' : 'tries'} left before it locks.`,
      [{ path: 'approval.pin', message: 'Wrong PIN' }],
    );
  }

  /** Signs in with the caller's password to prove it, then lets the session go. */
  private async checkPassword(
    principal: Principal,
    password: string,
  ): Promise<void> {
    const [user] = await this.db
      .select({ email: users.email, username: users.username })
      .from(users)
      .where(eq(users.id, principal.userId))
      .limit(1);
    const identifier = user?.email ?? user?.username;
    if (!identifier) throw ApiError.unauthorized();
    let result;
    try {
      result = await this.cognito.signInWithPassword(identifier, password);
    } catch (error) {
      if (
        error instanceof ApiError &&
        error.code === 'AUTH_INVALID_CREDENTIALS'
      )
        throw ApiError.badRequest('AUTH_INVALID_PASSWORD', 'Wrong password', [
          { path: 'currentPassword', message: 'Wrong password' },
        ]);
      throw error;
    }
    if (result.type === 'tokens')
      await this.cognito
        .revokeRefreshToken(result.refreshToken)
        .catch(() => undefined);
  }
}

/** Only shop admins approve. */
function canApprove(principal: Principal): boolean {
  return principal.role === 'admin' && principal.shopId !== null;
}
