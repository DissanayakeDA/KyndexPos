import type { Metadata } from 'next';
import Link from 'next/link';
import {
  listStockMovementsQuerySchema,
  type Paginated,
  type ProductSummary,
  type ShopSummary,
  STOCK_MOVEMENT_LABELS,
  STOCK_MOVEMENT_TYPES,
  type StockMovement,
} from '@kyndex-pos/shared-contracts';
import { MovementsTable } from '../../../components/stock';
import {
  AccessDenied,
  PageHeader,
  Pagination,
  withQuery,
} from '../../../components/ui';
import { apiFetch } from '../../../lib/api/client';
import { can, getCurrentUser } from '../../../lib/auth/session';

export const metadata: Metadata = { title: 'Stock history' };

export default async function StockHistoryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await getCurrentUser();
  if (!can(user, 'inventory:read')) return <AccessDenied />;
  const isPlatform = user.shop === null;

  const raw = await searchParams;
  const parsed = listStockMovementsQuerySchema.safeParse(
    Object.fromEntries(
      Object.entries(raw).map(([key, value]) => [
        key,
        Array.isArray(value) ? value[0] : value || undefined,
      ]),
    ),
  );
  const query = parsed.success
    ? parsed.data
    : listStockMovementsQuerySchema.parse({});

  const [result, product, shops] = await Promise.all([
    apiFetch<Paginated<StockMovement>>('/api/v1/stock-movements', {
      query: { ...query },
    }),
    query.productId
      ? apiFetch<ProductSummary>(
          `/api/v1/products/${encodeURIComponent(query.productId)}`,
        ).catch(() => null)
      : Promise.resolve(null),
    isPlatform
      ? apiFetch<Paginated<ShopSummary>>('/api/v1/shops', {
          query: { pageSize: 100 },
        }).then((page) => page.items)
      : Promise.resolve([]),
  ]);

  return (
    <>
      <PageHeader
        title="Stock history"
        description={
          product
            ? `Every stock change of ${product.name}.`
            : 'Deliveries, starting stock and adjustments, newest first.'
        }
        actions={
          product ? (
            <Link
              href={`/products/${product.id}`}
              className="button button--secondary"
            >
              Back to product
            </Link>
          ) : null
        }
      />
      <div className="card">
        <form className="filters" method="get">
          {query.productId ? (
            <input type="hidden" name="productId" value={query.productId} />
          ) : null}
          <select
            className="select"
            name="type"
            defaultValue={query.type ?? ''}
            aria-label="Type"
          >
            <option value="">All changes</option>
            {STOCK_MOVEMENT_TYPES.map((type) => (
              <option key={type} value={type}>
                {STOCK_MOVEMENT_LABELS[type]}
              </option>
            ))}
          </select>
          {isPlatform && !query.productId ? (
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
          <button type="submit" className="button button--secondary">
            Filter
          </button>
          {product ? (
            <Link href="/stock" className="muted" style={{ fontSize: 13 }}>
              Show every product
            </Link>
          ) : null}
        </form>
        {result.items.length === 0 ? (
          <div className="empty">No stock changes yet.</div>
        ) : (
          <MovementsTable
            items={result.items}
            showProduct={!product}
            showShop={isPlatform && !query.shopId && !product}
          />
        )}
        <Pagination
          page={result.page}
          pageSize={result.pageSize}
          total={result.total}
          hrefFor={(page) =>
            withQuery('/stock', {
              productId: query.productId,
              type: query.type,
              shopId: query.shopId,
              page,
            })
          }
        />
      </div>
    </>
  );
}
