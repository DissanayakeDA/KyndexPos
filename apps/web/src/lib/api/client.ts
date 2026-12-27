import { cookies, headers } from 'next/headers';
import {
  type ApiErrorBody,
  type ApiErrorCode,
  isApiErrorBody,
} from '@kyndex-pos/shared-contracts';
import { COOKIE } from '../auth/cookies';
import { serverEnv } from '../server-env';

/** An error response from the Kyndex API. */
export class ApiRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: ApiErrorCode | undefined,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiRequestError';
  }

  /** Field-level messages from a VALIDATION_FAILED response, keyed by field path. */
  get fieldErrors(): Record<string, string> {
    if (!Array.isArray(this.details)) return {};
    const errors: Record<string, string> = {};
    for (const issue of this.details as { path?: string; message?: string }[]) {
      if (issue.path && issue.message && !errors[issue.path])
        errors[issue.path] = issue.message;
    }
    return errors;
  }
}

interface ApiFetchOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  query?: Record<string, string | number | undefined | null>;
  /** Send the signed-in user's access token. Default true. */
  auth?: boolean;
}

/**
 * Calls the API from the Next.js server. Never import this into a Client Component:
 * it reads the httpOnly session cookies.
 */
export async function apiFetch<T>(
  path: string,
  options: ApiFetchOptions = {},
): Promise<T> {
  const url = new URL(path, serverEnv.API_URL);
  for (const [key, value] of Object.entries(options.query ?? {})) {
    if (value !== undefined && value !== null && value !== '')
      url.searchParams.set(key, String(value));
  }

  const incoming = await headers();
  const requestHeaders: Record<string, string> = { accept: 'application/json' };
  if (options.body !== undefined)
    requestHeaders['content-type'] = 'application/json';
  // Pass the browser's IP and user agent on, for rate limiting and audit logs.
  const forwardedFor = incoming.get('x-forwarded-for');
  if (forwardedFor) requestHeaders['x-forwarded-for'] = forwardedFor;
  const userAgent = incoming.get('user-agent');
  if (userAgent) requestHeaders['user-agent'] = userAgent;

  if (options.auth !== false) {
    const accessToken = (await cookies()).get(COOKIE.accessToken)?.value;
    if (accessToken) requestHeaders['authorization'] = `Bearer ${accessToken}`;
  }

  let response: Response;
  try {
    response = await fetch(url, {
      method: options.method ?? 'GET',
      headers: requestHeaders,
      body:
        options.body === undefined ? undefined : JSON.stringify(options.body),
      cache: 'no-store',
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new ApiRequestError(
      503,
      undefined,
      'The server is not reachable. Check your connection and try again.',
    );
  }

  if (response.status === 204) return undefined as T;

  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const body: ApiErrorBody | null = isApiErrorBody(payload) ? payload : null;
    throw new ApiRequestError(
      response.status,
      body?.code,
      body?.message ?? `Request failed (HTTP ${response.status})`,
      body?.details,
    );
  }
  return payload as T;
}
