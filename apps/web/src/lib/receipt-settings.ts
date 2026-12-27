import type { ReceiptSettings } from '@kyndex-pos/shared-contracts';
import { apiFetch, ApiRequestError } from './api/client';

/**
 * What a shop prints on its bills, for pages that print them. Null when the
 * settings cannot be read: bills then print the defaults rather than not at all.
 */
export async function loadReceiptSettings(
  shopId: string,
): Promise<ReceiptSettings | null> {
  try {
    return await apiFetch<ReceiptSettings>(
      `/api/v1/receipt-settings?shopId=${encodeURIComponent(shopId)}`,
    );
  } catch (error) {
    if (error instanceof ApiRequestError) return null;
    throw error;
  }
}
