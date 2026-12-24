import { SetMetadata, type ExecutionContext } from '@nestjs/common';
import type { ThrottlerModuleOptions } from '@nestjs/throttler';

const CREDENTIAL_ATTEMPT_KEY = 'kyndex:credential-attempt';

/**
 * Marks an endpoint that checks a secret for an account (login, password reset).
 * These endpoints also get a per-account limit, so one account cannot be
 * brute-forced from many IP addresses.
 */
export const CredentialAttempt = () =>
  SetMetadata(CREDENTIAL_ATTEMPT_KEY, true);

function isCredentialAttempt(context: ExecutionContext): boolean {
  return (
    Reflect.getMetadata(CREDENTIAL_ATTEMPT_KEY, context.getHandler()) === true
  );
}

function identifierFrom(req: Record<string, unknown>): string {
  const body = req['body'] as
    { identifier?: unknown; username?: unknown } | undefined;
  const value = body?.identifier ?? body?.username;
  return typeof value === 'string'
    ? value.trim().toLowerCase().slice(0, 254)
    : '';
}

/**
 * - `default`: per client IP, every route.
 * - `credentials`: per account, credential endpoints only.
 *
 * Counters are in memory, per API instance. With several instances behind a
 * load balancer, switch to a shared store (Redis) so the limits hold globally.
 */
export const throttlerOptions: ThrottlerModuleOptions = {
  throttlers: [
    { name: 'default', ttl: 60_000, limit: 300 },
    {
      name: 'credentials',
      ttl: 15 * 60_000,
      limit: 10,
      skipIf: (context) => !isCredentialAttempt(context),
      getTracker: (req) => `account:${identifierFrom(req)}`,
    },
  ],
};

/** Tighter per-IP limit for unauthenticated auth endpoints. */
export const AUTH_IP_LIMIT = { default: { limit: 20, ttl: 60_000 } };
