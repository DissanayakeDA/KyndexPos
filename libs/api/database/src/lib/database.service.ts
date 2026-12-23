import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import { Pool } from 'pg';
import { PG_POOL } from './database.constants';
import { DATABASE_MODULE_OPTIONS } from './database.module-definition';
import type {
  DatabaseModuleOptions,
  DatabasePingResult,
  DatabasePoolStats,
} from './database.types';

const STARTUP_ATTEMPTS = 3;

const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

@Injectable()
export class DatabaseService implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(DatabaseService.name);

  constructor(
    @Inject(PG_POOL) private readonly pool: Pool,
    @Inject(DATABASE_MODULE_OPTIONS)
    private readonly options: DatabaseModuleOptions,
  ) {}

  async onModuleInit(): Promise<void> {
    if (this.options.verifyOnStartup === false) return;
    await this.verifyConnection();
  }

  async onApplicationShutdown(signal?: string): Promise<void> {
    this.logger.log(`Closing PostgreSQL pool${signal ? ` (${signal})` : ''}`);
    await this.pool.end();
  }

  /** Round-trips a trivial query. Used by health checks. */
  async ping(): Promise<DatabasePingResult> {
    const startedAt = performance.now();
    await this.pool.query('select 1');
    return { latencyMs: Math.round(performance.now() - startedAt) };
  }

  getPoolStats(): DatabasePoolStats {
    return {
      total: this.pool.totalCount,
      idle: this.pool.idleCount,
      waiting: this.pool.waitingCount,
    };
  }

  /**
   * Fails fast on boot if the database is unreachable. Retries a few times with
   * backoff because a suspended Neon compute can take a moment to wake up.
   */
  private async verifyConnection(): Promise<void> {
    for (let attempt = 1; ; attempt++) {
      try {
        const startedAt = performance.now();
        const { rows } = await this.pool.query<{
          database: string;
          version: string;
        }>(
          `select current_database() as database, current_setting('server_version') as version`,
        );
        const latencyMs = Math.round(performance.now() - startedAt);
        this.logger.log(
          `Connected to PostgreSQL ${rows[0].version}, database "${rows[0].database}" (${latencyMs} ms)`,
        );
        return;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (attempt >= STARTUP_ATTEMPTS) {
          throw new Error(
            `Unable to connect to PostgreSQL after ${attempt} attempts: ${message}`,
            { cause: error },
          );
        }
        const delayMs = 500 * 2 ** (attempt - 1);
        this.logger.warn(
          `PostgreSQL connection attempt ${attempt}/${STARTUP_ATTEMPTS} failed: ${message}. Retrying in ${delayMs} ms`,
        );
        await sleep(delayMs);
      }
    }
  }
}
