import type { NextRequest } from 'next/server';
import { z } from 'zod';
import type { ProductCategory } from '@kyndex-pos/shared-contracts';
import { apiFetch, ApiRequestError } from '../../../../../lib/api/client';
import { can, getCurrentUser } from '../../../../../lib/auth/session';
import {
  buildTemplateWorkbook,
  xlsxFileName,
  xlsxHeaders,
} from '../../../../../lib/product-workbook';

/**
 * Downloads an empty import sheet. The Category dropdown lists the shop's
 * categories: the signed-in user's shop, or `?shopId=` for a super admin.
 */
export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!can(user, 'products:manage'))
    return new Response('You may not import products.', { status: 403 });

  const shopId = z
    .uuid()
    .optional()
    .catch(undefined)
    .parse(request.nextUrl.searchParams.get('shopId') || undefined);
  const isPlatform = user.shop === null;

  try {
    const categories =
      !isPlatform || shopId
        ? await apiFetch<ProductCategory[]>('/api/v1/product-categories', {
            query: { shopId: isPlatform ? shopId : undefined },
          })
        : [];
    const workbook = await buildTemplateWorkbook(
      categories.map((category) => category.name),
    );
    return new Response(new Uint8Array(workbook), {
      headers: xlsxHeaders(xlsxFileName('product-import-template')),
    });
  } catch (error) {
    if (error instanceof ApiRequestError)
      return new Response(error.message, { status: error.status });
    throw error;
  }
}
