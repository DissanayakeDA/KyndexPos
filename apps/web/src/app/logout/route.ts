import { type NextRequest, NextResponse } from 'next/server';
import { clearSessionCookies } from '../../lib/auth/cookies';

const KNOWN_REASONS = new Set([
  'AUTH_ACCOUNT_DISABLED',
  'AUTH_SHOP_SUSPENDED',
  'AUTH_NOT_PROVISIONED',
]);

/**
 * Clears a session the API no longer accepts (expired, revoked, account disabled)
 * and returns to the sign-in page. Pages redirect here because Server Components
 * cannot change cookies. Signing out on purpose uses the POST Server Action in the
 * app layout instead, which also revokes the refresh token.
 */
export function GET(request: NextRequest) {
  const reason = request.nextUrl.searchParams.get('reason');
  const loginUrl = new URL('/login', request.url);
  loginUrl.searchParams.set(
    'reason',
    reason && KNOWN_REASONS.has(reason) ? reason : 'session_expired',
  );
  const response = NextResponse.redirect(loginUrl);
  clearSessionCookies(response.cookies);
  return response;
}
