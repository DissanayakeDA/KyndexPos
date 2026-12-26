'use client';

import { formatMoney } from '../../../components/ui';
import {
  BANK_SUGGESTIONS,
  PAYMENT_CHOICE_LABELS,
  type PaymentChoice,
  type PaymentDraft,
} from '../../../lib/supplier-payment';

const METHODS: readonly PaymentChoice[] = ['cash', 'bank_transfer', 'cheque'];

/**
 * How a supplier is paid: cash, bank transfer or cheque, the whole amount due
 * or part of it. With a GRN it can also be "On credit": nothing paid now.
 * Errors are keyed like the API's: `payment.amount`, `payment.cheque.number`…
 */
export function PaymentFields({
  idPrefix,
  value,
  onChange,
  due,
  fullLabel,
  allowCredit = false,
  chequeDate,
  errors,
}: {
  idPrefix: string;
  value: PaymentDraft;
  onChange: (patch: Partial<PaymentDraft>) => void;
  /** What "the full amount" is: the GRN's total, or what the shop owes. */
  due: string;
  fullLabel: string;
  allowCredit?: boolean;
  /** Filled in as the cheque's date when Cheque is chosen. */
  chequeDate: string;
  errors: Record<string, string>;
}) {
  const choices = allowCredit ? (['credit', ...METHODS] as const) : METHODS;
  const id = (name: string) => `${idPrefix}-${name}`;
  const error = (key: string) => errors[`payment.${key}`];

  const choose = (method: PaymentChoice) =>
    onChange(
      method === 'cheque' && value.chequeDate === ''
        ? { method, chequeDate }
        : { method },
    );

  return (
    <div className="stack payment-fields">
      <div
        className="till-tier payment-fields__choices"
        role="group"
        aria-label="How it is paid"
      >
        {choices.map((choice) => (
          <button
            key={choice}
            type="button"
            className="till-tier__option"
            aria-pressed={value.method === choice}
            onClick={() => choose(choice)}
          >
            {PAYMENT_CHOICE_LABELS[choice]}
          </button>
        ))}
      </div>
      {error('method') ? (
        <span className="field__error">{error('method')}</span>
      ) : null}

      {value.method === 'credit' ? null : (
        <div className="form-grid">
          <div className="field">
            <label htmlFor={id('amount')}>Amount paid</label>
            <input
              id={id('amount')}
              className="input"
              inputMode="decimal"
              autoComplete="off"
              disabled={value.full}
              value={value.full ? String(Number(due)) : value.amount}
              aria-invalid={error('amount') ? true : undefined}
              onChange={(event) => onChange({ amount: event.target.value })}
            />
            <label className="checkbox">
              <input
                type="checkbox"
                checked={value.full}
                onChange={(event) => onChange({ full: event.target.checked })}
              />
              <span>
                {fullLabel} ({formatMoney(due)})
              </span>
            </label>
            {error('amount') ? (
              <span className="field__error">{error('amount')}</span>
            ) : null}
          </div>

          {value.method === 'bank_transfer' ? (
            <div className="field">
              <label htmlFor={id('reference')}>Reference (optional)</label>
              <input
                id={id('reference')}
                className="input"
                autoComplete="off"
                maxLength={60}
                value={value.reference}
                aria-invalid={error('reference') ? true : undefined}
                onChange={(event) =>
                  onChange({ reference: event.target.value })
                }
              />
              {error('reference') ? (
                <span className="field__error">{error('reference')}</span>
              ) : (
                <span className="field__hint">As on the bank’s slip.</span>
              )}
            </div>
          ) : null}

          {value.method === 'cheque' ? (
            <>
              <div className="field">
                <label htmlFor={id('cheque-number')}>Cheque number</label>
                <input
                  id={id('cheque-number')}
                  className="input"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={12}
                  value={value.chequeNumber}
                  aria-invalid={error('cheque.number') ? true : undefined}
                  onChange={(event) =>
                    onChange({ chequeNumber: event.target.value })
                  }
                />
                {error('cheque.number') ? (
                  <span className="field__error">{error('cheque.number')}</span>
                ) : null}
              </div>
              <div className="field">
                <label htmlFor={id('cheque-bank')}>Bank</label>
                <input
                  id={id('cheque-bank')}
                  className="input"
                  list={id('banks')}
                  autoComplete="off"
                  maxLength={80}
                  value={value.chequeBank}
                  aria-invalid={error('cheque.bank') ? true : undefined}
                  onChange={(event) =>
                    onChange({ chequeBank: event.target.value })
                  }
                />
                <datalist id={id('banks')}>
                  {BANK_SUGGESTIONS.map((bank) => (
                    <option key={bank} value={bank} />
                  ))}
                </datalist>
                {error('cheque.bank') ? (
                  <span className="field__error">{error('cheque.bank')}</span>
                ) : (
                  <span className="field__hint">
                    The bank the cheque is drawn on.
                  </span>
                )}
              </div>
              <div className="field">
                <label htmlFor={id('cheque-date')}>Cheque date</label>
                <input
                  id={id('cheque-date')}
                  className="input"
                  type="date"
                  value={value.chequeDate}
                  aria-invalid={error('cheque.chequeDate') ? true : undefined}
                  onChange={(event) =>
                    onChange({ chequeDate: event.target.value })
                  }
                />
                {error('cheque.chequeDate') ? (
                  <span className="field__error">
                    {error('cheque.chequeDate')}
                  </span>
                ) : (
                  <span className="field__hint">
                    A later date is fine for a post-dated cheque.
                  </span>
                )}
              </div>
            </>
          ) : null}
        </div>
      )}
    </div>
  );
}
