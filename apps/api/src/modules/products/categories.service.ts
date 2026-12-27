import { HttpStatus, Injectable } from '@nestjs/common';
import { and, asc, eq, sql } from 'drizzle-orm';
import {
  type Database,
  type DatabaseExecutor,
  InjectDatabase,
  schema,
} from '@kyndex-pos/api-database';
import type {
  CreateCategoryRequest,
  ListCategoriesQuery,
  ProductCategory,
  UpdateCategoryRequest,
} from '@kyndex-pos/shared-contracts';
import { ApiError } from '../../common/errors/api-error';
import { mapDatabaseError } from '../../common/errors/db-errors';
import type { RequestMeta } from '../../common/http/request-meta';
import { AuditService } from '../audit/audit.service';
import { canAccessShop, type Principal } from '../auth/principal';
import {
  assertShopExists,
  readShopFilter,
  resolveWriteShopId,
} from './shop-scope';

const { productCategories, products, shops } = schema;

@Injectable()
export class CategoriesService {
  constructor(
    @InjectDatabase() private readonly db: Database,
    private readonly audit: AuditService,
  ) {}

  async list(
    principal: Principal,
    query: ListCategoriesQuery,
  ): Promise<ProductCategory[]> {
    const shopId = readShopFilter(principal, query.shopId);
    const rows = await this.selectRows()
      .where(shopId ? eq(productCategories.shopId, shopId) : undefined)
      .orderBy(asc(shops.name), asc(sql`lower(${productCategories.name})`))
      .limit(1000);
    return rows.map(toCategory);
  }

  async get(principal: Principal, id: string): Promise<ProductCategory> {
    const [row] = await this.selectRows()
      .where(eq(productCategories.id, id))
      .limit(1);
    if (!row || !canAccessShop(principal, row.shopId))
      throw ApiError.notFound('Category not found');
    return toCategory(row);
  }

  async create(
    principal: Principal,
    input: CreateCategoryRequest,
    meta: RequestMeta,
  ): Promise<ProductCategory> {
    const shopId = resolveWriteShopId(principal, input.shopId);
    await assertShopExists(this.db, shopId);
    let id: string;
    try {
      id = await this.db.transaction((tx) =>
        this.insert(tx, principal, shopId, input.name, meta),
      );
    } catch (error) {
      throw mapDatabaseError(error);
    }
    return this.get(principal, id);
  }

  async rename(
    principal: Principal,
    id: string,
    input: UpdateCategoryRequest,
    meta: RequestMeta,
  ): Promise<ProductCategory> {
    const current = await this.get(principal, id);
    if (current.name === input.name) return current;
    try {
      await this.db.transaction(async (tx) => {
        await tx
          .update(productCategories)
          .set({ name: input.name })
          .where(eq(productCategories.id, id));
        await this.audit.record(
          {
            action: 'category.updated',
            actorId: principal.userId,
            shopId: current.shop.id,
            targetType: 'product_category',
            targetId: id,
            metadata: { from: current.name, to: input.name },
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

  /** Deletes a category no product uses. */
  async remove(
    principal: Principal,
    id: string,
    meta: RequestMeta,
  ): Promise<void> {
    const current = await this.get(principal, id);
    if (current.productCount > 0) {
      throw new ApiError(
        HttpStatus.CONFLICT,
        'CATEGORY_IN_USE',
        current.productCount === 1
          ? '1 product uses this category. Move it to another category first.'
          : `${current.productCount} products use this category. Move them to another category first.`,
      );
    }
    try {
      await this.db.transaction(async (tx) => {
        await tx.delete(productCategories).where(eq(productCategories.id, id));
        await this.audit.record(
          {
            action: 'category.deleted',
            actorId: principal.userId,
            shopId: current.shop.id,
            targetType: 'product_category',
            targetId: id,
            metadata: { name: current.name },
            meta,
          },
          tx,
        );
      });
    } catch (error) {
      throw mapDatabaseError(error);
    }
  }

  /**
   * The category for a product being saved: an existing one of the shop by id,
   * or one by name, reused if the shop has it (ignoring case) or created.
   */
  async resolveForProduct(
    tx: DatabaseExecutor,
    principal: Principal,
    shopId: string,
    input: { categoryId?: string; categoryName?: string },
    meta: RequestMeta,
  ): Promise<string | null> {
    if (input.categoryId) {
      const [category] = await tx
        .select({ id: productCategories.id })
        .from(productCategories)
        .where(
          and(
            eq(productCategories.id, input.categoryId),
            eq(productCategories.shopId, shopId),
          ),
        )
        .limit(1);
      if (!category) {
        throw ApiError.badRequest('VALIDATION_FAILED', 'Category not found', [
          {
            path: 'categoryId',
            message: 'Choose one of the shop’s categories',
          },
        ]);
      }
      return category.id;
    }
    if (input.categoryName) {
      const [existing] = await tx
        .select({ id: productCategories.id })
        .from(productCategories)
        .where(
          and(
            eq(productCategories.shopId, shopId),
            sql`lower(${productCategories.name}) = lower(${input.categoryName})`,
          ),
        )
        .limit(1);
      if (existing) return existing.id;
      return this.insert(tx, principal, shopId, input.categoryName, meta);
    }
    return null;
  }

  private async insert(
    tx: DatabaseExecutor,
    principal: Principal,
    shopId: string,
    name: string,
    meta: RequestMeta,
  ): Promise<string> {
    const [category] = await tx
      .insert(productCategories)
      .values({ shopId, name, createdBy: principal.userId })
      .returning({ id: productCategories.id });
    await this.audit.record(
      {
        action: 'category.created',
        actorId: principal.userId,
        shopId,
        targetType: 'product_category',
        targetId: category.id,
        metadata: { name },
        meta,
      },
      tx,
    );
    return category.id;
  }

  private selectRows() {
    return this.db
      .select({
        id: productCategories.id,
        shopId: productCategories.shopId,
        shopName: shops.name,
        name: productCategories.name,
        createdAt: productCategories.createdAt,
        productCount: sql<number>`(select count(*)::int from ${products} where ${products.categoryId} = ${productCategories.id})`,
      })
      .from(productCategories)
      .innerJoin(shops, eq(shops.id, productCategories.shopId))
      .$dynamic();
  }
}

function toCategory(row: {
  id: string;
  shopId: string;
  shopName: string;
  name: string;
  createdAt: Date;
  productCount: number;
}): ProductCategory {
  return {
    id: row.id,
    shop: { id: row.shopId, name: row.shopName },
    name: row.name,
    productCount: row.productCount,
    createdAt: row.createdAt.toISOString(),
  };
}
