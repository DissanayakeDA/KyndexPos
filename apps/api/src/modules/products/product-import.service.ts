import { Injectable } from '@nestjs/common';
import { and, eq, inArray, or, type SQL, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import {
  type Database,
  InjectDatabase,
  schema,
} from '@kyndex-pos/api-database';
import type {
  ImportProductsRequest,
  ProductImportResult,
} from '@kyndex-pos/shared-contracts';
import { mapDatabaseError } from '../../common/errors/db-errors';
import type { RequestMeta } from '../../common/http/request-meta';
import { type AuditEntry, AuditService } from '../audit/audit.service';
import type { Principal } from '../auth/principal';
import {
  type ExistingProduct,
  type ImportDetails,
  type ImportPlan,
  parseImportRows,
  planImport,
} from './product-import.plan';
import { assertShopExists, resolveWriteShopId } from './shop-scope';
import { insertOpeningStock } from '../stock/opening-stock';

const { products, productCategories } = schema;

/** Rows per INSERT, well under Postgres' 65,535 parameter limit. */
const CHUNK = 500;

function chunks<T>(items: readonly T[]): T[][] {
  const result: T[][] = [];
  for (let start = 0; start < items.length; start += CHUNK)
    result.push(items.slice(start, start + CHUNK));
  return result;
}

/** `excluded.<column>` in an upsert, for the snake_case column name. */
const excluded = (column: string) => sql.raw(`excluded.${column}`);

/**
 * Imports products from spreadsheet rows. The whole file is checked first; if
 * any row has a problem nothing is saved. Rows matching an existing product (by
 * product ID, else barcode, else name) update it; others are added. Stock is only set for
 * new products: existing stock changes only through stock movements.
 */
@Injectable()
export class ProductImportService {
  constructor(
    @InjectDatabase() private readonly db: Database,
    private readonly audit: AuditService,
  ) {}

  async import(
    principal: Principal,
    input: ImportProductsRequest,
    meta: RequestMeta,
  ): Promise<ProductImportResult> {
    const shopId = resolveWriteShopId(principal, input.shopId);
    await assertShopExists(this.db, shopId);

    const { rows, issues: rowIssues } = parseImportRows(input.rows);
    const ids = rows.flatMap((row) => (row.id ? [row.id] : []));
    const barcodes = rows.flatMap((row) => (row.barcode ? [row.barcode] : []));
    // Rows with neither may update the product with the same name.
    const names = rows.flatMap((row) =>
      row.id || row.barcode ? [] : [row.name.toLowerCase()],
    );

    const matchConditions: SQL[] = [];
    if (ids.length) matchConditions.push(inArray(products.id, ids));
    if (barcodes.length)
      matchConditions.push(inArray(products.barcode, barcodes));
    if (names.length)
      matchConditions.push(inArray(sql`lower(${products.name})`, names));

    const [existing, categories] = await Promise.all([
      matchConditions.length
        ? this.db
            .select({
              id: products.id,
              name: products.name,
              sinhalaName: products.sinhalaName,
              barcode: products.barcode,
              unit: products.unit,
              categoryId: products.categoryId,
              supplierName: products.supplierName,
              buyingPrice: products.buyingPrice,
              wholesalePrice: products.wholesalePrice,
              retailPrice: products.retailPrice,
              sellingPrice: products.sellingPrice,
              stockQuantity: products.stockQuantity,
              reorderLevel: products.reorderLevel,
            })
            .from(products)
            .where(and(eq(products.shopId, shopId), or(...matchConditions)))
        : Promise.resolve([] as ExistingProduct[]),
      this.db
        .select({ id: productCategories.id, name: productCategories.name })
        .from(productCategories)
        .where(eq(productCategories.shopId, shopId)),
    ]);

    const plan = planImport(rows, existing, categories, {
      reorderLevels: input.reorderLevels,
      sinhalaNames: input.sinhalaNames,
    });
    const issues = [...rowIssues, ...plan.issues].sort((a, b) => a.row - b.row);
    const result: ProductImportResult = {
      dryRun: input.dryRun,
      saved: false,
      created: plan.creates.length,
      updated: plan.updates.length,
      unchanged: plan.unchanged,
      newCategories: plan.newCategories,
      issues,
    };
    if (issues.length > 0 || input.dryRun) return result;
    if (plan.creates.length === 0 && plan.updates.length === 0) {
      return { ...result, saved: true };
    }

    try {
      await this.write(principal, shopId, plan, categories, meta);
    } catch (error) {
      throw mapDatabaseError(error);
    }
    return { ...result, saved: true };
  }

  private async write(
    principal: Principal,
    shopId: string,
    plan: ImportPlan,
    categories: { id: string; name: string }[],
    meta: RequestMeta,
  ): Promise<void> {
    const actor = { actorId: principal.userId, shopId, meta };

    await this.db.transaction(async (tx) => {
      const audit: AuditEntry[] = [];

      // Categories by lowercased name, including the ones this import creates.
      const categoryIds = new Map(
        categories.map((category) => [
          category.name.toLowerCase(),
          category.id,
        ]),
      );
      if (plan.newCategories.length > 0) {
        const created = await tx
          .insert(productCategories)
          .values(
            plan.newCategories.map((name) => ({
              shopId,
              name,
              createdBy: principal.userId,
            })),
          )
          .returning({
            id: productCategories.id,
            name: productCategories.name,
          });
        for (const category of created) {
          categoryIds.set(category.name.toLowerCase(), category.id);
          audit.push({
            ...actor,
            action: 'category.created',
            targetType: 'product_category',
            targetId: category.id,
            metadata: { name: category.name, source: 'import' },
          });
        }
      }

      const columns = (details: ImportDetails) => ({
        name: details.name,
        sinhalaName: details.sinhalaName,
        barcode: details.barcode,
        unit: details.unit,
        categoryId: details.categoryName
          ? (categoryIds.get(details.categoryName.toLowerCase()) ?? null)
          : null,
        supplierName: details.supplierName,
        buyingPrice: details.buyingPrice,
        wholesalePrice: details.wholesalePrice,
        retailPrice: details.retailPrice,
        sellingPrice: details.sellingPrice,
        reorderLevel: details.reorderLevel,
      });

      // Ids are made here, so each stock movement and audit entry is tied to
      // its product without relying on the order RETURNING gives rows back.
      const creates = plan.creates.map((create) => ({
        ...create,
        id: randomUUID(),
      }));
      for (const batch of chunks(creates)) {
        await tx.insert(products).values(
          batch.map((create) => ({
            ...columns(create.details),
            id: create.id,
            shopId,
            stockQuantity: create.stock,
            createdBy: principal.userId,
          })),
        );

        await insertOpeningStock(
          tx,
          batch.map((create) => ({
            shopId,
            productId: create.id,
            quantity: create.stock,
            supplierName: create.details.supplierName ?? null,
            buyingPrice: create.details.buyingPrice,
            wholesalePrice: create.details.wholesalePrice,
            retailPrice: create.details.retailPrice,
            sellingPrice: create.details.sellingPrice,
            createdBy: principal.userId,
            note: 'Starting stock (import)',
          })),
        );

        for (const create of batch) {
          audit.push({
            ...actor,
            action: 'product.created',
            targetType: 'product',
            targetId: create.id,
            metadata: {
              ...create.details,
              startingStock: create.stock,
              source: 'import',
            },
          });
        }
      }

      // One upsert per batch updates the matched products. Stock, shop and
      // creator are left as they are.
      for (const batch of chunks(plan.updates)) {
        await tx
          .insert(products)
          .values(
            batch.map((update) => ({
              ...columns(update.details),
              id: update.product.id,
              shopId,
            })),
          )
          .onConflictDoUpdate({
            target: products.id,
            set: {
              name: excluded('name'),
              sinhalaName: excluded('sinhala_name'),
              barcode: excluded('barcode'),
              unit: excluded('unit'),
              categoryId: excluded('category_id'),
              supplierName: excluded('supplier_name'),
              buyingPrice: excluded('buying_price'),
              wholesalePrice: excluded('wholesale_price'),
              retailPrice: excluded('retail_price'),
              sellingPrice: excluded('selling_price'),
              reorderLevel: excluded('reorder_level'),
              updatedAt: sql`now()`,
            },
          });
        for (const update of batch) {
          audit.push({
            ...actor,
            action: 'product.updated',
            targetType: 'product',
            targetId: update.product.id,
            metadata: {
              name: update.details.name,
              changes: update.changes,
              source: 'import',
            },
          });
        }
      }

      audit.push({
        ...actor,
        action: 'product.imported',
        metadata: {
          created: plan.creates.length,
          updated: plan.updates.length,
          unchanged: plan.unchanged,
          newCategories: plan.newCategories,
        },
      });
      await this.audit.recordMany(audit, tx);
    });
  }
}
