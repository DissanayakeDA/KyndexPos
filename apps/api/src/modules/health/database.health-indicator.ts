import { Injectable, Logger } from '@nestjs/common';
import { HealthIndicatorService } from '@nestjs/terminus';
import { DatabaseService } from '@kyndex-pos/api-database';

@Injectable()
export class DatabaseHealthIndicator {
  private readonly logger = new Logger(DatabaseHealthIndicator.name);

  constructor(
    private readonly healthIndicatorService: HealthIndicatorService,
    private readonly database: DatabaseService,
  ) {}

  async isHealthy<const TKey extends string>(key: TKey, timeoutMs = 3_000) {
    const indicator = this.healthIndicatorService.check(key);

    try {
      const { latencyMs } = await withTimeout(this.database.ping(), timeoutMs);
      return indicator.up({ latencyMs, pool: this.database.getPoolStats() });
    } catch (error) {
      // Details go to the logs. The public response stays generic so it does not reveal infrastructure.
      this.logger.error(
        `Database health check failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      return indicator.down({ message: 'Database unreachable' });
    }
  }
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`Timed out after ${timeoutMs} ms`)),
      timeoutMs,
    );
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}
