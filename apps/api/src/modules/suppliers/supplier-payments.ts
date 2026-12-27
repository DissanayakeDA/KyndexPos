import { HttpStatus } from '@nestjs/common';
import { and, eq, sql } from 'drizzle-orm';
import { type DatabaseExecutor, schema } from '@kyndex-pos/api-database';
import {
  type ChequeStatus,
  fromCents,
  type SupplierPayment,
  type SupplierPaymentMethod,
  type SupplierPaymentRequest,
  toCents,
} from '@kyndex-pos/shared-contracts';
import { ApiError } from '../../common/errors/api-error';
import type { SupplierView } from './suppliers.service';

const { cheques, supplierEntries, suppliers } = schema;

export interface NewSupplierPayment {
  /** Locked by the caller, with the balance before this payment. */
  supplier: SupplierView;
  payment: SupplierPaymentRequest;
  /** For a payment made with a GRN. */
  goodsReceiptId?: string;
  /** For a payment on account: saving it twice saves it once. */
  clientRef?: string;
  note?: string;
  userId: string;
  /**
   * For a cash payment, the time `lockDrawer` gave: taken before the
   * supplier was locked, so the payment falls wholly inside a shift or not.
   */
  paidAt?: Date;
}

export interface SavedSupplierPayment {
  entryId: string;
  chequeId: string | null;
  /** What the shop owes after the payment. */
  balance: string;
}

/**
 * Takes a payment off what the shop owes the supplier: a cheque (if paid by
 * cheque), the new balance and the account entry. Call it in a transaction,
 * with the supplier locked.
 */
export async function saveSupplierPayment(
  tx: DatabaseExecutor,
  input: NewSupplierPayment,
): Promise<SavedSupplierPayment> {
  const { supplier, payment } = input;
  const owed = toCents(supplier.balance);
  const paying = toCents(payment.amount);
  if (paying > owed) {
    const message =
      owed === 0
        ? `The shop owes ${supplier.name} nothing`
        : `The shop owes ${supplier.name} only Rs ${fromCents(owed)}`;
    throw ApiError.badRequest('VALIDATION_FAILED', message, [
      { path: 'payment.amount', message },
    ]);
  }

  let chequeId: string | null = null;
  if (payment.method === 'cheque') {
    const { number, bank, chequeDate } = payment.cheque;
    const [taken] = await tx
      .select({ supplierName: suppliers.name })
      .from(cheques)
      .innerJoin(suppliers, eq(suppliers.id, cheques.supplierId))
      .where(
        and(
          eq(cheques.shopId, supplier.shopId),
          eq(cheques.direction, 'issued'),
          eq(cheques.number, number),
          sql`lower(${cheques.bank}) = lower(${bank})`,
        ),
      )
      .limit(1);
    if (taken) {
      const message = `Cheque ${number} of ${bank} is already entered, given to ${taken.supplierName}`;
      throw new ApiError(HttpStatus.CONFLICT, 'CHEQUE_NUMBER_TAKEN', message, [
        { path: 'payment.cheque.number', message },
      ]);
    }
    const [cheque] = await tx
      .insert(cheques)
      .values({
        shopId: supplier.shopId,
        direction: 'issued',
        supplierId: supplier.id,
        number,
        bank,
        chequeDate,
        amount: payment.amount,
        createdBy: input.userId,
      })
      .returning({ id: cheques.id });
    chequeId = cheque.id;
  }

  const balance = fromCents(owed - paying);
  await tx
    .update(suppliers)
    .set({ balance })
    .where(eq(suppliers.id, supplier.id));
  const [entry] = await tx
    .insert(supplierEntries)
    .values({
      shopId: supplier.shopId,
      supplierId: supplier.id,
      type: 'payment',
      amount: fromCents(-paying),
      balanceAfter: balance,
      goodsReceiptId: input.goodsReceiptId ?? null,
      method: payment.method,
      reference:
        payment.method === 'bank_transfer' ? payment.reference || null : null,
      chequeId,
      clientRef: input.clientRef ?? null,
      note: input.note || null,
      createdBy: input.userId,
      createdAt: input.paidAt,
    })
    .returning({ id: supplierEntries.id });
  return { entryId: entry.id, chequeId, balance };
}

/** For the audit log: how it was paid, without ids. */
export function paymentDetails(payment: SupplierPaymentRequest) {
  return {
    method: payment.method,
    amount: payment.amount,
    reference:
      payment.method === 'bank_transfer' ? (payment.reference ?? null) : null,
    cheque: payment.method === 'cheque' ? payment.cheque : null,
  };
}

/** Columns of a payment entry and its cheque. Select with a left join on cheques. */
export const paymentColumns = {
  method: supplierEntries.method,
  amount: supplierEntries.amount,
  reference: supplierEntries.reference,
  chequeId: cheques.id,
  chequeNumber: cheques.number,
  chequeBank: cheques.bank,
  chequeDate: cheques.chequeDate,
  chequeAmount: cheques.amount,
  chequeStatus: cheques.status,
};

export interface PaymentRow {
  method: SupplierPaymentMethod | null;
  amount: string;
  reference: string | null;
  chequeId: string | null;
  chequeNumber: string | null;
  chequeBank: string | null;
  chequeDate: string | null;
  chequeAmount: string | null;
  chequeStatus: ChequeStatus | null;
}

/** The payment of an entry, or null for other entries. */
export function toPayment(row: PaymentRow): SupplierPayment | null {
  if (!row.method) return null;
  return {
    method: row.method,
    amount: fromCents(-toCents(row.amount)),
    reference: row.reference,
    cheque:
      row.chequeId &&
      row.chequeNumber !== null &&
      row.chequeBank !== null &&
      row.chequeDate !== null &&
      row.chequeAmount !== null &&
      row.chequeStatus !== null
        ? {
            id: row.chequeId,
            number: row.chequeNumber,
            bank: row.chequeBank,
            chequeDate: row.chequeDate,
            amount: row.chequeAmount,
            status: row.chequeStatus,
          }
        : null,
  };
}
