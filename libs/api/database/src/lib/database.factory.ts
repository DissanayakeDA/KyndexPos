import { Logger } from '@nestjs/common';
import type { Logger as DrizzleLogger } from 'drizzle-orm/logger';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from '../schema';
import type { Database, DatabaseModuleOptions } from './database.types';

const logger = new Logger('Database');

export function createPool(options: DatabaseModuleOptions): Pool {
  const pool = new Pool({
    connectionString: options.connectionString,
    max: options.maxConnections ?? 10,
    idleTimeoutMillis: options.idleTimeoutMs ?? 30_000,
    connectionTimeoutMillis: options.connectionTimeoutMs ?? 10_000,
    statement_timeout: options.statementTimeoutMs ?? 30_000,
    application_name: options.applicationName ?? 'kyndex-pos',
    keepAlive: true,
  });

  // Without this listener, an idle client dropped by the server (for example when
  // Neon suspends compute) emits an unhandled 'error' event and crashes the process.
  pool.on('error', (error) => {
    logger.error(`Idle PostgreSQL client error: ${error.message}`, error.stack);
  });

  return pool;
}

class NestDrizzleLogger implements DrizzleLogger {
  private readonly logger = new Logger('SQL');

  logQuery(query: string, params: unknown[]): void {
    this.logger.debug(
      params.length ? `${query} -- params: ${params.length}` : query,
    );
  }
}

export function createDatabase(
  pool: Pool,
  options: DatabaseModuleOptions,
): Database {
  return drizzle({
    client: pool,
    schema,
    casing: 'snake_case',
    logger: options.logQueries ? new NestDrizzleLogger() : false,
  });
}
