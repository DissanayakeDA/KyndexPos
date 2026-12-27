import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { COOKIE, readChallengeCookie } from '../../../lib/auth/cookies';
import { NewPasswordForm } from './new-password-form';

export const metadata: Metadata = { title: 'Choose a new password' };

export default async function NewPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const challenge = readChallengeCookie(
    (await cookies()).get(COOKIE.challenge)?.value,
  );
  if (!challenge) redirect('/login?reason=challenge_expired');
  const { next } = await searchParams;

  return (
    <div className="card">
      <div className="stack">
        <div>
          <h1>Choose a new password</h1>
          <p className="muted">
            You signed in with a temporary password
            {challenge.identifier ? ` as ${challenge.identifier}` : ''}. Choose
            your own password to continue.
          </p>
        </div>
        <NewPasswordForm next={next} />
      </div>
    </div>
  );
}
