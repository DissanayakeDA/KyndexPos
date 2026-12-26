import type { Metadata } from 'next';
import Link from 'next/link';
import { shopDate } from '@kyndex-pos/shared-contracts';
import { AccessDenied, PageHeader } from '../../../../components/ui';
import { can, getCurrentUser } from '../../../../lib/auth/session';
import { grnDraftKey } from '../../../../lib/grn-draft';
import { GrnForm } from '../grn-form';
import { loadSupplierOptions } from '../suppliers';

export const metadata: Metadata = { title: 'New GRN' };

export default async function NewGrnPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await getCurrentUser();
  if (
    !can(user, 'inventory:receive') ||
    !can(user, 'suppliers:read') ||
    !user.shop
  )
    return <AccessDenied />;
  const supplierId = (await searchParams)['supplierId'];
  const suppliers = await loadSupplierOptions();

  return (
    <>
      <PageHeader
        title="New GRN"
        description="Enter a delivery from the supplier’s invoice. Each item is received as a new batch with its own prices. What is not paid now is added to what the shop owes the supplier."
        actions={
          <Link href="/grn" className="button button--secondary">
            GRNs
          </Link>
        }
      />
      <GrnForm
        draftKey={grnDraftKey(user.id, user.shop.id)}
        suppliers={suppliers}
        supplierId={typeof supplierId === 'string' ? supplierId : undefined}
        today={shopDate()}
        canSeeCost={can(user, 'products:manage')}
        canAddProducts={can(user, 'products:manage')}
        canAddSuppliers={can(user, 'suppliers:manage')}
        canPay={can(user, 'suppliers:pay')}
      />
    </>
  );
}
