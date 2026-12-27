import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AccessDenied, PageHeader } from '../../../../../components/ui';
import { can, getCurrentUser } from '../../../../../lib/auth/session';
import { loadReceiptSettings } from '../../../../../lib/receipt-settings';
import { loadShift } from '../../load';
import { EndForm } from './end-form';

export const metadata: Metadata = { title: 'End shift' };

export default async function EndShiftPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await getCurrentUser();
  if (!user.shop)
    return (
      <AccessDenied message="Shifts are worked at a shop. Sign in with a shop admin or cashier account." />
    );
  if (!can(user, 'sales:create')) return <AccessDenied />;
  const { id } = await params;
  const shift = await loadShift(id);
  const here = `/shifts/${encodeURIComponent(shift.id)}`;
  if (shift.closedAt) redirect(here);
  const mine = shift.cashier?.id === user.id;
  if (!mine && !can(user, 'cash:manage'))
    return (
      <AccessDenied message="Only the cashier whose shift it is, or an admin, can end it." />
    );
  const name = shift.cashier?.fullName ?? 'the cashier';
  // The report prints with the shop's heading, as its bills do.
  const settings = await loadReceiptSettings(shift.shop.id);

  return (
    <>
      <PageHeader
        title={mine ? 'End your shift' : `End ${name}’s shift`}
        description={
          shift.figures
            ? 'Count all the cash in the drawer. It is checked against what should be there, and it is the next shift’s cash at the start.'
            : 'Count all the cash in the drawer. It is checked, and it is the next shift’s cash at the start.'
        }
        actions={
          <Link href={here} className="button button--secondary">
            The shift
          </Link>
        }
      />
      <EndForm
        shift={shift}
        cancelHref={mine ? '/pos' : here}
        settings={settings}
      />
    </>
  );
}
