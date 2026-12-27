import type { Metadata } from 'next';
import {
  APPROVAL_PIN_LOCK_MINUTES,
  APPROVAL_PIN_MAX_TRIES,
  type ApprovalPinStatus,
} from '@kyndex-pos/shared-contracts';
import {
  Alert,
  formatDateTime,
  PageHeader,
  RoleBadge,
} from '../../../components/ui';
import { apiFetch } from '../../../lib/api/client';
import { getCurrentUser } from '../../../lib/auth/session';
import { ApprovalPinForm } from './approval-pin-form';
import { ChangePasswordForm } from './change-password-form';

export const metadata: Metadata = { title: 'Account' };

export default async function AccountPage() {
  const user = await getCurrentUser();
  // Shop admins approve voids and refunds at the till with a PIN.
  const pin =
    user.role === 'admin' && user.shop
      ? await apiFetch<ApprovalPinStatus>('/api/v1/approvals/pin')
      : null;
  return (
    <>
      <PageHeader
        title="Account"
        description={
          pin?.canApprove
            ? 'Your profile, approval PIN and password.'
            : 'Your profile and password.'
        }
      />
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
        {pin?.canApprove ? (
          <div className="card">
            <div className="card__header">
              <h2>Approval PIN</h2>
              <span
                className={`badge ${pin.lockedUntil ? 'badge--down' : pin.set ? 'badge--ok' : 'badge--warn'}`}
              >
                {pin.lockedUntil ? 'Locked' : pin.set ? 'Set' : 'Not set'}
              </span>
            </div>
            <div className="card__body stack">
              <p className="muted" style={{ margin: 0, fontSize: 14 }}>
                Cashiers need an admin to approve voids and refunds. You approve
                by typing this PIN on their screen. It does not sign you in.
                After {APPROVAL_PIN_MAX_TRIES} wrong tries in a row it locks for{' '}
                {APPROVAL_PIN_LOCK_MINUTES} minutes.
              </p>
              {pin.set && pin.setAt ? (
                <p className="muted" style={{ margin: 0, fontSize: 13 }}>
                  Set {formatDateTime(pin.setAt)}.
                </p>
              ) : null}
              {pin.lockedUntil ? (
                <Alert tone="error">
                  Locked after too many wrong tries, until{' '}
                  {formatDateTime(pin.lockedUntil)}. If it was not you, change
                  your PIN.
                </Alert>
              ) : pin.failures > 0 ? (
                <Alert tone="warn">
                  {pin.failures} wrong {pin.failures === 1 ? 'try' : 'tries'}{' '}
                  since your PIN was last used. If it was not you, change it.
                </Alert>
              ) : null}
              <ApprovalPinForm isSet={pin.set} />
            </div>
          </div>
        ) : null}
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
