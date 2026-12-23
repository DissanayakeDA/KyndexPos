import { z } from 'zod';

export const healthCheckStatusSchema = z.enum([
  'ok',
  'error',
  'degraded',
  'shutting_down',
]);
export type HealthCheckStatus = z.infer<typeof healthCheckStatusSchema>;

export const healthIndicatorStatusSchema = z.enum(['up', 'down', 'degraded']);
export type HealthIndicatorStatus = z.infer<typeof healthIndicatorStatusSchema>;

/** One dependency in a health response, such as `database`. Extra fields vary per indicator. */
export const healthIndicatorSchema = z.looseObject({
  status: healthIndicatorStatusSchema,
});
export type HealthIndicator = z.infer<typeof healthIndicatorSchema>;

/** Response body of `GET /api/health/live` and `GET /api/health/ready`. */
export const healthResponseSchema = z.object({
  status: healthCheckStatusSchema,
  info: z.record(z.string(), healthIndicatorSchema).optional(),
  error: z.record(z.string(), healthIndicatorSchema).optional(),
  details: z.record(z.string(), healthIndicatorSchema),
});
export type HealthResponse = z.infer<typeof healthResponseSchema>;
