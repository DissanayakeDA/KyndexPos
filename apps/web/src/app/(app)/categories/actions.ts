'use server';

import { refresh } from 'next/cache';
import {
  createCategoryRequestSchema,
  updateCategoryRequestSchema,
} from '@kyndex-pos/shared-contracts';
import type { FormState } from '../../../components/form';
import { apiFetch } from '../../../lib/api/client';
import { formError, formValues, zodFieldErrors } from '../../../lib/forms';

export async function createCategoryAction(
  shopId: string | undefined,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const values = formValues(formData, ['name']);
  const parsed = createCategoryRequestSchema.safeParse({
    name: values['name'] ?? '',
    shopId,
  });
  if (!parsed.success) return { fieldErrors: zodFieldErrors(parsed.error) };
  try {
    await apiFetch('/api/v1/product-categories', {
      method: 'POST',
      body: parsed.data,
    });
  } catch (error) {
    return formError(error, { name: parsed.data.name });
  }
  refresh();
  return { success: `Added “${parsed.data.name}”.` };
}

export async function renameCategoryAction(
  categoryId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const values = formValues(formData, ['name']);
  const parsed = updateCategoryRequestSchema.safeParse({
    name: values['name'] ?? '',
  });
  if (!parsed.success) return { fieldErrors: zodFieldErrors(parsed.error) };
  try {
    await apiFetch(
      `/api/v1/product-categories/${encodeURIComponent(categoryId)}`,
      { method: 'PATCH', body: parsed.data },
    );
  } catch (error) {
    return formError(error, { name: parsed.data.name });
  }
  refresh();
  return { success: 'Renamed.' };
}

export async function deleteCategoryAction(
  categoryId: string,
  _prev: FormState,
  _formData: FormData,
): Promise<FormState> {
  try {
    await apiFetch(
      `/api/v1/product-categories/${encodeURIComponent(categoryId)}`,
      { method: 'DELETE' },
    );
  } catch (error) {
    return formError(error);
  }
  refresh();
  return {};
}
