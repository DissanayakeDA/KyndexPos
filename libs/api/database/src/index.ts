export { DATABASE, PG_POOL } from './lib/database.constants';
export { DatabaseModule } from './lib/database.module';
export {
  DATABASE_MODULE_OPTIONS,
  DATABASE_ASYNC_OPTIONS_TYPE,
  DATABASE_OPTIONS_TYPE,
} from './lib/database.module-definition';
export { DatabaseService } from './lib/database.service';
export { InjectDatabase } from './lib/inject-database.decorator';
export type {
  Database,
  DatabaseExecutor,
  DatabaseModuleOptions,
  DatabasePingResult,
  DatabasePoolStats,
  DatabaseSchema,
  Transaction,
} from './lib/database.types';
export * as schema from './schema';
