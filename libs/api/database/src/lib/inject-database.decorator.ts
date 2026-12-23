import { Inject } from '@nestjs/common';
import { DATABASE } from './database.constants';

/**
 * Injects the Drizzle client.
 *
 * ```ts
 * constructor(@InjectDatabase() private readonly db: Database) {}
 * ```
 */
export const InjectDatabase = (): ParameterDecorator => Inject(DATABASE);
