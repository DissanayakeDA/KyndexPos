/**
 * Creates a super admin: the platform owner account. Use it once to bootstrap the
 * system (nobody can invite the first user otherwise), and later to add more
 * super admins without going through the UI.
 *
 *   pnpm auth:create-super-admin --email you@example.com --name "Your Name"
 *
 * Cognito emails the person a temporary password. They choose their own
 * password at first sign-in.
 *
 * Reads DATABASE_URL, AWS_REGION and COGNITO_USER_POOL_ID from the workspace
 * .env (or the environment), and uses your AWS credentials (AWS_PROFILE).
 */
import {
  AdminCreateUserCommand,
  AdminDeleteUserCommand,
  CognitoIdentityProviderClient,
} from '@aws-sdk/client-cognito-identity-provider';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { existsSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { Pool } from 'pg';
import { z } from 'zod';
import * as schema from '@kyndex-pos/api-database/schema';
import { emailSchema, fullNameSchema } from '@kyndex-pos/shared-contracts';

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value)
    throw new Error(`${name} is not set. Add it to .env (see .env.example).`);
  return value;
}

async function main(): Promise<void> {
  const envFile = resolve(__dirname, '../../../.env');
  if (existsSync(envFile)) process.loadEnvFile(envFile);

  const { values } = parseArgs({
    options: { email: { type: 'string' }, name: { type: 'string' } },
  });
  const email = emailSchema.parse(values.email);
  const fullName = fullNameSchema.parse(values.name);

  const region = requireEnv('AWS_REGION');
  const userPoolId = requireEnv('COGNITO_USER_POOL_ID');
  const pool = new Pool({
    connectionString: requireEnv('DATABASE_URL'),
    max: 1,
  });
  const db = drizzle({ client: pool, schema, casing: 'snake_case' });
  const cognito = new CognitoIdentityProviderClient({ region });

  try {
    const [existing] = await db
      .select({ id: schema.users.id, role: schema.users.role })
      .from(schema.users)
      .where(eq(schema.users.email, email))
      .limit(1);
    if (existing) {
      console.log(
        existing.role === 'super_admin'
          ? `${email} is already a super admin. Nothing to do.`
          : `${email} already belongs to a ${existing.role}. Use another email address.`,
      );
      process.exitCode = existing.role === 'super_admin' ? 0 : 1;
      return;
    }

    const id = randomUUID();
    const created = await cognito.send(
      new AdminCreateUserCommand({
        UserPoolId: userPoolId,
        Username: id,
        UserAttributes: [
          { Name: 'email', Value: email },
          { Name: 'email_verified', Value: 'true' },
          { Name: 'name', Value: fullName },
        ],
        DesiredDeliveryMediums: ['EMAIL'],
      }),
    );
    const sub = created.User?.Attributes?.find(
      (attribute) => attribute.Name === 'sub',
    )?.Value;
    if (!sub) throw new Error('Cognito did not return the user id (sub)');

    try {
      await db.transaction(async (tx) => {
        await tx.insert(schema.users).values({
          id,
          cognitoSub: sub,
          role: 'super_admin',
          status: 'invited',
          fullName,
          email,
        });
        await tx.insert(schema.auditLogs).values({
          action: 'user.created',
          targetType: 'user',
          targetId: id,
          metadata: { role: 'super_admin', email, source: 'cli' },
        });
      });
    } catch (error) {
      await cognito.send(
        new AdminDeleteUserCommand({ UserPoolId: userPoolId, Username: id }),
      );
      throw error;
    }

    console.log(`Super admin created: ${fullName} <${email}>`);
    console.log(
      'Cognito has emailed a temporary password. Sign in at /login and choose a new password.',
    );
  } finally {
    cognito.destroy();
    await pool.end();
  }
}

main().catch((error: unknown) => {
  const message =
    error instanceof z.ZodError
      ? error.issues.map((issue) => issue.message).join('; ')
      : error instanceof Error
        ? error.message
        : String(error);
  console.error(`Failed: ${message}`);
  process.exit(1);
});
