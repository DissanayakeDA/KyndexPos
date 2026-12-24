import { Injectable, Logger } from '@nestjs/common';
import { and, count, desc, eq, gte, lte, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import {
  type Database,
  type DatabaseExecutor,
  InjectDatabase,
  schema,
} from '@kyndex-pos/api-database';
import type {
  AuditAction,
  AuditLogEntry,
  AuditOutcome,
  ListAuditLogsQuery,
  Paginated,
} from '@kyndex-pos/shared-contracts';
import type { RequestMeta } from '../../common/http/request-meta';
import { toLimitOffset } from '../../common/http/pagination';
import { isSuperAdmin, type Principal } from '../auth/principal';

const { auditLogs, users, shops } = schema;

export interface AuditEntry {
  action: AuditAction;
  outcome?: AuditOutcome;
  actorId?: string | null;
  shopId?: string | null;
  targetType?: string;
  targetId?: string;
  /** Never put secrets (passwords, tokens, codes) in here. */
  metadata?: Record<string, unknown>;
  meta?: RequestMeta;
}

function toRow(entry: AuditEntry): typeof auditLogs.$inferInsert {
  return {
    action: entry.action,
    outcome: entry.outcome ?? 'success',
    actorId: entry.actorId ?? null,
    shopId: entry.shopId ?? null,
    targetType: entry.targetType ?? null,
    targetId: entry.targetId ?? null,
    metadata: entry.metadata ?? {},
    ip: entry.meta?.ip ?? null,
    userAgent: entry.meta?.userAgent ?? null,
    requestId: entry.meta?.requestId ?? null,
  };
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(@InjectDatabase() private readonly db: Database) {}

  /**
   * Records an entry. Pass a transaction to commit the entry atomically with the
   * change it describes.
   */
  async record(
    entry: AuditEntry,
    executor: DatabaseExecutor = this.db,
  ): Promise<void> {
    await executor.insert(auditLogs).values(toRow(entry));
  }

  /** Records many entries in a few statements, for bulk changes such as imports. */
  async recordMany(
    entries: AuditEntry[],
    executor: DatabaseExecutor = this.db,
  ): Promise<void> {
    for (let start = 0; start < entries.length; start += 500) {
      await executor
        .insert(auditLogs)
        .values(entries.slice(start, start + 500).map(toRow));
    }
  }

  /** Like `record`, but never throws. For events that must not block the user (sign-in). */
  async recordSafely(entry: AuditEntry): Promise<void> {
    try {
      await this.record(entry);
    } catch (error) {
      this.logger.error(
        `Failed to write audit entry ${entry.action}: ${(error as Error).message}`,
      );
    }
  }

  async list(
    principal: Principal,
    query: ListAuditLogsQuery,
  ): Promise<Paginated<AuditLogEntry>> {
    const actor = alias(users, 'actor');
    const conditions: SQL[] = [];

    // Anyone other than a super admin only sees their own shop's activity.
    const shopId = isSuperAdmin(principal) ? query.shopId : principal.shopId;
    if (shopId) conditions.push(eq(auditLogs.shopId, shopId));
    if (query.actorId) conditions.push(eq(auditLogs.actorId, query.actorId));
    if (query.action) conditions.push(eq(auditLogs.action, query.action));
    if (query.outcome) conditions.push(eq(auditLogs.outcome, query.outcome));
    if (query.from)
      conditions.push(gte(auditLogs.createdAt, new Date(query.from)));
    if (query.to) conditions.push(lte(auditLogs.createdAt, new Date(query.to)));
    const where = conditions.length ? and(...conditions) : undefined;

    const { limit, offset } = toLimitOffset(query);
    const [rows, [{ total }]] = await Promise.all([
      this.db
        .select({
          log: auditLogs,
          actorName: actor.fullName,
          shopName: shops.name,
        })
        .from(auditLogs)
        .leftJoin(actor, eq(auditLogs.actorId, actor.id))
        .leftJoin(shops, eq(auditLogs.shopId, shops.id))
        .where(where)
        .orderBy(desc(auditLogs.createdAt))
        .limit(limit)
        .offset(offset),
      this.db.select({ total: count() }).from(auditLogs).where(where),
    ]);

    return {
      items: rows.map(({ log, actorName, shopName }) => ({
        id: log.id,
        action: log.action as AuditAction,
        outcome: log.outcome,
        actor: log.actorId
          ? { id: log.actorId, fullName: actorName ?? 'Deleted user' }
          : null,
        shop: log.shopId
          ? { id: log.shopId, name: shopName ?? 'Deleted shop' }
          : null,
        targetType: log.targetType,
        targetId: log.targetId,
        metadata: log.metadata,
        ip: log.ip,
        userAgent: log.userAgent,
        requestId: log.requestId,
        createdAt: log.createdAt.toISOString(),
      })),
      page: query.page,
      pageSize: query.pageSize,
      total,
    };
  }
}
