import type { Metadata } from 'next';
import Link from 'next/link';
import type { Approver, ShiftStatus } from '@kyndex-pos/shared-contracts';
import { ShiftGate } from '../../../../components/shift-gate';
import { AccessDenied, PageHeader } from '../../../../components/ui';
import { apiFetch } from '../../../../lib/api/client';
import { getCurrentUser } from '../../../../lib/auth/session';
import { cashAccess } from '../../../../lib/cash';
import { tillAccess } from '../../../../lib/shifts';
import { CashForm } from './cash-form';

export const metadata: Metadata = { title: 'Cash in or out' };

export default async function NewCashMovementPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string | string[] }>;
}) {
  const user = await getCurrentUser();
  if (!user.shop)
    return (
      <AccessDenied message="Cash is moved at a shop. Sign in with a shop admin or cashier account." />
    );
  const access = cashAccess(user);
  if (!access) return <AccessDenied />;
  const { type } = await searchParams;
  if (access === 'approval') {
    // Cashiers move cash on their own shift only.
    const shift = tillAccess(
      user,
      await apiFetch<ShiftStatus>('/api/v1/shifts/current'),
    );
    if (shift.kind !== 'open')
      return (
        <>
          <PageHeader title="Cash in or out" />
          <ShiftGate access={shift} doing="put cash in or take it out" />
        </>
      );
  }
  // Cashiers need an admin of the shop to approve with their PIN.
  const approvers =
    access === 'approval'
      ? await apiFetch<Approver[]>('/api/v1/approvals/approvers')
      : null;

  return (
    <>
      <PageHeader
        title="Cash in or out"
        description={
          access === 'approval'
            ? 'Cash put into the drawer or taken out of it, other than by bills. An admin approves it with their PIN.'
            : 'Cash put into the drawer or taken out of it, other than by bills.'
        }
        actions={
          <Link href="/cash" className="button button--secondary">
            Cash in and out
          </Link>
        }
      />
      <CashForm
        initialType={type === 'in' ? 'in' : 'out'}
        approvers={approvers}
      />
    </>
  );
}
