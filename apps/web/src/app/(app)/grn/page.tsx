import type { Metadata } from 'next';
import Link from 'next/link';
import {
  formatGrnNumber,
  type GoodsReceiptSummary,
  listGoodsReceiptsQuerySchema,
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
import { formatDate } from '../../../lib/stock';
import { loadSupplierOptions } from './suppliers';

export const metadata: Metadata = { title: 'Goods received' };

export default async function GoodsReceivedPage({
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
  const parsed = listGoodsReceiptsQuerySchema.safeParse(raw);
  const query = parsed.success
    ? parsed.data
    : listGoodsReceiptsQuerySchema.parse({});
  const [result, suppliers] = await Promise.all([
    apiFetch<Paginated<GoodsReceiptSummary>>('/api/v1/goods-receipts', {
      query: { ...query },
    }),
    loadSupplierOptions(),
  ]);
  const isPlatform = user.shop === null;
  const canReceive = can(user, 'inventory:receive') && !isPlatform;
  const filtered = Boolean(query.search || query.supplierId);

  return (
    <>
      <PageHeader
        title="Goods received"
        description="Deliveries from suppliers (GRNs). Each one received its items into stock. What was not paid on delivery was added to what the shop owes the supplier."
        actions={
          canReceive ? (
            <Link
              href={withQuery('/grn/new', { supplierId: query.supplierId })}
              className="button"
            >
              New GRN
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
            placeholder="GRN or invoice number"
            defaultValue={query.search ?? ''}
            aria-label="Search by GRN or invoice number"
          />
          <select
            className="input"
            name="supplierId"
            defaultValue={query.supplierId ?? ''}
            aria-label="Supplier"
          >
            <option value="">All suppliers</option>
            {suppliers.map((supplier) => (
              <option key={supplier.id} value={supplier.id}>
                {supplier.name}
              </option>
            ))}
          </select>
          <button type="submit" className="button button--secondary">
            Search
          </button>
        </form>
        {result.items.length === 0 ? (
          <div className="empty">
            {filtered
              ? 'No GRNs found.'
              : 'No goods received yet. Enter each delivery from its invoice with New GRN.'}
          </div>
        ) : (
          <div className="table-wrap">
            <table className="table table--clickable">
              <thead>
                <tr>
                  <th>GRN</th>
                  <th>Received</th>
                  <th>Supplier</th>
                  <th>Invoice</th>
                  {isPlatform ? <th>Shop</th> : null}
                  <th className="num">Items</th>
                  <th className="num">Total</th>
                  <th>Paid on delivery</th>
                  <th>Entered by</th>
                </tr>
              </thead>
              <tbody>
                {result.items.map((receipt) => (
                  <tr key={receipt.id}>
                    <td>
                      <Link
                        href={`/grn/${receipt.id}`}
                        className="table__primary row-link mono"
                      >
                        {formatGrnNumber(receipt.number)}
                      </Link>
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      {formatDate(receipt.receivedOn)}
                    </td>
                    <td>{receipt.supplier.name}</td>
                    <td>
                      {receipt.supplierInvoiceNo ?? (
                        <span className="muted">—</span>
                      )}
                    </td>
                    {isPlatform ? <td>{receipt.shop.name}</td> : null}
                    <td className="num">{receipt.lineCount}</td>
                    <td className="num">{formatMoney(receipt.total)}</td>
                    <td>
                      <PaidBadge receipt={receipt} />
                    </td>
                    <td>
                      {receipt.createdBy?.fullName ?? (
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
          page={result.page}
          pageSize={result.pageSize}
          total={result.total}
          hrefFor={(page) =>
            withQuery('/grn', {
              search: query.search,
              supplierId: query.supplierId,
              page,
            })
          }
        />
      </div>
    </>
  );
}

/** Whether the GRN was paid when the goods came: in full, in part, or not at all. */
function PaidBadge({ receipt }: { receipt: GoodsReceiptSummary }) {
  const paid = toCents(receipt.paid);
  if (paid >= toCents(receipt.total))
    return <span className="badge badge--ok">Paid</span>;
  if (paid === 0) return <span className="badge badge--warn">On credit</span>;
  return (
    <span className="badge badge--info" title="Paid when the goods came">
      {formatMoney(receipt.paid)} paid
    </span>
  );
}
