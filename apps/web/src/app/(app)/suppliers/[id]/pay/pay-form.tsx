'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import {
  fromCents,
  recordSupplierPaymentRequestSchema,
  toCents,
} from '@kyndex-pos/shared-contracts';
import { Alert, formatMoney } from '../../../../../components/ui';
import { issueMap } from '../../../../../lib/issues';
import {
  emptyPayment,
  paidAmount,
  type PaymentDraft,
  paymentRequest,
} from '../../../../../lib/supplier-payment';
import { recordSupplierPaymentAction } from '../../actions';
import { PaymentFields } from '../../payment-fields';

/** Pays a supplier on account: all that is owed or part of it. */
export function PayForm({
  supplierId,
  supplierName,
  owed,
  today,
}: {
  supplierId: string;
  supplierName: string;
  /** What the shop owes the supplier now. */
  owed: string;
  /** Today in the shop: the cheque date to start with. */
  today: string;
}) {
  const router = useRouter();
  // Sent with the payment, so pressing the button twice pays once.
  const [clientRef] = useState(() => crypto.randomUUID());
  const [payment, setPayment] = useState<PaymentDraft>(() =>
    emptyPayment('cash'),
  );
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const paid = paidAmount(payment, owed);
  const owedAfter =
    paid !== null && toCents(paid) <= toCents(owed)
      ? fromCents(toCents(owed) - toCents(paid))
      : null;

  const save = () => {
    const input = {
      clientRef,
      payment: paymentRequest(payment, owed),
      note: note.trim() || undefined,
    };
    const parsed = recordSupplierPaymentRequestSchema.safeParse(input);
    if (!parsed.success) {
      setErrors(issueMap(parsed.error.issues));
      setMessage('Check the highlighted fields');
      return;
    }
    if (toCents(parsed.data.payment.amount) > toCents(owed)) {
      setErrors({
        'payment.amount': `The shop owes ${supplierName} only ${formatMoney(owed)}`,
      });
      setMessage(null);
      return;
    }
    setMessage(null);
    startTransition(async () => {
      const result = await recordSupplierPaymentAction(supplierId, parsed.data);
      if (!result.ok) {
        setErrors(result.fieldErrors ?? {});
        setMessage(result.error);
        return;
      }
      router.push(`/suppliers/${supplierId}?paid=1`);
    });
  };

  return (
    <div className="stack">
      {message ? <Alert tone="error">{message}</Alert> : null}
      <div className="card">
        <div className="card__body grn-payment">
          <div className="stack">
            <PaymentFields
              idPrefix="pay"
              value={payment}
              onChange={(patch) => {
                setPayment((current) => ({ ...current, ...patch }));
                setErrors({});
              }}
              due={owed}
              fullLabel="Pay all that is owed"
              chequeDate={today}
              errors={errors}
            />
            <div className="field">
              <label htmlFor="pay-note">Note (optional)</label>
              <textarea
                id="pay-note"
                className="input"
                rows={2}
                maxLength={500}
                value={note}
                onChange={(event) => setNote(event.target.value)}
              />
              {errors['note'] ? (
                <span className="field__error">{errors['note']}</span>
              ) : null}
            </div>
          </div>
          <div className="grn-payment__summary">
            <dl className="grn-summary">
              <div>
                <dt>The shop owes</dt>
                <dd>{formatMoney(owed)}</dd>
              </div>
              <div>
                <dt>Paying now</dt>
                <dd>{paid === null ? '—' : `− ${formatMoney(paid)}`}</dd>
              </div>
              <div className="grn-summary__owed">
                <dt>Owed after</dt>
                <dd>{owedAfter === null ? '—' : formatMoney(owedAfter)}</dd>
              </div>
            </dl>
            <div className="row">
              <Link
                href={`/suppliers/${supplierId}`}
                className="button button--secondary"
              >
                Cancel
              </Link>
              <button
                type="button"
                className="button button--success"
                disabled={pending}
                aria-busy={pending}
                onClick={save}
              >
                {pending ? 'Saving…' : 'Record payment'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
