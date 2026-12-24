import type { Metadata } from 'next';
import {
  AUDIT_ACTIONS,
  AUDIT_OUTCOMES,
  type AuditLogEntry,
  listAuditLogsQuerySchema,
  type Paginated,
} from '@kyndex-pos/shared-contracts';
import {
  AccessDenied,
  formatDateTime,
  PageHeader,
  Pagination,
  withQuery,
} from '../../../components/ui';
import { apiFetch } from '../../../lib/api/client';
import { can, getCurrentUser } from '../../../lib/auth/session';

export const metadata: Metadata = { title: 'Audit logs' };

function describeMetadata(metadata: Record<string, unknown>): string {
  return Object.entries(metadata)
    .map(
      ([key, value]) =>
        `${key}: ${Array.isArray(value) ? value.join(', ') : String(value)}`,
    )
    .join(' · ');
}

export default async function AuditLogsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await getCurrentUser();
  if (!can(user, 'audit-logs:read')) return <AccessDenied />;

  const raw = await searchParams;
  const parsed = listAuditLogsQuerySchema.safeParse(
    Object.fromEntries(
      Object.entries(raw).map(([key, value]) => [
        key,
        Array.isArray(value) ? value[0] : value || undefined,
      ]),
    ),
  );
  const query = parsed.success
    ? parsed.data
    : listAuditLogsQuerySchema.parse({});
  const result = await apiFetch<Paginated<AuditLogEntry>>(
    '/api/v1/audit-logs',
    { query: { ...query } },
  );
  const filters = {
    action: query.action,
    outcome: query.outcome,
    shopId: query.shopId,
    actorId: query.actorId,
  };

  return (
    <>
      <PageHeader
        title="Audit logs"
        description="Sign-ins and administrative changes, newest first."
      />
      <div className="card">
        <form className="filters" method="get">
          {query.shopId ? (
            <input type="hidden" name="shopId" value={query.shopId} />
          ) : null}
          {query.actorId ? (
            <input type="hidden" name="actorId" value={query.actorId} />
          ) : null}
          <select
            className="select"
            name="action"
            defaultValue={query.action ?? ''}
            aria-label="Action"
          >
            <option value="">All actions</option>
            {AUDIT_ACTIONS.map((action) => (
              <option key={action} value={action}>
                {action}
              </option>
            ))}
          </select>
          <select
            className="select"
            name="outcome"
            defaultValue={query.outcome ?? ''}
            aria-label="Outcome"
          >
            <option value="">All outcomes</option>
            {AUDIT_OUTCOMES.map((outcome) => (
              <option key={outcome} value={outcome}>
                {outcome === 'success' ? 'Succeeded' : 'Failed'}
              </option>
            ))}
          </select>
          <button type="submit" className="button button--secondary">
            Filter
          </button>
        </form>
        {result.items.length === 0 ? (
          <div className="empty">No activity recorded yet.</div>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Action</th>
                  <th>Who</th>
                  <th>Shop</th>
                  <th>Details</th>
                  <th>IP</th>
                </tr>
              </thead>
              <tbody>
                {result.items.map((entry) => (
                  <tr key={entry.id}>
                    <td className="muted" style={{ whiteSpace: 'nowrap' }}>
                      {formatDateTime(entry.createdAt)}
                    </td>
                    <td>
                      <div className="mono">{entry.action}</div>
                      <span
                        className={`badge ${entry.outcome === 'success' ? 'badge--ok' : 'badge--down'}`}
                      >
                        {entry.outcome === 'success' ? 'Succeeded' : 'Failed'}
                      </span>
                    </td>
                    <td>
                      {entry.actor?.fullName ?? (
                        <span className="muted">—</span>
                      )}
                    </td>
                    <td>
                      {entry.shop?.name ?? (
                        <span className="muted">Platform</span>
                      )}
                    </td>
                    <td
                      className="muted"
                      style={{ fontSize: 13, maxWidth: 360 }}
                    >
                      {describeMetadata(entry.metadata) || '—'}
                    </td>
                    <td className="mono muted">{entry.ip ?? '—'}</td>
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
          hrefFor={(page) => withQuery('/audit-logs', { ...filters, page })}
        />
      </div>
    </>
  );
}
