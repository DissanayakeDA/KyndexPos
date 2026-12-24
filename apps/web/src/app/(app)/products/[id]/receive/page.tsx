import type { Metadata } from 'next';
import Link from 'next/link';
import { AccessDenied, PageHeader } from '../../../../../components/ui';
import { can, getCurrentUser } from '../../../../../lib/auth/session';
import { receiveStockAction } from '../../stock-actions';
import { ReceiveStockForm } from '../../stock-forms';
import { loadProduct } from '../load';

export const metadata: Metadata = { title: 'Receive stock' };

export default async function ReceiveStockPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await getCurrentUser();
  if (!can(user, 'inventory:receive')) return <AccessDenied />;
  const { id } = await params;
  const product = await loadProduct(id);

  return (
    <>
      <PageHeader
        title="Receive stock"
        description={`A new delivery of ${product.name}. It is kept as its own batch, with its own prices.`}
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
          <ReceiveStockForm
            action={receiveStockAction.bind(null, product.id)}
            unit={product.unit}
            defaults={{
              supplierName: product.supplierName,
              buyingPrice: product.buyingPrice,
              wholesalePrice: product.wholesalePrice,
              retailPrice: product.retailPrice,
              sellingPrice: product.sellingPrice,
            }}
          />
        </div>
      </div>
    </>
  );
}
