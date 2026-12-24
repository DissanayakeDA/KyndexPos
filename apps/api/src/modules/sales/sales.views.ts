import { sql } from 'drizzle-orm';
import { schema } from '@kyndex-pos/api-database';
import {
  fromCents,
  type PaymentMethod,
  type PriceTier,
  type SaleSummary,
  toCents,
} from '@kyndex-pos/shared-contracts';

const { customers, saleItems, sales, shops, users } = schema;

/** Columns of a bill summary. Join shops, users (cashier) and customers. */
export const saleSummaryColumns = {
  id: sales.id,
  number: sales.number,
  shopId: sales.shopId,
  shopName: shops.name,
  cashierId: sales.createdBy,
  cashierName: users.fullName,
  customerId: customers.id,
  customerName: customers.name,
  customerPhone: customers.phone,
  priceTier: sales.priceTier,
  paymentMethod: sales.paymentMethod,
  itemCount: sql<number>`(select count(*)::int from ${saleItems} where ${saleItems.saleId} = ${sales.id})`,
  subtotal: sales.subtotal,
  discountTotal: sales.discountTotal,
  roundOff: sales.roundOff,
  total: sales.total,
  paidCash: sales.paidCash,
  paidCard: sales.paidCard,
  creditAmount: sales.creditAmount,
  costTotal: sales.costTotal,
  reprintCount: sales.reprintCount,
  voidedAt: sales.voidedAt,
  refundedTotal: sales.refundedTotal,
  createdAt: sales.createdAt,
};

export interface SaleSummaryRow {
  id: string;
  number: number;
  shopId: string;
  shopName: string;
  cashierId: string | null;
  cashierName: string | null;
  customerId: string | null;
  customerName: string | null;
  customerPhone: string | null;
  priceTier: PriceTier;
  paymentMethod: PaymentMethod;
  itemCount: number;
  subtotal: string;
  discountTotal: string;
  roundOff: string;
  total: string;
  paidCash: string;
  paidCard: string;
  creditAmount: string;
  costTotal: string;
  reprintCount: number;
  voidedAt: Date | null;
  refundedTotal: string;
  createdAt: Date;
}

export function toSaleSummary(
  row: SaleSummaryRow,
  showProfit: boolean,
): SaleSummary {
  return {
    id: row.id,
    number: row.number,
    shop: { id: row.shopId, name: row.shopName },
    cashier:
      row.cashierId && row.cashierName
        ? { id: row.cashierId, fullName: row.cashierName }
        : null,
    customer:
      row.customerId && row.customerName
        ? {
            id: row.customerId,
            name: row.customerName,
            phone: row.customerPhone,
          }
        : null,
    priceTier: row.priceTier,
    paymentMethod: row.paymentMethod,
    itemCount: row.itemCount,
    subtotal: row.subtotal,
    discountTotal: row.discountTotal,
    roundOff: row.roundOff,
    total: row.total,
    paidCash: row.paidCash,
    paidCard: row.paidCard,
    creditAmount: row.creditAmount,
    costTotal: showProfit ? row.costTotal : null,
    profit: showProfit
      ? fromCents(toCents(row.total) - toCents(row.costTotal))
      : null,
    reprintCount: row.reprintCount,
    voidedAt: row.voidedAt?.toISOString() ?? null,
    refundedTotal: row.refundedTotal,
    createdAt: row.createdAt.toISOString(),
  };
}
