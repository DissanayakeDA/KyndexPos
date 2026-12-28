'use server';

import { revalidatePath } from 'next/cache';
import { updateReceiptSettingsRequestSchema } from '@kyndex-pos/shared-contracts';
import type { FormState } from '../../../components/form';
import { apiFetch } from '../../../lib/api/client';
import { formError, zodFieldErrors } from '../../../lib/forms';
import { KEEP_LOGO } from './receipt-logo';

/** Saves what the shop prints on its bills. */
export async function saveReceiptSettingsAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const text = (key: string) => {
    const value = formData.get(key);
    return typeof value === 'string' ? value : '';
  };
  const logo = text('logo');
  const parsed = updateReceiptSettingsRequestSchema.safeParse({
    name: text('name'),
    address: text('address'),
    phone: text('phone'),
    greeting: text('greeting'),
    language: text('language'),
    itemNames: text('itemNames'),
    ...(logo === KEEP_LOGO ? {} : { logo: logo === '' ? null : logo }),
  });
  if (!parsed.success) return { fieldErrors: zodFieldErrors(parsed.error) };

  try {
    await apiFetch('/api/v1/receipt-settings', {
      method: 'PUT',
      body: parsed.data,
    });
  } catch (error) {
    return formError(error);
  }
  revalidatePath('/receipt-settings');
  return { success: 'Saved. Bills and slips print like this from now on.' };
}
