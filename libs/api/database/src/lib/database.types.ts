import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type * as schema from '../schema';

export interface DatabaseModuleOptions {
  /**
   * PostgreSQL connection string used at runtime.
   * For Neon, use the **pooled** endpoint (host contains `-pooler`).
   */
  connectionString: string;
  /** Maximum number of clients kept in the pool. @default 10 */
  maxConnections?: number;
  /** How long an idle client may stay in the pool before it is closed. @default 30_000 */
  idleTimeoutMs?: number;
  /** How long to wait for a new connection before failing. @default 10_000 */
  connectionTimeoutMs?: number;
  /** Server-side statement timeout applied to every session. @default 30_000 */
  statementTimeoutMs?: number;
  /** Shown in `pg_stat_activity`, handy when debugging on Neon. @default 'kyndex-pos' */
  applicationName?: string;
  /** Log every SQL statement at debug level. Development only. @default false */
  logQueries?: boolean;
  /** Run a test query during startup and refuse to boot if it fails. @default true */
  verifyOnStartup?: boolean;
}

export type DatabaseSchema = typeof schema;

/** The Drizzle client, typed with the application's schema. */
export type Database = NodePgDatabase<DatabaseSchema>;

/** A transaction handle, as passed to `db.transaction(async (tx) => ...)`. */
export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

/** Accepts either the root client or a transaction, so repositories can join an outer transaction. */
export type DatabaseExecutor = Database | Transaction;

export interface DatabasePingResult {
  latencyMs: number;
}

export interface DatabasePoolStats {
  total: number;
  idle: number;
  waiting: number;
}
