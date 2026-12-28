import type { Metadata } from 'next';
import Link from 'next/link';
import { IconDownload, IconUpload } from '@tabler/icons-react';
import {
  listProductsQuerySchema,
  type Paginated,
  type ProductCategory,
  type ProductSummary,
  type ShopSummary,
} from '@kyndex-pos/shared-contracts';
import {
  AccessDenied,
  formatMoney,
  formatQuantity,
  PageHeader,
  Pagination,
  withQuery,
} from '../../../components/ui';
import { apiFetch } from '../../../lib/api/client';
import { can, getCurrentUser } from '../../../lib/auth/session';

export const metadata: Metadata = { title: 'Products' };

export default async function ProductsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await getCurrentUser();
  if (!can(user, 'products:read')) return <AccessDenied />;
  const isPlatform = user.shop === null;

  const raw = await searchParams;
  const parsed = listProductsQuerySchema.safeParse(
    Object.fromEntries(
      Object.entries(raw).map(([key, value]) => [
        key,
        Array.isArray(value) ? value[0] : value || undefined,
      ]),
    ),
  );
  const query = parsed.success
    ? parsed.data
    : listProductsQuerySchema.parse({});
  // A super admin picks a shop before filtering by its categories.
  const showCategoryFilter = !isPlatform || Boolean(query.shopId);

  const [result, categories, shops] = await Promise.all([
    apiFetch<Paginated<ProductSummary>>('/api/v1/products', {
      query: { ...query },
    }),
    showCategoryFilter
      ? apiFetch<ProductCategory[]>('/api/v1/product-categories', {
          query: { shopId: query.shopId },
        })
      : Promise.resolve([]),
    isPlatform
      ? apiFetch<Paginated<ShopSummary>>('/api/v1/shops', {
          query: { pageSize: 100 },
        }).then((page) => page.items)
      : Promise.resolve([]),
  ]);
  const filtered = Boolean(query.search || query.categoryId);

  return (
    <>
      <PageHeader
        title="Products"
        description={
          isPlatform
            ? 'Products of every shop.'
            : `Everything ${user.shop?.name} sells.`
        }
        actions={
          <>
            {/* A plain link: the route handler sends a file download. */}
            <a
              href={withQuery('/products/export', {
                search: query.search,
                categoryId: query.categoryId,
                shopId: query.shopId,
              })}
              className="button button--secondary"
              title="Download the products in this list as an Excel sheet"
            >
              <IconDownload size={18} stroke={1.75} aria-hidden />
              Export
            </a>
            {can(user, 'products:manage') ? (
              <>
                <Link
                  href={withQuery('/products/import', { shopId: query.shopId })}
                  className="button button--secondary"
                >
                  <IconUpload size={18} stroke={1.75} aria-hidden />
                  Import
                </Link>
                <Link href="/categories" className="button button--secondary">
                  Categories
                </Link>
                <Link
                  href={withQuery('/products/new', { shopId: query.shopId })}
                  className="button"
                >
                  Add product
                </Link>
              </>
            ) : null}
          </>
        }
      />
      <div className="card">
        <form className="filters" method="get">
          <input
            className="input"
            type="search"
            name="search"
            placeholder="Search name, barcode or supplier"
            defaultValue={query.search}
            aria-label="Search"
          />
          {isPlatform ? (
            <select
              className="select"
              name="shopId"
              defaultValue={query.shopId ?? ''}
              aria-label="Shop"
            >
              <option value="">All shops</option>
              {shops.map((shop) => (
                <option key={shop.id} value={shop.id}>
                  {shop.name}
                </option>
              ))}
            </select>
          ) : null}
          {showCategoryFilter ? (
            <select
              className="select"
              name="categoryId"
              defaultValue={query.categoryId ?? ''}
              aria-label="Category"
            >
              <option value="">All categories</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
          ) : null}
          <button type="submit" className="button button--secondary">
            Filter
          </button>
        </form>
        {result.items.length === 0 ? (
          <div className="empty">
            {filtered ? 'No products match.' : 'No products yet.'}
            {!filtered && can(user, 'products:manage') ? (
              <>
                {' '}
                <Link
                  href={withQuery('/products/new', { shopId: query.shopId })}
                >
                  Add the first one
                </Link>{' '}
                or{' '}
                <Link
                  href={withQuery('/products/import', { shopId: query.shopId })}
                >
                  import them from Excel
                </Link>
                .
              </>
            ) : null}
          </div>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Category</th>
                  {isPlatform ? <th>Shop</th> : null}
                  <th className="num">Our price</th>
                  <th className="num">Retail (MRP)</th>
                  <th className="num">Wholesale</th>
                  <th className="num">Stock</th>
                </tr>
              </thead>
              <tbody>
                {result.items.map((product) => (
                  <tr key={product.id}>
                    <td>
                      <Link
                        href={`/products/${product.id}`}
                        className="table__primary"
                      >
                        {product.name}
                      </Link>
                      {product.sinhalaName ? (
                        <div className="muted table__sub" lang="si">
                          {product.sinhalaName}
                        </div>
                      ) : null}
                      {product.barcode ? (
                        <div className="mono muted table__sub">
                          {product.barcode}
                        </div>
                      ) : null}
                    </td>
                    <td>
                      {product.category?.name ?? (
                        <span className="muted">—</span>
                      )}
                    </td>
                    {isPlatform ? <td>{product.shop.name}</td> : null}
                    <td className="num">
                      {formatMoney(product.sellingPrice)}
                      {product.stockPriceRange &&
                      product.stockPriceRange.min !==
                        product.stockPriceRange.max ? (
                        <div
                          className="muted table__sub"
                          title="Stock on hand is at more than one price"
                        >
                          In stock: {formatMoney(product.stockPriceRange.min)} –{' '}
                          {formatMoney(product.stockPriceRange.max)}
                        </div>
                      ) : null}
                    </td>
                    <td className="num">{formatMoney(product.retailPrice)}</td>
                    <td className="num">
                      {formatMoney(product.wholesalePrice)}
                    </td>
                    <td className="num">
                      {formatQuantity(product.stockQuantity)}{' '}
                      <span className="muted">{product.unit}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination
          page={result.page}
          pageSize={result.pageSize}
          total={result.total}
          hrefFor={(page) =>
            withQuery('/products', {
              search: query.search,
              categoryId: query.categoryId,
              shopId: query.shopId,
              page,
            })
          }
        />
      </div>
    </>
  );
}
