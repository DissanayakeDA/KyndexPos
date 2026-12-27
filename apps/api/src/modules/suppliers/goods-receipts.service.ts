import { HttpStatus, Injectable } from '@nestjs/common';
import {
  and,
  asc,
  count,
  desc,
  eq,
  ilike,
  inArray,
  max,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import {
  type Database,
  type DatabaseExecutor,
  InjectDatabase,
  schema,
} from '@kyndex-pos/api-database';
import {
  allowsFractions,
  type CreateGoodsReceiptRequest,
  formatGrnNumber,
  fromCents,
  fromThousandths,
  type GoodsReceipt,
  type GoodsReceiptLineRequest,
  type GoodsReceiptSummary,
  goodsReceiptLineTotal,
  goodsReceiptTotal,
  type ListGoodsReceiptsQuery,
  type Paginated,
  parseGrnNumber,
  PRODUCT_UNIT_LABELS,
  shopDate,
  toCents,
  toThousandths,
} from '@kyndex-pos/shared-contracts';
import { ApiError } from '../../common/errors/api-error';
import { mapDatabaseError } from '../../common/errors/db-errors';
import { toLimitOffset } from '../../common/http/pagination';
import type { RequestMeta } from '../../common/http/request-meta';
import { AuditService } from '../audit/audit.service';
import { canAccessShop, type Principal } from '../auth/principal';
import { lockDrawer } from '../shifts/drawer-flows';
import { assertOnShift } from '../shifts/on-shift';
import { escapeLike, readShopFilter } from '../products/shop-scope';
import {
  paymentColumns,
  paymentDetails,
  saveSupplierPayment,
  toPayment,
} from './supplier-payments';
import { findSupplier } from './suppliers.service';

const {
  cheques,
  goodsReceiptItems,
  goodsReceipts,
  products,
  shops,
  stockBatches,
  stockMovements,
  supplierEntries,
  suppliers,
  users,
} = schema;

const PRICE_FIELDS = [
  'buyingPrice',
  'wholesalePrice',
  'retailPrice',
  'sellingPrice',
] as const;
type Prices = Record<(typeof PRICE_FIELDS)[number], string>;

const summaryColumns = {
  id: goodsReceipts.id,
  shopId: goodsReceipts.shopId,
  shopName: shops.name,
  number: goodsReceipts.number,
  supplierId: suppliers.id,
  supplierName: suppliers.name,
  supplierPhone: suppliers.phone,
  supplierAddress: suppliers.address,
  supplierInvoiceNo: goodsReceipts.supplierInvoiceNo,
  receivedOn: goodsReceipts.receivedOn,
  lineCount: sql<number>`(select count(*) from ${goodsReceiptItems} where ${goodsReceiptItems.goodsReceiptId} = ${goodsReceipts.id})::int`,
  total: goodsReceipts.total,
  paid: sql<string>`(select coalesce(-sum(${supplierEntries.amount}), 0)::numeric(14, 2)::text from ${supplierEntries} where ${supplierEntries.goodsReceiptId} = ${goodsReceipts.id} and ${supplierEntries.type} = 'payment')`,
  note: goodsReceipts.note,
  createdById: users.id,
  createdByName: users.fullName,
  createdAt: goodsReceipts.createdAt,
};

interface SummaryRow {
  id: string;
  shopId: string;
  shopName: string;
  number: number;
  supplierId: string;
  supplierName: string;
  supplierPhone: string | null;
  supplierAddress: string | null;
  supplierInvoiceNo: string | null;
  receivedOn: string;
  lineCount: number;
  total: string;
  paid: string;
  note: string | null;
  createdById: string | null;
  createdByName: string | null;
  createdAt: Date;
}

function toSummary(row: SummaryRow): GoodsReceiptSummary {
  return {
    id: row.id,
    shop: { id: row.shopId, name: row.shopName },
    number: row.number,
    supplier: { id: row.supplierId, name: row.supplierName },
    supplierInvoiceNo: row.supplierInvoiceNo,
    receivedOn: row.receivedOn,
    lineCount: row.lineCount,
    total: row.total,
    paid: row.paid,
    note: row.note,
    createdBy:
      row.createdById && row.createdByName
        ? { id: row.createdById, fullName: row.createdByName }
        : null,
    createdAt: row.createdAt.toISOString(),
  };
}

interface Issue {
  path: string;
  message: string;
}

/**
 * Goods received notes: deliveries from suppliers. Saving one receives every
 * item as a new batch and adds the total to what the shop owes the supplier.
 */
@Injectable()
export class GoodsReceiptsService {
  constructor(
    @InjectDatabase() private readonly db: Database,
    private readonly audit: AuditService,
  ) {}

  /** GRNs, newest first. */
  async list(
    principal: Principal,
    query: ListGoodsReceiptsQuery,
  ): Promise<Paginated<GoodsReceiptSummary>> {
    const conditions: SQL[] = [];
    const shopId = readShopFilter(principal, query.shopId);
    if (shopId) conditions.push(eq(goodsReceipts.shopId, shopId));
    if (query.supplierId)
      conditions.push(eq(goodsReceipts.supplierId, query.supplierId));
    if (query.search) {
      const number = parseGrnNumber(query.search);
      const byInvoice = ilike(
        goodsReceipts.supplierInvoiceNo,
        `%${escapeLike(query.search)}%`,
      );
      conditions.push(
        number === null
          ? byInvoice
          : (or(eq(goodsReceipts.number, number), byInvoice) as SQL),
      );
    }
    const where = conditions.length ? and(...conditions) : undefined;
    const { limit, offset } = toLimitOffset(query);

    const [rows, [{ total }]] = await Promise.all([
      this.db
        .select(summaryColumns)
        .from(goodsReceipts)
        .innerJoin(shops, eq(shops.id, goodsReceipts.shopId))
        .innerJoin(suppliers, eq(suppliers.id, goodsReceipts.supplierId))
        .leftJoin(users, eq(users.id, goodsReceipts.createdBy))
        .where(where)
        .orderBy(desc(goodsReceipts.createdAt), desc(goodsReceipts.number))
        .limit(limit)
        .offset(offset),
      this.db.select({ total: count() }).from(goodsReceipts).where(where),
    ]);
    return {
      items: rows.map(toSummary),
      page: query.page,
      pageSize: query.pageSize,
      total,
    };
  }

  /** A GRN with its items and the batches they became. */
  async get(principal: Principal, id: string): Promise<GoodsReceipt> {
    return this.load(this.db, principal, id);
  }

  /**
   * Saves a delivery. Each line becomes a batch with its own prices, which also
   * become the product's current prices, and the GRN's total is added to what
   * the shop owes the supplier. A payment made with it is then taken off.
   * Sending the same GRN again (same `clientRef`) returns the GRN already saved.
   */
  async create(
    principal: Principal,
    input: CreateGoodsReceiptRequest,
    meta: RequestMeta,
  ): Promise<GoodsReceipt> {
    if (input.receivedOn > shopDate()) {
      const message = 'The date received cannot be after today';
      throw ApiError.badRequest('VALIDATION_FAILED', message, [
        { path: 'receivedOn', message },
      ]);
    }
    if (input.payment && !principal.permissions.has('suppliers:pay'))
      throw ApiError.forbidden(
        'FORBIDDEN',
        'You may not pay suppliers. Save the GRN without a payment: the total is added to what the shop owes.',
      );

    try {
      const id = await this.db.transaction(async (tx) => {
        const { shopId } = await findSupplier(tx, principal, input.supplierId);
        // One GRN at a time per shop, so GRN numbers count up without gaps.
        // Sales do not wait for it: they lock the shop row, not this.
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtextextended(${`goods_receipts:${shopId}`}, 0))`,
        );
        // Paid in cash: it comes out of the drawer, so hold the drawer before
        // any row, as bills do. The payment falls wholly inside a shift or not.
        const paidAt =
          input.payment?.method === 'cash'
            ? (await lockDrawer(tx, shopId)).now
            : undefined;
        const [existing] = await tx
          .select({ id: goodsReceipts.id })
          .from(goodsReceipts)
          .where(
            and(
              eq(goodsReceipts.shopId, shopId),
              eq(goodsReceipts.clientRef, input.clientRef),
            ),
          )
          .limit(1);
        if (existing) return existing.id;
        // Cashiers pay out cash only on their own shift.
        if (input.payment?.method === 'cash')
          await assertOnShift(tx, principal, shopId, 'pay suppliers in cash');

        const supplier = await findSupplier(tx, principal, input.supplierId, {
          lock: true,
        });
        if (input.supplierInvoiceNo) {
          const [entered] = await tx
            .select({ number: goodsReceipts.number })
            .from(goodsReceipts)
            .where(
              and(
                eq(goodsReceipts.supplierId, supplier.id),
                sql`lower(${goodsReceipts.supplierInvoiceNo}) = lower(${input.supplierInvoiceNo})`,
              ),
            )
            .limit(1);
          if (entered) {
            const message = `Invoice ${input.supplierInvoiceNo} from ${supplier.name} is already entered, in ${formatGrnNumber(entered.number)}`;
            throw new ApiError(
              HttpStatus.CONFLICT,
              'SUPPLIER_INVOICE_TAKEN',
              message,
              [{ path: 'supplierInvoiceNo', message }],
            );
          }
        }

        const productIds = [
          ...new Set(input.lines.map((line) => line.productId)),
        ].sort();
        // Locked in id order, like every stock change, so they never deadlock.
        const productRows = await tx
          .select()
          .from(products)
          .where(
            and(inArray(products.id, productIds), eq(products.shopId, shopId)),
          )
          .orderBy(asc(products.id))
          .for('update');
        const productById = new Map(productRows.map((row) => [row.id, row]));

        const issues: Issue[] = [];
        for (const [index, line] of input.lines.entries()) {
          const product = productById.get(line.productId);
          if (!product) {
            issues.push({
              path: `lines.${index}.productId`,
              message: 'Product not found',
            });
          } else if (
            !allowsFractions(product.unit) &&
            toThousandths(line.quantity) % 1000 !== 0
          ) {
            issues.push({
              path: `lines.${index}.quantity`,
              message: `${product.name}: ${PRODUCT_UNIT_LABELS[product.unit]} are counted in whole numbers`,
            });
          }
        }
        if (issues.length > 0)
          throw ApiError.badRequest(
            'VALIDATION_FAILED',
            issues[0]?.message ?? 'Check the items',
            issues,
          );

        // Each line is a new batch of its product, numbered after the last.
        const lastNumbers = await tx
          .select({
            productId: stockBatches.productId,
            last: max(stockBatches.number),
          })
          .from(stockBatches)
          .where(inArray(stockBatches.productId, productIds))
          .groupBy(stockBatches.productId);
        const lastNumber = new Map(
          lastNumbers.map((row) => [row.productId, row.last ?? 0]),
        );
        const currentPrices = new Map<string, Prices>(
          productRows.map((row) => [row.id, pricesOf(row)]),
        );
        const planned = input.lines.map((line, index) => {
          const product = productById.get(line.productId);
          if (!product) throw new Error('Checked above');
          const batchNumber = (lastNumber.get(product.id) ?? 0) + 1;
          lastNumber.set(product.id, batchNumber);
          const prices = pricesOf(line);
          const priceChanges = changedPrices(
            currentPrices.get(product.id) ?? prices,
            prices,
          );
          currentPrices.set(product.id, prices);
          return {
            lineNo: index + 1,
            line,
            product,
            batchNumber,
            prices,
            priceChanges,
            total: goodsReceiptLineTotal(line),
          };
        });
        const total = goodsReceiptTotal(input.lines);

        const [{ last }] = await tx
          .select({ last: max(goodsReceipts.number) })
          .from(goodsReceipts)
          .where(eq(goodsReceipts.shopId, shopId));
        const number = (last ?? 0) + 1;
        const grnLabel = formatGrnNumber(number);
        const [receipt] = await tx
          .insert(goodsReceipts)
          .values({
            shopId,
            number,
            clientRef: input.clientRef,
            supplierId: supplier.id,
            supplierInvoiceNo: input.supplierInvoiceNo || null,
            receivedOn: input.receivedOn,
            note: input.note || null,
            total,
            createdBy: principal.userId,
          })
          .returning({ id: goodsReceipts.id });

        const batches = await tx
          .insert(stockBatches)
          .values(
            planned.map((plan) => ({
              shopId,
              productId: plan.product.id,
              number: plan.batchNumber,
              code: plan.line.code || null,
              supplierName: supplier.name,
              expiryDate: plan.line.expiryDate ?? null,
              manufacturedDate: plan.line.manufacturedDate ?? null,
              ...plan.prices,
              quantityReceived: plan.line.quantity,
              quantityOnHand: plan.line.quantity,
              createdBy: principal.userId,
            })),
          )
          .returning({
            id: stockBatches.id,
            productId: stockBatches.productId,
            number: stockBatches.number,
          });
        const batchId = new Map(
          batches.map((batch) => [
            `${batch.productId}:${batch.number}`,
            batch.id,
          ]),
        );
        const batchOf = (plan: (typeof planned)[number]): string => {
          const found = batchId.get(`${plan.product.id}:${plan.batchNumber}`);
          if (!found) throw new Error('Batch was not saved');
          return found;
        };

        await tx.insert(goodsReceiptItems).values(
          planned.map((plan) => ({
            goodsReceiptId: receipt.id,
            shopId,
            lineNo: plan.lineNo,
            productId: plan.product.id,
            batchId: batchOf(plan),
            productName: plan.product.name,
            unit: plan.product.unit,
            quantity: plan.line.quantity,
            buyingPrice: plan.line.buyingPrice,
            total: plan.total,
          })),
        );
        await tx.insert(stockMovements).values(
          planned.map((plan) => ({
            shopId,
            productId: plan.product.id,
            batchId: batchOf(plan),
            type: 'received' as const,
            quantity: plan.line.quantity,
            balanceAfter: plan.line.quantity,
            unitCost: plan.line.buyingPrice,
            note: grnLabel,
            createdBy: principal.userId,
          })),
        );

        // Each product gets its stock, and the prices of its last line.
        const received = new Map<
          string,
          { quantity: number; prices: Prices }
        >();
        for (const plan of planned) {
          received.set(plan.product.id, {
            quantity:
              (received.get(plan.product.id)?.quantity ?? 0) +
              toThousandths(plan.line.quantity),
            prices: plan.prices,
          });
        }
        const rows = [...received].map(
          ([productId, { quantity, prices }]) =>
            sql`(${productId}::uuid, ${fromThousandths(quantity)}::numeric, ${prices.buyingPrice}::numeric, ${prices.wholesalePrice}::numeric, ${prices.retailPrice}::numeric, ${prices.sellingPrice}::numeric)`,
        );
        await tx.execute(sql`
          update ${products}
          set stock_quantity = ${products.stockQuantity} + received.quantity,
              buying_price = received.buying_price,
              wholesale_price = received.wholesale_price,
              retail_price = received.retail_price,
              selling_price = received.selling_price,
              updated_at = now()
          from (values ${sql.join(rows, sql`, `)})
            as received(product_id, quantity, buying_price, wholesale_price, retail_price, selling_price)
          where ${products.id} = received.product_id
        `);

        const balance = fromCents(toCents(supplier.balance) + toCents(total));
        await tx
          .update(suppliers)
          .set({ balance })
          .where(eq(suppliers.id, supplier.id));
        await tx.insert(supplierEntries).values({
          shopId,
          supplierId: supplier.id,
          type: 'goods_received',
          amount: total,
          balanceAfter: balance,
          goodsReceiptId: receipt.id,
          createdBy: principal.userId,
        });
        // The schema keeps a payment within the total, so it cannot overpay.
        const paid = input.payment
          ? await saveSupplierPayment(tx, {
              supplier: { ...supplier, balance },
              payment: input.payment,
              goodsReceiptId: receipt.id,
              userId: principal.userId,
              paidAt,
            })
          : null;

        await this.audit.record(
          {
            action: 'goods_receipt.created',
            actorId: principal.userId,
            shopId,
            targetType: 'goods_receipt',
            targetId: receipt.id,
            metadata: {
              number: grnLabel,
              supplierId: supplier.id,
              supplierName: supplier.name,
              supplierInvoiceNo: input.supplierInvoiceNo ?? null,
              receivedOn: input.receivedOn,
              total,
              payment: input.payment ? paymentDetails(input.payment) : null,
              owedFrom: supplier.balance,
              owedTo: paid?.balance ?? balance,
              lines: planned.map((plan) => ({
                productId: plan.product.id,
                productName: plan.product.name,
                batchNumber: plan.batchNumber,
                quantity: plan.line.quantity,
                buyingPrice: plan.line.buyingPrice,
                productPriceChanges: plan.priceChanges,
              })),
            },
            meta,
          },
          tx,
        );
        return receipt.id;
      });
      return this.get(principal, id);
    } catch (error) {
      throw mapDatabaseError(error);
    }
  }

  private async load(
    db: DatabaseExecutor,
    principal: Principal,
    id: string,
  ): Promise<GoodsReceipt> {
    const [row] = await db
      .select(summaryColumns)
      .from(goodsReceipts)
      .innerJoin(shops, eq(shops.id, goodsReceipts.shopId))
      .innerJoin(suppliers, eq(suppliers.id, goodsReceipts.supplierId))
      .leftJoin(users, eq(users.id, goodsReceipts.createdBy))
      .where(eq(goodsReceipts.id, id))
      .limit(1);
    if (!row || !canAccessShop(principal, row.shopId))
      throw ApiError.notFound('GRN not found');

    const lines = await db
      .select({
        id: goodsReceiptItems.id,
        lineNo: goodsReceiptItems.lineNo,
        productId: goodsReceiptItems.productId,
        productName: goodsReceiptItems.productName,
        unit: goodsReceiptItems.unit,
        quantity: goodsReceiptItems.quantity,
        buyingPrice: goodsReceiptItems.buyingPrice,
        total: goodsReceiptItems.total,
        batchId: stockBatches.id,
        batchNumber: stockBatches.number,
        code: stockBatches.code,
        expiryDate: stockBatches.expiryDate,
        manufacturedDate: stockBatches.manufacturedDate,
        wholesalePrice: stockBatches.wholesalePrice,
        retailPrice: stockBatches.retailPrice,
        sellingPrice: stockBatches.sellingPrice,
      })
      .from(goodsReceiptItems)
      .innerJoin(stockBatches, eq(stockBatches.id, goodsReceiptItems.batchId))
      .where(eq(goodsReceiptItems.goodsReceiptId, id))
      .orderBy(asc(goodsReceiptItems.lineNo));
    const payments = await db
      .select(paymentColumns)
      .from(supplierEntries)
      .leftJoin(cheques, eq(cheques.id, supplierEntries.chequeId))
      .where(
        and(
          eq(supplierEntries.goodsReceiptId, id),
          eq(supplierEntries.type, 'payment'),
        ),
      )
      .orderBy(asc(supplierEntries.createdAt), asc(supplierEntries.id));

    return {
      ...toSummary(row),
      supplier: {
        id: row.supplierId,
        name: row.supplierName,
        phone: row.supplierPhone,
        address: row.supplierAddress,
      },
      lines: lines.map((line) => ({
        id: line.id,
        lineNo: line.lineNo,
        product: {
          id: line.productId,
          name: line.productName,
          unit: line.unit,
        },
        batch: {
          id: line.batchId,
          number: line.batchNumber,
          code: line.code,
          expiryDate: line.expiryDate,
          manufacturedDate: line.manufacturedDate,
          wholesalePrice: line.wholesalePrice,
          retailPrice: line.retailPrice,
          sellingPrice: line.sellingPrice,
        },
        quantity: line.quantity,
        buyingPrice: line.buyingPrice,
        total: line.total,
      })),
      payments: payments.flatMap((row) => toPayment(row) ?? []),
    };
  }
}

function pricesOf(input: Prices | GoodsReceiptLineRequest): Prices {
  return {
    buyingPrice: input.buyingPrice,
    wholesalePrice: input.wholesalePrice,
    retailPrice: input.retailPrice,
    sellingPrice: input.sellingPrice,
  };
}

function changedPrices(current: Prices, next: Prices) {
  const changes: Record<string, { from: string; to: string }> = {};
  for (const field of PRICE_FIELDS) {
    if (current[field] !== next[field])
      changes[field] = { from: current[field], to: next[field] };
  }
  return changes;
}
