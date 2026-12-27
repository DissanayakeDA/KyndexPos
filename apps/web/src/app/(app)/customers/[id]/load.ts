import { notFound } from 'next/navigation';
import type { Customer } from '@kyndex-pos/shared-contracts';
import { apiFetch, ApiRequestError } from '../../../../lib/api/client';

export async function loadCustomer(id: string): Promise<Customer> {
  try {
    return await apiFetch<Customer>(
      `/api/v1/customers/${encodeURIComponent(id)}`,
    );
  } catch (error) {
    if (
      error instanceof ApiRequestError &&
      (error.status === 404 || error.status === 400)
    )
      notFound();
    throw error;
  }
}
