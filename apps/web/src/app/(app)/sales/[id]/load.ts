import { notFound } from 'next/navigation';
import type { SaleDetail } from '@kyndex-pos/shared-contracts';
import { apiFetch, ApiRequestError } from '../../../../lib/api/client';

/** A bill the user may see, or the not-found page. */
export async function loadSale(id: string): Promise<SaleDetail> {
  try {
    return await apiFetch<SaleDetail>(
      `/api/v1/sales/${encodeURIComponent(id)}`,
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
