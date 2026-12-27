import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { LoggerModule } from 'nestjs-pino';
import { DatabaseModule } from '@kyndex-pos/api-database';
import { throttlerOptions } from '../common/throttling/throttling';
import { type Env, validateEnv } from '../config/env';
import { createLoggerConfig } from '../config/logger.config';
import { AnalysisModule } from '../modules/analysis/analysis.module';
import { ApprovalsModule } from '../modules/approvals/approvals.module';
import { AuditModule } from '../modules/audit/audit.module';
import { AuthModule } from '../modules/auth/auth.module';
import { CashModule } from '../modules/cash/cash.module';
import { CustomersModule } from '../modules/customers/customers.module';
import { JwtAuthGuard } from '../modules/auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../modules/auth/guards/permissions.guard';
import { HealthModule } from '../modules/health/health.module';
import { ProductsModule } from '../modules/products/products.module';
import { ReceiptSettingsModule } from '../modules/receipt-settings/receipt-settings.module';
import { SalesModule } from '../modules/sales/sales.module';
import { ShiftsModule } from '../modules/shifts/shifts.module';
import { StockModule } from '../modules/stock/stock.module';
import { SuppliersModule } from '../modules/suppliers/suppliers.module';
import { ShopsModule } from '../modules/shops/shops.module';
import { UsersModule } from '../modules/users/users.module';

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
    ThrottlerModule.forRoot(throttlerOptions),
    AuditModule,
    AuthModule,
    UsersModule,
    ShopsModule,
    ProductsModule,
    StockModule,
    SuppliersModule,
    CustomersModule,
    SalesModule,
    CashModule,
    ShiftsModule,
    AnalysisModule,
    ApprovalsModule,
    ReceiptSettingsModule,
    HealthModule,
  ],
  providers: [
    // Global guards run in this order: rate limit → authenticate → authorize.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useExisting: JwtAuthGuard },
    { provide: APP_GUARD, useExisting: PermissionsGuard },
  ],
})
export class AppModule {}
