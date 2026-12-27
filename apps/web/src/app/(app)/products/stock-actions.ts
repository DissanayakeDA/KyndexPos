'use server';

import { redirect } from 'next/navigation';
import {
  adjustStockRequestSchema,
  receiveStockRequestSchema,
  type StockBatch,
  updateStockBatchRequestSchema,
} from '@kyndex-pos/shared-contracts';
import type { FormState } from '../../../components/form';
import { apiFetch } from '../../../lib/api/client';
import {
  formError,
  formValues,
  safeValues,
  zodFieldErrors,
} from '../../../lib/forms';

// 'lotNumber', not 'code': safeValues drops fields named like codes.
const BATCH_FIELDS = [
  'lotNumber',
  'supplierName',
  'manufacturedDate',
  'expiryDate',
  'buyingPrice',
  'wholesalePrice',
  'retailPrice',
  'sellingPrice',
] as const;

/** The form calls the supplier's batch number `lotNumber`; the API calls it `code`. */
function withCode(values: Record<string, string | undefined>) {
  return { ...values, code: values['lotNumber'] };
}

/** The API names the batch number `code`; the form `lotNumber`. */
function toFormErrors(state: FormState): FormState {
  const errors = state.fieldErrors;
  if (errors?.['code']) errors['lotNumber'] = errors['code'];
  return state;
}

function productPath(productId: string): string {
  return `/api/v1/products/${encodeURIComponent(productId)}`;
}

/** Records a delivery as a new batch of the product. */
export async function receiveStockAction(
  productId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const values = formValues(formData, [...BATCH_FIELDS, 'quantity', 'note']);
  const parsed = receiveStockRequestSchema.safeParse(withCode(values));
  if (!parsed.success)
    return toFormErrors({
      fieldErrors: zodFieldErrors(parsed.error),
      values: safeValues(values),
    });

  let batch: StockBatch;
  try {
    batch = await apiFetch<StockBatch>(`${productPath(productId)}/batches`, {
      method: 'POST',
      body: parsed.data,
    });
  } catch (error) {
    return toFormErrors(formError(error, safeValues(values)));
  }
  redirect(`/products/${productId}?received=${batch.number}`);
}

/** Corrects a batch's details and prices. */
export async function updateBatchAction(
  productId: string,
  batchId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const values = formValues(formData, BATCH_FIELDS);
  const parsed = updateStockBatchRequestSchema.safeParse(withCode(values));
  if (!parsed.success)
    return toFormErrors({
      fieldErrors: zodFieldErrors(parsed.error),
      values: safeValues(values),
    });

  let batch: StockBatch;
  try {
    batch = await apiFetch<StockBatch>(
      `/api/v1/stock-batches/${encodeURIComponent(batchId)}`,
      { method: 'PATCH', body: parsed.data },
    );
  } catch (error) {
    return toFormErrors(formError(error, safeValues(values)));
  }
  redirect(`/products/${productId}?batchSaved=${batch.number}`);
}

/** Adds stock to a batch or removes it, with a reason. */
export async function adjustStockAction(
  productId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const values = formValues(formData, [
    'batchId',
    'direction',
    'quantity',
    'reason',
    'note',
  ]);
  const parsed = adjustStockRequestSchema.safeParse(values);
  if (!parsed.success)
    return toFormErrors({
      fieldErrors: zodFieldErrors(parsed.error),
      values: safeValues(values),
    });

  let batch: StockBatch;
  try {
    batch = await apiFetch<StockBatch>('/api/v1/stock-adjustments', {
      method: 'POST',
      body: parsed.data,
    });
  } catch (error) {
    return toFormErrors(formError(error, safeValues(values)));
  }
  redirect(`/products/${productId}?adjusted=${batch.number}`);
}
