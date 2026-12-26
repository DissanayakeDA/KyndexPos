'use server';

import {
  type CreateGoodsReceiptInput,
  createGoodsReceiptRequestSchema,
  type GoodsReceipt,
  type Paginated,
  type ProductSummary,
} from '@kyndex-pos/shared-contracts';
import { apiFetch, ApiRequestError } from '../../../lib/api/client';
import { zodFieldErrors } from '../../../lib/forms';

export type GrnActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; fieldErrors?: Record<string, string> };

async function attempt<T>(
  request: () => Promise<T>,
): Promise<GrnActionResult<T>> {
  try {
    return { ok: true, data: await request() };
  } catch (error) {
    if (error instanceof ApiRequestError)
      return {
        ok: false,
        error: error.message,
        fieldErrors: error.fieldErrors,
      };
    throw error;
  }
}

/** Products to receive, by name or barcode. */
export async function searchGrnProductsAction(
  search: string,
): Promise<GrnActionResult<ProductSummary[]>> {
  const text = search.trim().slice(0, 100);
  if (!text) return { ok: true, data: [] };
  return attempt(async () => {
    const page = await apiFetch<Paginated<ProductSummary>>('/api/v1/products', {
      query: { search: text, pageSize: 8 },
    });
    return page.items;
  });
}

/** Saves the GRN: receives every item and adds it to the supplier's account. */
export async function createGoodsReceiptAction(
  input: CreateGoodsReceiptInput,
): Promise<GrnActionResult<{ id: string; number: number }>> {
  const parsed = createGoodsReceiptRequestSchema.safeParse(input);
  if (!parsed.success)
    return {
      ok: false,
      error: 'Check the highlighted fields',
      fieldErrors: zodFieldErrors(parsed.error),
    };
  return attempt(async () => {
    const receipt = await apiFetch<GoodsReceipt>('/api/v1/goods-receipts', {
      method: 'POST',
      body: parsed.data,
    });
    return { id: receipt.id, number: receipt.number };
  });
}
