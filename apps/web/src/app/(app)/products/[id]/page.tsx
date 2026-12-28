import type { Metadata } from 'next';
import Link from 'next/link';
import {
  IconAdjustments,
  IconPencil,
  IconTruckDelivery,
} from '@tabler/icons-react';
import {
  type Paginated,
  PRODUCT_UNIT_LABELS,
  type ProductCategory,
  type StockBatch,
  type StockMovement,
} from '@kyndex-pos/shared-contracts';
import {
  BatchName,
  ExpiryDate,
  MovementsTable,
} from '../../../../components/stock';
import {
  AccessDenied,
  Alert,
  formatDateTime,
  formatMoney,
  formatQuantity,
  PageHeader,
  withQuery,
} from '../../../../components/ui';
import { apiFetch } from '../../../../lib/api/client';
import { can, getCurrentUser } from '../../../../lib/auth/session';
import { formatDate, todayIso } from '../../../../lib/stock';
import { updateProductAction } from '../actions';
import { ProductForm } from '../product-form';
import { loadBatches, loadProduct } from './load';

export const metadata: Metadata = { title: 'Product' };

const HISTORY_ROWS = 10;

export default async function ProductPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const user = await getCurrentUser();
  if (!can(user, 'products:read')) return <AccessDenied />;

  const { id } = await params;
  const notice = await searchParams;
  const product = await loadProduct(id);

  const canManage = can(user, 'products:manage');
  const canSeeStock = can(user, 'inventory:read');
  const canReceive = can(user, 'inventory:receive');
  const canAdjust = can(user, 'inventory:adjust');
  const showEmpty = notice['batches'] === 'all';

  const [categories, batches, history] = await Promise.all([
    canManage
      ? apiFetch<ProductCategory[]>('/api/v1/product-categories', {
          query: { shopId: user.shop ? undefined : product.shop.id },
        })
      : Promise.resolve([]),
    canSeeStock ? loadBatches(product.id) : Promise.resolve([]),
    canSeeStock
      ? apiFetch<Paginated<StockMovement>>('/api/v1/stock-movements', {
          query: { productId: product.id, pageSize: HISTORY_ROWS },
        })
      : Promise.resolve(null),
  ]);
  const inStock = batches.filter((batch) => Number(batch.quantityOnHand) > 0);
  const shownBatches = showEmpty ? batches : inStock;
  const range = product.stockPriceRange;
  const today = todayIso();

  return (
    <>
      <PageHeader
        title={product.name}
        description={[
          product.category?.name ?? 'No category',
          user.shop ? null : product.shop.name,
        ]
          .filter(Boolean)
          .join(' · ')}
        actions={
          <>
            <Link href="/products" className="button button--secondary">
              Back to products
            </Link>
            {canAdjust && batches.length > 0 ? (
              <Link
                href={`/products/${product.id}/adjust`}
                className="button button--secondary"
              >
                <IconAdjustments size={18} stroke={1.75} aria-hidden />
                Adjust stock
              </Link>
            ) : null}
            {canReceive ? (
              <Link href={`/products/${product.id}/receive`} className="button">
                <IconTruckDelivery size={18} stroke={1.75} aria-hidden />
                Receive stock
              </Link>
            ) : null}
          </>
        }
      />
      <div className="stack">
        <Notice notice={notice} />
        <div className="product-layout">
          <div className="card">
            <div className="card__header">
              <h2>{canManage ? 'Edit product' : 'Details'}</h2>
            </div>
            <div className="card__body">
              {canManage ? (
                <ProductForm
                  action={updateProductAction.bind(null, product.id)}
                  categories={categories.map(({ id: value, name }) => ({
                    id: value,
                    name,
                  }))}
                  product={product}
                  submitLabel="Save changes"
                  pendingLabel="Saving…"
                />
              ) : (
                <dl className="details">
                  <dt>Sinhala name</dt>
                  <dd lang="si">{product.sinhalaName ?? '—'}</dd>
                  <dt>Barcode</dt>
                  <dd className="mono">{product.barcode ?? '—'}</dd>
                  <dt>Unit</dt>
                  <dd>{PRODUCT_UNIT_LABELS[product.unit]}</dd>
                  <dt>Supplier</dt>
                  <dd>{product.supplierName ?? '—'}</dd>
                  <dt>Our price</dt>
                  <dd>{formatMoney(product.sellingPrice)}</dd>
                  <dt>Retail price (MRP)</dt>
                  <dd>{formatMoney(product.retailPrice)}</dd>
                  <dt>Wholesale price</dt>
                  <dd>{formatMoney(product.wholesalePrice)}</dd>
                  <dt>Reorder level</dt>
                  <dd>
                    {product.reorderLevel === null
                      ? 'Not set'
                      : `${formatQuantity(product.reorderLevel)} ${product.unit}`}
                  </dd>
                </dl>
              )}
            </div>
          </div>
          <div className="stack">
            <div className="card metric">
              <div className="metric__top">
                <div>
                  <div className="metric__value">
                    {formatQuantity(product.stockQuantity)} {product.unit}
                  </div>
                  <div className="metric__label">
                    In stock
                    {inStock.length > 1 ? ` in ${inStock.length} batches` : ''}
                  </div>
                </div>
                {Number(product.stockQuantity) <= 0 ? (
                  <span className="badge badge--down">Out of stock</span>
                ) : product.reorderLevel !== null &&
                  Number(product.stockQuantity) <=
                    Number(product.reorderLevel) ? (
                  <span
                    className="badge badge--warn"
                    title={`At or below the reorder level of ${formatQuantity(product.reorderLevel)} ${product.unit}`}
                  >
                    Low stock
                  </span>
                ) : null}
              </div>
              <div className="metric__foot">
                <span className="stock-summary">
                  {range && range.min !== range.max ? (
                    <span>
                      Selling at {formatMoney(range.min)} to{' '}
                      {formatMoney(range.max)}. The cashier picks the price at
                      the till; the oldest stock at that price goes first.
                    </span>
                  ) : range ? (
                    <span>All stock sells at {formatMoney(range.min)}.</span>
                  ) : (
                    <span>Out of stock.</span>
                  )}
                </span>
              </div>
            </div>
            <div className="card">
              <div className="card__body">
                <dl className="details details--compact">
                  <dt>Added</dt>
                  <dd>{formatDateTime(product.createdAt)}</dd>
                  <dt>Last changed</dt>
                  <dd>{formatDateTime(product.updatedAt)}</dd>
                </dl>
              </div>
            </div>
          </div>
        </div>

        {canSeeStock ? (
          <div className="card">
            <div className="card__header">
              <h2>Batches</h2>
              {batches.length > inStock.length ? (
                <Link
                  href={withQuery(`/products/${product.id}`, {
                    batches: showEmpty ? undefined : 'all',
                  })}
                  className="muted"
                  style={{ fontSize: 13 }}
                >
                  {showEmpty
                    ? 'Hide sold-out batches'
                    : `Show sold-out batches (${batches.length - inStock.length})`}
                </Link>
              ) : null}
            </div>
            {shownBatches.length === 0 ? (
              <div className="empty">
                No stock on hand.
                {canReceive ? (
                  <>
                    {' '}
                    <Link href={`/products/${product.id}/receive`}>
                      Receive stock
                    </Link>
                    .
                  </>
                ) : null}
              </div>
            ) : (
              <BatchesTable
                batches={shownBatches}
                productId={product.id}
                unit={product.unit}
                showCost={canManage}
                canAdjust={canAdjust}
                today={today}
              />
            )}
          </div>
        ) : null}

        {history && history.items.length > 0 ? (
          <div className="card">
            <div className="card__header">
              <h2>Stock history</h2>
              {history.total > HISTORY_ROWS ? (
                <Link
                  href={withQuery('/stock', { productId: product.id })}
                  className="muted"
                  style={{ fontSize: 13 }}
                >
                  View all {history.total}
                </Link>
              ) : null}
            </div>
            <MovementsTable items={history.items} showProduct={false} />
          </div>
        ) : null}
      </div>
    </>
  );
}

function Notice({ notice }: { notice: Record<string, string | undefined> }) {
  if (notice['created']) return <Alert tone="success">Product added.</Alert>;
  if (notice['received'])
    return (
      <Alert tone="success">
        Stock received as batch {notice['received']}.
      </Alert>
    );
  if (notice['adjusted'])
    return (
      <Alert tone="success">
        Stock of batch {notice['adjusted']} adjusted.
      </Alert>
    );
  if (notice['batchSaved'])
    return <Alert tone="success">Batch {notice['batchSaved']} saved.</Alert>;
  return null;
}

function BatchesTable({
  batches,
  productId,
  unit,
  showCost,
  canAdjust,
  today,
}: {
  batches: StockBatch[];
  productId: string;
  unit: string;
  showCost: boolean;
  canAdjust: boolean;
  today: string;
}) {
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>Batch</th>
            <th>Received</th>
            <th>Expiry</th>
            {showCost ? <th className="num">Cost</th> : null}
            <th className="num">MRP</th>
            <th className="num">Our price</th>
            <th className="num">Wholesale</th>
            <th className="num">On hand</th>
            {canAdjust ? (
              <th>
                <span className="visually-hidden">Actions</span>
              </th>
            ) : null}
          </tr>
        </thead>
        <tbody>
          {batches.map((batch) => {
            const empty = Number(batch.quantityOnHand) === 0;
            return (
              <tr key={batch.id} className={empty ? 'is-empty' : undefined}>
                <td style={{ whiteSpace: 'nowrap' }}>
                  <BatchName number={batch.number} code={batch.code} />
                  {batch.supplierName ? (
                    <div className="muted table__sub">{batch.supplierName}</div>
                  ) : null}
                </td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  {formatDate(batch.receivedAt.slice(0, 10))}
                </td>
                <td>
                  {empty ? (
                    formatDate(batch.expiryDate)
                  ) : (
                    <ExpiryDate date={batch.expiryDate} today={today} />
                  )}
                </td>
                {showCost ? (
                  <td className="num">{formatMoney(batch.buyingPrice)}</td>
                ) : null}
                <td className="num">{formatMoney(batch.retailPrice)}</td>
                <td className="num">
                  <strong>{formatMoney(batch.sellingPrice)}</strong>
                </td>
                <td className="num">{formatMoney(batch.wholesalePrice)}</td>
                <td className="num">
                  {formatQuantity(batch.quantityOnHand)}
                  <span className="muted">
                    {' '}
                    / {formatQuantity(batch.quantityReceived)} {unit}
                  </span>
                </td>
                {canAdjust ? (
                  <td className="table__actions">
                    <Link
                      href={withQuery(`/products/${productId}/adjust`, {
                        batchId: batch.id,
                      })}
                      className="icon-button"
                      title={`Adjust the stock of batch ${batch.number}`}
                      aria-label={`Adjust the stock of batch ${batch.number}`}
                    >
                      <IconAdjustments size={16} stroke={1.75} />
                    </Link>
                    <Link
                      href={`/products/${productId}/batches/${batch.id}`}
                      className="icon-button"
                      title={`Edit batch ${batch.number}`}
                      aria-label={`Edit batch ${batch.number}`}
                    >
                      <IconPencil size={16} stroke={1.75} />
                    </Link>
                  </td>
                ) : null}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
