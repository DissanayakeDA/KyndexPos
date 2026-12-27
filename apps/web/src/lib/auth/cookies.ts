import type { AuthTokens, RefreshedTokens } from '@kyndex-pos/shared-contracts';
import { serverEnv } from '../server-env';

/**
 * Session cookies. All httpOnly: browser JavaScript can never read the tokens.
 * The Next.js server reads them and calls the API with `Authorization: Bearer`.
 */
export const COOKIE = {
  accessToken: 'kx_at',
  refreshToken: 'kx_rt',
  /** Internal Cognito username: needed to refresh tokens. Not secret. */
  username: 'kx_un',
  /** Short-lived state of the "choose a new password" step after a first sign-in. */
  challenge: 'kx_ch',
} as const;

export interface CookieOptions {
  httpOnly?: boolean;
  secure?: boolean;
  sameSite?: 'lax' | 'strict' | 'none';
  path?: string;
  maxAge?: number;
}

/** Matches the Cognito refresh token validity (infra/lib/auth-stack.ts). */
const REFRESH_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;
/** Cognito challenge sessions are valid for 3 minutes. */
const CHALLENGE_MAX_AGE_SECONDS = 3 * 60;

function baseOptions(maxAge: number): CookieOptions {
  return {
    httpOnly: true,
    secure: serverEnv.SECURE_COOKIES,
    sameSite: 'lax',
    path: '/',
    maxAge,
  };
}

/** The subset of Next's cookie store API used here (works for `cookies()` and `NextResponse.cookies`). */
export interface CookieWriter {
  set(name: string, value: string, options?: CookieOptions): unknown;
  delete(name: string): unknown;
}

export function writeSessionCookies(
  store: CookieWriter,
  tokens: AuthTokens | RefreshedTokens,
): void {
  store.set(
    COOKIE.accessToken,
    tokens.accessToken,
    baseOptions(tokens.expiresIn),
  );
  store.set(
    COOKIE.username,
    tokens.username,
    baseOptions(REFRESH_MAX_AGE_SECONDS),
  );
  if (tokens.refreshToken) {
    store.set(
      COOKIE.refreshToken,
      tokens.refreshToken,
      baseOptions(REFRESH_MAX_AGE_SECONDS),
    );
  }
}

export function clearSessionCookies(store: CookieWriter): void {
  store.delete(COOKIE.accessToken);
  store.delete(COOKIE.refreshToken);
  store.delete(COOKIE.username);
  store.delete(COOKIE.challenge);
}

export interface ChallengeState {
  username: string;
  session: string;
  identifier: string;
}

export function writeChallengeCookie(
  store: CookieWriter,
  state: ChallengeState,
): void {
  store.set(
    COOKIE.challenge,
    JSON.stringify(state),
    baseOptions(CHALLENGE_MAX_AGE_SECONDS),
  );
}

export function readChallengeCookie(
  value: string | undefined,
): ChallengeState | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value) as Partial<ChallengeState>;
    return typeof parsed.username === 'string' &&
      typeof parsed.session === 'string'
      ? {
          username: parsed.username,
          session: parsed.session,
          identifier: parsed.identifier ?? '',
        }
      : null;
  } catch {
    return null;
  }
}

/**
 * Seconds until a JWT expires, read without verifying the signature. Only used
 * to decide when to refresh. The API always verifies tokens itself.
 */
export function secondsUntilExpiry(jwt: string | undefined): number {
  if (!jwt) return 0;
  try {
    const payload = JSON.parse(
      Buffer.from(jwt.split('.')[1] ?? '', 'base64url').toString('utf8'),
    ) as {
      exp?: number;
    };
    return typeof payload.exp === 'number'
      ? payload.exp - Math.floor(Date.now() / 1000)
      : 0;
  } catch {
    return 0;
  }
}

/** Only allows same-site relative paths, to prevent open redirects via `?next=`. */
export function safeRedirectPath(
  value: unknown,
  fallback = '/dashboard',
): string {
  if (
    typeof value !== 'string' ||
    !value.startsWith('/') ||
    value.startsWith('//') ||
    value.startsWith('/\\')
  ) {
    return fallback;
  }
  return value;
}
