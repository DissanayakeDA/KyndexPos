import { ApiError } from './api-error';

interface PgError {
  code?: string;
  constraint?: string;
}

function pgErrorOf(error: unknown): PgError | null {
  // Drizzle wraps driver errors in DrizzleQueryError, with the pg error as `cause`.
  let current: unknown = error;
  for (let depth = 0; current && depth < 3; depth++) {
    if (
      typeof (current as PgError).code === 'string' &&
      (current as PgError).code?.length === 5
    ) {
      return current as PgError;
    }
    current = (current as { cause?: unknown }).cause;
  }
  return null;
}

const UNIQUE_CONSTRAINT_ERRORS: Record<string, () => ApiError> = {
  users_email_key: () =>
    ApiError.conflict(
      'USER_EMAIL_TAKEN',
      'An account with this email already exists',
    ),
  users_username_key: () =>
    ApiError.conflict('USER_USERNAME_TAKEN', 'This username is already taken'),
  shops_slug_key: () =>
    ApiError.conflict('SHOP_SLUG_TAKEN', 'This shop code is already taken'),
};

/** Maps known Postgres constraint violations to API errors. Anything else is returned unchanged. */
export function mapDatabaseError(error: unknown): unknown {
  const pg = pgErrorOf(error);
  if (
    pg?.code === '23505' &&
    pg.constraint &&
    UNIQUE_CONSTRAINT_ERRORS[pg.constraint]
  ) {
    return UNIQUE_CONSTRAINT_ERRORS[pg.constraint]();
  }
  return error;
}
