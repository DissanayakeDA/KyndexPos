import type { Metadata } from 'next';
import Link from 'next/link';
import {
  CASH_MOVEMENT_REASON_LABELS,
  CASH_MOVEMENT_REASONS,
  CASH_MOVEMENT_TYPE_LABELS,
  type CashMovement,
  type CashMovementList,
  fromCents,
  listCashMovementsQuerySchema,
  type Paginated,
  toCents,
  type UserSummary,
} from '@kyndex-pos/shared-contracts';
import { formatBillTime } from '../../../components/receipt';
import {
  AccessDenied,
  Alert,
  formatMoney,
  PageHeader,
  Pagination,
  withQuery,
} from '../../../components/ui';
import { apiFetch } from '../../../lib/api/client';
import { can, getCurrentUser } from '../../../lib/auth/session';
import { cashAccess, canSeeCash, seesAllCash } from '../../../lib/cash';
import { formatDate, todayIso } from '../../../lib/stock';

export const metadata: Metadata = { title: 'Cash in and out' };

export default async function CashPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await getCurrentUser();
  if (!canSeeCash(user)) return <AccessDenied />;
  const seesAll = seesAllCash(user);
  const access = cashAccess(user);
  const isPlatform = !user.shop;

  const raw = Object.fromEntries(
    Object.entries(await searchParams).map(([key, value]) => [
      key,
      Array.isArray(value) ? value[0] : value || undefined,
    ]),
  );
  const parsed = listCashMovementsQuerySchema.safeParse(raw);
  const query = parsed.success
    ? parsed.data
    : listCashMovementsQuerySchema.parse({});
  // Today's, unless a range is asked for.
  const today = todayIso();
  const from = query.from ?? query.to ?? today;
  const to = query.to ?? today;
  const recordedId = raw['recorded'];

  const [result, staff, recorded] = await Promise.all([
    apiFetch<CashMovementList>('/api/v1/cash-movements', {
      query: { ...query, from, to },
    }),
    seesAll && can(user, 'users:read')
      ? apiFetch<Paginated<UserSummary>>('/api/v1/users', {
          query: { pageSize: 100 },
        }).then((page) =>
          page.items.filter((member) => member.role !== 'super_admin'),
        )
      : Promise.resolve([]),
    recordedId
      ? apiFetch<CashMovement>(
          `/api/v1/cash-movements/${encodeURIComponent(recordedId)}`,
        ).catch(() => null)
      : Promise.resolve(null),
  ]);
  const { totals } = result;
  const net = toCents(totals.cashIn) - toCents(totals.cashOut);
  const range =
    from === to
      ? from === today
        ? 'Today'
        : formatDate(from)
      : `${formatDate(from)} – ${formatDate(to)}`;

  return (
    <>
      <PageHeader
        title="Cash in and out"
        description={
          seesAll
            ? 'Cash put into the drawer or taken out of it other than by bills: change for the float, expenses paid in cash, cash the owner takes.'
            : 'Cash you put into the drawer or took out of it, other than by bills. An admin approves each one with their PIN.'
        }
        actions={
          access ? (
            <div className="row" style={{ gap: 8 }}>
              <Link
                href="/cash/new?type=in"
                className="button button--secondary"
              >
                Cash in
              </Link>
              <Link href="/cash/new?type=out" className="button">
                Cash out
              </Link>
            </div>
          ) : null
        }
      />
      <div className="stack">
        {recorded ? (
          <Alert tone="success">
            {recorded.type === 'out' ? 'Cash out' : 'Cash in'} of{' '}
            {formatMoney(recorded.amount)} recorded: {recorded.note}.
            {recorded.approvedBy
              ? ` Approved by ${recorded.approvedBy.fullName}.`
              : ''}
          </Alert>
        ) : null}

        <div className="tile-grid tile-grid--compact">
          <Tile
            label={`Cash in · ${range}`}
            value={formatMoney(totals.cashIn)}
            sub={times(totals.countIn)}
          />
          <Tile
            label="Cash out"
            value={formatMoney(totals.cashOut)}
            sub={times(totals.countOut)}
          />
          <Tile
            label="Difference"
            value={`${net < 0 ? '−' : net > 0 ? '+' : ''}${formatMoney(fromCents(Math.abs(net)))}`}
            sub={
              net === 0
                ? 'as much put in as taken out'
                : net > 0
                  ? 'more put in than taken out'
                  : 'more taken out than put in'
            }
          />
        </div>

        <div className="card">
          <form className="filters" method="get">
            <label className="filters__date">
              <span className="muted">From</span>
              <input
                className="input"
                type="date"
                name="from"
                defaultValue={from}
                max={today}
              />
            </label>
            <label className="filters__date">
              <span className="muted">To</span>
              <input
                className="input"
                type="date"
                name="to"
                defaultValue={to}
                max={today}
              />
            </label>
            <select
              className="select"
              name="type"
              defaultValue={query.type ?? ''}
              aria-label="In or out"
            >
              <option value="">In and out</option>
              <option value="in">Cash in</option>
              <option value="out">Cash out</option>
            </select>
            <select
              className="select"
              name="reason"
              defaultValue={query.reason ?? ''}
              aria-label="Reason"
            >
              <option value="">All reasons</option>
              {CASH_MOVEMENT_REASONS.map((reason) => (
                <option key={reason} value={reason}>
                  {CASH_MOVEMENT_REASON_LABELS[reason]}
                </option>
              ))}
            </select>
            {staff.length > 0 ? (
              <select
                className="select"
                name="userId"
                defaultValue={query.userId ?? ''}
                aria-label="Recorded by"
              >
                <option value="">Everyone</option>
                {staff.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.fullName}
                  </option>
                ))}
              </select>
            ) : null}
            <button type="submit" className="button button--secondary">
              Show
            </button>
            <Link
              href="/cash"
              className="muted"
              style={{ fontSize: 13, alignSelf: 'center' }}
            >
              Today
            </Link>
          </form>

          {result.items.length === 0 ? (
            <div className="empty">
              No cash in or out
              {range === 'Today' && !query.type && !query.reason
                ? ' yet today'
                : ' found'}
              .
            </div>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Time</th>
                    {isPlatform ? <th>Shop</th> : null}
                    <th>In or out</th>
                    <th>Reason</th>
                    <th>What it was for</th>
                    {seesAll ? <th>Recorded by</th> : null}
                    <th>Approved by</th>
                    <th className="num">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {result.items.map((movement) => (
                    <tr
                      key={movement.id}
                      className={
                        movement.id === recorded?.id ? 'row--new' : undefined
                      }
                    >
                      <td style={{ whiteSpace: 'nowrap' }}>
                        {formatBillTime(movement.createdAt)}
                      </td>
                      {isPlatform ? <td>{movement.shop.name}</td> : null}
                      <td>
                        <span
                          className={`badge ${movement.type === 'in' ? 'badge--ok' : 'badge--warn'}`}
                        >
                          {CASH_MOVEMENT_TYPE_LABELS[movement.type]}
                        </span>
                      </td>
                      <td>{CASH_MOVEMENT_REASON_LABELS[movement.reason]}</td>
                      <td className="cash-note">{movement.note}</td>
                      {seesAll ? (
                        <td>
                          {movement.createdBy?.fullName ?? (
                            <span className="muted">—</span>
                          )}
                        </td>
                      ) : null}
                      <td>
                        {movement.approvedBy?.fullName ?? (
                          <span className="muted">—</span>
                        )}
                      </td>
                      <td
                        className={`num table__primary ${movement.type === 'in' ? 'change--in' : 'change--out'}`}
                      >
                        {movement.type === 'in' ? '+' : '−'}
                        {formatMoney(movement.amount)}
                      </td>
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
              withQuery('/cash', {
                from: query.from,
                to: query.to,
                type: query.type,
                reason: query.reason,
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

function times(count: number): string {
  return count === 0 ? 'none' : `${count} ${count === 1 ? 'time' : 'times'}`;
}

function Tile({
  label,
  value,
  sub,
}: {
  label: string;
  value: string;
  sub: string;
}) {
  return (
    <div className="card metric">
      <div className="metric__label">{label}</div>
      <div className="metric__value">{value}</div>
      <div className="muted" style={{ fontSize: 12 }}>
        {sub}
      </div>
    </div>
  );
}
