/**
 * Drizzle schema barrel.
 *
 * Export every table, enum and relation from this file. drizzle-kit reads it to
 * generate migrations, and the runtime client uses it for relational queries.
 *
 * Conventions:
 * - Use the helpers in `./columns` (`primaryId`, `timestamps`) for every table.
 * - Write column names in camelCase in TypeScript. They are stored as snake_case,
 *   because both the client and drizzle-kit use `casing: 'snake_case'`.
 * - Store money as `numeric(14, 2)` (or integer minor units), never as floating point.
 *
 * Domain tables (branches, users, products, price lists, stock, sales, ...) are
 * added in their own files and re-exported here.
 */
export {};
