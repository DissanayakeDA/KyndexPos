import {
  PAYMENT_METHOD_LABELS,
  type PaymentMethod,
  type Permission,
  type SaleSummary,
  shopDate,
  toCents,
  toThousandths,
} from '@kyndex-pos/shared-contracts';

const PAYMENT_TONE: Record<PaymentMethod, string> = {
  cash: 'badge--ok',
  card: 'badge--info',
  card_cash: 'badge--info',
  credit: 'badge--down',
  partial: 'badge--warn',
};

/** How a bill was paid. Credit and partial bills stand out: money is owed. */
export function PaymentBadge({ method }: { method: PaymentMethod }) {
  return (
    <span className={`badge ${PAYMENT_TONE[method]}`}>
      {PAYMENT_METHOD_LABELS[method]}
    </span>
  );
}

/** Voided, refunded or part refunded. Nothing for a bill left as it was. */
export function SaleStatusBadge({
  sale,
}: {
  sale: Pick<SaleSummary, 'voidedAt' | 'refundedTotal' | 'total'>;
}) {
  if (sale.voidedAt) return <span className="badge badge--down">Voided</span>;
  const refunded = toCents(sale.refundedTotal);
  if (refunded <= 0) return null;
  return (
    <span className="badge badge--warn">
      {refunded >= toCents(sale.total) ? 'Refunded' : 'Part refunded'}
    </span>
  );
}

/**
 * How someone may void or refund: on their own (`sales:void`), with an admin's
 * PIN (cashiers who bill), or not at all. Needs a shop.
 */
export function returnAccess(user: {
  permissions: readonly Permission[];
  shop: unknown;
}): 'own' | 'approval' | null {
  if (!user.shop || !user.permissions.includes('sales:read-own')) return null;
  if (user.permissions.includes('sales:void')) return 'own';
  if (user.permissions.includes('sales:create')) return 'approval';
  return null;
}

/** Bills can be voided on their own day only, and only if nothing was given back. */
export function voidableToday(
  sale: Pick<SaleSummary, 'voidedAt' | 'refundedTotal' | 'createdAt'> & {
    lines: { returnedQuantity: string }[];
  },
): boolean {
  return (
    !sale.voidedAt &&
    toCents(sale.refundedTotal) === 0 &&
    sale.lines.every((line) => toThousandths(line.returnedQuantity) === 0) &&
    shopDate(sale.createdAt) === shopDate()
  );
}

/** Something on the bill is still to give back. */
export function hasItemsToReturn(sale: {
  voidedAt: string | null;
  lines: { quantity: string; returnedQuantity: string }[];
}): boolean {
  return (
    !sale.voidedAt &&
    sale.lines.some(
      (line) =>
        toThousandths(line.returnedQuantity) < toThousandths(line.quantity),
    )
  );
}
