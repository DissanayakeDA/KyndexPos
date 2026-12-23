import { healthResponseSchema } from './health';

describe('healthResponseSchema', () => {
  it('accepts a healthy readiness response and keeps indicator fields', () => {
    const parsed = healthResponseSchema.parse({
      status: 'ok',
      info: { database: { status: 'up', latencyMs: 12 } },
      error: {},
      details: { database: { status: 'up', latencyMs: 12 } },
    });

    expect(parsed.details['database']).toEqual({ status: 'up', latencyMs: 12 });
  });

  it('accepts a failing response', () => {
    const result = healthResponseSchema.safeParse({
      status: 'error',
      error: { database: { status: 'down', message: 'timeout' } },
      details: { database: { status: 'down', message: 'timeout' } },
    });

    expect(result.success).toBe(true);
  });

  it('rejects an unknown status', () => {
    const result = healthResponseSchema.safeParse({
      status: 'fine',
      details: {},
    });

    expect(result.success).toBe(false);
  });
});
