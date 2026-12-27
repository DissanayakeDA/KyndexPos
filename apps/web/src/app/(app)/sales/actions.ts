'use server';

import {
  type CreateSaleReturnInput,
  createSaleReturnRequestSchema,
  type SaleDetail,
} from '@kyndex-pos/shared-contracts';
import { apiFetch, ApiRequestError } from '../../../lib/api/client';
import { zodFieldErrors } from '../../../lib/forms';
import type { ActionResult } from '../pos/actions';

/** Voids a bill or refunds items of it. Returns the bill with the new return. */
export async function createReturnAction(
  saleId: string,
  input: CreateSaleReturnInput,
): Promise<ActionResult<SaleDetail>> {
  const parsed = createSaleReturnRequestSchema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors = zodFieldErrors(parsed.error);
    return {
      ok: false,
      error: Object.values(fieldErrors)[0] ?? 'Check the items',
      fieldErrors,
    };
  }
  try {
    return {
      ok: true,
      data: await apiFetch<SaleDetail>(
        `/api/v1/sales/${encodeURIComponent(saleId)}/returns`,
        { method: 'POST', body: parsed.data },
      ),
    };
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
