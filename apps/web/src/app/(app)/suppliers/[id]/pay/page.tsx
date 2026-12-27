import type { Metadata } from 'next';
import Link from 'next/link';
import { shopDate, toCents } from '@kyndex-pos/shared-contracts';
import {
  AccessDenied,
  formatMoney,
  PageHeader,
} from '../../../../../components/ui';
import { can, getCurrentUser } from '../../../../../lib/auth/session';
import { loadSupplier } from '../load';
import { PayForm } from './pay-form';

export const metadata: Metadata = { title: 'Pay supplier' };

export default async function PaySupplierPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await getCurrentUser();
  if (!can(user, 'suppliers:read') || !can(user, 'suppliers:pay'))
    return <AccessDenied />;
  const { id } = await params;
  const supplier = await loadSupplier(id);
  const owed = toCents(supplier.balance) > 0;

  return (
    <>
      <PageHeader
        title={`Pay ${supplier.name}`}
        description={
          owed
            ? `The shop owes ${supplier.name} ${formatMoney(supplier.balance)}. Pay all of it or part, in cash, by bank transfer or by cheque.`
            : `The shop owes ${supplier.name} nothing.`
        }
        actions={
          <Link
            href={`/suppliers/${supplier.id}`}
            className="button button--secondary"
          >
            Back
          </Link>
        }
      />
      {owed ? (
        <PayForm
          supplierId={supplier.id}
          supplierName={supplier.name}
          owed={supplier.balance}
          today={shopDate()}
        />
      ) : (
        <div className="card">
          <div className="empty">Nothing to pay.</div>
        </div>
      )}
    </>
  );
}
