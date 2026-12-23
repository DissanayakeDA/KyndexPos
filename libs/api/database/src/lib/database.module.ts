import { Module } from '@nestjs/common';
import { Pool } from 'pg';
import { DATABASE, PG_POOL } from './database.constants';
import { createDatabase, createPool } from './database.factory';
import {
  DatabaseConfigurableModule,
  DATABASE_MODULE_OPTIONS,
} from './database.module-definition';
import { DatabaseService } from './database.service';
import type { DatabaseModuleOptions } from './database.types';

/**
 * Provides the Drizzle client (`@InjectDatabase()`), the raw `pg` pool and
 * `DatabaseService`. Register once in the root module:
 *
 * ```ts
 * DatabaseModule.forRootAsync({
 *   inject: [ConfigService],
 *   useFactory: (config: ConfigService) => ({ connectionString: config.get('DATABASE_URL') }),
 * })
 * ```
 *
 * The module is global by default (`isGlobal: true`).
 */
@Module({
  providers: [
    {
      provide: PG_POOL,
      inject: [DATABASE_MODULE_OPTIONS],
      useFactory: (options: DatabaseModuleOptions) => createPool(options),
    },
    {
      provide: DATABASE,
      inject: [PG_POOL, DATABASE_MODULE_OPTIONS],
      useFactory: (pool: Pool, options: DatabaseModuleOptions) =>
        createDatabase(pool, options),
    },
    DatabaseService,
  ],
  exports: [DATABASE, PG_POOL, DatabaseService],
})
export class DatabaseModule extends DatabaseConfigurableModule {}
