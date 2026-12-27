import type { Metadata } from 'next';
import Link from 'next/link';
import { ForgotPasswordFlow } from './forgot-password-flow';

export const metadata: Metadata = { title: 'Forgot password' };

export default function ForgotPasswordPage() {
  return (
    <div className="card">
      <div className="stack">
        <div>
          <h1>Forgot your password?</h1>
          <p className="muted">
            We will email a reset code to the address on your account. If you
            have no email address, ask your administrator to reset your
            password.
          </p>
        </div>
        <ForgotPasswordFlow />
        <div className="auth-links">
          <Link href="/login">Back to sign in</Link>
        </div>
      </div>
    </div>
  );
}
