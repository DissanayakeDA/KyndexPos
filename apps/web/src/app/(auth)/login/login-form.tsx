'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import {
  Field,
  FormMessages,
  initialFormState,
  SubmitButton,
} from '../../../components/form';
import { loginAction } from '../actions';

export function LoginForm({ next }: { next?: string }) {
  const [state, formAction] = useActionState(loginAction, initialFormState);
  return (
    <form action={formAction} className="form" noValidate>
      <FormMessages state={state} />
      <input type="hidden" name="next" value={next ?? ''} />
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
      <Field
        label="Password"
        name="password"
        type="password"
        autoComplete="current-password"
        required
        error={state.fieldErrors?.['password']}
      />
      <SubmitButton block pendingLabel="Signing in…">
        Sign in
      </SubmitButton>
      <div className="auth-links">
        <Link href="/forgot-password">Forgot your password?</Link>
      </div>
    </form>
  );
}
