import {
  IconArrowRight,
  IconBuildingStore,
  IconChartLine,
  IconChecklist,
  IconKey,
  IconLayoutGrid,
  IconListDetails,
  IconMail,
  IconReceipt,
  IconReceiptOff,
  IconShieldCheck,
  IconUsers,
} from '@tabler/icons-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import {
  type AuditLogEntry,
  PERMISSION_DETAILS,
  type Paginated,
  type PermissionGroup,
  ROLE_LABELS,
  type SalesSummary,
  type ShopSummary,
  toCents,
  type UserSummary,
} from '@kyndex-pos/shared-contracts';
import { CardTitle, MetricCard, StatTile } from '../../../components/dashboard';
import {
  PageHeader,
  formatDateTime,
  formatMoney,
} from '../../../components/ui';
import { apiFetch } from '../../../lib/api/client';
import { can, getCurrentUser } from '../../../lib/auth/session';
import { navigationFor } from '../../../lib/navigation';

export const metadata: Metadata = { title: 'Dashboard' };

/**
 * A count for a dashboard card. A failed request shows a dash instead of
 * breaking the whole dashboard; the error is logged on the server.
 */
async function load<T>(label: string, request: Promise<T>): Promise<T | null> {
  try {
    return await request;
  } catch (error) {
    console.error(`Dashboard: could not load ${label}`, error);
    return null;
  }
}

function count(value: number | undefined): string {
  return value === undefined ? '—' : value.toLocaleString('en-GB');
}

export default async function DashboardPage() {
  const user = await getCurrentUser();
  const firstName = user.fullName.split(' ')[0] ?? user.fullName;

  const canUsers = can(user, 'users:read');
  const canShops = can(user, 'shops:read');
  const canAudit = can(user, 'audit-logs:read');
  const canSales = can(user, 'sales:read-own') && user.shop !== null;
  const one = { page: 1, pageSize: 1 };

  // Only the total of each list is needed, so every request asks for one row.
  const [users, activeUsers, shops, activeShops, audit, today] =
    await Promise.all([
      canUsers
        ? load(
            'users',
            apiFetch<Paginated<UserSummary>>('/api/v1/users', { query: one }),
          )
        : null,
      canUsers
        ? load(
            'active users',
            apiFetch<Paginated<UserSummary>>('/api/v1/users', {
              query: { ...one, status: 'active' },
            }),
          )
        : null,
      canShops
        ? load(
            'shops',
            apiFetch<Paginated<ShopSummary>>('/api/v1/shops', { query: one }),
          )
        : null,
      canShops
        ? load(
            'active shops',
            apiFetch<Paginated<ShopSummary>>('/api/v1/shops', {
              query: { ...one, status: 'active' },
            }),
          )
        : null,
      canAudit
        ? load(
            'audit logs',
            apiFetch<Paginated<AuditLogEntry>>('/api/v1/audit-logs', {
              query: one,
            }),
          )
        : null,
      canSales
        ? load('sales today', apiFetch<SalesSummary>('/api/v1/sales/summary'))
        : null,
    ]);

  const groups = new Map<PermissionGroup, string[]>();
  for (const permission of user.permissions) {
    const detail = PERMISSION_DETAILS[permission];
    groups.set(detail.group, [
      ...(groups.get(detail.group) ?? []),
      detail.label,
    ]);
  }
  const shortcuts = navigationFor(user)
    .flatMap((section) => section.items)
    .filter((item) => item.href !== '/dashboard');
  const latestAudit = audit?.items[0];

  return (
    <>
      <PageHeader
        title={`Welcome, ${firstName}`}
        description={
          user.shop ? user.shop.name : 'Platform administration: all shops'
        }
      />
      <div className="stack dashboard">
        <div className="tile-grid">
          <StatTile
            tone="accent"
            icon={IconShieldCheck}
            label="Your role"
            value={ROLE_LABELS[user.role]}
          />
          <StatTile
            tone="brand"
            icon={IconBuildingStore}
            label="Shop"
            value={user.shop?.name ?? 'All shops'}
          />
          <StatTile
            tone="teal"
            icon={IconKey}
            label="Permissions"
            value={user.permissions.length.toLocaleString('en-GB')}
          />
          <StatTile
            tone="info"
            icon={IconMail}
            label="Signed in as"
            value={user.email ?? user.username}
          />
        </div>

        {today ? (
          <div className="tile-grid">
            <MetricCard
              tone="teal"
              icon={IconReceipt}
              label={
                can(user, 'sales:read-all') ? 'Sales today' : 'Your sales today'
              }
              value={formatMoney(today.salesTotal)}
              href="/sales"
              footer={`${today.billCount} ${today.billCount === 1 ? 'bill' : 'bills'}${
                toCents(today.refundTotal) > 0
                  ? ` · ${formatMoney(today.refundTotal)} refunded`
                  : ''
              }${today.voidCount > 0 ? ` · ${today.voidCount} voided` : ''}`}
            />
            {today.profit !== null ? (
              <MetricCard
                tone="accent"
                icon={IconChartLine}
                label="Profit today"
                value={formatMoney(today.profit)}
                href="/sales"
                footer="after refunds, discounts and amounts waived"
              />
            ) : null}
            <MetricCard
              tone="purple"
              icon={IconReceiptOff}
              label="Discounts and waived"
              value={formatMoney(
                (
                  Number(today.discountTotal) + Number(today.roundOffTotal)
                ).toFixed(2),
              )}
              href="/sales"
              footer={`${formatMoney(today.roundOffTotal)} waived by round off`}
            />
            <MetricCard
              tone="cyan"
              icon={IconBuildingStore}
              label="On credit today"
              value={formatMoney(today.creditTotal)}
              href="/customers?owing=true"
              footer="left owing by customers"
            />
          </div>
        ) : null}

        {canUsers || canShops || canAudit ? (
          <div className="tile-grid">
            {canUsers ? (
              <MetricCard
                tone="cyan"
                icon={IconUsers}
                label="Staff"
                value={count(users?.total)}
                href="/users"
                footer={
                  <>
                    <strong className="text-ok">
                      {count(activeUsers?.total)}
                    </strong>{' '}
                    active
                  </>
                }
              />
            ) : null}
            {canShops ? (
              <MetricCard
                tone="teal"
                icon={IconBuildingStore}
                label="Shops"
                value={count(shops?.total)}
                href="/shops"
                footer={
                  <>
                    <strong className="text-ok">
                      {count(activeShops?.total)}
                    </strong>{' '}
                    active
                  </>
                }
              />
            ) : null}
            {canAudit ? (
              <MetricCard
                tone="purple"
                icon={IconListDetails}
                label="Audit events"
                value={count(audit?.total)}
                href="/audit-logs"
                footer={
                  latestAudit
                    ? `Latest ${formatDateTime(latestAudit.createdAt)}`
                    : 'No events yet'
                }
              />
            ) : null}
          </div>
        ) : null}

        {shortcuts.length > 0 ? (
          <div className="card">
            <div className="card__header">
              <CardTitle icon={IconLayoutGrid}>Go to</CardTitle>
            </div>
            <div className="card__body shortcut-grid">
              {shortcuts.map((item) => (
                <Link key={item.href} href={item.href} className="shortcut">
                  {item.label}
                  <IconArrowRight size={16} stroke={1.75} aria-hidden="true" />
                </Link>
              ))}
            </div>
          </div>
        ) : null}

        <div className="card">
          <div className="card__header">
            <CardTitle icon={IconChecklist}>What you can do</CardTitle>
            <span className="muted" style={{ fontSize: 13 }}>
              {ROLE_LABELS[user.role]} permissions
            </span>
          </div>
          <div className="card__body grid-cards">
            {[...groups.entries()].map(([group, labels]) => (
              <div key={group}>
                <div className="field__label" style={{ marginBottom: 6 }}>
                  {group}
                </div>
                <ul style={{ margin: 0, paddingLeft: 18 }} className="muted">
                  {labels.map((label) => (
                    <li key={label}>{label}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
