# Kyndex POS

Point of sale for retail and wholesale businesses.

| Layer      | Technology                                            |
| ---------- | ----------------------------------------------------- |
| Monorepo   | Nx 24, pnpm workspaces, TypeScript project references |
| Frontend   | Next.js 16 (App Router), React 19                     |
| Backend    | NestJS 12                                             |
| Database   | PostgreSQL on Neon, Drizzle ORM, node-postgres (`pg`) |
| Validation | Zod (env config, shared API contracts)                |
| Tests      | Vitest                                                |

## Prerequisites

- Node.js **22.12+** (see `.nvmrc`). NestJS 12 is ESM-only and the API loads it through `require(esm)`.
- pnpm **10+**
- A Neon project ([console.neon.tech](https://console.neon.tech))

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

# 3. Run both apps
pnpm dev
```

| App | URL                                   |
| --- | ------------------------------------- |
| Web | http://localhost:3000 (system status) |
| API | http://localhost:3333/api             |

When the database is reachable the API logs `Connected to PostgreSQL <version>, database "<name>"`. It refuses to start if the database cannot be reached after 3 attempts, or if any environment variable is invalid.

## Folder structure

```
apps/
  api/                    NestJS backend (deployable)
    src/
      main.ts             bootstrap: helmet, CORS, versioning, graceful shutdown
      app/app.module.ts   root module: config, logging, database, feature modules
      config/             env schema (zod) and logger config
      modules/            one folder per feature module (health, and later products, sales, ...)
  web/                    Next.js frontend (deployable)
    src/
      app/                routes (App Router)
      components/         shared presentational components
      lib/                server env, API client functions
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

## Health checks

| Endpoint                | Use             | Checks                                  |
| ----------------------- | --------------- | --------------------------------------- |
| `GET /api/health/live`  | Liveness probe  | The process is up                       |
| `GET /api/health/ready` | Readiness probe | Database round-trip (503 when it fails) |

## Scripts

| Command          | Description                         |
| ---------------- | ----------------------------------- |
| `pnpm dev`       | Run API and web in watch mode       |
| `pnpm build`     | Build all projects                  |
| `pnpm test`      | Unit tests                          |
| `pnpm lint`      | ESLint, including module boundaries |
| `pnpm typecheck` | TypeScript                          |
| `pnpm format`    | Prettier                            |

Run tasks only for what changed with `pnpm nx affected -t lint test build`.

## API build notes

`apps/api/webpack.config.js` bundles only the app and the `@kyndex-pos/*` workspace libraries. Every npm package stays external. As a result, **every npm package used at runtime by the API or its libraries must be listed in `apps/api/package.json`**. This is why `pg` and `drizzle-orm` appear both there and in `libs/api/database`. `nx run api:prune` produces a deployable `dist` with a pruned lockfile.
