import type { Metadata } from 'next';
import Link from 'next/link';
import {
  listShopsQuerySchema,
  type Paginated,
  SHOP_STATUSES,
  type ShopSummary,
} from '@kyndex-pos/shared-contracts';
import {
  AccessDenied,
  formatDateTime,
  PageHeader,
  Pagination,
  StatusBadge,
  withQuery,
} from '../../../components/ui';
import { apiFetch } from '../../../lib/api/client';
import { can, getCurrentUser } from '../../../lib/auth/session';

export const metadata: Metadata = { title: 'Shops' };

export default async function ShopsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await getCurrentUser();
  if (!can(user, 'shops:read')) return <AccessDenied />;

  const raw = await searchParams;
  const parsed = listShopsQuerySchema.safeParse(
    Object.fromEntries(
      Object.entries(raw).map(([key, value]) => [
        key,
        Array.isArray(value) ? value[0] : value || undefined,
      ]),
    ),
  );
  const query = parsed.success ? parsed.data : listShopsQuerySchema.parse({});
  const result = await apiFetch<Paginated<ShopSummary>>('/api/v1/shops', {
    query: { ...query },
  });

  return (
    <>
      <PageHeader
        title="Shops"
        description="Every business on the platform."
        actions={
          can(user, 'shops:manage') ? (
            <Link href="/shops/new" className="button">
              Add shop
            </Link>
          ) : null
        }
      />
      <div className="card">
        <form className="filters" method="get">
          <input
            className="input"
            type="search"
            name="search"
            placeholder="Search name or code"
            defaultValue={query.search}
            aria-label="Search"
          />
          <select
            className="select"
            name="status"
            defaultValue={query.status ?? ''}
            aria-label="Status"
          >
            <option value="">All statuses</option>
            {SHOP_STATUSES.map((status) => (
              <option key={status} value={status}>
                {status[0]?.toUpperCase() + status.slice(1)}
              </option>
            ))}
          </select>
          <button type="submit" className="button button--secondary">
            Filter
          </button>
        </form>
        {result.items.length === 0 ? (
          <div className="empty">No shops yet.</div>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Shop</th>
                  <th>Code</th>
                  <th>Staff</th>
                  <th>Status</th>
                  <th>Created</th>
                </tr>
              </thead>
              <tbody>
                {result.items.map((shop) => (
                  <tr key={shop.id}>
                    <td>
                      <Link
                        href={`/shops/${shop.id}`}
                        className="table__primary"
                      >
                        {shop.name}
                      </Link>
                    </td>
                    <td className="mono">{shop.slug}</td>
                    <td>{shop.userCount}</td>
                    <td>
                      <StatusBadge status={shop.status} />
                    </td>
                    <td className="muted">{formatDateTime(shop.createdAt)}</td>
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
            withQuery('/shops', {
              search: query.search,
              status: query.status,
              page,
            })
          }
        />
      </div>
    </>
  );
}
