import type { Metadata } from 'next';
import { Alert } from '../../../components/ui';
import { ForgetTillDrafts } from './forget-till-drafts';
import { LoginForm } from './login-form';

export const metadata: Metadata = { title: 'Sign in' };

/** Messages for `/login?reason=…`, set by sign-out, password reset and session checks. */
const REASONS: Record<
  string,
  { tone: 'info' | 'success' | 'error'; text: string }
> = {
  signed_out: { tone: 'success', text: 'You have signed out.' },
  password_reset: {
    tone: 'success',
    text: 'Your password has been changed. Sign in with the new password.',
  },
  session_expired: {
    tone: 'info',
    text: 'Your session has ended. Please sign in again.',
  },
  challenge_expired: {
    tone: 'info',
    text: 'That took too long. Please sign in again to set your new password.',
  },
  AUTH_ACCOUNT_DISABLED: {
    tone: 'error',
    text: 'Your account has been disabled. Contact your administrator.',
  },
  AUTH_SHOP_SUSPENDED: {
    tone: 'error',
    text: 'Your shop’s account is suspended. Contact support.',
  },
  AUTH_NOT_PROVISIONED: {
    tone: 'error',
    text: 'Your account is not set up yet. Contact your administrator.',
  },
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; reason?: string }>;
}) {
  const { next, reason } = await searchParams;
  const message = reason ? REASONS[reason] : undefined;
  return (
    <div className="card">
      <div className="stack">
        <div>
          <h1>Sign in</h1>
          <p className="muted">
            Use the email or username your administrator gave you.
          </p>
        </div>
        {message ? <Alert tone={message.tone}>{message.text}</Alert> : null}
        {reason === 'signed_out' ? <ForgetTillDrafts /> : null}
        <LoginForm next={next} />
      </div>
    </div>
  );
}
