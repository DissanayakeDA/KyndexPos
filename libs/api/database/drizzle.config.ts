import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'drizzle-kit';

// Load the workspace-root .env for local development. Variables already set in
// the environment (CI, deployment platform) take precedence.
const rootEnvFile = resolve(__dirname, '../../../.env');
if (existsSync(rootEnvFile)) {
  process.loadEnvFile(rootEnvFile);
}

// Migrations should use Neon's direct (unpooled) endpoint: DDL and advisory
// locks do not work reliably through PgBouncer in transaction mode.
const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;

if (!url) {
  console.warn(
    '[drizzle] DATABASE_URL_UNPOOLED / DATABASE_URL is not set. Commands that connect to the database will fail.',
  );
}

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/schema/index.ts',
  out: './migrations',
  casing: 'snake_case',
  dbCredentials: { url: url ?? '' },
  migrations: {
    schema: 'drizzle',
    table: '__drizzle_migrations',
  },
  strict: true,
  verbose: true,
});
