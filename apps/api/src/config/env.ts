import { z } from 'zod';

const postgresUrl = z.url({
  protocol: /^postgres(ql)?$/,
  error: (issue) =>
    issue.input === undefined
      ? 'is required'
      : 'must be a postgres:// or postgresql:// connection string',
});

export const envSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  PORT: z.coerce.number().int().min(1).max(65_535).default(3333),
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),
  /** Comma-separated list of allowed browser origins. */
  CORS_ORIGINS: z
    .string()
    .default('http://localhost:3000')
    .transform((value) =>
      value
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean),
    ),

  /** Pooled Neon connection string used by the running API. */
  DATABASE_URL: postgresUrl,
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
  DATABASE_STATEMENT_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .min(1_000)
    .default(30_000),
  DATABASE_LOG_QUERIES: z.stringbool().default(false),

  /**
   * Express `trust proxy` setting: which hops may set X-Forwarded-For.
   * `false` (direct), `true` (any), a hop count, or names such as `loopback`.
   * Needed for correct client IPs in rate limits and audit logs.
   */
  TRUST_PROXY: z
    .string()
    .default('false')
    .transform((value): boolean | number | string => {
      if (value === 'true') return true;
      if (value === 'false') return false;
      if (/^\d+$/.test(value)) return Number(value);
      return value;
    }),

  AWS_REGION: z
    .string()
    .regex(
      /^[a-z]{2}(-[a-z]+)+-\d$/,
      'must be an AWS region such as ap-southeast-1',
    ),
  COGNITO_USER_POOL_ID: z
    .string()
    .regex(
      /^[a-z]{2}(-[a-z]+)+-\d_[0-9A-Za-z]+$/,
      'must be a Cognito user pool id',
    ),
  COGNITO_CLIENT_ID: z.string().min(1, 'is required'),
  COGNITO_CLIENT_SECRET: z.string().min(1, 'is required'),
  /** How long a user's role and permissions are cached per API instance. */
  AUTHZ_CACHE_TTL_MS: z.coerce
    .number()
    .int()
    .min(0)
    .max(300_000)
    .default(30_000),
});

export type Env = z.infer<typeof envSchema>;

/**
 * Used as `ConfigModule.forRoot({ validate })`. Throws at startup with a readable
 * list of problems. Values are never echoed back, so secrets do not leak into logs.
 */
export function validateEnv(config: Record<string, unknown>): Env {
  const result = envSchema.safeParse(config);
  if (!result.success) {
    throw new Error(
      `Invalid environment configuration:\n${z.prettifyError(result.error)}`,
    );
  }
  return result.data;
}
