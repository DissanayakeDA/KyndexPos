import { validateEnv } from './env';

const BASE = {
  DATABASE_URL:
    'postgresql://user:secret@ep-test-pooler.neon.tech/kyndex?sslmode=require',
  AWS_REGION: 'ap-southeast-1',
  COGNITO_USER_POOL_ID: 'ap-southeast-1_AbC123xyz',
  COGNITO_CLIENT_ID: 'client-id',
  COGNITO_CLIENT_SECRET: 'client-secret',
};

describe('validateEnv', () => {
  it('applies defaults', () => {
    const env = validateEnv(BASE);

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
      ...BASE,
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
    expect(() => validateEnv({ ...BASE, DATABASE_URL: undefined })).toThrow(
      /is required[\s\S]*DATABASE_URL/,
    );
  });

  it('rejects non-postgres URLs without echoing the value', () => {
    const run = () =>
      validateEnv({ ...BASE, DATABASE_URL: 'mysql://user:secret@host/db' });

    expect(run).toThrow(/postgres/);
    expect(run).not.toThrow(/secret/);
  });
});
