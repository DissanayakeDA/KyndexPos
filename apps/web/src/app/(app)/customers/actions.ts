'use server';

import { redirect } from 'next/navigation';
import {
  createCustomerRequestSchema,
  type Customer,
  recordCustomerPaymentRequestSchema,
  updateCustomerRequestSchema,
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

function customerPath(id: string): string {
  return `/api/v1/customers/${encodeURIComponent(id)}`;
}

export async function createCustomerAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const values = formValues(formData, FIELDS);
  const parsed = createCustomerRequestSchema.safeParse(values);
  if (!parsed.success)
    return {
      fieldErrors: zodFieldErrors(parsed.error),
      values: safeValues(values),
    };
  let customer: Customer;
  try {
    customer = await apiFetch<Customer>('/api/v1/customers', {
      method: 'POST',
      body: parsed.data,
    });
  } catch (error) {
    return formError(error, safeValues(values));
  }
  redirect(`/customers/${customer.id}?created=1`);
}

export async function updateCustomerAction(
  id: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const values = formValues(formData, FIELDS);
  const parsed = updateCustomerRequestSchema.safeParse(values);
  if (!parsed.success)
    return {
      fieldErrors: zodFieldErrors(parsed.error),
      values: safeValues(values),
    };
  try {
    await apiFetch<Customer>(customerPath(id), {
      method: 'PATCH',
      body: parsed.data,
    });
  } catch (error) {
    return formError(error, safeValues(values));
  }
  redirect(`/customers/${id}?saved=1`);
}

/** Takes a payment of what the customer owes. */
export async function recordPaymentAction(
  id: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const values = formValues(formData, ['method', 'amount', 'note']);
  const parsed = recordCustomerPaymentRequestSchema.safeParse(values);
  if (!parsed.success)
    return {
      fieldErrors: zodFieldErrors(parsed.error),
      values: safeValues(values),
    };
  try {
    await apiFetch<Customer>(`${customerPath(id)}/payments`, {
      method: 'POST',
      body: parsed.data,
    });
  } catch (error) {
    return formError(error, safeValues(values));
  }
  redirect(`/customers/${id}?paid=${encodeURIComponent(parsed.data.amount)}`);
}
