'use server';

import {
  type CashMovement,
  type RecordCashMovementInput,
  recordCashMovementRequestSchema,
} from '@kyndex-pos/shared-contracts';
import { apiFetch, ApiRequestError } from '../../../lib/api/client';
import { zodFieldErrors } from '../../../lib/forms';
import type { ActionResult } from '../pos/actions';

/** Records cash put into the drawer or taken out of it. */
export async function recordCashMovementAction(
  input: RecordCashMovementInput,
): Promise<ActionResult<CashMovement>> {
  const parsed = recordCashMovementRequestSchema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors = zodFieldErrors(parsed.error);
    return {
      ok: false,
      error: 'Check the highlighted fields',
      fieldErrors,
    };
  }
  try {
    return {
      ok: true,
      data: await apiFetch<CashMovement>('/api/v1/cash-movements', {
        method: 'POST',
        body: parsed.data,
      }),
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
