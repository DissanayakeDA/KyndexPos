import type { Metadata } from 'next';
import { AccessDenied } from '../../../components/ui';
import { can, getCurrentUser } from '../../../lib/auth/session';
import { tillDraftKey } from '../../../lib/till-draft';
import { Till } from './till';

export const metadata: Metadata = { title: 'Billing' };

export default async function BillingPage() {
  const user = await getCurrentUser();
  if (!can(user, 'sales:create')) return <AccessDenied />;
  if (!user.shop)
    return (
      <AccessDenied message="Billing is done at a shop. Sign in with a shop admin or cashier account to bill." />
    );
  return (
    <div className="till-page">
      {/* The till starts right under the top bar; the heading is for screen readers. */}
      <h1 className="visually-hidden">Billing</h1>
      <Till
        canDiscount={can(user, 'sales:discount')}
        canPickCustomer={can(user, 'customers:read')}
        canAddCustomer={can(user, 'customers:manage')}
        draftKey={tillDraftKey(user.id, user.shop.id)}
      />
    </div>
  );
}
