import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  PRODUCT_UNIT_LABELS,
  type ProductCategory,
  type ProductSummary,
} from '@kyndex-pos/shared-contracts';
import {
  AccessDenied,
  Alert,
  formatDateTime,
  formatMoney,
  formatQuantity,
  PageHeader,
} from '../../../../components/ui';
import { apiFetch, ApiRequestError } from '../../../../lib/api/client';
import { can, getCurrentUser } from '../../../../lib/auth/session';
import { updateProductAction } from '../actions';
import { ProductForm } from '../product-form';

export const metadata: Metadata = { title: 'Product' };

export default async function ProductPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ created?: string }>;
}) {
  const user = await getCurrentUser();
  if (!can(user, 'products:read')) return <AccessDenied />;

  const { id } = await params;
  const { created } = await searchParams;
  let product: ProductSummary;
  try {
    product = await apiFetch<ProductSummary>(
      `/api/v1/products/${encodeURIComponent(id)}`,
    );
  } catch (error) {
    if (
      error instanceof ApiRequestError &&
      (error.status === 404 || error.status === 400)
    )
      notFound();
    throw error;
  }
  const canManage = can(user, 'products:manage');
  const categories = canManage
    ? await apiFetch<ProductCategory[]>('/api/v1/product-categories', {
        query: { shopId: user.shop ? undefined : product.shop.id },
      })
    : [];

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
          <Link href="/products" className="button button--secondary">
            Back to products
          </Link>
        }
      />
      <div className="stack">
        {created ? <Alert tone="success">Product added.</Alert> : null}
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
                  <div className="metric__label">In stock</div>
                </div>
              </div>
              <div className="metric__foot">
                <span>
                  Stock changes through stock records, not by editing the
                  product.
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
      </div>
    </>
  );
}
