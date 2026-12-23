import { Logger } from '@nestjs/common';
import { HealthIndicatorService } from '@nestjs/terminus';
import type { DatabaseService } from '@kyndex-pos/api-database';
import { DatabaseHealthIndicator } from './database.health-indicator';

function createIndicator(ping: () => Promise<{ latencyMs: number }>) {
  const database = {
    ping: vi.fn(ping),
    getPoolStats: () => ({ total: 1, idle: 1, waiting: 0 }),
  } as unknown as DatabaseService;
  return new DatabaseHealthIndicator(new HealthIndicatorService(), database);
}

describe('DatabaseHealthIndicator', () => {
  beforeEach(() => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => vi.restoreAllMocks());

  it('reports up with latency and pool stats', async () => {
    const indicator = createIndicator(async () => ({ latencyMs: 7 }));

    await expect(indicator.isHealthy('database')).resolves.toEqual({
      database: {
        status: 'up',
        latencyMs: 7,
        pool: { total: 1, idle: 1, waiting: 0 },
      },
    });
  });

  it('reports down with a generic message when the ping fails', async () => {
    const indicator = createIndicator(async () => {
      throw new Error('connect ECONNREFUSED 10.0.0.5:5432');
    });

    await expect(indicator.isHealthy('database')).resolves.toEqual({
      database: { status: 'down', message: 'Database unreachable' },
    });
  });

  it('reports down when the ping exceeds the timeout', async () => {
    const indicator = createIndicator(() => new Promise(() => undefined));

    await expect(indicator.isHealthy('database', 20)).resolves.toMatchObject({
      database: { status: 'down' },
    });
  });
});
