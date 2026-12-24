'use server';

import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import {
  createShopRequestSchema,
  type ShopSummary,
  updateShopRequestSchema,
} from '@kyndex-pos/shared-contracts';
import type { FormState } from '../../../components/form';
import { apiFetch } from '../../../lib/api/client';
import {
  formError,
  formValues,
  safeValues,
  zodFieldErrors,
} from '../../../lib/forms';

export async function createShopAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const values = formValues(formData, [
    'name',
    'slug',
    'ownerFullName',
    'ownerEmail',
  ]);
  const parsed = createShopRequestSchema.safeParse({
    name: values['name'],
    slug: values['slug'],
    owner: { fullName: values['ownerFullName'], email: values['ownerEmail'] },
  });
  if (!parsed.success) {
    const fieldErrors = zodFieldErrors(parsed.error);
    // Map nested API field paths to the flat form field names.
    for (const [from, to] of [
      ['owner.fullName', 'ownerFullName'],
      ['owner.email', 'ownerEmail'],
    ] as const) {
      if (fieldErrors[from]) fieldErrors[to] = fieldErrors[from];
    }
    return { fieldErrors, values: safeValues(values) };
  }

  let shop: ShopSummary;
  try {
    shop = await apiFetch<ShopSummary>('/api/v1/shops', {
      method: 'POST',
      body: parsed.data,
    });
  } catch (error) {
    const state = formError(error, safeValues(values));
    if (state.fieldErrors?.['owner.email'])
      state.fieldErrors['ownerEmail'] = state.fieldErrors['owner.email'];
    return state;
  }
  redirect(`/shops/${shop.id}?created=1`);
}

export async function updateShopAction(
  shopId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const values = formValues(formData, ['name', 'status']);
  const parsed = updateShopRequestSchema.safeParse(values);
  if (!parsed.success) return { fieldErrors: zodFieldErrors(parsed.error) };
  try {
    await apiFetch(`/api/v1/shops/${encodeURIComponent(shopId)}`, {
      method: 'PATCH',
      body: parsed.data,
    });
  } catch (error) {
    return formError(error);
  }
  refresh();
  if (parsed.data.status === 'suspended')
    return { success: 'Shop suspended. Its staff can no longer sign in.' };
  if (parsed.data.status === 'active') return { success: 'Shop reactivated.' };
  return { success: 'Shop updated.' };
}
