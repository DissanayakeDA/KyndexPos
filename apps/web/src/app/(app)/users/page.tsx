import type { Metadata } from 'next';
import Link from 'next/link';
import {
  listUsersQuerySchema,
  type Paginated,
  ROLE_LABELS,
  ROLES,
  type ShopSummary,
  USER_STATUSES,
  type UserSummary,
} from '@kyndex-pos/shared-contracts';
import {
  AccessDenied,
  formatDateTime,
  PageHeader,
  Pagination,
  RoleBadge,
  StatusBadge,
  withQuery,
} from '../../../components/ui';
import { apiFetch } from '../../../lib/api/client';
import { can, getCurrentUser } from '../../../lib/auth/session';

export const metadata: Metadata = { title: 'Staff' };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function UsersPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const user = await getCurrentUser();
  if (!can(user, 'users:read')) return <AccessDenied />;

  const raw = await searchParams;
  const parsed = listUsersQuerySchema.safeParse(
    Object.fromEntries(
      Object.entries(raw).map(([key, value]) => [
        key,
        Array.isArray(value) ? value[0] : value || undefined,
      ]),
    ),
  );
  const query = parsed.success ? parsed.data : listUsersQuerySchema.parse({});
  const isPlatform = user.shop === null;

  const [result, shops] = await Promise.all([
    apiFetch<Paginated<UserSummary>>('/api/v1/users', { query: { ...query } }),
    isPlatform
      ? apiFetch<Paginated<ShopSummary>>('/api/v1/shops', {
          query: { pageSize: 100 },
        })
      : null,
  ]);

  const filters = {
    search: query.search,
    role: query.role,
    status: query.status,
    shopId: query.shopId,
  };

  return (
    <>
      <PageHeader
        title="Staff"
        description={
          isPlatform
            ? 'Users across all shops.'
            : `Admins and cashiers of ${user.shop?.name}.`
        }
        actions={
          can(user, 'users:manage') ? (
            <Link href="/users/new" className="button">
              Add staff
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
            placeholder="Search name, email or username"
            defaultValue={query.search}
            aria-label="Search"
          />
          <select
            className="select"
            name="role"
            defaultValue={query.role ?? ''}
            aria-label="Role"
          >
            <option value="">All roles</option>
            {ROLES.filter((role) => isPlatform || role !== 'super_admin').map(
              (role) => (
                <option key={role} value={role}>
                  {ROLE_LABELS[role]}
                </option>
              ),
            )}
          </select>
          <select
            className="select"
            name="status"
            defaultValue={query.status ?? ''}
            aria-label="Status"
          >
            <option value="">All statuses</option>
            {USER_STATUSES.map((status) => (
              <option key={status} value={status}>
                {status[0]?.toUpperCase() + status.slice(1)}
              </option>
            ))}
          </select>
          {shops ? (
            <select
              className="select"
              name="shopId"
              defaultValue={query.shopId ?? ''}
              aria-label="Shop"
            >
              <option value="">All shops</option>
              {shops.items.map((shop) => (
                <option key={shop.id} value={shop.id}>
                  {shop.name}
                </option>
              ))}
            </select>
          ) : null}
          <button type="submit" className="button button--secondary">
            Filter
          </button>
        </form>

        {result.items.length === 0 ? (
          <div className="empty">No staff match these filters.</div>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Sign-in</th>
                  <th>Role</th>
                  {isPlatform ? <th>Shop</th> : null}
                  <th>Status</th>
                  <th>Last sign-in</th>
                </tr>
              </thead>
              <tbody>
                {result.items.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <Link
                        href={`/users/${item.id}`}
                        className="table__primary"
                      >
                        {item.fullName}
                      </Link>
                    </td>
                    <td>
                      <div>{item.email ?? '—'}</div>
                      {item.username ? (
                        <div className="muted mono">@{item.username}</div>
                      ) : null}
                    </td>
                    <td>
                      <RoleBadge role={item.role} />
                    </td>
                    {isPlatform ? (
                      <td>{item.shop?.name ?? 'Platform'}</td>
                    ) : null}
                    <td>
                      <StatusBadge status={item.status} />
                    </td>
                    <td className="muted">
                      {formatDateTime(item.lastLoginAt)}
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
          hrefFor={(page) => withQuery('/users', { ...filters, page })}
        />
      </div>
    </>
  );
}
