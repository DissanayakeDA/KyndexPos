import { Injectable } from '@nestjs/common';
import { and, asc, count, desc, eq, gt, max, sql, type SQL } from 'drizzle-orm';
import {
  type Database,
  type DatabaseExecutor,
  InjectDatabase,
  schema,
} from '@kyndex-pos/api-database';
import {
  type AdjustStockRequest,
  allowsFractions,
  type ListStockBatchesQuery,
  type ListStockMovementsQuery,
  type Paginated,
  PRODUCT_UNIT_LABELS,
  type ProductUnit,
  type ReceiveStockRequest,
  STOCK_ADJUSTMENT_REASON_LABELS,
  type StockBatch,
  type StockMovement,
  type UpdateStockBatchRequest,
} from '@kyndex-pos/shared-contracts';
import { ApiError } from '../../common/errors/api-error';
import { mapDatabaseError } from '../../common/errors/db-errors';
import type { RequestMeta } from '../../common/http/request-meta';
import { toLimitOffset } from '../../common/http/pagination';
import { AuditService } from '../audit/audit.service';
import { canAccessShop, type Principal } from '../auth/principal';
import { canSeeCost, readShopFilter } from '../products/shop-scope';
import { toStockBatch, toStockMovement } from './stock.views';

const {
  products,
  saleItems,
  sales,
  stockBatches,
  stockMovements,
  shops,
  users,
} = schema;

const PRICE_FIELDS = [
  'buyingPrice',
  'wholesalePrice',
  'retailPrice',
  'sellingPrice',
] as const;

/** Stock kept in batches: receiving creates one, adjustments change one. */
@Injectable()
export class StockService {
  constructor(
    @InjectDatabase() private readonly db: Database,
    private readonly audit: AuditService,
  ) {}

  /** A product's batches, oldest first: the order stock is sold in. */
  async listBatches(
    principal: Principal,
    productId: string,
    query: ListStockBatchesQuery,
  ): Promise<StockBatch[]> {
    await this.productFor(this.db, principal, productId);
    const rows = await this.db
      .select()
      .from(stockBatches)
      .where(
        and(
          eq(stockBatches.productId, productId),
          query.inStock ? gt(stockBatches.quantityOnHand, '0') : undefined,
        ),
      )
      .orderBy(asc(stockBatches.receivedAt), asc(stockBatches.number));
    const showCost = canSeeCost(principal);
    return rows.map((row) => toStockBatch(row, showCost));
  }

  /**
   * Records a delivery as a new batch. Its prices become the product's current
   * prices, the defaults for the next delivery.
   */
  async receive(
    principal: Principal,
    productId: string,
    input: ReceiveStockRequest,
    meta: RequestMeta,
  ): Promise<StockBatch> {
    try {
      const row = await this.db.transaction(async (tx) => {
        const product = await this.productFor(tx, principal, productId, {
          lock: true,
        });
        assertWholeQuantity(product.unit, input.quantity, 'quantity');

        const [{ last }] = await tx
          .select({ last: max(stockBatches.number) })
          .from(stockBatches)
          .where(eq(stockBatches.productId, productId));
        const [batch] = await tx
          .insert(stockBatches)
          .values({
            shopId: product.shopId,
            productId,
            number: (last ?? 0) + 1,
            code: input.code || null,
            supplierName: input.supplierName || null,
            expiryDate: input.expiryDate ?? null,
            manufacturedDate: input.manufacturedDate ?? null,
            buyingPrice: input.buyingPrice,
            wholesalePrice: input.wholesalePrice,
            retailPrice: input.retailPrice,
            sellingPrice: input.sellingPrice,
            quantityReceived: input.quantity,
            quantityOnHand: input.quantity,
            createdBy: principal.userId,
          })
          .returning();

        const priceChanges = changedPrices(product, input);
        await tx
          .update(products)
          .set({
            stockQuantity: sql`${products.stockQuantity} + ${input.quantity}::numeric`,
            buyingPrice: input.buyingPrice,
            wholesalePrice: input.wholesalePrice,
            retailPrice: input.retailPrice,
            sellingPrice: input.sellingPrice,
          })
          .where(eq(products.id, productId));

        await tx.insert(stockMovements).values({
          shopId: product.shopId,
          productId,
          batchId: batch.id,
          type: 'received',
          quantity: input.quantity,
          balanceAfter: input.quantity,
          unitCost: input.buyingPrice,
          note: input.note || null,
          createdBy: principal.userId,
        });

        await this.audit.record(
          {
            action: 'stock.received',
            actorId: principal.userId,
            shopId: product.shopId,
            targetType: 'stock_batch',
            targetId: batch.id,
            metadata: {
              productId,
              productName: product.name,
              batchNumber: batch.number,
              quantity: input.quantity,
              prices: pricesOf(input),
              productPriceChanges: priceChanges,
              expiryDate: input.expiryDate ?? null,
            },
            meta,
          },
          tx,
        );
        return batch;
      });
      return toStockBatch(row, canSeeCost(principal));
    } catch (error) {
      throw mapDatabaseError(error);
    }
  }

  /**
   * Corrects a batch's details and prices. Correcting the newest batch also
   * changes the product's current prices, which come from it.
   */
  async updateBatch(
    principal: Principal,
    batchId: string,
    input: UpdateStockBatchRequest,
    meta: RequestMeta,
  ): Promise<StockBatch> {
    try {
      const row = await this.db.transaction(async (tx) => {
        const { product, batch } = await this.batchFor(tx, principal, batchId);
        const prices = pricesOf({
          ...input,
          buyingPrice: input.buyingPrice ?? batch.buyingPrice,
        });
        const next = {
          code: input.code || null,
          supplierName: input.supplierName || null,
          expiryDate: input.expiryDate ?? null,
          manufacturedDate: input.manufacturedDate ?? null,
          ...prices,
        };
        const changes: Record<string, { from: unknown; to: unknown }> = {};
        for (const key of Object.keys(next) as (keyof typeof next)[]) {
          if ((batch[key] ?? null) !== (next[key] ?? null))
            changes[key] = { from: batch[key] ?? null, to: next[key] ?? null };
        }
        if (Object.keys(changes).length === 0) return batch;

        const [updated] = await tx
          .update(stockBatches)
          .set(next)
          .where(eq(stockBatches.id, batchId))
          .returning();

        const [{ last }] = await tx
          .select({ last: max(stockBatches.number) })
          .from(stockBatches)
          .where(eq(stockBatches.productId, product.id));
        const isNewest = last === batch.number;
        if (isNewest && PRICE_FIELDS.some((field) => changes[field]))
          await tx
            .update(products)
            .set(prices)
            .where(eq(products.id, product.id));

        await this.audit.record(
          {
            action: 'stock.batch_updated',
            actorId: principal.userId,
            shopId: product.shopId,
            targetType: 'stock_batch',
            targetId: batchId,
            metadata: {
              productId: product.id,
              productName: product.name,
              batchNumber: batch.number,
              changes,
              productPricesUpdated: isNewest,
            },
            meta,
          },
          tx,
        );
        return updated;
      });
      return toStockBatch(row, canSeeCost(principal));
    } catch (error) {
      throw mapDatabaseError(error);
    }
  }

  /** Adds stock to a batch or takes it away, with a reason. */
  async adjust(
    principal: Principal,
    input: AdjustStockRequest,
    meta: RequestMeta,
  ): Promise<StockBatch> {
    try {
      const row = await this.db.transaction(async (tx) => {
        const { product, batch } = await this.batchFor(
          tx,
          principal,
          input.batchId,
        );
        assertWholeQuantity(product.unit, input.quantity, 'quantity');

        const removing = input.direction === 'decrease';
        if (removing && Number(input.quantity) > Number(batch.quantityOnHand)) {
          const message =
            Number(batch.quantityOnHand) === 0
              ? `Batch ${batch.number} has no stock left to remove`
              : `Batch ${batch.number} has only ${Number(batch.quantityOnHand)} ${product.unit} left`;
          throw ApiError.badRequest('VALIDATION_FAILED', message, [
            { path: 'quantity', message },
          ]);
        }
        const change = removing ? `-${input.quantity}` : input.quantity;

        const [updated] = await tx
          .update(stockBatches)
          .set({
            quantityOnHand: sql`${stockBatches.quantityOnHand} + ${change}::numeric`,
          })
          .where(eq(stockBatches.id, batch.id))
          .returning();
        await tx
          .update(products)
          .set({
            stockQuantity: sql`${products.stockQuantity} + ${change}::numeric`,
          })
          .where(eq(products.id, product.id));
        await tx.insert(stockMovements).values({
          shopId: product.shopId,
          productId: product.id,
          batchId: batch.id,
          type: 'adjustment',
          reason: input.reason,
          quantity: change,
          balanceAfter: updated.quantityOnHand,
          unitCost: batch.buyingPrice,
          note: input.note || null,
          createdBy: principal.userId,
        });

        await this.audit.record(
          {
            action: 'stock.adjusted',
            actorId: principal.userId,
            shopId: product.shopId,
            targetType: 'stock_batch',
            targetId: batch.id,
            metadata: {
              productId: product.id,
              productName: product.name,
              batchNumber: batch.number,
              change,
              reason: STOCK_ADJUSTMENT_REASON_LABELS[input.reason],
              note: input.note ?? null,
              from: batch.quantityOnHand,
              to: updated.quantityOnHand,
            },
            meta,
          },
          tx,
        );
        return updated;
      });
      return toStockBatch(row, canSeeCost(principal));
    } catch (error) {
      throw mapDatabaseError(error);
    }
  }

  /** Stock history, newest first. */
  async listMovements(
    principal: Principal,
    query: ListStockMovementsQuery,
  ): Promise<Paginated<StockMovement>> {
    const conditions: SQL[] = [];
    const shopId = readShopFilter(principal, query.shopId);
    if (shopId) conditions.push(eq(stockMovements.shopId, shopId));
    if (query.productId)
      conditions.push(eq(stockMovements.productId, query.productId));
    if (query.type) conditions.push(eq(stockMovements.type, query.type));
    const where = conditions.length ? and(...conditions) : undefined;
    const { limit, offset } = toLimitOffset(query);

    const [rows, [{ total }]] = await Promise.all([
      this.db
        .select({
          id: stockMovements.id,
          shopId: stockMovements.shopId,
          shopName: shops.name,
          productId: stockMovements.productId,
          productName: products.name,
          productUnit: products.unit,
          batchId: stockMovements.batchId,
          batchNumber: stockBatches.number,
          batchCode: stockBatches.code,
          type: stockMovements.type,
          reason: stockMovements.reason,
          saleId: sales.id,
          saleNumber: sales.number,
          quantity: stockMovements.quantity,
          balanceAfter: stockMovements.balanceAfter,
          note: stockMovements.note,
          createdById: users.id,
          createdByName: users.fullName,
          createdAt: stockMovements.createdAt,
        })
        .from(stockMovements)
        .innerJoin(shops, eq(shops.id, stockMovements.shopId))
        .innerJoin(products, eq(products.id, stockMovements.productId))
        .innerJoin(stockBatches, eq(stockBatches.id, stockMovements.batchId))
        .leftJoin(saleItems, eq(saleItems.id, stockMovements.saleItemId))
        .leftJoin(sales, eq(sales.id, saleItems.saleId))
        .leftJoin(users, eq(users.id, stockMovements.createdBy))
        .where(where)
        .orderBy(desc(stockMovements.createdAt), desc(stockMovements.id))
        .limit(limit)
        .offset(offset),
      this.db.select({ total: count() }).from(stockMovements).where(where),
    ]);
    return {
      items: rows.map(toStockMovement),
      page: query.page,
      pageSize: query.pageSize,
      total,
    };
  }

  /**
   * The product, if the caller may see it. With `lock`, the product row is
   * locked for the transaction: every stock change locks it first, so changes
   * to one product's stock happen one at a time.
   */
  private async productFor(
    db: DatabaseExecutor,
    principal: Principal,
    productId: string,
    { lock = false } = {},
  ) {
    const query = db
      .select()
      .from(products)
      .where(eq(products.id, productId))
      .limit(1);
    const [product] = lock ? await query.for('update') : await query;
    if (!product || !canAccessShop(principal, product.shopId))
      throw ApiError.notFound('Product not found');
    return product;
  }

  /** A batch and its product, both locked for the transaction. */
  private async batchFor(
    tx: DatabaseExecutor,
    principal: Principal,
    batchId: string,
  ) {
    const [found] = await tx
      .select({ productId: stockBatches.productId })
      .from(stockBatches)
      .where(eq(stockBatches.id, batchId))
      .limit(1);
    const [product] = found
      ? await tx
          .select()
          .from(products)
          .where(eq(products.id, found.productId))
          .for('update')
      : [];
    if (!product || !canAccessShop(principal, product.shopId))
      throw ApiError.notFound('Batch not found');
    const [batch] = await tx
      .select()
      .from(stockBatches)
      .where(eq(stockBatches.id, batchId))
      .for('update');
    return { product, batch };
  }
}

function pricesOf(input: Record<(typeof PRICE_FIELDS)[number], string>) {
  return {
    buyingPrice: input.buyingPrice,
    wholesalePrice: input.wholesalePrice,
    retailPrice: input.retailPrice,
    sellingPrice: input.sellingPrice,
  };
}

function changedPrices(
  current: Record<(typeof PRICE_FIELDS)[number], string>,
  next: Record<(typeof PRICE_FIELDS)[number], string>,
) {
  const changes: Record<string, { from: string; to: string }> = {};
  for (const field of PRICE_FIELDS) {
    if (current[field] !== next[field])
      changes[field] = { from: current[field], to: next[field] };
  }
  return changes;
}

function assertWholeQuantity(
  unit: ProductUnit,
  quantity: string,
  path: string,
): void {
  if (allowsFractions(unit) || /\.0+$/.test(quantity)) return;
  const message = `${PRODUCT_UNIT_LABELS[unit]} are counted in whole numbers`;
  throw ApiError.badRequest('VALIDATION_FAILED', message, [{ path, message }]);
}
