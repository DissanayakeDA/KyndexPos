import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { LoggerModule } from 'nestjs-pino';
import { DatabaseModule } from '@kyndex-pos/api-database';
import { type Env, validateEnv } from '../config/env';
import { createLoggerConfig } from '../config/logger.config';
import { HealthModule } from '../modules/health/health.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      // Resolved from the working directory, which is the workspace root under `nx serve`.
      // In production the platform injects variables and these files are absent.
      envFilePath: ['.env.local', '.env'],
      validate: validateEnv,
    }),
    LoggerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: createLoggerConfig,
    }),
    DatabaseModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        connectionString: config.get('DATABASE_URL', { infer: true }),
        maxConnections: config.get('DATABASE_POOL_MAX', { infer: true }),
        statementTimeoutMs: config.get('DATABASE_STATEMENT_TIMEOUT_MS', {
          infer: true,
        }),
        logQueries: config.get('DATABASE_LOG_QUERIES', { infer: true }),
        applicationName: 'kyndex-pos-api',
      }),
    }),
    HealthModule,
  ],
})
export class AppModule {}
