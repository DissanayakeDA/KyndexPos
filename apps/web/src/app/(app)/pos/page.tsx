import type { Metadata } from 'next';
import type { ShiftStatus } from '@kyndex-pos/shared-contracts';
import { ShiftGate } from '../../../components/shift-gate';
import { AccessDenied, PageHeader } from '../../../components/ui';
import { apiFetch } from '../../../lib/api/client';
import { can, getCurrentUser } from '../../../lib/auth/session';
import { loadReceiptSettings } from '../../../lib/receipt-settings';
import { shiftLink, tillAccess } from '../../../lib/shifts';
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
  const [receipt, status] = await Promise.all([
    loadReceiptSettings(user.shop.id),
    apiFetch<ShiftStatus>('/api/v1/shifts/current'),
  ]);
  // Cashiers bill on their own shift only.
  const access = tillAccess(user, status);
  if (access.kind !== 'open')
    return (
      <>
        <PageHeader title="Billing" />
        <ShiftGate access={access} doing="bill" />
      </>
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
        receipt={receipt}
        shift={shiftLink(user, status)}
      />
    </div>
  );
}
