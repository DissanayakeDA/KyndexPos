import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { eq, sql } from 'drizzle-orm';
import {
  type Database,
  InjectDatabase,
  schema,
} from '@kyndex-pos/api-database';
import { resolvePermissions, type Role } from '@kyndex-pos/shared-contracts';
import { ApiError } from '../../common/errors/api-error';
import type { Env } from '../../config/env';
import type { Principal } from './principal';

const { users, shops, userPermissions } = schema;

const MAX_CACHE_ENTRIES = 10_000;

interface CacheEntry {
  principal: Principal;
  expiresAt: number;
}

/**
 * Turns a verified Cognito identity into an authorization `Principal`
 * (role, shop, effective permissions) from the database.
 *
 * Results are cached per API instance for AUTHZ_CACHE_TTL_MS (30 s by default)
 * so authorization does not cost a database round trip on every request.
 * Changes made through this instance invalidate the cache immediately. Other
 * instances pick them up within the TTL.
 */
@Injectable()
export class PrincipalService {
  private readonly cache = new Map<string, CacheEntry>();
  private readonly ttlMs: number;

  constructor(
    @InjectDatabase() private readonly db: Database,
    config: ConfigService<Env, true>,
  ) {
    this.ttlMs = config.get('AUTHZ_CACHE_TTL_MS', { infer: true });
  }

  /**
   * Resolves the principal for a Cognito `sub`. Throws when the account is not
   * provisioned in the database, is disabled, or belongs to a suspended shop.
   */
  async resolve(
    cognitoSub: string,
    options: { bypassCache?: boolean } = {},
  ): Promise<Principal> {
    const now = Date.now();
    if (!options.bypassCache) {
      const cached = this.cache.get(cognitoSub);
      if (cached && cached.expiresAt > now) return cached.principal;
    }

    const [row] = await this.db
      .select({
        userId: users.id,
        role: users.role,
        status: users.status,
        shopId: users.shopId,
        fullName: users.fullName,
        shopStatus: shops.status,
        granted: sql<string[]>`coalesce(
          (select array_agg(${userPermissions.permission}) from ${userPermissions} where ${userPermissions.userId} = ${users.id}),
          '{}'
        )`,
      })
      .from(users)
      .leftJoin(shops, eq(users.shopId, shops.id))
      .where(eq(users.cognitoSub, cognitoSub))
      .limit(1);

    if (!row) {
      this.cache.delete(cognitoSub);
      throw ApiError.forbidden(
        'AUTH_NOT_PROVISIONED',
        'This account is not set up in Kyndex POS',
      );
    }
    if (row.status === 'disabled') {
      this.cache.delete(cognitoSub);
      throw ApiError.forbidden(
        'AUTH_ACCOUNT_DISABLED',
        'This account has been disabled',
      );
    }
    if (row.role !== 'super_admin' && row.shopStatus !== 'active') {
      this.cache.delete(cognitoSub);
      throw ApiError.forbidden(
        'AUTH_SHOP_SUSPENDED',
        'This shop’s account is suspended',
      );
    }

    const principal: Principal = {
      userId: row.userId,
      cognitoSub,
      role: row.role as Role,
      shopId: row.shopId,
      fullName: row.fullName,
      permissions: new Set(resolvePermissions(row.role as Role, row.granted)),
    };
    this.store(cognitoSub, principal, now);
    return principal;
  }

  invalidateUser(userId: string): void {
    for (const [key, entry] of this.cache) {
      if (entry.principal.userId === userId) this.cache.delete(key);
    }
  }

  invalidateShop(shopId: string): void {
    for (const [key, entry] of this.cache) {
      if (entry.principal.shopId === shopId) this.cache.delete(key);
    }
  }

  private store(key: string, principal: Principal, now: number): void {
    if (this.ttlMs === 0) return;
    if (this.cache.size >= MAX_CACHE_ENTRIES) {
      // Map preserves insertion order: drop the oldest entry.
      const oldest = this.cache.keys().next().value;
      if (oldest !== undefined) this.cache.delete(oldest);
    }
    this.cache.set(key, { principal, expiresAt: now + this.ttlMs });
  }
}
