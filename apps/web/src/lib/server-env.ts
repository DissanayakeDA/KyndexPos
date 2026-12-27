import { z } from 'zod';

/**
 * Server-only environment. Import this from Server Components, Route Handlers,
 * Server Actions and the proxy only. It must never reach the browser bundle.
 * Browser-visible values must use the NEXT_PUBLIC_ prefix and live in a separate module.
 */
const serverEnvSchema = z.object({
  /** Base URL of the Kyndex POS API as seen from the Next.js server. */
  API_URL: z.url().default('http://localhost:3333'),
  /** Send cookies only over HTTPS. Defaults to on in production. */
  SECURE_COOKIES: z.stringbool().optional(),
});

const parsed = serverEnvSchema.parse({
  API_URL: process.env.API_URL || undefined,
  SECURE_COOKIES: process.env.SECURE_COOKIES || undefined,
});

export const serverEnv = {
  API_URL: parsed.API_URL,
  SECURE_COOKIES:
    parsed.SECURE_COOKIES ?? process.env.NODE_ENV === 'production',
};
