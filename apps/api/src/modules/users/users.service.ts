import { Injectable, Logger } from '@nestjs/common';
import { and, asc, count, eq, ilike, or, type SQL, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import {
  type Database,
  type DatabaseExecutor,
  InjectDatabase,
  schema,
} from '@kyndex-pos/api-database';
import {
  type CreateUserRequest,
  isPermission,
  type ListUsersQuery,
  type Paginated,
  type Permission,
  type ResetUserPasswordRequest,
  resolvePermissions,
  type Role,
  type SetUserPermissionsRequest,
  type UpdateUserRequest,
  type UserStatus,
  type UserSummary,
} from '@kyndex-pos/shared-contracts';
import { ApiError } from '../../common/errors/api-error';
import { mapDatabaseError } from '../../common/errors/db-errors';
import type { RequestMeta } from '../../common/http/request-meta';
import { toLimitOffset } from '../../common/http/pagination';
import { AuditService } from '../audit/audit.service';
import { CognitoService } from '../auth/cognito/cognito.service';
import { isSuperAdmin, type Principal } from '../auth/principal';
import { PrincipalService } from '../auth/principal.service';
import {
  assertCanCreateRole,
  assertCanManageUser,
  assertNotSelf,
  canViewUser,
  resolveNewUserShopId,
  validateGrants,
} from './users.policy';

const { users, shops, userPermissions } = schema;

export interface ProvisionUserInput {
  /** Defaults to a new UUID. Also used as the internal Cognito username. */
  id?: string;
  role: Role;
  shopId: string | null;
  fullName: string;
  email?: string;
  username?: string;
  temporaryPassword?: string;
  grants: Permission[];
  createdBy: string | null;
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  constructor(
    @InjectDatabase() private readonly db: Database,
    private readonly cognito: CognitoService,
    private readonly principals: PrincipalService,
    private readonly audit: AuditService,
  ) {}

  async list(
    principal: Principal,
    query: ListUsersQuery,
  ): Promise<Paginated<UserSummary>> {
    const conditions: SQL[] = [];
    const shopId = isSuperAdmin(principal) ? query.shopId : principal.shopId;
    if (shopId) conditions.push(eq(users.shopId, shopId));
    if (query.role) conditions.push(eq(users.role, query.role));
    if (query.status) conditions.push(eq(users.status, query.status));
    if (query.search) {
      const pattern = `%${escapeLike(query.search)}%`;
      conditions.push(
        or(
          ilike(users.fullName, pattern),
          ilike(users.email, pattern),
          ilike(users.username, pattern),
        ) as SQL,
      );
    }
    const where = conditions.length ? and(...conditions) : undefined;
    const { limit, offset } = toLimitOffset(query);

    const [rows, [{ total }]] = await Promise.all([
      this.selectSummaries()
        .where(where)
        .orderBy(asc(users.fullName))
        .limit(limit)
        .offset(offset),
      this.db.select({ total: count() }).from(users).where(where),
    ]);

    return {
      items: rows.map(toSummary),
      page: query.page,
      pageSize: query.pageSize,
      total,
    };
  }

  async get(principal: Principal, id: string): Promise<UserSummary> {
    const [row] = await this.selectSummaries().where(eq(users.id, id)).limit(1);
    if (!row || !canViewUser(principal, row))
      throw ApiError.notFound('User not found');
    return toSummary(row);
  }

  async create(
    principal: Principal,
    input: CreateUserRequest,
    meta: RequestMeta,
  ): Promise<UserSummary> {
    assertCanCreateRole(principal, input.role);
    const shopId = resolveNewUserShopId(principal, input.role, input.shopId);
    if (shopId) await this.assertShopIsActive(shopId);
    const grants = validateGrants(input.role, input.permissions ?? []);

    const id = await this.provision(
      {
        role: input.role,
        shopId,
        fullName: input.fullName,
        email: input.email,
        username: input.username,
        temporaryPassword: input.temporaryPassword,
        grants,
        createdBy: principal.userId,
      },
      principal,
      meta,
    );
    return this.get(principal, id);
  }

  /**
   * Creates the Cognito user and the database records. If the database write fails,
   * the Cognito user is deleted again, so the two never drift apart.
   * Pass `executor` to run inside a caller's transaction. The caller then handles
   * Cognito clean-up if that transaction fails later.
   */
  async provision(
    input: ProvisionUserInput,
    actor: Principal | null,
    meta: RequestMeta,
    executor?: DatabaseExecutor,
  ): Promise<string> {
    const db = executor ?? this.db;
    await this.assertAliasesAvailable(db, input.email, input.username);

    const id = input.id ?? randomUUID();
    const cognitoSub = await this.cognito.adminCreateUser({
      username: id,
      fullName: input.fullName,
      email: input.email,
      preferredUsername: input.username,
      temporaryPassword: input.temporaryPassword,
    });

    const write = async (tx: DatabaseExecutor) => {
      await tx.insert(users).values({
        id,
        cognitoSub,
        shopId: input.shopId,
        role: input.role,
        status: 'invited',
        fullName: input.fullName,
        email: input.email ?? null,
        username: input.username ?? null,
        createdBy: input.createdBy,
      });
      if (input.grants.length > 0) {
        await tx.insert(userPermissions).values(
          input.grants.map((permission) => ({
            userId: id,
            permission,
            grantedBy: input.createdBy,
          })),
        );
      }
      await this.audit.record(
        {
          action: 'user.created',
          actorId: actor?.userId ?? null,
          shopId: input.shopId,
          targetType: 'user',
          targetId: id,
          metadata: {
            role: input.role,
            email: input.email ?? null,
            username: input.username ?? null,
            grants: input.grants,
            invitedByEmail: Boolean(input.email),
          },
          meta,
        },
        tx,
      );
    };

    try {
      if (executor) await write(executor);
      else await this.db.transaction(write);
    } catch (error) {
      await this.cognito
        .adminDeleteUser(id)
        .catch((cleanupError: Error) =>
          this.logger.error(
            `Failed to remove orphaned Cognito user ${id}: ${cleanupError.message}`,
          ),
        );
      throw mapDatabaseError(error);
    }
    return id;
  }

  async update(
    principal: Principal,
    id: string,
    input: UpdateUserRequest,
    meta: RequestMeta,
  ): Promise<UserSummary> {
    const target = await this.findManaged(principal, id);
    const changes: { fullName?: string; status?: UserStatus } = {};

    if (input.fullName !== undefined && input.fullName !== target.fullName) {
      await this.cognito.adminUpdateFullName(target.id, input.fullName);
      changes.fullName = input.fullName;
    }

    let statusAction: 'user.disabled' | 'user.enabled' | null = null;
    if (input.status === 'disabled' && target.status !== 'disabled') {
      assertNotSelf(principal, target, 'disable');
      await this.cognito.adminDisableUser(target.id);
      await this.cognito.adminSignOutEverywhere(target.id);
      changes.status = 'disabled';
      statusAction = 'user.disabled';
    } else if (input.status === 'active' && target.status === 'disabled') {
      await this.cognito.adminEnableUser(target.id);
      changes.status = target.lastLoginAt ? 'active' : 'invited';
      statusAction = 'user.enabled';
    }

    if (Object.keys(changes).length > 0) {
      await this.db.transaction(async (tx) => {
        await tx.update(users).set(changes).where(eq(users.id, target.id));
        const base = {
          actorId: principal.userId,
          shopId: target.shopId,
          targetType: 'user',
          targetId: target.id,
          meta,
        };
        if (changes.fullName) {
          await this.audit.record(
            {
              ...base,
              action: 'user.updated',
              metadata: { fullName: changes.fullName },
            },
            tx,
          );
        }
        if (statusAction)
          await this.audit.record({ ...base, action: statusAction }, tx);
      });
      this.principals.invalidateUser(target.id);
    }
    return this.get(principal, target.id);
  }

  async setPermissions(
    principal: Principal,
    id: string,
    input: SetUserPermissionsRequest,
    meta: RequestMeta,
  ): Promise<UserSummary> {
    const target = await this.findManaged(principal, id);
    const grants = validateGrants(target.role, input.permissions);
    const current = new Set(target.granted);
    const added = grants.filter((permission) => !current.has(permission));
    const removed = [...current].filter(
      (permission) => !grants.includes(permission as Permission),
    );

    if (added.length > 0 || removed.length > 0) {
      await this.db.transaction(async (tx) => {
        await tx
          .delete(userPermissions)
          .where(eq(userPermissions.userId, target.id));
        if (grants.length > 0) {
          await tx.insert(userPermissions).values(
            grants.map((permission) => ({
              userId: target.id,
              permission,
              grantedBy: principal.userId,
            })),
          );
        }
        await this.audit.record(
          {
            action: 'user.permissions_changed',
            actorId: principal.userId,
            shopId: target.shopId,
            targetType: 'user',
            targetId: target.id,
            metadata: { added, removed },
            meta,
          },
          tx,
        );
      });
      this.principals.invalidateUser(target.id);
    }
    return this.get(principal, target.id);
  }

  async resetPassword(
    principal: Principal,
    id: string,
    input: ResetUserPasswordRequest,
    meta: RequestMeta,
  ): Promise<{ delivery: 'temporary_password' | 'email' }> {
    const target = await this.findManaged(principal, id);
    if (target.status === 'disabled') {
      throw ApiError.badRequest(
        'VALIDATION_FAILED',
        'Enable the account before resetting its password',
      );
    }

    let delivery: 'temporary_password' | 'email';
    if (input.temporaryPassword) {
      await this.cognito.adminSetTemporaryPassword(
        target.id,
        input.temporaryPassword,
      );
      delivery = 'temporary_password';
    } else if (target.email) {
      await this.cognito.adminResetPassword(target.id);
      delivery = 'email';
    } else {
      throw ApiError.badRequest(
        'VALIDATION_FAILED',
        'This user has no email address. Set a temporary password to give them.',
      );
    }
    await this.cognito.adminSignOutEverywhere(target.id);

    await this.audit.record({
      action: 'user.password_reset',
      actorId: principal.userId,
      shopId: target.shopId,
      targetType: 'user',
      targetId: target.id,
      metadata: { delivery },
      meta,
    });
    return { delivery };
  }

  // ── Helpers ────────────────────────────────────────────────────────────────

  private selectSummaries() {
    return this.db
      .select({
        id: users.id,
        role: users.role,
        status: users.status,
        fullName: users.fullName,
        email: users.email,
        username: users.username,
        shopId: users.shopId,
        shopName: shops.name,
        lastLoginAt: users.lastLoginAt,
        createdAt: users.createdAt,
        granted: sql<string[]>`coalesce(
          (select array_agg(${userPermissions.permission} order by ${userPermissions.permission}) from ${userPermissions} where ${userPermissions.userId} = ${users.id}),
          '{}'
        )`,
      })
      .from(users)
      .leftJoin(shops, eq(users.shopId, shops.id))
      .$dynamic();
  }

  private async findManaged(principal: Principal, id: string) {
    const [row] = await this.selectSummaries().where(eq(users.id, id)).limit(1);
    if (!row) throw ApiError.notFound('User not found');
    assertCanManageUser(principal, row);
    return row;
  }

  private async assertShopIsActive(shopId: string): Promise<void> {
    const [shop] = await this.db
      .select({ status: shops.status })
      .from(shops)
      .where(eq(shops.id, shopId))
      .limit(1);
    if (!shop) throw ApiError.notFound('Shop not found');
    if (shop.status !== 'active') {
      throw ApiError.badRequest(
        'VALIDATION_FAILED',
        'Cannot add users to a suspended shop',
      );
    }
  }

  private async assertAliasesAvailable(
    db: DatabaseExecutor,
    email?: string,
    username?: string,
  ): Promise<void> {
    const conditions: SQL[] = [];
    if (email) conditions.push(eq(users.email, email));
    if (username) conditions.push(eq(users.username, username));
    if (conditions.length === 0) return;

    const existing = await db
      .select({ email: users.email, username: users.username })
      .from(users)
      .where(or(...conditions));
    if (email && existing.some((row) => row.email === email)) {
      throw ApiError.conflict(
        'USER_EMAIL_TAKEN',
        'An account with this email already exists',
      );
    }
    if (username && existing.some((row) => row.username === username)) {
      throw ApiError.conflict(
        'USER_USERNAME_TAKEN',
        'This username is already taken',
      );
    }
  }
}

type SummaryRow = {
  id: string;
  role: Role;
  status: UserStatus;
  fullName: string;
  email: string | null;
  username: string | null;
  shopId: string | null;
  shopName: string | null;
  lastLoginAt: Date | null;
  createdAt: Date;
  granted: string[];
};

function toSummary(row: SummaryRow): UserSummary {
  const grantedPermissions = row.granted.filter(isPermission);
  return {
    id: row.id,
    role: row.role,
    status: row.status,
    fullName: row.fullName,
    email: row.email,
    username: row.username,
    shop: row.shopId ? { id: row.shopId, name: row.shopName ?? '' } : null,
    grantedPermissions,
    permissions: resolvePermissions(row.role, grantedPermissions),
    lastLoginAt: row.lastLoginAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}
