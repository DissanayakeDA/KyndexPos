'use server';

import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import {
  createProductRequestSchema,
  type ProductSummary,
  updateProductRequestSchema,
} from '@kyndex-pos/shared-contracts';
import type { FormState } from '../../../components/form';
import { apiFetch } from '../../../lib/api/client';
import {
  formError,
  formValues,
  safeValues,
  zodFieldErrors,
} from '../../../lib/forms';
import { NEW_CATEGORY } from '../../../lib/products';

const FIELDS = [
  'shopId',
  'name',
  'sinhalaName',
  'barcode',
  'unit',
  'categoryId',
  'newCategoryName',
  'supplierName',
  'buyingPrice',
  'wholesalePrice',
  'retailPrice',
  'sellingPrice',
  'startingStock',
  'reorderLevel',
  'applyPricesToStock',
] as const;

/** Turns the form's fields into an API request body. */
function toRequest(values: Record<string, string | undefined>) {
  const category = values['categoryId'];
  const isNew = category === NEW_CATEGORY;
  return {
    shopId: values['shopId'],
    name: values['name'] ?? '',
    sinhalaName: values['sinhalaName'],
    barcode: values['barcode'],
    unit: values['unit'],
    categoryId: category && !isNew ? category : undefined,
    categoryName: isNew ? (values['newCategoryName'] ?? '') : undefined,
    supplierName: values['supplierName'],
    buyingPrice: values['buyingPrice'],
    wholesalePrice: values['wholesalePrice'],
    retailPrice: values['retailPrice'],
    sellingPrice: values['sellingPrice'],
    startingStock: values['startingStock'],
    reorderLevel: values['reorderLevel'],
  };
}

/** The API calls the new category `categoryName`; the form calls it `newCategoryName`. */
function toFormErrors(errors: Record<string, string> | undefined) {
  if (errors?.['categoryName'])
    errors['newCategoryName'] = errors['categoryName'];
  return errors;
}

export async function createProductAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const values = formValues(formData, FIELDS);
  const parsed = createProductRequestSchema.safeParse(toRequest(values));
  if (!parsed.success) {
    return {
      fieldErrors: toFormErrors(zodFieldErrors(parsed.error)),
      values: safeValues(values),
    };
  }

  let product: ProductSummary;
  try {
    product = await apiFetch<ProductSummary>('/api/v1/products', {
      method: 'POST',
      body: parsed.data,
    });
  } catch (error) {
    const state = formError(error, safeValues(values));
    toFormErrors(state.fieldErrors);
    return state;
  }
  redirect(`/products/${product.id}?created=1`);
}

export async function updateProductAction(
  productId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const values = formValues(formData, FIELDS);
  const { shopId: _shopId, startingStock: _stock, ...body } = toRequest(values);
  const parsed = updateProductRequestSchema.safeParse({
    ...body,
    applyPricesToStock: values['applyPricesToStock'] === 'on',
  });
  if (!parsed.success) {
    return {
      fieldErrors: toFormErrors(zodFieldErrors(parsed.error)),
      values: safeValues(values),
    };
  }
  try {
    await apiFetch(`/api/v1/products/${encodeURIComponent(productId)}`, {
      method: 'PUT',
      body: parsed.data,
    });
  } catch (error) {
    const state = formError(error, safeValues(values));
    toFormErrors(state.fieldErrors);
    return state;
  }
  refresh();
  return { success: 'Product saved.' };
}
