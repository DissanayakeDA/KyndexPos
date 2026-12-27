'use client';

import { useActionState, useEffect, useRef } from 'react';
import { PASSWORD_POLICY_HINT } from '@kyndex-pos/shared-contracts';
import {
  Field,
  FormMessages,
  initialFormState,
  SubmitButton,
} from '../../../components/form';
import { changePasswordAction } from './actions';

export function ChangePasswordForm() {
  const [state, formAction] = useActionState(
    changePasswordAction,
    initialFormState,
  );
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.success) formRef.current?.reset();
  }, [state]);

  return (
    <form ref={formRef} action={formAction} className="form" noValidate>
      <FormMessages state={state} />
      <Field
        label="Current password"
        name="currentPassword"
        type="password"
        autoComplete="current-password"
        required
        error={state.fieldErrors?.['currentPassword']}
      />
      <Field
        label="New password"
        name="newPassword"
        type="password"
        autoComplete="new-password"
        required
        hint={PASSWORD_POLICY_HINT}
        error={state.fieldErrors?.['newPassword']}
      />
      <Field
        label="Confirm new password"
        name="confirmPassword"
        type="password"
        autoComplete="new-password"
        required
        error={state.fieldErrors?.['confirmPassword']}
      />
      <div className="row">
        <SubmitButton pendingLabel="Saving…">Change password</SubmitButton>
      </div>
    </form>
  );
}
