'use client';

import { useActionState } from 'react';
import {
  Field,
  FormMessages,
  initialFormState,
  SubmitButton,
} from '../../../../components/form';
import { createShopAction } from '../actions';

export function NewShopForm() {
  const [state, formAction] = useActionState(
    createShopAction,
    initialFormState,
  );
  const errors = state.fieldErrors ?? {};
  return (
    <form action={formAction} className="form" noValidate>
      <FormMessages state={state} />
      <Field
        label="Shop name"
        name="name"
        required
        defaultValue={state.values?.['name']}
        error={errors['name']}
      />
      <Field
        label="Shop code"
        name="slug"
        required
        autoCapitalize="none"
        spellCheck={false}
        defaultValue={state.values?.['slug']}
        error={errors['slug']}
        hint="A short unique identifier, for example “city-hardware”. It cannot be changed later."
      />
      <h2 style={{ fontSize: 15, marginTop: 8 }}>Shop owner</h2>
      <div className="form-grid">
        <Field
          label="Full name"
          name="ownerFullName"
          required
          defaultValue={state.values?.['ownerFullName']}
          error={errors['ownerFullName']}
        />
        <Field
          label="Email"
          name="ownerEmail"
          type="email"
          required
          defaultValue={state.values?.['ownerEmail']}
          error={errors['ownerEmail']}
          hint="Receives an invitation with a temporary password."
        />
      </div>
      <div className="row">
        <SubmitButton pendingLabel="Creating…">Create shop</SubmitButton>
      </div>
    </form>
  );
}
