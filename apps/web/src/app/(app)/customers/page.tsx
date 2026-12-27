import type { Metadata } from 'next';
import Link from 'next/link';
import {
  type Customer,
  listCustomersQuerySchema,
  type Paginated,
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

export const metadata: Metadata = { title: 'Customers' };

export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await getCurrentUser();
  if (!can(user, 'customers:read')) return <AccessDenied />;
  const raw = Object.fromEntries(
    Object.entries(await searchParams).map(([key, value]) => [
      key,
      Array.isArray(value) ? value[0] : value || undefined,
    ]),
  );
  const parsed = listCustomersQuerySchema.safeParse(raw);
  const query = parsed.success
    ? parsed.data
    : listCustomersQuerySchema.parse({});
  const result = await apiFetch<Paginated<Customer>>('/api/v1/customers', {
    query: { ...query, owing: query.owing ? 'true' : undefined },
  });
  const isPlatform = user.shop === null;

  return (
    <>
      <PageHeader
        title="Customers"
        description="Customers who buy on credit or pay part of a bill, and what they owe."
        actions={
          can(user, 'customers:manage') && !isPlatform ? (
            <Link href="/customers/new" className="button">
              Add customer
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
            aria-label="Search customers"
          />
          <label className="checkbox" style={{ padding: '7px 10px' }}>
            <input
              type="checkbox"
              name="owing"
              value="true"
              defaultChecked={query.owing}
            />
            <span>Only those who owe</span>
          </label>
          <button type="submit" className="button button--secondary">
            Search
          </button>
        </form>
        {result.items.length === 0 ? (
          <div className="empty">
            {query.search || query.owing
              ? 'No customers found.'
              : 'No customers yet. Add them here or at the till.'}
          </div>
        ) : (
          <div className="table-wrap">
            <table className="table table--clickable">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Phone</th>
                  {isPlatform ? <th>Shop</th> : null}
                  <th className="num">Owes</th>
                </tr>
              </thead>
              <tbody>
                {result.items.map((customer) => (
                  <tr key={customer.id}>
                    <td>
                      <Link
                        href={`/customers/${customer.id}`}
                        className="table__primary row-link"
                      >
                        {customer.name}
                      </Link>
                      {customer.address ? (
                        <div className="muted table__sub">
                          {customer.address}
                        </div>
                      ) : null}
                    </td>
                    <td>
                      {customer.phone ?? <span className="muted">—</span>}
                    </td>
                    {isPlatform ? <td>{customer.shop.name}</td> : null}
                    <td className="num">
                      {toCents(customer.balance) > 0 ? (
                        <strong className="change--out">
                          {formatMoney(customer.balance)}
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
            withQuery('/customers', {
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
