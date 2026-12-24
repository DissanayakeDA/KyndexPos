'use server';

import { revalidatePath } from 'next/cache';
import {
  changePasswordRequestSchema,
  setApprovalPinRequestSchema,
} from '@kyndex-pos/shared-contracts';
import type { FormState } from '../../../components/form';
import { apiFetch } from '../../../lib/api/client';
import { formError, formValues, zodFieldErrors } from '../../../lib/forms';

export async function changePasswordAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const values = formValues(formData, [
    'currentPassword',
    'newPassword',
    'confirmPassword',
  ]);
  const parsed = changePasswordRequestSchema.safeParse(values);
  const fieldErrors = parsed.success ? {} : zodFieldErrors(parsed.error);
  if (
    values['newPassword'] &&
    values['confirmPassword'] !== values['newPassword']
  ) {
    fieldErrors['confirmPassword'] = 'The passwords do not match';
  }
  if (!parsed.success || Object.keys(fieldErrors).length > 0)
    return { fieldErrors };

  try {
    await apiFetch('/api/v1/auth/change-password', {
      method: 'POST',
      body: parsed.data,
    });
  } catch (error) {
    return formError(error);
  }
  return { success: 'Your password has been changed.' };
}

/** Sets or changes the admin's approval PIN. Needs their sign-in password. */
export async function setApprovalPinAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const values = formValues(formData, ['pin', 'confirmPin', 'currentPassword']);
  const parsed = setApprovalPinRequestSchema.safeParse(values);
  const fieldErrors = parsed.success ? {} : zodFieldErrors(parsed.error);
  if (values['pin'] && values['confirmPin'] !== values['pin'])
    fieldErrors['confirmPin'] = 'The PINs do not match';
  if (!parsed.success || Object.keys(fieldErrors).length > 0)
    return { fieldErrors };

  try {
    await apiFetch('/api/v1/approvals/pin', {
      method: 'PUT',
      body: parsed.data,
    });
  } catch (error) {
    return formError(error);
  }
  revalidatePath('/account');
  return {
    success:
      'Your approval PIN is set. Cashiers can now ask you to approve voids and refunds.',
  };
}

export async function removeApprovalPinAction(): Promise<FormState> {
  try {
    await apiFetch('/api/v1/approvals/pin', { method: 'DELETE' });
  } catch (error) {
    return formError(error);
  }
  revalidatePath('/account');
  return { success: 'Your approval PIN is removed.' };
}
