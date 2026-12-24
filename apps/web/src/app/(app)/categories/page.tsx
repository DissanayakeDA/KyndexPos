import type { Metadata } from 'next';
import type {
  Paginated,
  ProductCategory,
  ShopSummary,
} from '@kyndex-pos/shared-contracts';
import { AccessDenied, PageHeader, withQuery } from '../../../components/ui';
import { apiFetch } from '../../../lib/api/client';
import { can, getCurrentUser } from '../../../lib/auth/session';
import { AddCategoryForm, CategoryRow } from './category-forms';

export const metadata: Metadata = { title: 'Categories' };

export default async function CategoriesPage({
  searchParams,
}: {
  searchParams: Promise<{ shopId?: string }>;
}) {
  const user = await getCurrentUser();
  if (!can(user, 'products:read')) return <AccessDenied />;
  const isPlatform = user.shop === null;
  const canManage = can(user, 'products:manage');

  const { shopId: requested } = await searchParams;
  const shops = isPlatform
    ? (
        await apiFetch<Paginated<ShopSummary>>('/api/v1/shops', {
          query: { pageSize: 100 },
        })
      ).items
    : [];
  const shopId = isPlatform
    ? shops.find((shop) => shop.id === requested)?.id
    : undefined;
  // A super admin sees one shop's categories at a time.
  const categories =
    isPlatform && !shopId
      ? []
      : await apiFetch<ProductCategory[]>('/api/v1/product-categories', {
          query: { shopId },
        });

  return (
    <>
      <PageHeader
        title="Categories"
        description="Group products to find and report on them."
      />
      <div className="card">
        {isPlatform ? (
          <form className="filters" method="get">
            <select
              className="select"
              name="shopId"
              defaultValue={shopId ?? ''}
              aria-label="Shop"
            >
              <option value="" disabled>
                Choose a shop
              </option>
              {shops.map((shop) => (
                <option key={shop.id} value={shop.id}>
                  {shop.name}
                </option>
              ))}
            </select>
            <button type="submit" className="button button--secondary">
              Show
            </button>
          </form>
        ) : null}
        {canManage && (!isPlatform || shopId) ? (
          <div className="card__body card__body--divided">
            <AddCategoryForm shopId={shopId} />
          </div>
        ) : null}
        {isPlatform && !shopId ? (
          <div className="empty">Choose a shop to see its categories.</div>
        ) : categories.length === 0 ? (
          <div className="empty">No categories yet.</div>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Category</th>
                  <th className="num">Products</th>
                  {canManage ? (
                    <th className="table__actions">
                      <span className="visually-hidden">Actions</span>
                    </th>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {categories.map((category) => (
                  <CategoryRow
                    key={category.id}
                    category={category}
                    canManage={canManage}
                    productsHref={withQuery('/products', {
                      categoryId: category.id,
                      shopId,
                    })}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
