import type { Metadata } from 'next';
import Link from 'next/link';
import {
  CUSTOMER_ENTRY_LABELS,
  CUSTOMER_PAYMENT_METHOD_LABELS,
  type CustomerEntry,
  formatBillNumber,
  listCustomerEntriesQuerySchema,
  type Paginated,
  toCents,
} from '@kyndex-pos/shared-contracts';
import {
  AccessDenied,
  Alert,
  formatDateTime,
  formatMoney,
  PageHeader,
  Pagination,
} from '../../../../components/ui';
import { apiFetch } from '../../../../lib/api/client';
import { can, getCurrentUser } from '../../../../lib/auth/session';
import { recordPaymentAction } from '../actions';
import { PaymentForm } from '../customer-forms';
import { loadCustomer } from './load';

export const metadata: Metadata = { title: 'Customer' };

export default async function CustomerPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const user = await getCurrentUser();
  if (!can(user, 'customers:read')) return <AccessDenied />;
  const { id } = await params;
  const search = await searchParams;
  const query = listCustomerEntriesQuerySchema.parse({
    page: search['page'] ?? 1,
    pageSize: 20,
  });
  const [customer, entries] = await Promise.all([
    loadCustomer(id),
    apiFetch<Paginated<CustomerEntry>>(
      `/api/v1/customers/${encodeURIComponent(id)}/entries`,
      {
        query: { ...query },
      },
    ),
  ]);
  const canManage = can(user, 'customers:manage');
  const owes = toCents(customer.balance) > 0;

  return (
    <>
      <PageHeader
        title={customer.name}
        description={
          [customer.phone, customer.address].filter(Boolean).join(' · ') ||
          'No phone or address'
        }
        actions={
          <>
            <Link href="/customers" className="button button--secondary">
              Back
            </Link>
            {can(user, 'sales:read-own') ? (
              <Link
                href={`/sales?customerId=${customer.id}`}
                className="button button--secondary"
              >
                Bills
              </Link>
            ) : null}
            {canManage ? (
              <Link
                href={`/customers/${customer.id}/edit`}
                className="button button--secondary"
              >
                Edit
              </Link>
            ) : null}
          </>
        }
      />
      <div className="stack">
        {search['created'] ? (
          <Alert tone="success">Customer added.</Alert>
        ) : null}
        {search['saved'] ? <Alert tone="success">Details saved.</Alert> : null}
        {search['paid'] ? (
          <Alert tone="success">
            Payment of {formatMoney(search['paid'])} recorded.
          </Alert>
        ) : null}

        <div className="sale-layout">
          <div className="card">
            <div className="card__header">
              <h2>Account</h2>
            </div>
            {entries.items.length === 0 ? (
              <div className="empty">No bills on credit or payments yet.</div>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>When</th>
                      <th>What</th>
                      <th className="num">Amount</th>
                      <th className="num">Owes after</th>
                      <th>By</th>
                    </tr>
                  </thead>
                  <tbody>
                    {entries.items.map((entry) => (
                      <tr key={entry.id}>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          {formatDateTime(entry.createdAt)}
                        </td>
                        <td>
                          {CUSTOMER_ENTRY_LABELS[entry.type]}
                          {entry.sale ? (
                            <>
                              {' '}
                              <Link href={`/sales/${entry.sale.id}`}>
                                {formatBillNumber(entry.sale.number)}
                              </Link>
                            </>
                          ) : null}
                          {entry.method
                            ? ` · ${CUSTOMER_PAYMENT_METHOD_LABELS[entry.method]}`
                            : ''}
                          {entry.note ? (
                            <div className="muted table__sub">{entry.note}</div>
                          ) : null}
                        </td>
                        <td
                          className={`num ${toCents(entry.amount) > 0 ? 'change--out' : 'change--in'}`}
                        >
                          {toCents(entry.amount) > 0 ? '+' : '−'}
                          {formatMoney(String(Math.abs(Number(entry.amount))))}
                        </td>
                        <td className="num">
                          {formatMoney(entry.balanceAfter)}
                        </td>
                        <td>
                          {entry.createdBy?.fullName ?? (
                            <span className="muted">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <Pagination
              page={entries.page}
              pageSize={entries.pageSize}
              total={entries.total}
              hrefFor={(page) => `/customers/${customer.id}?page=${page}`}
            />
          </div>

          <div className="stack">
            <div className="card">
              <div className="card__body">
                <div className="metric__label">Owes the shop</div>
                <div className={`metric__value ${owes ? 'change--out' : ''}`}>
                  {formatMoney(customer.balance)}
                </div>
                {customer.note ? (
                  <p className="muted" style={{ marginTop: 8 }}>
                    {customer.note}
                  </p>
                ) : null}
              </div>
            </div>
            {canManage && owes ? (
              <div className="card">
                <div className="card__header">
                  <h2>Take a payment</h2>
                </div>
                <div className="card__body">
                  <PaymentForm
                    action={recordPaymentAction.bind(null, customer.id)}
                    balance={customer.balance}
                  />
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </>
  );
}
