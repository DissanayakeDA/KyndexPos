import type { Paginated, Supplier } from '@kyndex-pos/shared-contracts';
import { apiFetch } from '../../../lib/api/client';

/** Most suppliers offered in a list to choose from. */
const MAX_PAGES = 5;

/** The shop's suppliers by name, for choosing one: up to 500. */
export async function loadSupplierOptions(): Promise<
  { id: string; name: string }[]
> {
  const options: { id: string; name: string }[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const result = await apiFetch<Paginated<Supplier>>('/api/v1/suppliers', {
      query: { page, pageSize: 100 },
    });
    options.push(
      ...result.items.map((supplier) => ({
        id: supplier.id,
        name: supplier.name,
      })),
    );
    if (page * result.pageSize >= result.total) break;
  }
  return options;
}
