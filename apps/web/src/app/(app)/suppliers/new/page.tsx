import type { Metadata } from 'next';
import Link from 'next/link';
import { AccessDenied, PageHeader } from '../../../../components/ui';
import { can, getCurrentUser } from '../../../../lib/auth/session';
import { createSupplierAction } from '../actions';
import { SupplierForm } from '../supplier-form';

export const metadata: Metadata = { title: 'Add supplier' };

export default async function NewSupplierPage() {
  const user = await getCurrentUser();
  if (!can(user, 'suppliers:manage') || !user.shop) return <AccessDenied />;
  return (
    <>
      <PageHeader
        title="Add supplier"
        description={`Adds a supplier to ${user.shop.name}.`}
        actions={
          <Link href="/suppliers" className="button button--secondary">
            Cancel
          </Link>
        }
      />
      <div className="card" style={{ maxWidth: 720 }}>
        <div className="card__body">
          <SupplierForm
            action={createSupplierAction}
            submitLabel="Add supplier"
          />
        </div>
      </div>
    </>
  );
}
