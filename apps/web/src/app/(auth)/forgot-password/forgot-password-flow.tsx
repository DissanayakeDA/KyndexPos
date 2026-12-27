'use client';

import { useActionState } from 'react';
import {
  Field,
  FormMessages,
  initialFormState,
  SubmitButton,
} from '../../../components/form';
import { forgotPasswordAction } from '../actions';
import { ResetPasswordForm } from '../reset-password/reset-password-form';

/** Step 1 asks for the account, step 2 takes the emailed code and the new password. */
export function ForgotPasswordFlow() {
  const [state, formAction] = useActionState(
    forgotPasswordAction,
    initialFormState,
  );
  const identifier = state.success ? state.values?.['identifier'] : undefined;

  if (identifier) {
    return (
      <div className="stack">
        <FormMessages state={state} />
        <ResetPasswordForm identifier={identifier} />
      </div>
    );
  }

  return (
    <form action={formAction} className="form" noValidate>
      <FormMessages state={state} />
      <Field
        label="Email or username"
        name="identifier"
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        required
        autoFocus
        defaultValue={state.values?.['identifier']}
        error={state.fieldErrors?.['identifier']}
      />
      <SubmitButton block pendingLabel="Sending…">
        Send reset code
      </SubmitButton>
    </form>
  );
}
