import type { Metadata } from 'next';
import Link from 'next/link';
import { AccessDenied, PageHeader } from '../../../../../components/ui';
import { can, getCurrentUser } from '../../../../../lib/auth/session';
import { updateCustomerAction } from '../../actions';
import { CustomerForm } from '../../customer-forms';
import { loadCustomer } from '../load';

export const metadata: Metadata = { title: 'Edit customer' };

export default async function EditCustomerPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await getCurrentUser();
  if (!can(user, 'customers:manage')) return <AccessDenied />;
  const { id } = await params;
  const customer = await loadCustomer(id);
  return (
    <>
      <PageHeader
        title={`Edit ${customer.name}`}
        actions={
          <Link
            href={`/customers/${customer.id}`}
            className="button button--secondary"
          >
            Cancel
          </Link>
        }
      />
      <div className="card" style={{ maxWidth: 720 }}>
        <div className="card__body">
          <CustomerForm
            action={updateCustomerAction.bind(null, customer.id)}
            customer={customer}
            submitLabel="Save"
          />
        </div>
      </div>
    </>
  );
}
