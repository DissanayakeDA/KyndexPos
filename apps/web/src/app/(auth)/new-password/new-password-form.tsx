'use client';

import { useActionState } from 'react';
import { PASSWORD_POLICY_HINT } from '@kyndex-pos/shared-contracts';
import {
  Field,
  FormMessages,
  initialFormState,
  SubmitButton,
} from '../../../components/form';
import { newPasswordAction } from '../actions';

export function NewPasswordForm({ next }: { next?: string }) {
  const [state, formAction] = useActionState(
    newPasswordAction,
    initialFormState,
  );
  return (
    <form action={formAction} className="form" noValidate>
      <FormMessages state={state} />
      <input type="hidden" name="next" value={next ?? ''} />
      <Field
        label="New password"
        name="newPassword"
        type="password"
        autoComplete="new-password"
        required
        autoFocus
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
      <SubmitButton block pendingLabel="Saving…">
        Set password and continue
      </SubmitButton>
    </form>
  );
}
