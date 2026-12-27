import { notFound } from 'next/navigation';
import type { Supplier } from '@kyndex-pos/shared-contracts';
import { apiFetch, ApiRequestError } from '../../../../lib/api/client';

export async function loadSupplier(id: string): Promise<Supplier> {
  try {
    return await apiFetch<Supplier>(
      `/api/v1/suppliers/${encodeURIComponent(id)}`,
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
