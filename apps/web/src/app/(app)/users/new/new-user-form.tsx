'use client';

import { useActionState, useState } from 'react';
import {
  DEFAULT_GRANTS,
  PASSWORD_POLICY_HINT,
  type Role,
  ROLE_LABELS,
} from '@kyndex-pos/shared-contracts';
import {
  Field,
  FormMessages,
  initialFormState,
  SubmitButton,
} from '../../../../components/form';
import { PermissionCheckboxes } from '../../../../components/permission-checkboxes';
import { createUserAction } from '../actions';

const ROLE_HELP: Record<Role, string> = {
  super_admin: 'Full access to every shop, platform settings and system logs.',
  admin: 'Runs the shop: staff, sales, products, inventory and reports.',
  cashier:
    'Makes sales and works with stock, plus any extra permissions you choose.',
};

export function NewUserForm({
  roles,
  shops,
}: {
  roles: Role[];
  shops: { id: string; name: string }[];
}) {
  const [state, formAction] = useActionState(
    createUserAction,
    initialFormState,
  );
  const [role, setRole] = useState<Role>(
    (state.values?.['role'] as Role | undefined) ?? roles[0] ?? 'cashier',
  );
  const errors = state.fieldErrors ?? {};

  return (
    <form action={formAction} className="form" noValidate>
      <FormMessages state={state} />

      <div className="field">
        <span className="field__label">Role</span>
        <div className="form-grid" style={{ gap: 8 }}>
          {roles.map((option) => (
            <label key={option} className="checkbox">
              <input
                type="radio"
                name="role"
                value={option}
                checked={role === option}
                onChange={() => setRole(option)}
              />
              <span>
                {ROLE_LABELS[option]}
                <small>{ROLE_HELP[option]}</small>
              </span>
            </label>
          ))}
        </div>
        {errors['role'] ? (
          <span className="field__error">{errors['role']}</span>
        ) : null}
      </div>

      {shops.length > 0 && role !== 'super_admin' ? (
        <div className="field">
          <label htmlFor="field-shopId">Shop</label>
          <select
            id="field-shopId"
            name="shopId"
            className="select"
            defaultValue={state.values?.['shopId'] ?? ''}
          >
            <option value="" disabled>
              Choose a shop
            </option>
            {shops.map((shop) => (
              <option key={shop.id} value={shop.id}>
                {shop.name}
              </option>
            ))}
          </select>
          {errors['shopId'] ? (
            <span className="field__error">{errors['shopId']}</span>
          ) : null}
        </div>
      ) : null}

      <Field
        label="Full name"
        name="fullName"
        autoComplete="off"
        required
        defaultValue={state.values?.['fullName']}
        error={errors['fullName']}
      />
      <div className="form-grid">
        <Field
          label="Email (optional for cashiers)"
          name="email"
          type="email"
          autoComplete="off"
          defaultValue={state.values?.['email']}
          error={errors['email']}
          hint="We email an invitation with a temporary password."
        />
        <Field
          label="Username (optional)"
          name="username"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          defaultValue={state.values?.['username']}
          error={errors['username']}
          hint="For staff who sign in without an email address."
        />
      </div>
      <Field
        label="Temporary password (needed when there is no email)"
        name="temporaryPassword"
        type="password"
        autoComplete="new-password"
        error={errors['temporaryPassword']}
        hint={`Give it to the user in person. They choose their own at first sign-in. ${PASSWORD_POLICY_HINT}`}
      />

      {role === 'cashier' ? (
        <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="field__label" style={{ marginBottom: 8 }}>
            Permissions
          </legend>
          <PermissionCheckboxes
            role="cashier"
            granted={DEFAULT_GRANTS.cashier}
          />
        </fieldset>
      ) : null}

      <div className="row">
        <SubmitButton pendingLabel="Creating…">Create user</SubmitButton>
      </div>
    </form>
  );
}
