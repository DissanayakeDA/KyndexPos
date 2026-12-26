import type { Metadata } from 'next';
import Link from 'next/link';
import {
  formatGrnNumber,
  listSupplierEntriesQuerySchema,
  type Paginated,
  SUPPLIER_ENTRY_LABELS,
  type SupplierEntry,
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
import { loadSupplier } from './load';

export const metadata: Metadata = { title: 'Supplier' };

export default async function SupplierPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const user = await getCurrentUser();
  if (!can(user, 'suppliers:read')) return <AccessDenied />;
  const { id } = await params;
  const search = await searchParams;
  const query = listSupplierEntriesQuerySchema.parse({
    page: search['page'] ?? 1,
    pageSize: 20,
  });
  const [supplier, entries] = await Promise.all([
    loadSupplier(id),
    apiFetch<Paginated<SupplierEntry>>(
      `/api/v1/suppliers/${encodeURIComponent(id)}/entries`,
      { query: { ...query } },
    ),
  ]);
  const owed = toCents(supplier.balance) > 0;
  const canReceive = can(user, 'inventory:receive') && user.shop !== null;

  return (
    <>
      <PageHeader
        title={supplier.name}
        description={
          [supplier.phone, supplier.address].filter(Boolean).join(' · ') ||
          'No phone or address'
        }
        actions={
          <>
            <Link href="/suppliers" className="button button--secondary">
              Back
            </Link>
            <Link
              href={`/grn?supplierId=${supplier.id}`}
              className="button button--secondary"
            >
              GRNs
            </Link>
            {can(user, 'suppliers:manage') ? (
              <Link
                href={`/suppliers/${supplier.id}/edit`}
                className="button button--secondary"
              >
                Edit
              </Link>
            ) : null}
            {canReceive ? (
              <Link
                href={`/grn/new?supplierId=${supplier.id}`}
                className="button"
              >
                New GRN
              </Link>
            ) : null}
          </>
        }
      />
      <div className="stack">
        {search['created'] ? (
          <Alert tone="success">Supplier added.</Alert>
        ) : null}
        {search['saved'] ? <Alert tone="success">Details saved.</Alert> : null}

        <div className="sale-layout">
          <div className="card">
            <div className="card__header">
              <h2>Account</h2>
            </div>
            {entries.items.length === 0 ? (
              <div className="empty">
                Nothing owed yet. Goods received from this supplier are added
                here.
              </div>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>When</th>
                      <th>What</th>
                      <th className="num">Amount</th>
                      <th className="num">Owed after</th>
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
                          {SUPPLIER_ENTRY_LABELS[entry.type]}
                          {entry.goodsReceipt ? (
                            <>
                              {' '}
                              <Link href={`/grn/${entry.goodsReceipt.id}`}>
                                {formatGrnNumber(entry.goodsReceipt.number)}
                              </Link>
                            </>
                          ) : null}
                          {entry.note ? (
                            <div className="muted table__sub">{entry.note}</div>
                          ) : null}
                        </td>
                        <td
                          className={`num ${toCents(entry.amount) > 0 ? 'change--out' : 'change--in'}`}
                        >
                          {toCents(entry.amount) < 0 ? '−' : '+'}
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
              hrefFor={(page) => `/suppliers/${supplier.id}?page=${page}`}
            />
          </div>

          <div className="stack">
            <div className="card">
              <div className="card__body">
                <div className="metric__label">The shop owes</div>
                <div className={`metric__value ${owed ? 'change--out' : ''}`}>
                  {formatMoney(supplier.balance)}
                </div>
                {supplier.note ? (
                  <p className="muted" style={{ marginTop: 8 }}>
                    {supplier.note}
                  </p>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
