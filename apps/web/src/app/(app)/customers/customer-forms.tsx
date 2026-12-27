'use client';

import { useActionState } from 'react';
import {
  CUSTOMER_PAYMENT_METHOD_LABELS,
  CUSTOMER_PAYMENT_METHODS,
  type Customer,
} from '@kyndex-pos/shared-contracts';
import {
  Field,
  type FormState,
  FormMessages,
  initialFormState,
  SubmitButton,
} from '../../../components/form';

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

export function CustomerForm({
  action,
  customer,
  submitLabel,
}: {
  action: Action;
  customer?: Customer;
  submitLabel: string;
}) {
  const [state, formAction] = useActionState(action, initialFormState);
  const value = (key: 'name' | 'phone' | 'address' | 'note') =>
    state.values?.[key] ?? customer?.[key] ?? '';
  const errors = state.fieldErrors ?? {};
  return (
    <form action={formAction} className="form" noValidate>
      <FormMessages state={state} />
      <div className="form-grid form-grid--2">
        <Field
          label="Name"
          name="name"
          defaultValue={value('name')}
          error={errors['name']}
          required
          maxLength={120}
          autoFocus={!customer}
        />
        <Field
          label="Phone (optional)"
          name="phone"
          inputMode="tel"
          defaultValue={value('phone')}
          error={errors['phone']}
          hint="Find the customer at the till by name or phone."
        />
      </div>
      <Field
        label="Address (optional)"
        name="address"
        defaultValue={value('address')}
        error={errors['address']}
        maxLength={300}
      />
      <div className="field">
        <label htmlFor="field-note">Note (optional)</label>
        <textarea
          id="field-note"
          name="note"
          className="input"
          rows={3}
          maxLength={500}
          defaultValue={value('note')}
        />
        {errors['note'] ? (
          <span className="field__error">{errors['note']}</span>
        ) : null}
      </div>
      <div className="row">
        <SubmitButton pendingLabel="Saving…">{submitLabel}</SubmitButton>
      </div>
    </form>
  );
}

/** Takes a payment of what the customer owes, in cash or by card. */
export function PaymentForm({
  action,
  balance,
}: {
  action: Action;
  balance: string;
}) {
  const [state, formAction] = useActionState(action, initialFormState);
  const errors = state.fieldErrors ?? {};
  const method = state.values?.['method'] ?? 'cash';
  return (
    <form action={formAction} className="form" noValidate>
      <FormMessages state={state} />
      <div className="field">
        <span className="field__label">Paid by</span>
        <div className="choice-row">
          {CUSTOMER_PAYMENT_METHODS.map((option) => (
            <label key={option} className="checkbox">
              <input
                type="radio"
                name="method"
                value={option}
                defaultChecked={method === option}
              />
              <span>{CUSTOMER_PAYMENT_METHOD_LABELS[option]}</span>
            </label>
          ))}
        </div>
        {errors['method'] ? (
          <span className="field__error">{errors['method']}</span>
        ) : null}
      </div>
      <Field
        label="Amount paid"
        name="amount"
        inputMode="decimal"
        defaultValue={state.values?.['amount'] ?? ''}
        placeholder={balance}
        error={errors['amount']}
        hint={`They owe Rs ${balance}. Leave less to pay part of it.`}
      />
      <Field
        label="Note (optional)"
        name="note"
        defaultValue={state.values?.['note'] ?? ''}
        error={errors['note']}
        maxLength={500}
      />
      <div className="row">
        <SubmitButton variant="success" pendingLabel="Saving…">
          Take payment
        </SubmitButton>
      </div>
    </form>
  );
}
