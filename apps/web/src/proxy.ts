import { type NextRequest, NextResponse } from 'next/server';
import {
  isApiErrorBody,
  type RefreshedTokens,
} from '@kyndex-pos/shared-contracts';
import {
  clearSessionCookies,
  COOKIE,
  type CookieWriter,
  safeRedirectPath,
  secondsUntilExpiry,
  writeSessionCookies,
} from './lib/auth/cookies';
import { serverEnv } from './lib/server-env';

/** Pages reachable without a session. */
const PUBLIC_PATHS = [
  '/login',
  '/new-password',
  '/forgot-password',
  '/reset-password',
  '/logout',
  '/status',
];
/** Signed-in users are sent from these to the app. */
const GUEST_ONLY_PATHS = ['/login', '/new-password'];
/** Refresh this long before the access token expires, so it cannot expire mid-request. */
const REFRESH_LEEWAY_SECONDS = 60;

function matches(pathname: string, paths: string[]): boolean {
  return paths.some(
    (path) => pathname === path || pathname.startsWith(`${path}/`),
  );
}

async function refreshSession(
  username: string,
  refreshToken: string,
): Promise<RefreshedTokens | 'invalid' | 'unavailable'> {
  try {
    const response = await fetch(
      new URL('/api/v1/auth/refresh', serverEnv.API_URL),
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json',
        },
        body: JSON.stringify({ username, refreshToken }),
        cache: 'no-store',
        signal: AbortSignal.timeout(10_000),
      },
    );
    if (response.ok) return (await response.json()) as RefreshedTokens;
    const body: unknown = await response.json().catch(() => null);
    // 4xx: the session is over (expired, revoked, account disabled). 5xx: keep it and retry later.
    return response.status < 500 ||
      (isApiErrorBody(body) && body.statusCode < 500)
      ? 'invalid'
      : 'unavailable';
  } catch {
    return 'unavailable';
  }
}

/**
 * Runs before every page:
 * 1. Refreshes the access token when it is about to expire, so pages always render
 *    with a valid token. Refreshed cookies are applied to both the incoming request
 *    (seen by Server Components) and the response (stored by the browser).
 * 2. Sends signed-out users to /login, and signed-in users away from /login.
 *    Only page loads (GET) are redirected. Server Actions are POSTs fetched by the
 *    page itself: the browser follows a redirect to another page, which cannot
 *    answer the action, and Next.js fails with "An unexpected response was received
 *    from the server". Actions check the session through the API instead.
 *
 * Authorization (roles and permissions) is enforced by the API and by each page,
 * not here.
 */
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const isPageLoad = request.method === 'GET' || request.method === 'HEAD';

  // Signing in (or setting a first password) starts a new session. Leave any old
  // session's cookies to that action: refreshing them here could keep the previous
  // user signed in on a shared till.
  if (!isPageLoad && matches(pathname, GUEST_ONLY_PATHS)) {
    return NextResponse.next();
  }

  const accessToken = request.cookies.get(COOKIE.accessToken)?.value;
  const refreshToken = request.cookies.get(COOKIE.refreshToken)?.value;
  const username = request.cookies.get(COOKIE.username)?.value;

  let signedIn = secondsUntilExpiry(accessToken) > REFRESH_LEEWAY_SECONDS;
  let refreshed: RefreshedTokens | null = null;
  let clearSession = false;

  if (!signedIn && refreshToken && username) {
    const result = await refreshSession(username, refreshToken);
    if (result === 'invalid') {
      clearSession = true;
    } else if (result === 'unavailable') {
      // The API is down. Let the request through with the current token if it is still valid.
      signedIn = secondsUntilExpiry(accessToken) > 0;
    } else {
      refreshed = result;
      signedIn = true;
    }
  } else if (!signedIn && (accessToken || refreshToken)) {
    clearSession = true;
  }

  let response: NextResponse;
  if (isPageLoad && !signedIn && !matches(pathname, PUBLIC_PATHS)) {
    const loginUrl = new URL('/login', request.url);
    if (pathname !== '/')
      loginUrl.searchParams.set(
        'next',
        safeRedirectPath(`${pathname}${search}`),
      );
    response = NextResponse.redirect(loginUrl);
  } else if (isPageLoad && signedIn && matches(pathname, GUEST_ONLY_PATHS)) {
    response = NextResponse.redirect(
      new URL(
        safeRedirectPath(request.nextUrl.searchParams.get('next')),
        request.url,
      ),
    );
  } else {
    // Request cookies take no attributes (maxAge, httpOnly): only names and values.
    const requestCookies: CookieWriter = {
      set: (name, value) => request.cookies.set(name, value),
      delete: (name) => request.cookies.delete(name),
    };
    if (refreshed) writeSessionCookies(requestCookies, refreshed);
    if (clearSession) clearSessionCookies(requestCookies);
    response = NextResponse.next({ request: { headers: request.headers } });
  }

  if (refreshed) writeSessionCookies(response.cookies, refreshed);
  if (clearSession) clearSessionCookies(response.cookies);
  return response;
}

export const config = {
  matcher: [
    // Everything except Next.js internals and static files.
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|svg|webp|ico|txt|xml)$).*)',
  ],
};
