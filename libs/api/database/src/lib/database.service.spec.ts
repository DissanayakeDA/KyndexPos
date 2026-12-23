import { Logger } from '@nestjs/common';
import type { Pool } from 'pg';
import { DatabaseService } from './database.service';

function createPoolMock(query: ReturnType<typeof vi.fn>) {
  return {
    query,
    end: vi.fn().mockResolvedValue(undefined),
    totalCount: 3,
    idleCount: 2,
    waitingCount: 0,
  } as unknown as Pool & { end: ReturnType<typeof vi.fn> };
}

const versionRow = { rows: [{ database: 'kyndex', version: '17.5' }] };

describe('DatabaseService', () => {
  beforeEach(() => {
    vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('verifies the connection on startup', async () => {
    const query = vi.fn().mockResolvedValue(versionRow);
    const service = new DatabaseService(createPoolMock(query), {
      connectionString: 'x',
    });

    await service.onModuleInit();

    expect(query).toHaveBeenCalledTimes(1);
  });

  it('skips verification when verifyOnStartup is false', async () => {
    const query = vi.fn();
    const service = new DatabaseService(createPoolMock(query), {
      connectionString: 'x',
      verifyOnStartup: false,
    });

    await service.onModuleInit();

    expect(query).not.toHaveBeenCalled();
  });

  it('retries transient startup failures before succeeding', async () => {
    vi.useFakeTimers();
    const query = vi
      .fn()
      .mockRejectedValueOnce(new Error('ECONNRESET'))
      .mockResolvedValue(versionRow);
    const service = new DatabaseService(createPoolMock(query), {
      connectionString: 'x',
    });

    const init = service.onModuleInit();
    await vi.runAllTimersAsync();
    await init;

    expect(query).toHaveBeenCalledTimes(2);
  });

  it('fails startup after the last attempt', async () => {
    vi.useFakeTimers();
    const query = vi
      .fn()
      .mockRejectedValue(new Error('password authentication failed'));
    const service = new DatabaseService(createPoolMock(query), {
      connectionString: 'x',
    });

    const init = service.onModuleInit();
    const assertion = expect(init).rejects.toThrow(
      /Unable to connect to PostgreSQL after 3 attempts: password authentication failed/,
    );
    await vi.runAllTimersAsync();
    await assertion;
    expect(query).toHaveBeenCalledTimes(3);
  });

  it('reports ping latency and pool stats', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [] });
    const service = new DatabaseService(createPoolMock(query), {
      connectionString: 'x',
    });

    const result = await service.ping();

    expect(query).toHaveBeenCalledWith('select 1');
    expect(result.latencyMs).toBeGreaterThanOrEqual(0);
    expect(service.getPoolStats()).toEqual({ total: 3, idle: 2, waiting: 0 });
  });

  it('closes the pool on shutdown', async () => {
    const pool = createPoolMock(vi.fn());
    const service = new DatabaseService(pool, { connectionString: 'x' });

    await service.onApplicationShutdown('SIGTERM');

    expect(pool.end).toHaveBeenCalledTimes(1);
  });
});
