import {
  HEALTH_ROUTES,
  type HealthResponse,
  healthResponseSchema,
} from '@kyndex-pos/shared-contracts';
import { serverEnv } from '../server-env';

export type ReadinessResult =
  | { reachable: true; health: HealthResponse; checkedAt: string }
  | { reachable: false; reason: string; checkedAt: string };

/**
 * Calls the API readiness probe. The API answers 503 with the same body shape
 * when a dependency (such as the database) is down, so the body is parsed
 * whatever the status code.
 */
export async function getReadiness(
  timeoutMs = 5_000,
): Promise<ReadinessResult> {
  const checkedAt = new Date().toISOString();

  try {
    const response = await fetch(
      new URL(HEALTH_ROUTES.ready, serverEnv.API_URL),
      {
        cache: 'no-store',
        signal: AbortSignal.timeout(timeoutMs),
        headers: { accept: 'application/json' },
      },
    );
    const parsed = healthResponseSchema.safeParse(await response.json());
    if (!parsed.success) {
      return {
        reachable: false,
        reason: `Unexpected response (HTTP ${response.status})`,
        checkedAt,
      };
    }
    return { reachable: true, health: parsed.data, checkedAt };
  } catch (error) {
    const reason =
      error instanceof Error && error.name === 'TimeoutError'
        ? `No response within ${timeoutMs / 1000}s`
        : 'API is not reachable';
    return { reachable: false, reason, checkedAt };
  }
}
