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
  type CreateCustomerRequest,
  type Customer,
  type CustomerEntry,
  fromCents,
  type ListCustomerEntriesQuery,
  type ListCustomersQuery,
  type Paginated,
  type RecordCustomerPaymentRequest,
  toCents,
  type UpdateCustomerRequest,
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

const { customers, customerEntries, sales, shops, users } = schema;

const customerColumns = {
  id: customers.id,
  shopId: customers.shopId,
  shopName: shops.name,
  name: customers.name,
  phone: customers.phone,
  address: customers.address,
  note: customers.note,
  balance: customers.balance,
  createdAt: customers.createdAt,
  updatedAt: customers.updatedAt,
};

interface CustomerView {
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

function toCustomer(row: CustomerView): Customer {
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

/** Customers and their accounts: what they owe and what they have paid. */
@Injectable()
export class CustomersService {
  constructor(
    @InjectDatabase() private readonly db: Database,
    private readonly audit: AuditService,
  ) {}

  async list(
    principal: Principal,
    query: ListCustomersQuery,
  ): Promise<Paginated<Customer>> {
    const conditions: SQL[] = [];
    const shopId = readShopFilter(principal, query.shopId);
    if (shopId) conditions.push(eq(customers.shopId, shopId));
    if (query.search) {
      const pattern = `%${escapeLike(query.search)}%`;
      const digits = query.search.replace(/[\s()-]/g, '');
      conditions.push(
        or(
          ilike(customers.name, pattern),
          ilike(customers.phone, `%${escapeLike(digits)}%`),
        ) as SQL,
      );
    }
    if (query.owing) conditions.push(gt(customers.balance, '0'));
    const where = conditions.length ? and(...conditions) : undefined;
    const { limit, offset } = toLimitOffset(query);

    const [rows, [{ total }]] = await Promise.all([
      this.db
        .select(customerColumns)
        .from(customers)
        .innerJoin(shops, eq(shops.id, customers.shopId))
        .where(where)
        .orderBy(
          query.owing
            ? desc(customers.balance)
            : asc(sql`lower(${customers.name})`),
          asc(customers.id),
        )
        .limit(limit)
        .offset(offset),
      this.db.select({ total: count() }).from(customers).where(where),
    ]);
    return {
      items: rows.map(toCustomer),
      page: query.page,
      pageSize: query.pageSize,
      total,
    };
  }

  async get(principal: Principal, id: string): Promise<Customer> {
    return toCustomer(await this.find(this.db, principal, id));
  }

  async create(
    principal: Principal,
    input: CreateCustomerRequest,
    meta: RequestMeta,
  ): Promise<Customer> {
    const shopId = resolveWriteShopId(principal, input.shopId);
    try {
      const id = await this.db.transaction(async (tx) => {
        if (isSuperAdmin(principal)) await assertShopExists(tx, shopId);
        const [row] = await tx
          .insert(customers)
          .values({
            shopId,
            ...details(input),
            createdBy: principal.userId,
          })
          .returning({ id: customers.id });
        await this.audit.record(
          {
            action: 'customer.created',
            actorId: principal.userId,
            shopId,
            targetType: 'customer',
            targetId: row.id,
            metadata: { name: input.name, phone: input.phone ?? null },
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

  async update(
    principal: Principal,
    id: string,
    input: UpdateCustomerRequest,
    meta: RequestMeta,
  ): Promise<Customer> {
    try {
      await this.db.transaction(async (tx) => {
        const current = await this.find(tx, principal, id, { lock: true });
        const next = details(input);
        const changes: Record<string, { from: unknown; to: unknown }> = {};
        for (const key of Object.keys(next) as (keyof typeof next)[]) {
          if (current[key] !== next[key])
            changes[key] = { from: current[key], to: next[key] };
        }
        if (Object.keys(changes).length === 0) return;
        await tx.update(customers).set(next).where(eq(customers.id, id));
        await this.audit.record(
          {
            action: 'customer.updated',
            actorId: principal.userId,
            shopId: current.shopId,
            targetType: 'customer',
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

  /** The customer's account, newest first. */
  async listEntries(
    principal: Principal,
    id: string,
    query: ListCustomerEntriesQuery,
  ): Promise<Paginated<CustomerEntry>> {
    await this.find(this.db, principal, id);
    const where = eq(customerEntries.customerId, id);
    const { limit, offset } = toLimitOffset(query);
    const [rows, [{ total }]] = await Promise.all([
      this.db
        .select({
          id: customerEntries.id,
          type: customerEntries.type,
          amount: customerEntries.amount,
          balanceAfter: customerEntries.balanceAfter,
          saleId: sales.id,
          saleNumber: sales.number,
          method: customerEntries.method,
          note: customerEntries.note,
          createdById: users.id,
          createdByName: users.fullName,
          createdAt: customerEntries.createdAt,
        })
        .from(customerEntries)
        .leftJoin(sales, eq(sales.id, customerEntries.saleId))
        .leftJoin(users, eq(users.id, customerEntries.createdBy))
        .where(where)
        .orderBy(desc(customerEntries.createdAt), desc(customerEntries.id))
        .limit(limit)
        .offset(offset),
      this.db.select({ total: count() }).from(customerEntries).where(where),
    ]);
    return {
      items: rows.map((row) => ({
        id: row.id,
        type: row.type,
        amount: row.amount,
        balanceAfter: row.balanceAfter,
        sale:
          row.saleId && row.saleNumber !== null
            ? { id: row.saleId, number: row.saleNumber }
            : null,
        method: row.method,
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

  /** A payment of what the customer owes. */
  async recordPayment(
    principal: Principal,
    id: string,
    input: RecordCustomerPaymentRequest,
    meta: RequestMeta,
  ): Promise<Customer> {
    try {
      await this.db.transaction(async (tx) => {
        // Cash goes into the drawer: hold it before the customer, as bills do,
        // so the payment falls wholly inside a shift or outside it. Cashiers
        // take cash only on their own shift.
        let paidAt: Date | undefined;
        if (input.method === 'cash') {
          const { shopId } = await this.find(tx, principal, id);
          paidAt = (await lockDrawer(tx, shopId)).now;
          await assertOnShift(tx, principal, shopId, 'take cash payments');
        }
        const customer = await this.find(tx, principal, id, { lock: true });
        const owed = toCents(customer.balance);
        const paying = toCents(input.amount);
        if (paying > owed) {
          const message =
            owed === 0
              ? `${customer.name} owes nothing`
              : `${customer.name} owes only Rs ${fromCents(owed)}`;
          throw ApiError.badRequest('VALIDATION_FAILED', message, [
            { path: 'amount', message },
          ]);
        }
        const balance = fromCents(owed - paying);
        await tx.update(customers).set({ balance }).where(eq(customers.id, id));
        await tx.insert(customerEntries).values({
          shopId: customer.shopId,
          customerId: id,
          type: 'payment',
          amount: fromCents(-paying),
          balanceAfter: balance,
          method: input.method,
          note: input.note || null,
          createdBy: principal.userId,
          createdAt: paidAt,
        });
        await this.audit.record(
          {
            action: 'customer.payment_received',
            actorId: principal.userId,
            shopId: customer.shopId,
            targetType: 'customer',
            targetId: id,
            metadata: {
              name: customer.name,
              amount: input.amount,
              method: input.method,
              from: customer.balance,
              to: balance,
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

  /** The customer, if the caller may see it. With `lock`, locked for the transaction. */
  private async find(
    db: DatabaseExecutor,
    principal: Principal,
    id: string,
    { lock = false } = {},
  ): Promise<CustomerView> {
    const query = db
      .select(customerColumns)
      .from(customers)
      .innerJoin(shops, eq(shops.id, customers.shopId))
      .where(eq(customers.id, id))
      .limit(1);
    const [row] = lock
      ? await query.for('update', { of: customers })
      : await query;
    if (!row || !canAccessShop(principal, row.shopId))
      throw ApiError.notFound('Customer not found');
    return row;
  }
}

function details(input: UpdateCustomerRequest) {
  return {
    name: input.name,
    phone: input.phone || null,
    address: input.address || null,
    note: input.note || null,
  };
}
