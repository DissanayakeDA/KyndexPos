import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  ASSIGNABLE_PERMISSIONS,
  PERMISSION_DETAILS,
  type UserSummary,
} from '@kyndex-pos/shared-contracts';
import {
  AccessDenied,
  Alert,
  formatDateTime,
  PageHeader,
  RoleBadge,
  StatusBadge,
} from '../../../../components/ui';
import { apiFetch, ApiRequestError } from '../../../../lib/api/client';
import { can, getCurrentUser } from '../../../../lib/auth/session';
import {
  RenameUserForm,
  ResetUserPasswordForm,
  UserPermissionsForm,
  UserStatusForm,
} from './user-forms';

export const metadata: Metadata = { title: 'Staff member' };

export default async function UserPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ created?: string }>;
}) {
  const viewer = await getCurrentUser();
  if (!can(viewer, 'users:read')) return <AccessDenied />;

  const { id } = await params;
  const { created } = await searchParams;
  let user: UserSummary;
  try {
    user = await apiFetch<UserSummary>(
      `/api/v1/users/${encodeURIComponent(id)}`,
    );
  } catch (error) {
    if (
      error instanceof ApiRequestError &&
      (error.status === 404 || error.status === 400)
    )
      notFound();
    throw error;
  }

  const isSelf = user.id === viewer.id;
  // Mirrors the API rules (users.policy.ts). The API enforces them regardless.
  const canManage =
    can(viewer, 'users:manage') &&
    !isSelf &&
    (viewer.role === 'super_admin' || user.role !== 'super_admin');
  const hasAssignable = ASSIGNABLE_PERMISSIONS[user.role].length > 0;

  return (
    <>
      <PageHeader
        title={user.fullName}
        description={
          <span className="row" style={{ gap: 8 }}>
            <RoleBadge role={user.role} />
            <StatusBadge status={user.status} />
          </span>
        }
        actions={
          <Link href="/users" className="button button--secondary">
            All staff
          </Link>
        }
      />
      <div className="stack">
        {created ? (
          <Alert tone="success">
            {user.email
              ? `User created. We emailed ${user.email} an invitation with a temporary password.`
              : 'User created. Give them their username and temporary password; they choose a new password at first sign-in.'}
          </Alert>
        ) : null}
        {isSelf ? (
          <Alert tone="info">
            This is your account. Change your password on the{' '}
            <Link href="/account">Account</Link> page.
          </Alert>
        ) : null}

        <div className="card">
          <div className="card__header">
            <h2>Details</h2>
          </div>
          <div className="card__body">
            <dl className="details">
              <dt>Email</dt>
              <dd>{user.email ?? '—'}</dd>
              <dt>Username</dt>
              <dd>
                {user.username ? (
                  <span className="mono">{user.username}</span>
                ) : (
                  '—'
                )}
              </dd>
              <dt>Shop</dt>
              <dd>{user.shop?.name ?? 'Platform (all shops)'}</dd>
              <dt>Last sign-in</dt>
              <dd>{formatDateTime(user.lastLoginAt)}</dd>
              <dt>Created</dt>
              <dd>{formatDateTime(user.createdAt)}</dd>
            </dl>
          </div>
        </div>

        {hasAssignable ? (
          <div className="card">
            <div className="card__header">
              <h2>Permissions</h2>
            </div>
            <div className="card__body">
              {canManage ? (
                <UserPermissionsForm
                  userId={user.id}
                  role={user.role}
                  granted={user.grantedPermissions}
                />
              ) : (
                <ul style={{ margin: 0, paddingLeft: 18 }}>
                  {user.permissions.map((permission) => (
                    <li key={permission}>
                      {PERMISSION_DETAILS[permission].label}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        ) : null}

        {canManage ? (
          <>
            <div className="card">
              <div className="card__header">
                <h2>Name</h2>
              </div>
              <div className="card__body">
                <RenameUserForm userId={user.id} fullName={user.fullName} />
              </div>
            </div>
            <div className="card">
              <div className="card__header">
                <h2>Password</h2>
              </div>
              <div className="card__body">
                <ResetUserPasswordForm
                  userId={user.id}
                  hasEmail={user.email !== null}
                />
              </div>
            </div>
            <div className="card">
              <div className="card__header">
                <h2>Account access</h2>
              </div>
              <div className="card__body">
                <UserStatusForm
                  userId={user.id}
                  disabled={user.status === 'disabled'}
                />
              </div>
            </div>
          </>
        ) : null}
      </div>
    </>
  );
}
