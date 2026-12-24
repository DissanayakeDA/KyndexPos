import type { Metadata } from 'next';
import { PageHeader, RoleBadge } from '../../../components/ui';
import { getCurrentUser } from '../../../lib/auth/session';
import { ChangePasswordForm } from './change-password-form';

export const metadata: Metadata = { title: 'Account' };

export default async function AccountPage() {
  const user = await getCurrentUser();
  return (
    <>
      <PageHeader title="Account" description="Your profile and password." />
      <div className="stack" style={{ maxWidth: 640 }}>
        <div className="card">
          <div className="card__header">
            <h2>Profile</h2>
          </div>
          <div className="card__body">
            <dl className="details">
              <dt>Name</dt>
              <dd>{user.fullName}</dd>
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
              <dt>Role</dt>
              <dd>
                <RoleBadge role={user.role} />
              </dd>
              <dt>Shop</dt>
              <dd>{user.shop?.name ?? 'Platform (all shops)'}</dd>
            </dl>
            <p className="muted" style={{ marginTop: 16, fontSize: 13 }}>
              To change your name or email, ask an administrator.
            </p>
          </div>
        </div>
        <div className="card">
          <div className="card__header">
            <h2>Change password</h2>
          </div>
          <div className="card__body">
            <ChangePasswordForm />
          </div>
        </div>
      </div>
    </>
  );
}
