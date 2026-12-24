'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import {
  type AuthTokens,
  forgotPasswordRequestSchema,
  loginRequestSchema,
  type LoginResponse,
  newPasswordSchema,
  resetPasswordRequestSchema,
} from '@kyndex-pos/shared-contracts';
import type { FormState } from '../../components/form';
import { apiFetch, ApiRequestError } from '../../lib/api/client';
import {
  COOKIE,
  readChallengeCookie,
  safeRedirectPath,
  writeChallengeCookie,
  writeSessionCookies,
} from '../../lib/auth/cookies';
import { formValues, safeValues, zodFieldErrors } from '../../lib/forms';

export async function loginAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const values = formValues(formData, ['identifier', 'password', 'next']);
  const parsed = loginRequestSchema.safeParse(values);
  if (!parsed.success) {
    return {
      fieldErrors: zodFieldErrors(parsed.error),
      values: safeValues(values),
    };
  }
  const next = safeRedirectPath(values['next']);

  let result: LoginResponse;
  try {
    result = await apiFetch<LoginResponse>('/api/v1/auth/login', {
      method: 'POST',
      body: parsed.data,
      auth: false,
    });
  } catch (error) {
    if (error instanceof ApiRequestError) {
      if (error.code === 'AUTH_PASSWORD_RESET_REQUIRED') {
        return {
          error:
            'Your temporary password has expired. Ask your administrator for a new one, or reset your password.',
          values: safeValues(values),
        };
      }
      return { error: error.message, values: safeValues(values) };
    }
    throw error;
  }

  const store = await cookies();
  if (result.type === 'new_password_required') {
    writeChallengeCookie(store, {
      username: result.username,
      session: result.session,
      identifier: parsed.data.identifier,
    });
    redirect(`/new-password?next=${encodeURIComponent(next)}`);
  }
  writeSessionCookies(store, result.tokens);
  redirect(next);
}

export async function newPasswordAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const values = formValues(formData, [
    'newPassword',
    'confirmPassword',
    'next',
  ]);
  const store = await cookies();
  const challenge = readChallengeCookie(store.get(COOKIE.challenge)?.value);
  if (!challenge) {
    redirect('/login?reason=challenge_expired');
  }

  const password = newPasswordSchema.safeParse(values['newPassword'] ?? '');
  if (!password.success) {
    return {
      fieldErrors: {
        newPassword: password.error.issues[0]?.message ?? 'Invalid password',
      },
    };
  }
  if (values['confirmPassword'] !== password.data) {
    return { fieldErrors: { confirmPassword: 'The passwords do not match' } };
  }

  let tokens: AuthTokens;
  try {
    tokens = await apiFetch<AuthTokens>('/api/v1/auth/new-password', {
      method: 'POST',
      body: {
        username: challenge.username,
        session: challenge.session,
        newPassword: password.data,
      },
      auth: false,
    });
  } catch (error) {
    if (error instanceof ApiRequestError) {
      if (error.code === 'AUTH_SESSION_EXPIRED') {
        store.delete(COOKIE.challenge);
        redirect('/login?reason=challenge_expired');
      }
      return { error: error.message, fieldErrors: error.fieldErrors };
    }
    throw error;
  }

  store.delete(COOKIE.challenge);
  writeSessionCookies(store, tokens);
  redirect(safeRedirectPath(values['next']));
}

export async function forgotPasswordAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const values = formValues(formData, ['identifier']);
  const parsed = forgotPasswordRequestSchema.safeParse(values);
  if (!parsed.success) {
    return {
      fieldErrors: zodFieldErrors(parsed.error),
      values: safeValues(values),
    };
  }
  try {
    await apiFetch('/api/v1/auth/forgot-password', {
      method: 'POST',
      body: parsed.data,
      auth: false,
    });
  } catch (error) {
    if (error instanceof ApiRequestError)
      return { error: error.message, values: safeValues(values) };
    throw error;
  }
  // Same answer whether or not the account exists, so the form cannot be used to discover accounts.
  return {
    success:
      'If an account with an email address matches, we have sent it a 6-digit code.',
    values: { identifier: parsed.data.identifier },
  };
}

export async function resetPasswordAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const values = formValues(formData, [
    'identifier',
    'code',
    'newPassword',
    'confirmPassword',
  ]);
  const parsed = resetPasswordRequestSchema.safeParse(values);
  const fieldErrors = parsed.success ? {} : zodFieldErrors(parsed.error);
  if (
    values['newPassword'] &&
    values['confirmPassword'] !== values['newPassword']
  ) {
    fieldErrors['confirmPassword'] = 'The passwords do not match';
  }
  if (!parsed.success || Object.keys(fieldErrors).length > 0) {
    return { fieldErrors, values: safeValues(values) };
  }

  try {
    await apiFetch('/api/v1/auth/reset-password', {
      method: 'POST',
      body: parsed.data,
      auth: false,
    });
  } catch (error) {
    if (error instanceof ApiRequestError) {
      return {
        error: error.message,
        fieldErrors: error.fieldErrors,
        values: safeValues(values),
      };
    }
    throw error;
  }
  redirect('/login?reason=password_reset');
}
