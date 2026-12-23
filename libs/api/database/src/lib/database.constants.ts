/** Injection token for the Drizzle client. Prefer the `@InjectDatabase()` decorator. */
export const DATABASE = Symbol('KYNDEX_DATABASE');

/** Injection token for the underlying `pg` connection pool. */
export const PG_POOL = Symbol('KYNDEX_PG_POOL');
