'use server';

import { redirect } from 'next/navigation';
import {
  createSupplierRequestSchema,
  type Supplier,
  updateSupplierRequestSchema,
} from '@kyndex-pos/shared-contracts';
import type { FormState } from '../../../components/form';
import { apiFetch } from '../../../lib/api/client';
import {
  formError,
  formValues,
  safeValues,
  zodFieldErrors,
} from '../../../lib/forms';

const FIELDS = ['name', 'phone', 'address', 'note'] as const;

function supplierPath(id: string): string {
  return `/api/v1/suppliers/${encodeURIComponent(id)}`;
}

export async function createSupplierAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const values = formValues(formData, [...FIELDS, 'openingBalance']);
  const parsed = createSupplierRequestSchema.safeParse(values);
  if (!parsed.success)
    return {
      fieldErrors: zodFieldErrors(parsed.error),
      values: safeValues(values),
    };
  let supplier: Supplier;
  try {
    supplier = await apiFetch<Supplier>('/api/v1/suppliers', {
      method: 'POST',
      body: parsed.data,
    });
  } catch (error) {
    return formError(error, safeValues(values));
  }
  redirect(`/suppliers/${supplier.id}?created=1`);
}

export async function updateSupplierAction(
  id: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const values = formValues(formData, FIELDS);
  const parsed = updateSupplierRequestSchema.safeParse(values);
  if (!parsed.success)
    return {
      fieldErrors: zodFieldErrors(parsed.error),
      values: safeValues(values),
    };
  try {
    await apiFetch<Supplier>(supplierPath(id), {
      method: 'PATCH',
      body: parsed.data,
    });
  } catch (error) {
    return formError(error, safeValues(values));
  }
  redirect(`/suppliers/${id}?saved=1`);
}
