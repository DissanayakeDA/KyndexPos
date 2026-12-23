import { validateEnv } from './env';

const DATABASE_URL =
  'postgresql://user:secret@ep-test-pooler.neon.tech/kyndex?sslmode=require';

describe('validateEnv', () => {
  it('applies defaults', () => {
    const env = validateEnv({ DATABASE_URL });

    expect(env).toMatchObject({
      NODE_ENV: 'development',
      PORT: 3333,
      LOG_LEVEL: 'info',
      CORS_ORIGINS: ['http://localhost:3000'],
      DATABASE_POOL_MAX: 10,
      DATABASE_LOG_QUERIES: false,
    });
  });

  it('coerces strings from the environment', () => {
    const env = validateEnv({
      DATABASE_URL,
      PORT: '8080',
      DATABASE_POOL_MAX: '20',
      DATABASE_LOG_QUERIES: 'true',
      CORS_ORIGINS: 'https://pos.example.com, https://admin.example.com',
    });

    expect(env.PORT).toBe(8080);
    expect(env.DATABASE_POOL_MAX).toBe(20);
    expect(env.DATABASE_LOG_QUERIES).toBe(true);
    expect(env.CORS_ORIGINS).toEqual([
      'https://pos.example.com',
      'https://admin.example.com',
    ]);
  });

  it('requires DATABASE_URL', () => {
    expect(() => validateEnv({})).toThrow(/is required[\s\S]*DATABASE_URL/);
  });

  it('rejects non-postgres URLs without echoing the value', () => {
    const run = () =>
      validateEnv({ DATABASE_URL: 'mysql://user:secret@host/db' });

    expect(run).toThrow(/postgres/);
    expect(run).not.toThrow(/secret/);
  });
});
