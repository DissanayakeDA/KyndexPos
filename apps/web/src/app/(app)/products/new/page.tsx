import type { Metadata } from 'next';
import Link from 'next/link';
import type {
  Paginated,
  ProductCategory,
  ShopSummary,
} from '@kyndex-pos/shared-contracts';
import { AccessDenied, PageHeader } from '../../../../components/ui';
import { apiFetch } from '../../../../lib/api/client';
import { can, getCurrentUser } from '../../../../lib/auth/session';
import { createProductAction } from '../actions';
import { ProductForm } from '../product-form';

export const metadata: Metadata = { title: 'Add product' };

export default async function NewProductPage({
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

  const cancel = (
    <Link href="/products" className="button button--secondary">
      Cancel
    </Link>
  );

  // A super admin works across shops, so they choose the shop first.
  if (!shop) {
    return (
      <>
        <PageHeader
          title="Add product"
          description="Choose the shop the product belongs to."
          actions={cancel}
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

  const categories = await apiFetch<ProductCategory[]>(
    '/api/v1/product-categories',
    { query: { shopId: isPlatform ? shop.id : undefined } },
  );

  return (
    <>
      <PageHeader
        title="Add product"
        description={`Adds a product to ${shop.name}.`}
        actions={cancel}
      />
      <div className="card" style={{ maxWidth: 880 }}>
        <div className="card__body">
          <ProductForm
            action={createProductAction}
            categories={categories.map(({ id, name }) => ({ id, name }))}
            shopId={isPlatform ? shop.id : undefined}
            submitLabel="Add product"
            pendingLabel="Adding…"
          />
        </div>
      </div>
    </>
  );
}
