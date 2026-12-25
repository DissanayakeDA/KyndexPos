import type { Metadata } from 'next';
import Link from 'next/link';
import {
  type Approver,
  formatBillNumber,
  type SaleReturnKind,
} from '@kyndex-pos/shared-contracts';
import { formatBillTime } from '../../../../../components/receipt';
import {
  hasItemsToReturn,
  returnAccess,
  voidableToday,
} from '../../../../../components/sales';
import { AccessDenied, Alert, PageHeader } from '../../../../../components/ui';
import { apiFetch } from '../../../../../lib/api/client';
import { getCurrentUser } from '../../../../../lib/auth/session';
import { loadReceiptSettings } from '../../../../../lib/receipt-settings';
import { loadSale } from '../load';
import { ReturnForm } from './return-form';

export const metadata: Metadata = { title: 'Void or refund' };

export default async function SaleReturnPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ kind?: string | string[] }>;
}) {
  const user = await getCurrentUser();
  if (!user.shop)
    return (
      <AccessDenied message="Voids and refunds are done at a shop. Sign in with a shop admin or cashier account." />
    );
  const access = returnAccess(user);
  if (!access) return <AccessDenied />;
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const kind: SaleReturnKind = query.kind === 'void' ? 'void' : 'refund';
  // Cashiers need an admin of the shop to approve with their PIN.
  const [[sale, receipt], approvers] = await Promise.all([
    loadSale(id).then(
      async (found) =>
        [found, await loadReceiptSettings(found.shop.id)] as const,
    ),
    access === 'approval'
      ? apiFetch<Approver[]>('/api/v1/approvals/approvers')
      : Promise.resolve(null),
  ]);
  const billHref = `/sales/${sale.id}`;
  const number = formatBillNumber(sale.number);

  let blocked: { message: string; refundInstead: boolean } | null = null;
  if (sale.voidedAt)
    blocked = {
      message: 'This bill was voided. There is nothing left to give back.',
      refundInstead: false,
    };
  else if (!hasItemsToReturn(sale))
    blocked = {
      message: 'Everything on this bill has already been given back.',
      refundInstead: false,
    };
  else if (kind === 'void' && !voidableToday(sale))
    blocked = {
      message:
        sale.returns.length > 0
          ? 'Part of this bill was given back, so it can no longer be voided. Refund the rest instead.'
          : 'A bill can be voided only on the day it was made. Refund the items instead.',
      refundInstead: true,
    };

  return (
    <>
      <PageHeader
        title={
          kind === 'void' ? `Void bill ${number}` : `Refund from bill ${number}`
        }
        description={
          kind === 'void'
            ? `Cancels the whole bill of ${formatBillTime(sale.createdAt)} and gives back what was paid.`
            : `Takes items back from the bill of ${formatBillTime(sale.createdAt)} and gives back their share.`
        }
        actions={
          <Link href={billHref} className="button button--secondary">
            Back to bill
          </Link>
        }
      />
      {blocked ? (
        <div className="stack">
          <Alert tone="warn">{blocked.message}</Alert>
          <div className="row" style={{ gap: 8 }}>
            {blocked.refundInstead ? (
              <Link href={`${billHref}/return`} className="button">
                Refund items
              </Link>
            ) : null}
            <Link href={billHref} className="button button--secondary">
              Back to bill
            </Link>
          </div>
        </div>
      ) : (
        <ReturnForm
          sale={sale}
          kind={kind}
          approvers={approvers}
          settings={receipt}
        />
      )}
    </>
  );
}
