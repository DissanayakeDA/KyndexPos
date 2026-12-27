import type { Metadata } from 'next';
import Link from 'next/link';
import {
  CountsTable,
  DifferenceBadge,
  differenceText,
  DrawerBreakdown,
  formatSigned,
} from '../../../../components/drawer';
import { formatBillTime } from '../../../../components/receipt';
import {
  AccessDenied,
  Alert,
  formatMoney,
  PageHeader,
} from '../../../../components/ui';
import { can, getCurrentUser } from '../../../../lib/auth/session';
import { loadReceiptSettings } from '../../../../lib/receipt-settings';
import { loadShift } from '../load';
import { PrintShiftReportButton } from './print-report-button';

export const metadata: Metadata = { title: 'Shift' };

export default async function ShiftPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ended?: string | string[] }>;
}) {
  const user = await getCurrentUser();
  if (!can(user, 'sales:create')) return <AccessDenied />;
  const [{ id }, { ended }] = await Promise.all([params, searchParams]);
  const shift = await loadShift(id);
  const mine = shift.cashier?.id === user.id;
  const open = shift.closedAt === null;
  const canEnd =
    open && Boolean(user.shop) && (mine || can(user, 'cash:manage'));
  const { figures, openingCheck } = shift;
  const endedBy =
    shift.closedBy && shift.closedBy.id !== shift.cashier?.id
      ? ` by ${shift.closedBy.fullName}`
      : '';
  // Its report prints once it has ended, with the shop's heading.
  const settings = open ? null : await loadReceiptSettings(shift.shop.id);

  return (
    <>
      <PageHeader
        title={`Shift · ${formatBillTime(shift.openedAt)}`}
        description={`${shift.shop.name} · ${shift.cashier?.fullName ?? 'Cashier removed'} · ${
          shift.closedAt
            ? `ended ${formatBillTime(shift.closedAt)}${endedBy}`
            : 'open'
        }`}
        actions={
          <>
            {open ? null : (
              <PrintShiftReportButton shiftId={shift.id} settings={settings} />
            )}
            {canEnd ? (
              <Link
                href={`/shifts/${encodeURIComponent(shift.id)}/end`}
                className="button"
              >
                End shift
              </Link>
            ) : null}
            <Link href="/shifts" className="button button--secondary">
              Shifts
            </Link>
          </>
        }
      />
      <div className="stack">
        {ended && shift.counted ? (
          <Alert tone="success">
            Shift ended.{' '}
            {figures?.difference
              ? `${differenceText(figures.difference)}: counted ${formatMoney(shift.counted)}, which stays in the drawer for the next shift.`
              : `Counted ${formatMoney(shift.counted)}. Leave it all in the drawer: it is the next shift’s cash at the start.`}
          </Alert>
        ) : null}

        <div className="drawer-layout">
          <div className="stack">
            <div className="card">
              <div className="card__header">
                <h2>At the start</h2>
                <span className="muted">
                  {shift.takenOver
                    ? 'Taken over from the shift before'
                    : formatBillTime(shift.openedAt)}
                </span>
              </div>
              <CountsTable counts={shift.openingCounts} total={shift.opening} />
            </div>
            {shift.closedAt && shift.closingCounts && shift.counted ? (
              <div className="card">
                <div className="card__header">
                  <h2>At the end</h2>
                  <span className="muted">
                    {formatBillTime(shift.closedAt)}
                  </span>
                </div>
                <CountsTable
                  counts={shift.closingCounts}
                  total={shift.counted}
                />
              </div>
            ) : null}
          </div>

          <div className="card card__body drawer-summary">
            {figures ? (
              <>
                <p className="muted drawer-summary__since">
                  {open
                    ? 'So far: it is checked when the shift ends.'
                    : 'What should have been in the drawer at the end.'}
                </p>
                <DrawerBreakdown
                  openingLabel="Cash at the start"
                  opening={shift.opening}
                  flows={figures}
                  expected={figures.expected}
                />
              </>
            ) : (
              <dl className="drawer-sums">
                <div>
                  <dt>Cash at the start</dt>
                  <dd>{formatMoney(shift.opening)}</dd>
                </div>
              </dl>
            )}
            {shift.counted ? (
              <div className="drawer-result">
                <div>
                  <span className="muted">Counted at the end</span>
                  <strong>{formatMoney(shift.counted)}</strong>
                </div>
                {figures?.difference ? (
                  <div>
                    <span className="muted">Difference</span>
                    <DifferenceBadge difference={figures.difference} />
                  </div>
                ) : null}
              </div>
            ) : null}
            {openingCheck ? (
              <div className="shift-check">
                <h3>Start check</h3>
                <p className="muted">
                  The count before, plus cash that came in or went out between
                  the shifts.
                </p>
                <dl className="drawer-sums">
                  <div>
                    <dt>Should have been there</dt>
                    <dd>{formatSigned(openingCheck.expected)}</dd>
                  </div>
                  <div>
                    <dt>At the start</dt>
                    <dd>{formatMoney(shift.opening)}</dd>
                  </div>
                  <div className="drawer-sums__total">
                    <dt>Difference</dt>
                    <dd>
                      <DifferenceBadge difference={openingCheck.difference} />
                    </dd>
                  </div>
                </dl>
              </div>
            ) : null}
            {shift.note ? (
              <p className="drawer-summary__note">
                <span className="muted">Note: </span>
                {shift.note}
              </p>
            ) : null}
          </div>
        </div>
      </div>
    </>
  );
}
