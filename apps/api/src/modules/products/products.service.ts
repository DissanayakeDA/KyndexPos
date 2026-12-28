import { Injectable } from '@nestjs/common';
import { and, asc, count, eq, gt, ilike, or, sql, type SQL } from 'drizzle-orm';
import {
  type Database,
  InjectDatabase,
  schema,
} from '@kyndex-pos/api-database';
import {
  allowsFractions,
  type CreateProductRequest,
  type ExportProductsQuery,
  type ListProductsQuery,
  type Paginated,
  PRODUCT_EXPORT_MAX_ROWS,
  PRODUCT_UNIT_LABELS,
  type ProductExport,
  type ProductSummary,
  type ProductUnit,
  type UpdateProductRequest,
} from '@kyndex-pos/shared-contracts';
import { ApiError } from '../../common/errors/api-error';
import { mapDatabaseError } from '../../common/errors/db-errors';
import type { RequestMeta } from '../../common/http/request-meta';
import { toLimitOffset } from '../../common/http/pagination';
import { AuditService } from '../audit/audit.service';
import { canAccessShop, type Principal } from '../auth/principal';
import { insertOpeningStock } from '../stock/opening-stock';
import { CategoriesService } from './categories.service';
import {
  assertShopExists,
  canSeeCost,
  escapeLike,
  readShopFilter,
  resolveWriteShopId,
} from './shop-scope';

const { products, productCategories, stockBatches, shops } = schema;

const PRICE_FIELDS = [
  'buyingPrice',
  'wholesalePrice',
  'retailPrice',
  'sellingPrice',
] as const;

function prices(details: ProductDetails) {
  return {
    buyingPrice: details.buyingPrice,
    wholesalePrice: details.wholesalePrice,
    retailPrice: details.retailPrice,
    sellingPrice: details.sellingPrice,
  };
}

/** The product columns a create or edit sets, apart from shop and stock. */
type ProductDetails = Pick<
  typeof products.$inferInsert,
  | 'name'
  | 'sinhalaName'
  | 'barcode'
  | 'unit'
  | 'categoryId'
  | 'supplierName'
  | 'buyingPrice'
  | 'wholesalePrice'
  | 'retailPrice'
  | 'sellingPrice'
  | 'reorderLevel'
>;

function isWholeNumber(quantity: string): boolean {
  return !quantity.includes('.') || /\.0*$/.test(quantity);
}

function detailsFrom(
  input: Omit<UpdateProductRequest, 'applyPricesToStock'>,
  categoryId: string | null,
): ProductDetails {
  return {
    name: input.name,
    sinhalaName: input.sinhalaName || null,
    barcode: input.barcode ?? null,
    unit: input.unit,
    categoryId,
    supplierName: input.supplierName || null,
    buyingPrice: input.buyingPrice,
    wholesalePrice: input.wholesalePrice,
    retailPrice: input.retailPrice,
    sellingPrice: input.sellingPrice,
    reorderLevel: input.reorderLevel ?? null,
  };
}

@Injectable()
export class ProductsService {
  constructor(
    @InjectDatabase() private readonly db: Database,
    private readonly categories: CategoriesService,
    private readonly audit: AuditService,
  ) {}

  async list(
    principal: Principal,
    query: ListProductsQuery,
  ): Promise<Paginated<ProductSummary>> {
    const where = this.filters(principal, query);
    const { limit, offset } = toLimitOffset(query);

    const [rows, [{ total }]] = await Promise.all([
      this.selectRows()
        .where(where)
        .orderBy(asc(products.name), asc(products.id))
        .limit(limit)
        .offset(offset),
      this.db.select({ total: count() }).from(products).where(where),
    ]);
    const showCost = canSeeCost(principal);
    return {
      items: rows.map((row) => toSummary(row, showCost)),
      page: query.page,
      pageSize: query.pageSize,
      total,
    };
  }

  /** Every matching product, up to PRODUCT_EXPORT_MAX_ROWS, for a spreadsheet. */
  async export(
    principal: Principal,
    query: ExportProductsQuery,
  ): Promise<ProductExport> {
    const rows = await this.selectRows()
      .where(this.filters(principal, query))
      .orderBy(asc(shops.name), asc(products.name), asc(products.id))
      .limit(PRODUCT_EXPORT_MAX_ROWS + 1);
    const showCost = canSeeCost(principal);
    return {
      items: rows
        .slice(0, PRODUCT_EXPORT_MAX_ROWS)
        .map((row) => toSummary(row, showCost)),
      truncated: rows.length > PRODUCT_EXPORT_MAX_ROWS,
    };
  }

  private filters(
    principal: Principal,
    query: ExportProductsQuery,
  ): SQL | undefined {
    const conditions: SQL[] = [];
    const shopId = readShopFilter(principal, query.shopId);
    if (shopId) conditions.push(eq(products.shopId, shopId));
    if (query.categoryId)
      conditions.push(eq(products.categoryId, query.categoryId));
    if (query.search) {
      const pattern = `%${escapeLike(query.search)}%`;
      conditions.push(
        or(
          ilike(products.name, pattern),
          ilike(products.sinhalaName, pattern),
          ilike(products.barcode, pattern),
          ilike(products.supplierName, pattern),
        ) as SQL,
      );
    }
    return conditions.length ? and(...conditions) : undefined;
  }

  async get(principal: Principal, id: string): Promise<ProductSummary> {
    const [row] = await this.selectRows().where(eq(products.id, id)).limit(1);
    if (!row || !canAccessShop(principal, row.shopId))
      throw ApiError.notFound('Product not found');
    return toSummary(row, canSeeCost(principal));
  }

  /** Adds a product. Starting stock above zero becomes its first batch. */
  async create(
    principal: Principal,
    input: CreateProductRequest,
    meta: RequestMeta,
  ): Promise<ProductSummary> {
    const shopId = resolveWriteShopId(principal, input.shopId);
    await assertShopExists(this.db, shopId);

    let id: string;
    try {
      id = await this.db.transaction(async (tx) => {
        const categoryId = await this.categories.resolveForProduct(
          tx,
          principal,
          shopId,
          input,
          meta,
        );
        const details = detailsFrom(input, categoryId);
        const [product] = await tx
          .insert(products)
          .values({
            ...details,
            shopId,
            stockQuantity: input.startingStock,
            createdBy: principal.userId,
          })
          .returning({ id: products.id });

        await insertOpeningStock(tx, [
          {
            ...prices(details),
            shopId,
            productId: product.id,
            quantity: input.startingStock,
            supplierName: details.supplierName ?? null,
            createdBy: principal.userId,
            note: 'Starting stock',
          },
        ]);

        await this.audit.record(
          {
            action: 'product.created',
            actorId: principal.userId,
            shopId,
            targetType: 'product',
            targetId: product.id,
            metadata: { ...details, startingStock: input.startingStock },
            meta,
          },
          tx,
        );
        return product.id;
      });
    } catch (error) {
      throw mapDatabaseError(error);
    }
    return this.get(principal, id);
  }

  /**
   * Replaces a product's details. Stock is left alone. Changed prices apply to
   * stock received from now on, and with `applyPricesToStock` also to the
   * batches on hand.
   */
  async update(
    principal: Principal,
    id: string,
    input: UpdateProductRequest,
    meta: RequestMeta,
  ): Promise<ProductSummary> {
    const [current] = await this.db
      .select()
      .from(products)
      .where(eq(products.id, id))
      .limit(1);
    if (!current || !canAccessShop(principal, current.shopId))
      throw ApiError.notFound('Product not found');

    if (!allowsFractions(input.unit) && input.unit !== current.unit) {
      const [fractional] = await this.db
        .select({ quantity: stockBatches.quantityOnHand })
        .from(stockBatches)
        .where(
          and(
            eq(stockBatches.productId, id),
            sql`${stockBatches.quantityOnHand} <> trunc(${stockBatches.quantityOnHand})`,
          ),
        )
        .limit(1);
      if (fractional || !isWholeNumber(current.stockQuantity)) {
        const message = `${PRODUCT_UNIT_LABELS[input.unit]} are counted in whole numbers, but the stock is ${Number(fractional?.quantity ?? current.stockQuantity)}. Keep a unit that allows fractions.`;
        throw ApiError.badRequest('VALIDATION_FAILED', message, [
          { path: 'unit', message },
        ]);
      }
    }

    try {
      await this.db.transaction(async (tx) => {
        const categoryId = await this.categories.resolveForProduct(
          tx,
          principal,
          current.shopId,
          input,
          meta,
        );
        const next = detailsFrom(input, categoryId);
        const changes: Record<string, { from: unknown; to: unknown }> = {};
        for (const key of Object.keys(next) as (keyof ProductDetails)[]) {
          if ((current[key] ?? null) !== (next[key] ?? null)) {
            changes[key] = {
              from: current[key] ?? null,
              to: next[key] ?? null,
            };
          }
        }
        if (Object.keys(changes).length === 0) return;

        await tx.update(products).set(next).where(eq(products.id, id));

        const priceChanges = PRICE_FIELDS.filter((field) => changes[field]);
        let batchesRepriced = 0;
        if (input.applyPricesToStock && priceChanges.length > 0) {
          // Only the prices that changed: each batch keeps the others.
          const repriced = await tx
            .update(stockBatches)
            .set(
              Object.fromEntries(
                priceChanges.map((field) => [field, next[field]]),
              ) as Partial<typeof stockBatches.$inferInsert>,
            )
            .where(
              and(
                eq(stockBatches.productId, id),
                gt(stockBatches.quantityOnHand, '0'),
              ),
            )
            .returning({ id: stockBatches.id });
          batchesRepriced = repriced.length;
        }
        await this.audit.record(
          {
            action: 'product.updated',
            actorId: principal.userId,
            shopId: current.shopId,
            targetType: 'product',
            targetId: id,
            metadata: { name: next.name, changes, batchesRepriced },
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

  private selectRows() {
    return this.db
      .select({
        id: products.id,
        shopId: products.shopId,
        shopName: shops.name,
        name: products.name,
        sinhalaName: products.sinhalaName,
        barcode: products.barcode,
        unit: products.unit,
        categoryId: productCategories.id,
        categoryName: productCategories.name,
        supplierName: products.supplierName,
        buyingPrice: products.buyingPrice,
        wholesalePrice: products.wholesalePrice,
        retailPrice: products.retailPrice,
        sellingPrice: products.sellingPrice,
        stockQuantity: products.stockQuantity,
        reorderLevel: products.reorderLevel,
        stockPriceMin: sql<
          string | null
        >`(select min(b.selling_price) from stock_batches b where b.product_id = ${products.id} and b.quantity_on_hand > 0)`,
        stockPriceMax: sql<
          string | null
        >`(select max(b.selling_price) from stock_batches b where b.product_id = ${products.id} and b.quantity_on_hand > 0)`,
        createdAt: products.createdAt,
        updatedAt: products.updatedAt,
      })
      .from(products)
      .innerJoin(shops, eq(shops.id, products.shopId))
      .leftJoin(
        productCategories,
        eq(productCategories.id, products.categoryId),
      )
      .$dynamic();
  }
}

interface ProductRowView {
  id: string;
  shopId: string;
  shopName: string;
  name: string;
  sinhalaName: string | null;
  barcode: string | null;
  unit: ProductUnit;
  categoryId: string | null;
  categoryName: string | null;
  supplierName: string | null;
  buyingPrice: string;
  wholesalePrice: string;
  retailPrice: string;
  sellingPrice: string;
  stockQuantity: string;
  reorderLevel: string | null;
  stockPriceMin: string | null;
  stockPriceMax: string | null;
  createdAt: Date;
  updatedAt: Date;
}

function toSummary(row: ProductRowView, showCost: boolean): ProductSummary {
  return {
    id: row.id,
    shop: { id: row.shopId, name: row.shopName },
    name: row.name,
    sinhalaName: row.sinhalaName,
    barcode: row.barcode,
    unit: row.unit,
    category:
      row.categoryId && row.categoryName
        ? { id: row.categoryId, name: row.categoryName }
        : null,
    supplierName: row.supplierName,
    buyingPrice: showCost ? row.buyingPrice : null,
    wholesalePrice: row.wholesalePrice,
    retailPrice: row.retailPrice,
    sellingPrice: row.sellingPrice,
    stockQuantity: row.stockQuantity,
    reorderLevel: row.reorderLevel,
    stockPriceRange:
      row.stockPriceMin !== null && row.stockPriceMax !== null
        ? { min: row.stockPriceMin, max: row.stockPriceMax }
        : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
