# Kyndex POS

Point of sale for retail and wholesale businesses.

| Layer      | Technology                                            |
| ---------- | ----------------------------------------------------- |
| Monorepo   | Nx 24, pnpm workspaces, TypeScript project references |
| Frontend   | Next.js 16 (App Router), React 19                     |
| Backend    | NestJS 12                                             |
| Database   | PostgreSQL on Neon, Drizzle ORM, node-postgres (`pg`) |
| Auth       | AWS Cognito (identity), Postgres RBAC (authorization) |
| Validation | Zod (env config, shared API contracts)                |
| Tests      | Vitest                                                |

## Prerequisites

- Node.js **22.12+** (see `.nvmrc`). NestJS 12 is ESM-only and the API loads it through `require(esm)`.
- pnpm **10+**
- A Neon project ([console.neon.tech](https://console.neon.tech))
- An AWS account and the AWS CLI with a configured profile (for Cognito)

## Getting started

```bash
pnpm install

# 1. API and database config
cp .env.example .env
#    In the Neon console, choose Connect and paste:
#      DATABASE_URL           pooled string (host contains "-pooler")
#      DATABASE_URL_UNPOOLED  direct string (no "-pooler"), used for migrations

# 2. Web config (optional, defaults to http://localhost:3333)
cp apps/web/.env.example apps/web/.env.local

# 3. Create the database tables
pnpm db:migrate

# 4. Deploy Cognito and fill in the COGNITO_* values (see Authentication below)

# 5. Run both apps, then create the first super admin
pnpm dev
pnpm auth:create-super-admin --email you@example.com --name "Your Name"
```

| App | URL                             |
| --- | ------------------------------- |
| Web | http://localhost:3000 (sign in) |
| API | http://localhost:3333/api       |

When the database is reachable the API logs `Connected to PostgreSQL <version>, database "<name>"`. It refuses to start if the database cannot be reached after 3 attempts, or if any environment variable is invalid.

## Folder structure

```
apps/
  api/                    NestJS backend (deployable)
    src/
      main.ts             bootstrap: helmet, CORS, versioning, graceful shutdown
      app/app.module.ts   root module: config, logging, database, feature modules
      config/             env schema (zod) and logger config
      common/             errors, validation pipe, rate limiting, request metadata
      modules/            feature modules: auth (Cognito, guards), users, shops, audit, health
    scripts/              one-off CLI scripts (create-super-admin)
  web/                    Next.js frontend (deployable)
    src/
      proxy.ts            session refresh and sign-in redirects (runs before every page)
      app/(auth)/         sign-in, new password, forgot/reset password
      app/(app)/          signed-in pages: dashboard, staff, shops, audit logs, account
      components/         shared UI and form components
      lib/                server env, API client, session cookies, navigation
infra/                    AWS CDK app: Cognito user pool and API IAM policy   [scope:infra]
libs/
  api/database/           Drizzle schema, migrations, NestJS DatabaseModule   [scope:api, type:data-access]
  shared/contracts/       zod schemas and constants shared by API and web     [scope:shared, type:util]
```

### Module boundaries

ESLint (`@nx/enforce-module-boundaries`) enforces two sets of tags:

- **scope**: `api` and `web` code may depend on their own scope and on `shared`. Server code such as the database layer can never be imported into the browser bundle.
- **type**: dependencies point one way: `app → feature → data-access | ui → util`.

New libraries go under `libs/<scope>/<name>`, for example `libs/api/sales`, `libs/web/ui` or `libs/shared/money`, and need both tags.

## Database

### How the connection works

- `DatabaseModule.forRootAsync()` (in `libs/api/database`) creates one `pg.Pool` per API instance against Neon's **pooled** endpoint.
- Pool settings come from env: `DATABASE_POOL_MAX` and `DATABASE_STATEMENT_TIMEOUT_MS`. The connection timeout is 10 s and idle clients close after 30 s.
- An `error` listener on the pool stops idle-connection drops (for example when Neon suspends compute) from crashing the process.
- On startup the connection is verified with retries and backoff, so a cold Neon compute has time to wake. On shutdown (`SIGTERM`) the pool drains cleanly.
- Interactive transactions are supported, for example to commit a sale and its stock movement together:

```ts
import { Injectable } from '@nestjs/common';
import { type Database, InjectDatabase } from '@kyndex-pos/api-database';

@Injectable()
export class SalesService {
  constructor(@InjectDatabase() private readonly db: Database) {}

  checkout() {
    return this.db.transaction(async (tx) => {
      // insert sale, insert sale lines, decrement stock: all or nothing
    });
  }
}
```

### Schema and migrations

Tables live in `libs/api/database/src/schema/` and are re-exported from `schema/index.ts`. Column names are camelCase in TypeScript and snake_case in Postgres.

| Command                             | Purpose                                                      |
| ----------------------------------- | ------------------------------------------------------------ |
| `pnpm db:generate -- --name=<name>` | Generate a SQL migration from schema changes                 |
| `pnpm db:migrate`                   | Apply pending migrations (uses `DATABASE_URL_UNPOOLED`)      |
| `pnpm db:check`                     | Check migration history consistency                          |
| `pnpm db:studio`                    | Open Drizzle Studio                                          |
| `pnpm db:push`                      | Push schema without a migration. Throwaway dev branches only |

Commit the generated files in `libs/api/database/migrations/`. In production, run `pnpm db:migrate` as a deploy step before the new API version starts. Tip: use a separate Neon **branch** for development and preview environments.

## Authentication and roles

AWS Cognito proves **who** a user is. Postgres decides **what** they may do: the `users` table (role, shop, status) and `user_permissions` (extra grants) are the source of truth, keyed by the Cognito `sub`.

### Roles

| Role        | Scope      | Can do                                                                                      |
| ----------- | ---------- | ------------------------------------------------------------------------------------------- |
| Super Admin | All shops  | Everything: shops, all staff, platform settings, audit logs                                 |
| Admin       | Their shop | Staff, sales, products, inventory, reports, shop settings                                   |
| Cashier     | Their shop | Make sales, view own sales, check stock, record incoming stock, plus extras an admin grants |

Permissions an admin can grant a cashier: view all sales, void/refund, manage products, adjust stock, transfer stock, view reports. The catalogue lives in `libs/shared/contracts/src/lib/rbac.ts` and is shared by the API (enforcement) and the web app (showing or hiding UI).

### How a request is authorized

1. The browser holds only httpOnly cookies. The Next.js server forwards the access token to the API as `Authorization: Bearer`. Browser JavaScript never sees a token.
2. The API verifies the JWT against the user pool (`aws-jwt-verify`). Every route needs a valid token unless it is marked `@Public()`.
3. It loads the user's role, shop, status and permissions from Postgres (cached for `AUTHZ_CACHE_TTL_MS`, invalidated when they change). Disabled users and users of suspended shops are rejected.
4. `@RequirePermissions(...)` on the controller or handler is checked. Services also enforce the tenant boundary: anyone but a super admin only sees their own shop, and another shop's records return 404.
5. Sign-ins, failures and every administrative change are written to `audit_logs` in the same transaction as the change.

Rate limits: 300 requests/min per IP overall; on sign-in and password endpoints, 10 attempts per 15 min per account and 20/min per IP.

Sessions: the access token lasts 15 minutes and the web proxy refreshes it automatically; the refresh token lasts 7 days. Signing out revokes the refresh token. Disabling a user signs them out everywhere.

### Setting up Cognito

The user pool is defined in `infra/` (AWS CDK). Run these with the AWS profile and region you want to deploy to:

```bash
# Once per AWS account and region
pnpm nx run infra:bootstrap -- --profile my-profile

# Create or update the user pool (stage defaults to "dev")
pnpm nx run infra:diff   -- --profile my-profile
pnpm nx run infra:deploy -- --profile my-profile
pnpm nx run infra:deploy -- --profile my-profile --context stage=prod
```

The stack prints `Region`, `UserPoolId`, `UserPoolClientId` and `ApiCognitoPolicyArn`. Put the first three in `.env` as `AWS_REGION`, `COGNITO_USER_POOL_ID` and `COGNITO_CLIENT_ID`. The client secret is not an output. Write it straight into `.env` without displaying it:

```bash
SECRET=$(aws cognito-idp describe-user-pool-client --profile my-profile \
  --user-pool-id <UserPoolId> --client-id <UserPoolClientId> \
  --query 'UserPoolClient.ClientSecret' --output text)
echo "COGNITO_CLIENT_SECRET=$SECRET" >> .env && unset SECRET
```

The API makes admin calls to Cognito (create, disable, reset users). Locally it uses `AWS_PROFILE`; that profile's user or role needs the `ApiCognitoPolicyArn` policy attached (or broader rights). In production, attach that policy to the API's IAM role and leave `AWS_PROFILE` unset.

In `prod` the pool has deletion protection and is retained if the stack is deleted. Cognito sends emails from its default address (about 50 a day); configure Amazon SES before going live.

### First super admin

```bash
pnpm db:migrate
pnpm auth:create-super-admin --email you@example.com --name "Your Name"
```

Cognito emails a temporary password. Sign in at http://localhost:3000, choose a new password, then create shops (each with its owner as the first admin) under **Shops**.

### Staff without email

Cashiers can be created with only a username. The admin sets a temporary password and hands it over; the cashier chooses their own at first sign-in. They cannot use "Forgot password", so an admin resets it for them.

## Health checks

| Endpoint                | Use             | Checks                                  |
| ----------------------- | --------------- | --------------------------------------- |
| `GET /api/health/live`  | Liveness probe  | The process is up                       |
| `GET /api/health/ready` | Readiness probe | Database round-trip (503 when it fails) |

## Scripts

| Command                                               | Description                               |
| ----------------------------------------------------- | ----------------------------------------- |
| `pnpm dev`                                            | Run API and web in watch mode             |
| `pnpm build`                                          | Build all projects                        |
| `pnpm test`                                           | Unit tests                                |
| `pnpm lint`                                           | ESLint, including module boundaries       |
| `pnpm typecheck`                                      | TypeScript                                |
| `pnpm format`                                         | Prettier                                  |
| `pnpm auth:create-super-admin --email <e> --name <n>` | Create a super admin (Cognito + database) |
| `pnpm infra:diff` / `pnpm infra:deploy`               | Preview or deploy the Cognito stack       |

Run tasks only for what changed with `pnpm nx affected -t lint test build`.

## API build notes

`apps/api/webpack.config.js` bundles only the app and the `@kyndex-pos/*` workspace libraries. Every npm package stays external. As a result, **every npm package used at runtime by the API or its libraries must be listed in `apps/api/package.json`**. This is why `pg` and `drizzle-orm` appear both there and in `libs/api/database`. `nx run api:prune` produces a deployable `dist` with a pruned lockfile.
