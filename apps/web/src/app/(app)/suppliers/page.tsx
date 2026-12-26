import type { Metadata } from 'next';
import Link from 'next/link';
import {
  listSuppliersQuerySchema,
  type Paginated,
  type Supplier,
  toCents,
} from '@kyndex-pos/shared-contracts';
import {
  AccessDenied,
  formatMoney,
  PageHeader,
  Pagination,
  withQuery,
} from '../../../components/ui';
import { apiFetch } from '../../../lib/api/client';
import { can, getCurrentUser } from '../../../lib/auth/session';

export const metadata: Metadata = { title: 'Suppliers' };

export default async function SuppliersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await getCurrentUser();
  if (!can(user, 'suppliers:read')) return <AccessDenied />;
  const raw = Object.fromEntries(
    Object.entries(await searchParams).map(([key, value]) => [
      key,
      Array.isArray(value) ? value[0] : value || undefined,
    ]),
  );
  const parsed = listSuppliersQuerySchema.safeParse(raw);
  const query = parsed.success
    ? parsed.data
    : listSuppliersQuerySchema.parse({});
  const result = await apiFetch<Paginated<Supplier>>('/api/v1/suppliers', {
    query: { ...query, owing: query.owing ? 'true' : undefined },
  });
  const isPlatform = user.shop === null;

  return (
    <>
      <PageHeader
        title="Suppliers"
        description="Who delivers your stock, and what the shop owes them."
        actions={
          can(user, 'suppliers:manage') && !isPlatform ? (
            <Link href="/suppliers/new" className="button">
              Add supplier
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
            placeholder="Name or phone"
            defaultValue={query.search ?? ''}
            aria-label="Search suppliers"
          />
          <label className="checkbox" style={{ padding: '7px 10px' }}>
            <input
              type="checkbox"
              name="owing"
              value="true"
              defaultChecked={query.owing}
            />
            <span>Only those owed money</span>
          </label>
          <button type="submit" className="button button--secondary">
            Search
          </button>
        </form>
        {result.items.length === 0 ? (
          <div className="empty">
            {query.search || query.owing
              ? 'No suppliers found.'
              : 'No suppliers yet. Add the companies and agents that deliver your stock.'}
          </div>
        ) : (
          <div className="table-wrap">
            <table className="table table--clickable">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Phone</th>
                  {isPlatform ? <th>Shop</th> : null}
                  <th className="num">Shop owes</th>
                </tr>
              </thead>
              <tbody>
                {result.items.map((supplier) => (
                  <tr key={supplier.id}>
                    <td>
                      <Link
                        href={`/suppliers/${supplier.id}`}
                        className="table__primary row-link"
                      >
                        {supplier.name}
                      </Link>
                      {supplier.address ? (
                        <div className="muted table__sub">
                          {supplier.address}
                        </div>
                      ) : null}
                    </td>
                    <td>
                      {supplier.phone ?? <span className="muted">—</span>}
                    </td>
                    {isPlatform ? <td>{supplier.shop.name}</td> : null}
                    <td className="num">
                      {toCents(supplier.balance) > 0 ? (
                        <strong className="change--out">
                          {formatMoney(supplier.balance)}
                        </strong>
                      ) : (
                        <span className="muted">Nothing</span>
                      )}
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
            withQuery('/suppliers', {
              search: query.search,
              owing: query.owing ? 'true' : undefined,
              page,
            })
          }
        />
      </div>
    </>
  );
}
