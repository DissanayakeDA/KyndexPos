'use client';

import { useActionState } from 'react';
import type { Supplier } from '@kyndex-pos/shared-contracts';
import {
  Field,
  type FormState,
  FormMessages,
  initialFormState,
  SubmitButton,
} from '../../../components/form';

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

/** Adds a supplier, or edits one when `supplier` is given. */
export function SupplierForm({
  action,
  supplier,
  submitLabel,
}: {
  action: Action;
  supplier?: Supplier;
  submitLabel: string;
}) {
  const [state, formAction] = useActionState(action, initialFormState);
  const value = (key: 'name' | 'phone' | 'address' | 'note') =>
    state.values?.[key] ?? supplier?.[key] ?? '';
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
          autoFocus={!supplier}
          hint="The company or agent, as on their invoices."
        />
        <Field
          label="Phone (optional)"
          name="phone"
          inputMode="tel"
          defaultValue={value('phone')}
          error={errors['phone']}
        />
      </div>
      <Field
        label="Address (optional)"
        name="address"
        defaultValue={value('address')}
        error={errors['address']}
        maxLength={300}
      />
      {supplier ? null : (
        <Field
          label="Already owed (optional)"
          name="openingBalance"
          inputMode="decimal"
          autoComplete="off"
          defaultValue={state.values?.['openingBalance'] ?? ''}
          placeholder="0.00"
          error={errors['openingBalance']}
          hint="What the shop owes this supplier today, from before it used this system. Goods received are added to it."
        />
      )}
      <div className="field">
        <label htmlFor="field-note">Note (optional)</label>
        <textarea
          id="field-note"
          name="note"
          className="input"
          rows={3}
          maxLength={500}
          defaultValue={value('note')}
          placeholder="Rep’s name, delivery days, credit terms…"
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
