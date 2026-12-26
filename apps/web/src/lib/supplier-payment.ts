import {
  fromCents,
  SUPPLIER_PAYMENT_METHODS,
  type SupplierPaymentInput,
  type SupplierPaymentMethod,
  toCents,
} from '@kyndex-pos/shared-contracts';

/*
 * A payment to a supplier being entered: with a GRN, or on its own from the
 * supplier's account. "On credit" pays nothing now.
 */

export type PaymentChoice = 'credit' | SupplierPaymentMethod;

export const PAYMENT_CHOICE_LABELS: Record<PaymentChoice, string> = {
  credit: 'On credit',
  cash: 'Cash',
  bank_transfer: 'Bank transfer',
  cheque: 'Cheque',
};

export interface PaymentDraft {
  method: PaymentChoice;
  /** Pays the whole amount due: the amount follows it as it changes. */
  full: boolean;
  /** What was typed, for a part payment. */
  amount: string;
  /** For a bank transfer. */
  reference: string;
  chequeNumber: string;
  chequeBank: string;
  chequeDate: string;
}

export function emptyPayment(method: PaymentChoice = 'credit'): PaymentDraft {
  return {
    method,
    full: true,
    amount: '',
    reference: '',
    chequeNumber: '',
    chequeBank: '',
    chequeDate: '',
  };
}

const AMOUNT = /^\d{1,12}(\.\d{1,2})?$/;

/**
 * What is being paid now, as a plain amount: all of `due` or what was typed.
 * Null when nothing is paid now, or the amount typed is not a number yet.
 */
export function paidAmount(draft: PaymentDraft, due: string): string | null {
  if (draft.method === 'credit') return null;
  if (draft.full) return fromCents(toCents(due));
  const typed = draft.amount.trim();
  return AMOUNT.test(typed) ? fromCents(toCents(typed)) : null;
}

const optional = (value: string): string | undefined =>
  value.trim() === '' ? undefined : value.trim();

/** The payment as the API takes it, or none when nothing is paid now. */
export function paymentRequest(
  draft: PaymentDraft,
  due: string,
): SupplierPaymentInput | undefined {
  const amount = draft.full ? fromCents(toCents(due)) : draft.amount.trim();
  switch (draft.method) {
    case 'credit':
      return undefined;
    case 'cash':
      return { method: 'cash', amount };
    case 'bank_transfer':
      return {
        method: 'bank_transfer',
        amount,
        reference: optional(draft.reference),
      };
    case 'cheque':
      return {
        method: 'cheque',
        amount,
        cheque: {
          number: draft.chequeNumber.trim(),
          bank: draft.chequeBank.trim(),
          chequeDate: draft.chequeDate,
        },
      };
  }
}

const CHOICES: readonly string[] = ['credit', ...SUPPLIER_PAYMENT_METHODS];

export function isPaymentDraft(value: unknown): value is PaymentDraft {
  if (typeof value !== 'object' || value === null) return false;
  const draft = value as Partial<PaymentDraft>;
  return (
    typeof draft.method === 'string' &&
    CHOICES.includes(draft.method) &&
    typeof draft.full === 'boolean' &&
    typeof draft.amount === 'string' &&
    typeof draft.reference === 'string' &&
    typeof draft.chequeNumber === 'string' &&
    typeof draft.chequeBank === 'string' &&
    typeof draft.chequeDate === 'string'
  );
}

/** Banks offered while typing a cheque's bank. Any other name can be typed. */
export const BANK_SUGGESTIONS = [
  'Bank of Ceylon',
  'People’s Bank',
  'Commercial Bank',
  'Hatton National Bank',
  'Sampath Bank',
  'Seylan Bank',
  'National Savings Bank',
  'Nations Trust Bank',
  'NDB Bank',
  'DFCC Bank',
  'Pan Asia Bank',
  'Union Bank',
  'Amana Bank',
  'Cargills Bank',
  'Regional Development Bank',
  'HSBC',
  'Standard Chartered',
] as const;
