import type { NextRequest } from 'next/server';
import {
  exportProductsQuerySchema,
  type ProductCategory,
  type ProductExport,
} from '@kyndex-pos/shared-contracts';
import { apiFetch, ApiRequestError } from '../../../../lib/api/client';
import { can, getCurrentUser } from '../../../../lib/auth/session';
import {
  buildExportWorkbook,
  xlsxFileName,
  xlsxHeaders,
} from '../../../../lib/product-workbook';

/** Downloads the product list, with the list's filters, as an Excel workbook. */
export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!can(user, 'products:read'))
    return new Response('You may not export products.', { status: 403 });

  const params = request.nextUrl.searchParams;
  const parsed = exportProductsQuerySchema.safeParse({
    search: params.get('search') || undefined,
    categoryId: params.get('categoryId') || undefined,
    shopId: params.get('shopId') || undefined,
  });
  if (!parsed.success)
    return new Response('The export filters are not valid.', { status: 400 });
  const query = parsed.data;
  const isPlatform = user.shop === null;
  const oneShop = !isPlatform || Boolean(query.shopId);

  try {
    const [result, categories] = await Promise.all([
      apiFetch<ProductExport>('/api/v1/products/export', {
        query: { ...query },
      }),
      oneShop
        ? apiFetch<ProductCategory[]>('/api/v1/product-categories', {
            query: { shopId: query.shopId },
          })
        : Promise.resolve([]),
    ]);

    const workbook = await buildExportWorkbook(result.items, {
      includeCost: can(user, 'products:manage'),
      includeShop: !oneShop,
      categories: categories.map((category) => category.name),
      truncated: result.truncated,
    });
    const shopName = isPlatform
      ? oneShop
        ? result.items[0]?.shop.name
        : 'all-shops'
      : user.shop?.name;
    return new Response(new Uint8Array(workbook), {
      headers: xlsxHeaders(xlsxFileName('products', shopName)),
    });
  } catch (error) {
    if (error instanceof ApiRequestError)
      return new Response(error.message, { status: error.status });
    throw error;
  }
}
