import {
  CHEQUE_STATUS_LABELS,
  SUPPLIER_PAYMENT_METHOD_LABELS,
  type SupplierPayment,
} from '@kyndex-pos/shared-contracts';
import { formatDate } from './stock';

/**
 * How a payment was made, in words: "Cash", "Bank transfer · ref TRX-881",
 * "Cheque 004512 · Bank of Ceylon · dated 15 Jan 2027". With `status`, a
 * cheque also says whether it has cleared.
 */
export function describePayment(
  payment: SupplierPayment,
  { status = false } = {},
): string {
  const { cheque } = payment;
  if (cheque) {
    const parts = [
      `Cheque ${cheque.number}`,
      cheque.bank,
      `dated ${formatDate(cheque.chequeDate)}`,
    ];
    if (status) parts.push(CHEQUE_STATUS_LABELS[cheque.status]);
    return parts.join(' · ');
  }
  const method = SUPPLIER_PAYMENT_METHOD_LABELS[payment.method];
  return payment.reference ? `${method} · ref ${payment.reference}` : method;
}
