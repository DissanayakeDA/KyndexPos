import type { Metadata } from 'next';
import Link from 'next/link';
import type { ShiftStatus } from '@kyndex-pos/shared-contracts';
import { formatBillTime } from '../../../../components/receipt';
import { ShiftGate } from '../../../../components/shift-gate';
import { AccessDenied, PageHeader } from '../../../../components/ui';
import { apiFetch } from '../../../../lib/api/client';
import { can, getCurrentUser } from '../../../../lib/auth/session';
import { StartForm } from './start-form';

export const metadata: Metadata = { title: 'Start shift' };

export default async function StartShiftPage() {
  const user = await getCurrentUser();
  if (!user.shop)
    return (
      <AccessDenied message="Shifts are worked at a shop. Sign in with a shop admin or cashier account." />
    );
  if (!can(user, 'sales:create')) return <AccessDenied />;
  const status = await apiFetch<ShiftStatus>('/api/v1/shifts/current');
  const { open } = status;

  return (
    <>
      <PageHeader
        title="Start shift"
        description="Count the cash in the drawer as your shift starts. When it ends, the cash is counted again and checked."
        actions={
          <Link href="/shifts" className="button button--secondary">
            Shifts
          </Link>
        }
      />
      {!open ? (
        <StartForm takeOver={status.takeOver} />
      ) : open.cashier?.id === user.id ? (
        <div className="card">
          <div className="empty shift-gate">
            <h2>Your shift is already open</h2>
            <p>It started {formatBillTime(open.openedAt)}.</p>
            <p className="shift-gate__actions">
              <Link href="/pos" className="button">
                Go to billing
              </Link>
              <Link
                href={`/shifts/${encodeURIComponent(open.id)}/end`}
                className="button button--secondary"
              >
                End shift
              </Link>
            </p>
          </div>
        </div>
      ) : (
        <ShiftGate
          access={{
            kind: 'other',
            cashierName: open.cashier?.fullName ?? null,
          }}
          doing="bill"
        />
      )}
    </>
  );
}
