import type { Metadata } from 'next';
import Link from 'next/link';
import { AccessDenied, PageHeader } from '../../../../components/ui';
import { can, getCurrentUser } from '../../../../lib/auth/session';
import { createCustomerAction } from '../actions';
import { CustomerForm } from '../customer-forms';

export const metadata: Metadata = { title: 'Add customer' };

export default async function NewCustomerPage() {
  const user = await getCurrentUser();
  if (!can(user, 'customers:manage') || !user.shop) return <AccessDenied />;
  return (
    <>
      <PageHeader
        title="Add customer"
        description={`Adds a customer to ${user.shop.name}.`}
        actions={
          <Link href="/customers" className="button button--secondary">
            Cancel
          </Link>
        }
      />
      <div className="card" style={{ maxWidth: 720 }}>
        <div className="card__body">
          <CustomerForm
            action={createCustomerAction}
            submitLabel="Add customer"
          />
        </div>
      </div>
    </>
  );
}
