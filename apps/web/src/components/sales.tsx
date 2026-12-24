import {
  PAYMENT_METHOD_LABELS,
  type PaymentMethod,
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
