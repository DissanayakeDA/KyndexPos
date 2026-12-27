import type { Metadata } from 'next';
import Link from 'next/link';
import type { Paginated, ShopSummary } from '@kyndex-pos/shared-contracts';
import { AccessDenied, PageHeader, withQuery } from '../../../../components/ui';
import { apiFetch } from '../../../../lib/api/client';
import { can, getCurrentUser } from '../../../../lib/auth/session';
import { ImportProducts } from './import-products';

export const metadata: Metadata = { title: 'Import products' };

export default async function ImportProductsPage({
  searchParams,
}: {
  searchParams: Promise<{ shopId?: string }>;
}) {
  const user = await getCurrentUser();
  if (!can(user, 'products:manage')) return <AccessDenied />;

  const isPlatform = user.shop === null;
  const { shopId: requestedShopId } = await searchParams;
  const shops = isPlatform
    ? (
        await apiFetch<Paginated<ShopSummary>>('/api/v1/shops', {
          query: { status: 'active', pageSize: 100 },
        })
      ).items
    : [];
  const shop = isPlatform
    ? shops.find((candidate) => candidate.id === requestedShopId)
    : user.shop;

  const back = (
    <Link
      href={withQuery('/products', {
        shopId: isPlatform ? shop?.id : undefined,
      })}
      className="button button--secondary"
    >
      Back to products
    </Link>
  );

  // A super admin works across shops, so they choose the shop first.
  if (!shop) {
    return (
      <>
        <PageHeader
          title="Import products"
          description="Choose the shop to import products into."
          actions={back}
        />
        <div className="card" style={{ maxWidth: 520 }}>
          <div className="card__body">
            <form method="get" className="form">
              <div className="field">
                <label htmlFor="field-shopId">Shop</label>
                <select
                  id="field-shopId"
                  name="shopId"
                  className="select"
                  defaultValue=""
                  required
                >
                  <option value="" disabled>
                    Choose a shop
                  </option>
                  {shops.map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="row">
                <button type="submit" className="button">
                  Continue
                </button>
              </div>
            </form>
          </div>
        </div>
      </>
    );
  }

  const shopQuery = { shopId: isPlatform ? shop.id : undefined };
  return (
    <>
      <PageHeader
        title="Import products"
        description={`Adds and updates products of ${shop.name} from an Excel sheet.`}
        actions={back}
      />
      <div style={{ maxWidth: 960 }}>
        <ImportProducts
          shopId={shopQuery.shopId}
          templateHref={withQuery('/products/import/template', shopQuery)}
          exportHref={withQuery('/products/export', shopQuery)}
        />
      </div>
    </>
  );
}
