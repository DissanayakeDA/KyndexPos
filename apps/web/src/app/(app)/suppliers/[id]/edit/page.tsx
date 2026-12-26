import type { Metadata } from 'next';
import Link from 'next/link';
import { AccessDenied, PageHeader } from '../../../../../components/ui';
import { can, getCurrentUser } from '../../../../../lib/auth/session';
import { updateSupplierAction } from '../../actions';
import { SupplierForm } from '../../supplier-form';
import { loadSupplier } from '../load';

export const metadata: Metadata = { title: 'Edit supplier' };

export default async function EditSupplierPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await getCurrentUser();
  if (!can(user, 'suppliers:manage')) return <AccessDenied />;
  const { id } = await params;
  const supplier = await loadSupplier(id);
  return (
    <>
      <PageHeader
        title={`Edit ${supplier.name}`}
        actions={
          <Link
            href={`/suppliers/${supplier.id}`}
            className="button button--secondary"
          >
            Cancel
          </Link>
        }
      />
      <div className="card" style={{ maxWidth: 720 }}>
        <div className="card__body">
          <SupplierForm
            action={updateSupplierAction.bind(null, supplier.id)}
            supplier={supplier}
            submitLabel="Save"
          />
        </div>
      </div>
    </>
  );
}
