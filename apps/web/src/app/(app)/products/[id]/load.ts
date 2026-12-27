import { notFound } from 'next/navigation';
import type { ProductSummary, StockBatch } from '@kyndex-pos/shared-contracts';
import { apiFetch, ApiRequestError } from '../../../../lib/api/client';

/** Shows the 404 page for unknown or malformed ids. */
function notFoundOn404(error: unknown): never {
  if (
    error instanceof ApiRequestError &&
    (error.status === 404 || error.status === 400)
  )
    notFound();
  throw error;
}

export function loadProduct(id: string): Promise<ProductSummary> {
  return apiFetch<ProductSummary>(
    `/api/v1/products/${encodeURIComponent(id)}`,
  ).catch(notFoundOn404);
}

/** The product's batches, oldest first. */
export function loadBatches(
  productId: string,
  options: { inStock?: boolean } = {},
): Promise<StockBatch[]> {
  return apiFetch<StockBatch[]>(
    `/api/v1/products/${encodeURIComponent(productId)}/batches`,
    { query: { inStock: options.inStock ? 'true' : undefined } },
  ).catch(notFoundOn404);
}
