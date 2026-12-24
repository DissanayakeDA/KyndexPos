'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { apiFetch } from '../../lib/api/client';
import { clearSessionCookies, COOKIE } from '../../lib/auth/cookies';

/** Signs out: revokes the refresh token at Cognito, then clears the session cookies. */
export async function logoutAction(): Promise<void> {
  const store = await cookies();
  const refreshToken = store.get(COOKIE.refreshToken)?.value;
  if (refreshToken) {
    try {
      await apiFetch('/api/v1/auth/logout', {
        method: 'POST',
        body: { refreshToken },
      });
    } catch {
      // Best effort: the cookies are cleared either way and the access token expires within minutes.
    }
  }
  clearSessionCookies(store);
  redirect('/login?reason=signed_out');
}
