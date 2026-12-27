'use client';

import { useActionState } from 'react';
import { PASSWORD_POLICY_HINT } from '@kyndex-pos/shared-contracts';
import {
  Field,
  FormMessages,
  initialFormState,
  SubmitButton,
} from '../../../components/form';
import { resetPasswordAction } from '../actions';

/** Code + new password. Used on /reset-password and as step two of /forgot-password. */
export function ResetPasswordForm({ identifier }: { identifier?: string }) {
  const [state, formAction] = useActionState(
    resetPasswordAction,
    initialFormState,
  );
  const knownIdentifier = identifier ?? state.values?.['identifier'];
  return (
    <form action={formAction} className="form" noValidate>
      <FormMessages state={state} />
      {identifier ? (
        <input type="hidden" name="identifier" value={identifier} />
      ) : (
        <Field
          label="Email or username"
          name="identifier"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          required
          defaultValue={knownIdentifier}
          error={state.fieldErrors?.['identifier']}
        />
      )}
      <Field
        label="6-digit code"
        name="code"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]{6}"
        maxLength={6}
        required
        autoFocus={Boolean(identifier)}
        error={state.fieldErrors?.['code']}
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
      <SubmitButton block pendingLabel="Saving…">
        Change password
      </SubmitButton>
    </form>
  );
}
