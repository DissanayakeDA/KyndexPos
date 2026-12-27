import type { Metadata } from 'next';
import Link from 'next/link';
import { AccessDenied, PageHeader } from '../../../../../components/ui';
import { can, getCurrentUser } from '../../../../../lib/auth/session';
import { adjustStockAction } from '../../stock-actions';
import { AdjustStockForm } from '../../stock-forms';
import { loadBatches, loadProduct } from '../load';

export const metadata: Metadata = { title: 'Adjust stock' };

export default async function AdjustStockPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ batchId?: string }>;
}) {
  const user = await getCurrentUser();
  if (!can(user, 'inventory:adjust')) return <AccessDenied />;
  const { id } = await params;
  const { batchId } = await searchParams;
  const [product, batches] = await Promise.all([
    loadProduct(id),
    loadBatches(id),
  ]);
  // Batches with stock first (oldest first), then sold-out ones, newest first.
  const ordered = [
    ...batches.filter((batch) => Number(batch.quantityOnHand) > 0),
    ...batches.filter((batch) => Number(batch.quantityOnHand) === 0).reverse(),
  ];
  const back = (
    <Link href={`/products/${product.id}`} className="button button--secondary">
      Cancel
    </Link>
  );

  return (
    <>
      <PageHeader
        title="Adjust stock"
        description={`Correct the stock of ${product.name}, or write off damaged, expired or lost items.`}
        actions={back}
      />
      <div className="card" style={{ maxWidth: 720 }}>
        <div className="card__body">
          {ordered.length === 0 ? (
            <p className="muted">
              This product has no batches yet. Receive stock first.
            </p>
          ) : (
            <AdjustStockForm
              action={adjustStockAction.bind(null, product.id)}
              unit={product.unit}
              batches={ordered}
              batchId={
                ordered.some((batch) => batch.id === batchId)
                  ? batchId
                  : undefined
              }
            />
          )}
        </div>
      </div>
    </>
  );
}
