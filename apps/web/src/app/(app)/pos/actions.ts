'use server';

import {
  type CreateSaleInput,
  createCustomerRequestSchema,
  createSaleRequestSchema,
  type Customer,
  type Paginated,
  type SaleCatalogItem,
  type SaleDetail,
} from '@kyndex-pos/shared-contracts';
import { apiFetch, ApiRequestError } from '../../../lib/api/client';
import { zodFieldErrors } from '../../../lib/forms';

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; fieldErrors?: Record<string, string> };

async function attempt<T>(request: () => Promise<T>): Promise<ActionResult<T>> {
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

/** Products for the till by name or barcode, with the stock they can sell from. */
export async function searchCatalogAction(
  search: string,
): Promise<ActionResult<SaleCatalogItem[]>> {
  const text = search.trim().slice(0, 100);
  if (!text) return { ok: true, data: [] };
  return attempt(() =>
    apiFetch<SaleCatalogItem[]>('/api/v1/sales/catalog', {
      query: { search: text },
    }),
  );
}

export async function searchCustomersAction(
  search: string,
): Promise<ActionResult<Customer[]>> {
  const text = search.trim().slice(0, 100);
  return attempt(async () => {
    const page = await apiFetch<Paginated<Customer>>('/api/v1/customers', {
      query: { search: text || undefined, pageSize: 8 },
    });
    return page.items;
  });
}

/** Adds a customer from the till. */
export async function quickAddCustomerAction(input: {
  name: string;
  phone: string;
}): Promise<ActionResult<Customer>> {
  const parsed = createCustomerRequestSchema.safeParse({
    name: input.name,
    phone: input.phone.trim() || undefined,
  });
  if (!parsed.success)
    return {
      ok: false,
      error: 'Check the customer’s details',
      fieldErrors: zodFieldErrors(parsed.error),
    };
  return attempt(() =>
    apiFetch<Customer>('/api/v1/customers', {
      method: 'POST',
      body: parsed.data,
    }),
  );
}

/** Saves the bill. Sending the same bill twice saves it once. */
export async function completeSaleAction(
  input: CreateSaleInput,
): Promise<ActionResult<SaleDetail>> {
  const parsed = createSaleRequestSchema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors = zodFieldErrors(parsed.error);
    return {
      ok: false,
      error: Object.values(fieldErrors)[0] ?? 'Check the bill',
      fieldErrors,
    };
  }
  return attempt(() =>
    apiFetch<SaleDetail>('/api/v1/sales', {
      method: 'POST',
      body: parsed.data,
    }),
  );
}

/** Records printing a bill again; the copy is marked DUPLICATE. */
export async function reprintSaleAction(
  saleId: string,
): Promise<ActionResult<SaleDetail>> {
  return attempt(() =>
    apiFetch<SaleDetail>(
      `/api/v1/sales/${encodeURIComponent(saleId)}/reprints`,
      { method: 'POST' },
    ),
  );
}
