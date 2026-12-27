import type { Metadata } from 'next';
import Link from 'next/link';
import {
  listShiftsQuerySchema,
  type ShiftList,
  type ShiftStatus,
} from '@kyndex-pos/shared-contracts';
import { DifferenceBadge, formatSigned } from '../../../components/drawer';
import { formatBillTime } from '../../../components/receipt';
import {
  AccessDenied,
  formatMoney,
  PageHeader,
  Pagination,
  withQuery,
} from '../../../components/ui';
import { apiFetch } from '../../../lib/api/client';
import { can, getCurrentUser } from '../../../lib/auth/session';

export const metadata: Metadata = { title: 'Shifts' };

export default async function ShiftsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await getCurrentUser();
  if (!can(user, 'sales:create')) return <AccessDenied />;
  const managesDrawer = can(user, 'cash:manage');
  const isPlatform = !user.shop;

  const raw = Object.fromEntries(
    Object.entries(await searchParams).map(([key, value]) => [
      key,
      Array.isArray(value) ? value[0] : value || undefined,
    ]),
  );
  const parsed = listShiftsQuerySchema.safeParse(raw);
  const query = parsed.success ? parsed.data : listShiftsQuerySchema.parse({});

  const [result, status] = await Promise.all([
    apiFetch<ShiftList>('/api/v1/shifts', { query }),
    isPlatform
      ? Promise.resolve(null)
      : apiFetch<ShiftStatus>('/api/v1/shifts/current'),
  ]);
  const open = status?.open ?? null;
  const canEndOpen =
    open !== null && (open.cashier?.id === user.id || managesDrawer);

  return (
    <>
      <PageHeader
        title="Shifts"
        description={
          managesDrawer
            ? 'Each shift at the till: the cash in the drawer at the start, what should have been there at the end, and what was counted.'
            : 'Your shifts at the till: the cash in the drawer at the start, and what you counted at the end.'
        }
        actions={
          status && !open ? (
            <Link href="/shifts/start" className="button">
              Start shift
            </Link>
          ) : open && canEndOpen ? (
            <Link
              href={`/shifts/${encodeURIComponent(open.id)}/end`}
              className="button"
            >
              End shift
            </Link>
          ) : null
        }
      />
      <div className="stack">
        {status ? (
          <ShiftNow
            status={status}
            userId={user.id}
            managesDrawer={managesDrawer}
          />
        ) : null}

        <div className="card">
          {result.items.length === 0 ? (
            <div className="empty">No shifts yet.</div>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Started</th>
                    {isPlatform ? <th>Shop</th> : null}
                    <th>Cashier</th>
                    <th className="num">At the start</th>
                    <th>Ended</th>
                    {managesDrawer ? <th className="num">Should be</th> : null}
                    <th className="num">Counted</th>
                    {managesDrawer ? <th>Over or short</th> : null}
                    {managesDrawer ? <th>Start check</th> : null}
                  </tr>
                </thead>
                <tbody>
                  {result.items.map((shift) => (
                    <tr key={shift.id}>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        <Link
                          href={`/shifts/${encodeURIComponent(shift.id)}`}
                          className="table__primary"
                        >
                          {formatBillTime(shift.openedAt)}
                        </Link>
                      </td>
                      {isPlatform ? <td>{shift.shop.name}</td> : null}
                      <td>
                        {shift.cashier?.fullName ?? (
                          <span className="muted">—</span>
                        )}
                      </td>
                      <td className="num">
                        {formatMoney(shift.opening)}
                        {shift.takenOver ? (
                          <div className="muted shift-taken-over">
                            taken over
                          </div>
                        ) : null}
                      </td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        {shift.closedAt ? (
                          formatBillTime(shift.closedAt)
                        ) : (
                          <span className="badge badge--info">Open</span>
                        )}
                      </td>
                      {managesDrawer ? (
                        <td className="num">
                          {shift.figures ? (
                            formatSigned(shift.figures.expected)
                          ) : (
                            <span className="muted">—</span>
                          )}
                        </td>
                      ) : null}
                      <td className="num">
                        {shift.counted ? (
                          formatMoney(shift.counted)
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
                      {managesDrawer ? (
                        <td>
                          {shift.figures?.difference ? (
                            <DifferenceBadge
                              difference={shift.figures.difference}
                            />
                          ) : (
                            <span className="muted">—</span>
                          )}
                        </td>
                      ) : null}
                      {managesDrawer ? (
                        <td>
                          {shift.openingCheck ? (
                            <DifferenceBadge
                              difference={shift.openingCheck.difference}
                            />
                          ) : (
                            <span className="muted">First shift</span>
                          )}
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Pagination
            page={result.page}
            pageSize={result.pageSize}
            total={result.total}
            hrefFor={(page) =>
              withQuery('/shifts', {
                shopId: query.shopId,
                userId: query.userId,
                page,
              })
            }
          />
        </div>
      </div>
    </>
  );
}

/** Whose shift is open now, or how the next one can start. */
function ShiftNow({
  status,
  userId,
  managesDrawer,
}: {
  status: ShiftStatus;
  userId: string;
  managesDrawer: boolean;
}) {
  const { open, takeOver } = status;
  if (open) {
    const mine = open.cashier?.id === userId;
    const name = open.cashier?.fullName ?? 'Another cashier';
    return (
      <div className="card card__body shift-now">
        <p>
          <strong>
            {mine ? 'Your shift is open' : `${name}’s shift is open`}
          </strong>
          , since {formatBillTime(open.openedAt)}.
          {!mine && !managesDrawer
            ? ` ${name} or an admin needs to end it before you start yours.`
            : ''}
        </p>
        {mine || managesDrawer ? (
          <Link
            href={`/shifts/${encodeURIComponent(open.id)}`}
            className="button button--secondary"
          >
            {managesDrawer ? 'See it so far' : 'See your shift'}
          </Link>
        ) : null}
      </div>
    );
  }
  return (
    <div className="card card__body shift-now">
      <p>
        <strong>No shift is open.</strong>{' '}
        {takeOver
          ? `The next shift can start with the ${formatMoney(takeOver.counted)} counted at the end of ${takeOver.cashier ? `${takeOver.cashier.fullName}’s` : 'the last'} shift, ${formatBillTime(takeOver.closedAt)}: no cash has come in or gone out since.`
          : 'The next shift starts with a count of the drawer.'}
      </p>
    </div>
  );
}
