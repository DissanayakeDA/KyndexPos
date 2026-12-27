import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AccessDenied, PageHeader } from '../../../../../../components/ui';
import { can, getCurrentUser } from '../../../../../../lib/auth/session';
import { updateBatchAction } from '../../../stock-actions';
import { EditBatchForm } from '../../../stock-forms';
import { loadBatches, loadProduct } from '../../load';

export const metadata: Metadata = { title: 'Edit batch' };

export default async function EditBatchPage({
  params,
}: {
  params: Promise<{ id: string; batchId: string }>;
}) {
  const user = await getCurrentUser();
  if (!can(user, 'inventory:adjust')) return <AccessDenied />;
  const { id, batchId } = await params;
  const [product, batches] = await Promise.all([
    loadProduct(id),
    loadBatches(id),
  ]);
  const batch = batches.find((candidate) => candidate.id === batchId);
  if (!batch) notFound();
  const newest = Math.max(...batches.map((candidate) => candidate.number));

  return (
    <>
      <PageHeader
        title={`Batch ${batch.number}`}
        description={`Correct the details and prices of this batch of ${product.name}. To change its quantity, adjust the stock.`}
        actions={
          <Link
            href={`/products/${product.id}`}
            className="button button--secondary"
          >
            Cancel
          </Link>
        }
      />
      <div className="card" style={{ maxWidth: 880 }}>
        <div className="card__body">
          <EditBatchForm
            action={updateBatchAction.bind(null, product.id, batch.id)}
            isNewest={batch.number === newest}
            defaults={{
              lotNumber: batch.code,
              supplierName: batch.supplierName,
              manufacturedDate: batch.manufacturedDate,
              expiryDate: batch.expiryDate,
              buyingPrice: batch.buyingPrice,
              wholesalePrice: batch.wholesalePrice,
              retailPrice: batch.retailPrice,
              sellingPrice: batch.sellingPrice,
            }}
          />
        </div>
      </div>
    </>
  );
}
