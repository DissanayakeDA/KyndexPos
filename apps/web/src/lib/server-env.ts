import { z } from 'zod';

/**
 * Server-only environment. Import this from Server Components, Route Handlers
 * and Server Actions only. It must never reach the browser bundle.
 * Browser-visible values must use the NEXT_PUBLIC_ prefix and live in a separate module.
 */
const serverEnvSchema = z.object({
  /** Base URL of the Kyndex POS API as seen from the Next.js server. */
  API_URL: z.url().default('http://localhost:3333'),
});

export const serverEnv = serverEnvSchema.parse({
  API_URL: process.env.API_URL || undefined,
});
