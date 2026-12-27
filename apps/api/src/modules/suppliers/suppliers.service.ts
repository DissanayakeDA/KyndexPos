import { Injectable } from '@nestjs/common';
import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  ilike,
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
  type CreateSupplierRequest,
  type ListSupplierEntriesQuery,
  type ListSuppliersQuery,
  type Paginated,
  type RecordSupplierPaymentRequest,
  type Supplier,
  type SupplierEntry,
  toCents,
  type UpdateSupplierRequest,
} from '@kyndex-pos/shared-contracts';
import { ApiError } from '../../common/errors/api-error';
import { mapDatabaseError } from '../../common/errors/db-errors';
import { toLimitOffset } from '../../common/http/pagination';
import type { RequestMeta } from '../../common/http/request-meta';
import { AuditService } from '../audit/audit.service';
import { canAccessShop, isSuperAdmin, type Principal } from '../auth/principal';
import { lockDrawer } from '../shifts/drawer-flows';
import { assertOnShift } from '../shifts/on-shift';
import {
  assertShopExists,
  escapeLike,
  readShopFilter,
  resolveWriteShopId,
} from '../products/shop-scope';
import {
  paymentColumns,
  paymentDetails,
  saveSupplierPayment,
  toPayment,
} from './supplier-payments';

const { cheques, goodsReceipts, shops, supplierEntries, suppliers, users } =
  schema;

const supplierColumns = {
  id: suppliers.id,
  shopId: suppliers.shopId,
  shopName: shops.name,
  name: suppliers.name,
  phone: suppliers.phone,
  address: suppliers.address,
  note: suppliers.note,
  balance: suppliers.balance,
  createdAt: suppliers.createdAt,
  updatedAt: suppliers.updatedAt,
};

export interface SupplierView {
  id: string;
  shopId: string;
  shopName: string;
  name: string;
  phone: string | null;
  address: string | null;
  note: string | null;
  balance: string;
  createdAt: Date;
  updatedAt: Date;
}

function toSupplier(row: SupplierView): Supplier {
  return {
    id: row.id,
    shop: { id: row.shopId, name: row.shopName },
    name: row.name,
    phone: row.phone,
    address: row.address,
    note: row.note,
    balance: row.balance,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * The supplier, if the caller may see it. With `lock`, the supplier row is
 * locked for the transaction: every change to its balance locks it first.
 */
export async function findSupplier(
  db: DatabaseExecutor,
  principal: Principal,
  id: string,
  { lock = false } = {},
): Promise<SupplierView> {
  const query = db
    .select(supplierColumns)
    .from(suppliers)
    .innerJoin(shops, eq(shops.id, suppliers.shopId))
    .where(eq(suppliers.id, id))
    .limit(1);
  const [row] = lock
    ? await query.for('update', { of: suppliers })
    : await query;
  if (!row || !canAccessShop(principal, row.shopId))
    throw ApiError.notFound('Supplier not found');
  return row;
}

/** Suppliers and their accounts: what the shop owes them. */
@Injectable()
export class SuppliersService {
  constructor(
    @InjectDatabase() private readonly db: Database,
    private readonly audit: AuditService,
  ) {}

  async list(
    principal: Principal,
    query: ListSuppliersQuery,
  ): Promise<Paginated<Supplier>> {
    const conditions: SQL[] = [];
    const shopId = readShopFilter(principal, query.shopId);
    if (shopId) conditions.push(eq(suppliers.shopId, shopId));
    if (query.search) {
      const pattern = `%${escapeLike(query.search)}%`;
      const digits = query.search.replace(/[\s()-]/g, '');
      conditions.push(
        or(
          ilike(suppliers.name, pattern),
          ilike(suppliers.phone, `%${escapeLike(digits)}%`),
        ) as SQL,
      );
    }
    if (query.owing) conditions.push(gt(suppliers.balance, '0'));
    const where = conditions.length ? and(...conditions) : undefined;
    const { limit, offset } = toLimitOffset(query);

    const [rows, [{ total }]] = await Promise.all([
      this.db
        .select(supplierColumns)
        .from(suppliers)
        .innerJoin(shops, eq(shops.id, suppliers.shopId))
        .where(where)
        .orderBy(
          query.owing
            ? desc(suppliers.balance)
            : asc(sql`lower(${suppliers.name})`),
          asc(suppliers.id),
        )
        .limit(limit)
        .offset(offset),
      this.db.select({ total: count() }).from(suppliers).where(where),
    ]);
    return {
      items: rows.map(toSupplier),
      page: query.page,
      pageSize: query.pageSize,
      total,
    };
  }

  async get(principal: Principal, id: string): Promise<Supplier> {
    return toSupplier(await findSupplier(this.db, principal, id));
  }

  /** Adds a supplier. What the shop already owes them opens their account. */
  async create(
    principal: Principal,
    input: CreateSupplierRequest,
    meta: RequestMeta,
  ): Promise<Supplier> {
    const shopId = resolveWriteShopId(principal, input.shopId);
    const opening = toCents(input.openingBalance) > 0;
    try {
      const id = await this.db.transaction(async (tx) => {
        if (isSuperAdmin(principal)) await assertShopExists(tx, shopId);
        const [row] = await tx
          .insert(suppliers)
          .values({
            shopId,
            ...details(input),
            balance: input.openingBalance,
            createdBy: principal.userId,
          })
          .returning({ id: suppliers.id });
        if (opening)
          await tx.insert(supplierEntries).values({
            shopId,
            supplierId: row.id,
            type: 'opening',
            amount: input.openingBalance,
            balanceAfter: input.openingBalance,
            createdBy: principal.userId,
          });
        await this.audit.record(
          {
            action: 'supplier.created',
            actorId: principal.userId,
            shopId,
            targetType: 'supplier',
            targetId: row.id,
            metadata: {
              name: input.name,
              phone: input.phone ?? null,
              openingBalance: input.openingBalance,
            },
            meta,
          },
          tx,
        );
        return row.id;
      });
      return this.get(principal, id);
    } catch (error) {
      throw mapDatabaseError(error);
    }
  }

  /** Changes a supplier's details. What the shop owes changes only by entries. */
  async update(
    principal: Principal,
    id: string,
    input: UpdateSupplierRequest,
    meta: RequestMeta,
  ): Promise<Supplier> {
    try {
      await this.db.transaction(async (tx) => {
        const current = await findSupplier(tx, principal, id, { lock: true });
        const next = details(input);
        const changes: Record<string, { from: unknown; to: unknown }> = {};
        for (const key of Object.keys(next) as (keyof typeof next)[]) {
          if (current[key] !== next[key])
            changes[key] = { from: current[key], to: next[key] };
        }
        if (Object.keys(changes).length === 0) return;
        await tx.update(suppliers).set(next).where(eq(suppliers.id, id));
        await this.audit.record(
          {
            action: 'supplier.updated',
            actorId: principal.userId,
            shopId: current.shopId,
            targetType: 'supplier',
            targetId: id,
            metadata: { changes },
            meta,
          },
          tx,
        );
      });
      return this.get(principal, id);
    } catch (error) {
      throw mapDatabaseError(error);
    }
  }

  /**
   * A payment on account, today: taken off what the shop owes the supplier.
   * Sending the same payment again (same `clientRef`) records it once.
   */
  async recordPayment(
    principal: Principal,
    id: string,
    input: RecordSupplierPaymentRequest,
    meta: RequestMeta,
  ): Promise<Supplier> {
    try {
      await this.db.transaction(async (tx) => {
        // Cash comes out of the drawer: hold it before the supplier, so the
        // payment falls wholly inside a shift or outside it.
        const paidAt =
          input.payment.method === 'cash'
            ? (
                await lockDrawer(
                  tx,
                  (await findSupplier(tx, principal, id)).shopId,
                )
              ).now
            : undefined;
        const supplier = await findSupplier(tx, principal, id, { lock: true });
        const [existing] = await tx
          .select({ id: supplierEntries.id })
          .from(supplierEntries)
          .where(
            and(
              eq(supplierEntries.shopId, supplier.shopId),
              eq(supplierEntries.clientRef, input.clientRef),
            ),
          )
          .limit(1);
        if (existing) return;
        // Cashiers pay out cash only on their own shift.
        if (input.payment.method === 'cash')
          await assertOnShift(
            tx,
            principal,
            supplier.shopId,
            'pay suppliers in cash',
          );

        const saved = await saveSupplierPayment(tx, {
          supplier,
          payment: input.payment,
          clientRef: input.clientRef,
          note: input.note,
          userId: principal.userId,
          paidAt,
        });
        await this.audit.record(
          {
            action: 'supplier.payment_recorded',
            actorId: principal.userId,
            shopId: supplier.shopId,
            targetType: 'supplier',
            targetId: id,
            metadata: {
              name: supplier.name,
              ...paymentDetails(input.payment),
              from: supplier.balance,
              to: saved.balance,
            },
            meta,
          },
          tx,
        );
      });
      return this.get(principal, id);
    } catch (error) {
      throw mapDatabaseError(error);
    }
  }

  /** The supplier's account, newest first. */
  async listEntries(
    principal: Principal,
    id: string,
    query: ListSupplierEntriesQuery,
  ): Promise<Paginated<SupplierEntry>> {
    await findSupplier(this.db, principal, id);
    const where = eq(supplierEntries.supplierId, id);
    const { limit, offset } = toLimitOffset(query);
    const [rows, [{ total }]] = await Promise.all([
      this.db
        .select({
          id: supplierEntries.id,
          type: supplierEntries.type,
          balanceAfter: supplierEntries.balanceAfter,
          goodsReceiptId: goodsReceipts.id,
          goodsReceiptNumber: goodsReceipts.number,
          // With the entry's amount.
          ...paymentColumns,
          note: supplierEntries.note,
          createdById: users.id,
          createdByName: users.fullName,
          createdAt: supplierEntries.createdAt,
        })
        .from(supplierEntries)
        .leftJoin(
          goodsReceipts,
          eq(goodsReceipts.id, supplierEntries.goodsReceiptId),
        )
        .leftJoin(cheques, eq(cheques.id, supplierEntries.chequeId))
        .leftJoin(users, eq(users.id, supplierEntries.createdBy))
        .where(where)
        .orderBy(desc(supplierEntries.createdAt), desc(supplierEntries.id))
        .limit(limit)
        .offset(offset),
      this.db.select({ total: count() }).from(supplierEntries).where(where),
    ]);
    return {
      items: rows.map((row) => ({
        id: row.id,
        type: row.type,
        amount: row.amount,
        balanceAfter: row.balanceAfter,
        goodsReceipt:
          row.goodsReceiptId && row.goodsReceiptNumber !== null
            ? { id: row.goodsReceiptId, number: row.goodsReceiptNumber }
            : null,
        payment: toPayment(row),
        note: row.note,
        createdBy:
          row.createdById && row.createdByName
            ? { id: row.createdById, fullName: row.createdByName }
            : null,
        createdAt: row.createdAt.toISOString(),
      })),
      page: query.page,
      pageSize: query.pageSize,
      total,
    };
  }
}

function details(input: UpdateSupplierRequest) {
  return {
    name: input.name,
    phone: input.phone || null,
    address: input.address || null,
    note: input.note || null,
  };
}
