'use server';

import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import {
  createUserRequestSchema,
  fullNameSchema,
  resetUserPasswordRequestSchema,
  setUserPermissionsRequestSchema,
  type UserSummary,
} from '@kyndex-pos/shared-contracts';
import type { FormState } from '../../../components/form';
import { apiFetch } from '../../../lib/api/client';
import {
  formError,
  formValues,
  safeValues,
  zodFieldErrors,
} from '../../../lib/forms';

const userPath = (id: string) => `/api/v1/users/${encodeURIComponent(id)}`;

export async function createUserAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const values = formValues(formData, [
    'role',
    'fullName',
    'email',
    'username',
    'temporaryPassword',
    'shopId',
  ]);
  const role = values['role'];
  const parsed = createUserRequestSchema.safeParse({
    ...values,
    // Only cashiers take extra permissions; only shop roles take a shop.
    permissions:
      role === 'cashier' ? formData.getAll('permissions') : undefined,
    shopId: role === 'super_admin' ? undefined : values['shopId'],
  });
  if (!parsed.success) {
    return {
      fieldErrors: zodFieldErrors(parsed.error),
      values: safeValues(values),
    };
  }

  let created: UserSummary;
  try {
    created = await apiFetch<UserSummary>('/api/v1/users', {
      method: 'POST',
      body: parsed.data,
    });
  } catch (error) {
    return formError(error, safeValues(values));
  }
  redirect(`/users/${created.id}?created=1`);
}

export async function renameUserAction(
  userId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = fullNameSchema.safeParse(formData.get('fullName') ?? '');
  if (!parsed.success)
    return {
      fieldErrors: {
        fullName: parsed.error.issues[0]?.message ?? 'Invalid name',
      },
    };
  try {
    await apiFetch(userPath(userId), {
      method: 'PATCH',
      body: { fullName: parsed.data },
    });
  } catch (error) {
    return formError(error);
  }
  refresh();
  return { success: 'Name updated.' };
}

export async function setUserStatusAction(
  userId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const status = formData.get('status');
  if (status !== 'active' && status !== 'disabled')
    return { error: 'Unknown status.' };
  try {
    await apiFetch(userPath(userId), { method: 'PATCH', body: { status } });
  } catch (error) {
    return formError(error);
  }
  refresh();
  return {
    success:
      status === 'disabled'
        ? 'Account disabled and signed out everywhere.'
        : 'Account enabled.',
  };
}

export async function setUserPermissionsAction(
  userId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = setUserPermissionsRequestSchema.safeParse({
    permissions: formData.getAll('permissions'),
  });
  if (!parsed.success) return { error: 'Choose permissions from the list.' };
  try {
    await apiFetch(`${userPath(userId)}/permissions`, {
      method: 'PUT',
      body: parsed.data,
    });
  } catch (error) {
    return formError(error);
  }
  refresh();
  return {
    success:
      'Permissions saved. They apply within a minute, without signing out.',
  };
}

export async function resetUserPasswordAction(
  userId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const values = formValues(formData, ['temporaryPassword']);
  const parsed = resetUserPasswordRequestSchema.safeParse(values);
  if (!parsed.success) return { fieldErrors: zodFieldErrors(parsed.error) };

  let result: { delivery: 'temporary_password' | 'email' };
  try {
    result = await apiFetch(`${userPath(userId)}/reset-password`, {
      method: 'POST',
      body: parsed.data,
    });
  } catch (error) {
    return formError(error);
  }
  return {
    success:
      result.delivery === 'email'
        ? 'A reset code has been emailed. The user has been signed out everywhere.'
        : 'Temporary password set. Give it to the user; they must change it at their next sign-in.',
  };
}
