import { Injectable, Logger } from '@nestjs/common';
import { and, asc, count, eq, ilike, or, type SQL, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import {
  type Database,
  InjectDatabase,
  schema,
} from '@kyndex-pos/api-database';
import type {
  CreateShopRequest,
  ListShopsQuery,
  Paginated,
  ShopSummary,
  UpdateShopRequest,
} from '@kyndex-pos/shared-contracts';
import { ApiError } from '../../common/errors/api-error';
import { mapDatabaseError } from '../../common/errors/db-errors';
import type { RequestMeta } from '../../common/http/request-meta';
import { toLimitOffset } from '../../common/http/pagination';
import { AuditService } from '../audit/audit.service';
import { CognitoService } from '../auth/cognito/cognito.service';
import type { Principal } from '../auth/principal';
import { PrincipalService } from '../auth/principal.service';
import { UsersService } from '../users/users.service';

const { shops, users } = schema;

@Injectable()
export class ShopsService {
  private readonly logger = new Logger(ShopsService.name);

  constructor(
    @InjectDatabase() private readonly db: Database,
    private readonly usersService: UsersService,
    private readonly cognito: CognitoService,
    private readonly principals: PrincipalService,
    private readonly audit: AuditService,
  ) {}

  async list(query: ListShopsQuery): Promise<Paginated<ShopSummary>> {
    const conditions: SQL[] = [];
    if (query.status) conditions.push(eq(shops.status, query.status));
    if (query.search) {
      const pattern = `%${query.search.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
      conditions.push(
        or(ilike(shops.name, pattern), ilike(shops.slug, pattern)) as SQL,
      );
    }
    const where = conditions.length ? and(...conditions) : undefined;
    const { limit, offset } = toLimitOffset(query);

    const [rows, [{ total }]] = await Promise.all([
      this.selectSummaries()
        .where(where)
        .orderBy(asc(shops.name))
        .limit(limit)
        .offset(offset),
      this.db.select({ total: count() }).from(shops).where(where),
    ]);
    return {
      items: rows.map(toSummary),
      page: query.page,
      pageSize: query.pageSize,
      total,
    };
  }

  async get(id: string): Promise<ShopSummary> {
    const [row] = await this.selectSummaries().where(eq(shops.id, id)).limit(1);
    if (!row) throw ApiError.notFound('Shop not found');
    return toSummary(row);
  }

  /** Creates a shop with its first admin, who receives an email invitation. */
  async create(
    principal: Principal,
    input: CreateShopRequest,
    meta: RequestMeta,
  ): Promise<ShopSummary> {
    const [existing] = await this.db
      .select({ id: shops.id })
      .from(shops)
      .where(eq(shops.slug, input.slug))
      .limit(1);
    if (existing)
      throw ApiError.conflict(
        'SHOP_SLUG_TAKEN',
        'This shop code is already taken',
      );

    const ownerId = randomUUID();
    let shopId: string;
    try {
      shopId = await this.db.transaction(async (tx) => {
        const [shop] = await tx
          .insert(shops)
          .values({ name: input.name, slug: input.slug })
          .returning({ id: shops.id });

        await this.usersService.provision(
          {
            id: ownerId,
            role: 'admin',
            shopId: shop.id,
            fullName: input.owner.fullName,
            email: input.owner.email,
            grants: [],
            createdBy: principal.userId,
          },
          principal,
          meta,
          tx,
        );

        await this.audit.record(
          {
            action: 'shop.created',
            actorId: principal.userId,
            shopId: shop.id,
            targetType: 'shop',
            targetId: shop.id,
            metadata: {
              name: input.name,
              slug: input.slug,
              ownerId,
              ownerEmail: input.owner.email,
            },
            meta,
          },
          tx,
        );
        return shop.id;
      });
    } catch (error) {
      // The owner's Cognito user may exist even though the transaction rolled back.
      await this.cognito
        .adminDeleteUser(ownerId)
        .catch((cleanupError: Error) =>
          this.logger.error(
            `Failed to remove orphaned Cognito user ${ownerId}: ${cleanupError.message}`,
          ),
        );
      throw mapDatabaseError(error);
    }
    return this.get(shopId);
  }

  async update(
    principal: Principal,
    id: string,
    input: UpdateShopRequest,
    meta: RequestMeta,
  ): Promise<ShopSummary> {
    const [shop] = await this.db
      .select()
      .from(shops)
      .where(eq(shops.id, id))
      .limit(1);
    if (!shop) throw ApiError.notFound('Shop not found');

    const changes: Partial<typeof shops.$inferInsert> = {};
    if (input.name !== undefined && input.name !== shop.name)
      changes.name = input.name;
    if (input.status !== undefined && input.status !== shop.status)
      changes.status = input.status;
    if (Object.keys(changes).length === 0) return this.get(id);

    await this.db.transaction(async (tx) => {
      await tx.update(shops).set(changes).where(eq(shops.id, id));
      const base = {
        actorId: principal.userId,
        shopId: id,
        targetType: 'shop',
        targetId: id,
        meta,
      };
      if (changes.name) {
        await this.audit.record(
          { ...base, action: 'shop.updated', metadata: { name: changes.name } },
          tx,
        );
      }
      if (changes.status) {
        await this.audit.record(
          {
            ...base,
            action:
              changes.status === 'suspended'
                ? 'shop.suspended'
                : 'shop.reactivated',
          },
          tx,
        );
      }
    });
    // Suspension takes effect at once for this instance. Others pick it up within the cache TTL.
    if (changes.status) this.principals.invalidateShop(id);
    return this.get(id);
  }

  private selectSummaries() {
    return this.db
      .select({
        id: shops.id,
        name: shops.name,
        slug: shops.slug,
        status: shops.status,
        createdAt: shops.createdAt,
        userCount: sql<number>`(select count(*)::int from ${users} where ${users.shopId} = ${shops.id})`,
      })
      .from(shops)
      .$dynamic();
  }
}

function toSummary(row: {
  id: string;
  name: string;
  slug: string;
  status: 'active' | 'suspended';
  createdAt: Date;
  userCount: number;
}): ShopSummary {
  return { ...row, createdAt: row.createdAt.toISOString() };
}
