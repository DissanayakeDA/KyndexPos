import Link from 'next/link';
import type { ReactNode } from 'react';
import {
  ROLE_LABELS,
  type Role,
  type ShopStatus,
  type UserStatus,
} from '@kyndex-pos/shared-contracts';

export function Brand({ tagline = true }: { tagline?: boolean }) {
  return (
    <Link href="/dashboard" className="brand">
      <span className="brand__mark" aria-hidden="true">
        K
      </span>
      <span>
        <span className="brand__name">Kyndex POS</span>
        {tagline ? (
          <span className="brand__tagline" style={{ display: 'block' }}>
            Retail &amp; wholesale
          </span>
        ) : null}
      </span>
    </Link>
  );
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="page-header">
      <div>
        <h1>{title}</h1>
        {description ? <p>{description}</p> : null}
      </div>
      {actions ? <div className="row">{actions}</div> : null}
    </header>
  );
}

export function Alert({
  tone,
  children,
}: {
  tone: 'error' | 'success' | 'warn' | 'info';
  children: ReactNode;
}) {
  return (
    <div
      className={`alert alert--${tone}`}
      role={tone === 'error' ? 'alert' : 'status'}
    >
      {children}
    </div>
  );
}

const STATUS_TONE: Record<UserStatus | ShopStatus, string> = {
  active: 'ok',
  invited: 'warn',
  disabled: 'down',
  suspended: 'down',
};

const STATUS_LABEL: Record<UserStatus | ShopStatus, string> = {
  active: 'Active',
  invited: 'Invited',
  disabled: 'Disabled',
  suspended: 'Suspended',
};

export function StatusBadge({ status }: { status: UserStatus | ShopStatus }) {
  return (
    <span className={`badge badge--${STATUS_TONE[status]}`}>
      {STATUS_LABEL[status]}
    </span>
  );
}

export function RoleBadge({ role }: { role: Role }) {
  return (
    <span className={`badge ${role === 'cashier' ? '' : 'badge--accent'}`}>
      {ROLE_LABELS[role]}
    </span>
  );
}

export function AccessDenied({ message }: { message?: string }) {
  return (
    <div className="card">
      <div className="empty">
        <h2 style={{ fontSize: 17, color: 'var(--text)', marginBottom: 6 }}>
          You don’t have access to this page
        </h2>
        <p>
          {message ?? 'Ask your administrator if you need this permission.'}
        </p>
        <p style={{ marginTop: 16 }}>
          <Link href="/dashboard">Back to dashboard</Link>
        </p>
      </div>
    </div>
  );
}

export function Pagination({
  page,
  pageSize,
  total,
  hrefFor,
}: {
  page: number;
  pageSize: number;
  total: number;
  hrefFor: (page: number) => string;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  return (
    <nav className="pagination" aria-label="Pagination">
      <span>
        {from}–{to} of {total}
      </span>
      <span className="row">
        {page > 1 ? (
          <Link href={hrefFor(page - 1)}>Previous</Link>
        ) : (
          <span>Previous</span>
        )}
        <span>
          Page {page} of {pages}
        </span>
        {page < pages ? (
          <Link href={hrefFor(page + 1)}>Next</Link>
        ) : (
          <span>Next</span>
        )}
      </span>
    </nav>
  );
}

export function formatDateTime(value: string | null): string {
  if (!value) return '—';
  return new Intl.DateTimeFormat('en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}

const MONEY_FORMAT = new Intl.NumberFormat('en-LK', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Formats an amount from the API (a decimal string) in rupees: "Rs 1,250.00". */
export function formatMoney(value: string | null): string {
  if (value === null) return '—';
  return `Rs ${MONEY_FORMAT.format(Number(value))}`;
}

const QUANTITY_FORMAT = new Intl.NumberFormat('en-LK', {
  maximumFractionDigits: 3,
});

/** Formats a stock quantity without trailing zeros: "12", "2.5". */
export function formatQuantity(value: string): string {
  return QUANTITY_FORMAT.format(Number(value));
}

/** Builds a URL with the given query parameters, dropping empty ones. */
export function withQuery(
  path: string,
  params: Record<string, string | number | undefined>,
): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') search.set(key, String(value));
  }
  const query = search.toString();
  return query ? `${path}?${query}` : path;
}
