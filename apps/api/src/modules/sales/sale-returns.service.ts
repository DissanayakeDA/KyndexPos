import { Injectable } from '@nestjs/common';
import { and, asc, desc, eq, inArray, max, sql } from 'drizzle-orm';
import {
  type Database,
  type DatabaseExecutor,
  InjectDatabase,
  schema,
} from '@kyndex-pos/api-database';
import {
  allowsFractions,
  type Approver,
  type CreateSaleReturnRequest,
  formatBillNumber,
  formatReturnNumber,
  fromCents,
  fromThousandths,
  planReturn,
  PRODUCT_UNIT_LABELS,
  SALE_RETURN_KIND_LABELS,
  type SaleDetail,
  shopDate,
  toCents,
  toThousandths,
} from '@kyndex-pos/shared-contracts';
import { ApiError } from '../../common/errors/api-error';
import { mapDatabaseError } from '../../common/errors/db-errors';
import type { RequestMeta } from '../../common/http/request-meta';
import { ApprovalsService } from '../approvals/approvals.service';
import { AuditService } from '../audit/audit.service';
import type { Principal } from '../auth/principal';
import { lockDrawer } from '../shifts/drawer-flows';
import { assertOnShift } from '../shifts/on-shift';
import {
  type ReturnedPiece,
  returnWindow,
  type SoldPart,
} from './return-batches';
import { returnedQuantities } from './sale-returns.views';
import { canSeeSale, SalesService } from './sales.service';

const {
  customerEntries,
  customers,
  products,
  saleItems,
  saleReturnItems,
  saleReturns,
  sales,
  stockBatches,
  stockMovements,
} = schema;

interface Issue {
  path: string;
  message: string;
}

/** Voids and refunds: giving back items of a bill, and the money for them. */
@Injectable()
export class SaleReturnsService {
  constructor(
    @InjectDatabase() private readonly db: Database,
    private readonly audit: AuditService,
    private readonly sales: SalesService,
    private readonly approvals: ApprovalsService,
  ) {}

  /**
   * Gives back items of a bill. Restocked items go back to the batches they
   * were sold from; the money goes back off the customer's account first,
   * then as cash and card the way the bill was paid. A void gives back the
   * whole bill, on its day only. Sending the same return again (same
   * `clientRef`) changes nothing.
   */
  async create(
    principal: Principal,
    saleId: string,
    input: CreateSaleReturnRequest,
    meta: RequestMeta,
  ): Promise<SaleDetail> {
    const shopId = principal.shopId;
    if (!shopId)
      throw ApiError.forbidden(
        'FORBIDDEN',
        'Voids and refunds are done at the shop. Sign in with a shop account.',
      );

    // Cashiers who may not void or refund on their own need an admin's PIN.
    // Checked first and on its own, so wrong PINs count even if the return
    // is refused afterwards.
    let approver: Approver | null = null;
    if (!principal.permissions.has('sales:void')) {
      if (!principal.permissions.has('sales:create'))
        throw ApiError.forbidden(
          'FORBIDDEN',
          'You do not have access to voids and refunds',
        );
      // Off shift, the cashier is told so before an admin's PIN is asked for.
      await assertOnShift(this.db, principal, shopId, 'void or refund bills');
      if (!input.approval)
        throw ApiError.forbidden(
          'APPROVAL_REQUIRED',
          'An admin must approve this with their PIN',
        );
      approver = await this.approvals.verify(
        principal,
        input.approval,
        {
          action: input.kind === 'void' ? 'sale.voided' : 'sale.refunded',
          targetType: 'sale',
          targetId: saleId,
        },
        meta,
      );
    }

    try {
      await this.db.transaction(async (tx) => {
        // One return at a time per shop, so return numbers count up without
        // gaps, and each falls wholly inside a shift or outside it.
        const { now } = await lockDrawer(tx, shopId);
        const [existing] = await tx
          .select({ saleId: saleReturns.saleId })
          .from(saleReturns)
          .where(
            and(
              eq(saleReturns.shopId, shopId),
              eq(saleReturns.clientRef, input.clientRef),
            ),
          )
          .limit(1);
        if (existing) {
          if (existing.saleId !== saleId)
            throw ApiError.conflict(
              'CONFLICT',
              'This return was already saved for another bill',
            );
          return;
        }
        await assertOnShift(tx, principal, shopId, 'void or refund bills');

        const [sale] = await tx
          .select()
          .from(sales)
          .where(and(eq(sales.id, saleId), eq(sales.shopId, shopId)))
          .for('update');
        if (!sale || !canSeeSale(principal, sale.shopId, sale.createdBy))
          throw ApiError.notFound('Bill not found');
        const billName = `Bill ${formatBillNumber(sale.number)}`;
        if (sale.voidedAt)
          throw ApiError.conflict(
            'CONFLICT',
            `${billName} was voided. Nothing is left to give back.`,
          );

        const items = await tx
          .select()
          .from(saleItems)
          .where(eq(saleItems.saleId, sale.id))
          .orderBy(asc(saleItems.lineNo));
        const returned = await returnedQuantities(
          tx,
          items.map((item) => item.id),
        );

        const issues: Issue[] = [];
        input.items.forEach((wanted, index) => {
          const item = items.find((line) => line.id === wanted.saleItemId);
          const path = `items.${index}.quantity`;
          if (!item) {
            issues.push({
              path: `items.${index}.saleItemId`,
              message: `Not an item of ${billName}`,
            });
            return;
          }
          const left =
            toThousandths(item.quantity) - (returned.get(item.id) ?? 0);
          const quantity = toThousandths(wanted.quantity);
          if (!allowsFractions(item.unit) && quantity % 1000 !== 0)
            issues.push({
              path,
              message: `${item.productName}: ${PRODUCT_UNIT_LABELS[item.unit]} come back in whole numbers`,
            });
          else if (quantity > left)
            issues.push({
              path,
              message:
                left > 0
                  ? `Only ${Number(fromThousandths(left))} ${item.unit} of ${item.productName} is left to give back`
                  : `${item.productName} was given back already`,
            });
        });
        if (issues.length > 0)
          throw ApiError.badRequest(
            'VALIDATION_FAILED',
            issues[0]?.message ?? 'Check the items',
            issues,
          );

        if (input.kind === 'void') {
          // Items given back for nothing (lines discounted to zero) count too.
          if (
            toCents(sale.refundedTotal) > 0 ||
            [...returned.values()].some((quantity) => quantity > 0)
          )
            throw ApiError.conflict(
              'CONFLICT',
              `Part of ${billName} was refunded, so it cannot be voided. Refund the rest instead.`,
            );
          if (shopDate(sale.createdAt) !== shopDate())
            throw ApiError.conflict(
              'CONFLICT',
              `Only today's bills can be voided. Refund the items of ${billName} instead.`,
            );
          const whole = items.every((item) =>
            input.items.some(
              (wanted) =>
                wanted.saleItemId === item.id &&
                toThousandths(wanted.quantity) === toThousandths(item.quantity),
            ),
          );
          if (!whole)
            throw ApiError.badRequest(
              'VALIDATION_FAILED',
              'A void gives back the whole bill. To give back some items, refund them.',
              [{ path: 'items', message: 'Give back every item' }],
            );
        }

        const customer = sale.customerId
          ? (
              await tx
                .select({ id: customers.id, balance: customers.balance })
                .from(customers)
                .where(eq(customers.id, sale.customerId))
                .for('update')
            )[0]
          : undefined;
        const earlier = await tx
          .select({
            cashBack: saleReturns.cashBack,
            cardBack: saleReturns.cardBack,
            creditBack: saleReturns.creditBack,
          })
          .from(saleReturns)
          .where(eq(saleReturns.saleId, sale.id));
        const plan = planReturn(
          {
            total: sale.total,
            paidCash: sale.paidCash,
            paidCard: sale.paidCard,
            creditAmount: sale.creditAmount,
            refundedTotal: sale.refundedTotal,
            lines: items.map((item) => ({
              id: item.id,
              quantity: item.quantity,
              total: item.total,
              returnedQuantity: fromThousandths(returned.get(item.id) ?? 0),
            })),
            returns: earlier,
            customerBalance: customer?.balance ?? null,
          },
          input.items,
        );
        if (plan.amount !== input.expectedAmount)
          throw ApiError.conflict(
            'CONFLICT',
            `This gives back Rs ${plan.amount}, not Rs ${input.expectedAmount}. The bill changed: open it again.`,
          );

        // Which batches each item goes back to, and what that stock cost.
        const sold = await tx
          .select({
            saleItemId: stockMovements.saleItemId,
            batchId: stockMovements.batchId,
            productId: stockMovements.productId,
            quantity: stockMovements.quantity,
            unitCost: stockMovements.unitCost,
          })
          .from(stockMovements)
          .innerJoin(stockBatches, eq(stockBatches.id, stockMovements.batchId))
          .where(
            and(
              inArray(
                stockMovements.saleItemId,
                input.items.map((item) => item.saleItemId),
              ),
              eq(stockMovements.type, 'sale'),
            ),
          )
          .orderBy(desc(stockBatches.receivedAt), desc(stockBatches.number));
        const lines = input.items.map((wanted, index) => {
          const parts: SoldPart[] = sold
            .filter((part) => part.saleItemId === wanted.saleItemId)
            .map((part) => ({
              batchId: part.batchId,
              productId: part.productId,
              quantity: -toThousandths(part.quantity),
              unitCost: part.unitCost ?? '0',
            }));
          const window = returnWindow(
            parts,
            returned.get(wanted.saleItemId) ?? 0,
            toThousandths(wanted.quantity),
          );
          return {
            wanted,
            amount: plan.items[index].amount,
            cost: window.cost,
            pieces: wanted.restock ? window.pieces : [],
          };
        });
        const costTotal = lines.reduce((sum, line) => sum + line.cost, 0);
        const restockedCost = lines
          .filter((line) => line.wanted.restock)
          .reduce((sum, line) => sum + line.cost, 0);

        const [{ last }] = await tx
          .select({ last: max(saleReturns.number) })
          .from(saleReturns)
          .where(eq(saleReturns.shopId, shopId));
        const number = (last ?? 0) + 1;
        const [created] = await tx
          .insert(saleReturns)
          .values({
            shopId,
            saleId: sale.id,
            number,
            createdAt: now,
            clientRef: input.clientRef,
            kind: input.kind,
            amount: plan.amount,
            creditBack: plan.creditBack,
            cashBack: plan.cashBack,
            cardBack: plan.cardBack,
            costTotal: fromCents(costTotal),
            restockedCost: fromCents(restockedCost),
            reason: input.reason,
            createdBy: principal.userId,
            approvedBy: approver?.id ?? null,
          })
          .returning({ id: saleReturns.id });
        await tx.insert(saleReturnItems).values(
          lines.map((line) => ({
            returnId: created.id,
            saleItemId: line.wanted.saleItemId,
            quantity: line.wanted.quantity,
            amount: line.amount,
            costTotal: fromCents(line.cost),
            restock: line.wanted.restock,
          })),
        );

        await this.restock(
          tx,
          shopId,
          created.id,
          principal.userId,
          lines.flatMap((line) =>
            line.pieces.map((piece) => ({
              ...piece,
              saleItemId: line.wanted.saleItemId,
            })),
          ),
        );

        const label = `${SALE_RETURN_KIND_LABELS[input.kind]} ${formatReturnNumber(number)}`;
        let balanceAfter: string | null = null;
        if (customer && toCents(plan.creditBack) > 0) {
          balanceAfter = fromCents(
            toCents(customer.balance) - toCents(plan.creditBack),
          );
          await tx
            .update(customers)
            .set({ balance: balanceAfter })
            .where(eq(customers.id, customer.id));
          await tx.insert(customerEntries).values({
            shopId,
            customerId: customer.id,
            type: 'refund',
            amount: `-${plan.creditBack}`,
            balanceAfter,
            saleId: sale.id,
            saleReturnId: created.id,
            note: label,
            createdBy: principal.userId,
          });
        }

        await tx
          .update(sales)
          .set({
            refundedTotal: fromCents(
              toCents(sale.refundedTotal) + toCents(plan.amount),
            ),
            ...(input.kind === 'void' ? { voidedAt: new Date() } : {}),
          })
          .where(eq(sales.id, sale.id));

        await this.audit.record(
          {
            action: input.kind === 'void' ? 'sale.voided' : 'sale.refunded',
            actorId: principal.userId,
            shopId,
            targetType: 'sale',
            targetId: sale.id,
            metadata: {
              number: sale.number,
              returnNumber: number,
              amount: plan.amount,
              creditBack: plan.creditBack,
              cashBack: plan.cashBack,
              cardBack: plan.cardBack,
              customerBalanceAfter: balanceAfter,
              items: input.items.map((item) => ({
                saleItemId: item.saleItemId,
                quantity: item.quantity,
                restock: item.restock,
              })),
              reason: input.reason,
              ...(approver
                ? { approvedBy: approver.id, approverName: approver.fullName }
                : {}),
            },
            meta,
          },
          tx,
        );
      });
      return this.sales.detail(principal, saleId);
    } catch (error) {
      throw mapDatabaseError(error);
    }
  }

  /** Puts returned stock back on its batches, locking products in id order like every stock change. */
  private async restock(
    tx: DatabaseExecutor,
    shopId: string,
    returnId: string,
    userId: string,
    pieces: (ReturnedPiece & { saleItemId: string })[],
  ): Promise<void> {
    if (pieces.length === 0) return;
    const productIds = [
      ...new Set(pieces.map((piece) => piece.productId)),
    ].sort();
    await tx
      .select({ id: products.id })
      .from(products)
      .where(inArray(products.id, productIds))
      .orderBy(asc(products.id))
      .for('update');
    const byProduct = new Map<string, number>();
    for (const piece of pieces) {
      const quantity = fromThousandths(piece.quantity);
      const [batch] = await tx
        .update(stockBatches)
        .set({
          quantityOnHand: sql`${stockBatches.quantityOnHand} + ${quantity}::numeric`,
        })
        .where(eq(stockBatches.id, piece.batchId))
        .returning({ quantityOnHand: stockBatches.quantityOnHand });
      await tx.insert(stockMovements).values({
        shopId,
        productId: piece.productId,
        batchId: piece.batchId,
        type: 'return',
        saleItemId: piece.saleItemId,
        saleReturnId: returnId,
        quantity,
        balanceAfter: batch.quantityOnHand,
        unitCost: piece.unitCost,
        createdBy: userId,
      });
      byProduct.set(
        piece.productId,
        (byProduct.get(piece.productId) ?? 0) + piece.quantity,
      );
    }
    for (const [productId, quantity] of byProduct)
      await tx
        .update(products)
        .set({
          stockQuantity: sql`${products.stockQuantity} + ${fromThousandths(quantity)}::numeric`,
        })
        .where(eq(products.id, productId));
  }
}
