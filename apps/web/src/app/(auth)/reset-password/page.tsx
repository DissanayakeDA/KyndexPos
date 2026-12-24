import type { Metadata } from 'next';
import Link from 'next/link';
import { ResetPasswordForm } from './reset-password-form';

export const metadata: Metadata = { title: 'Reset password' };

export default function ResetPasswordPage() {
  return (
    <div className="card">
      <div className="stack">
        <div>
          <h1>Reset your password</h1>
          <p className="muted">
            Enter the 6-digit code we emailed you and choose a new password.
          </p>
        </div>
        <ResetPasswordForm />
        <div className="auth-links">
          <Link href="/forgot-password">Send a new code</Link>
          <Link href="/login">Back to sign in</Link>
        </div>
      </div>
    </div>
  );
}
