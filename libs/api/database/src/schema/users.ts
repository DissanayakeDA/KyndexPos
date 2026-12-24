import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  check,
  index,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { timestamps } from './columns';
import { userRoleEnum, userStatusEnum } from './enums';
import { shops } from './shops';

/**
 * Application users. Cognito handles authentication. This table is the source of
 * truth for authorization: role, shop membership and status.
 *
 * `id` is also the user's internal Cognito username, so the two systems share one key.
 */
export const users = pgTable(
  'users',
  {
    id: uuid().primaryKey(),
    cognitoSub: text().notNull(),
    /** Null only for super admins, who are not tied to a shop. */
    shopId: uuid().references(() => shops.id, { onDelete: 'restrict' }),
    role: userRoleEnum().notNull(),
    status: userStatusEnum().notNull().default('invited'),
    fullName: text().notNull(),
    /** Lowercased. Sign-in alias. */
    email: text(),
    /** Lowercased. Sign-in alias for staff without email. */
    username: text(),
    lastLoginAt: timestamp({ withTimezone: true, mode: 'date' }),
    createdBy: uuid().references((): AnyPgColumn => users.id, {
      onDelete: 'set null',
    }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('users_cognito_sub_key').on(t.cognitoSub),
    uniqueIndex('users_email_key')
      .on(t.email)
      .where(sql`${t.email} is not null`),
    uniqueIndex('users_username_key')
      .on(t.username)
      .where(sql`${t.username} is not null`),
    index('users_shop_id_idx').on(t.shopId),
    check(
      'users_shop_matches_role',
      sql`(${t.role} = 'super_admin' and ${t.shopId} is null) or (${t.role} <> 'super_admin' and ${t.shopId} is not null)`,
    ),
    check(
      'users_has_sign_in_alias',
      sql`${t.email} is not null or ${t.username} is not null`,
    ),
  ],
);

/** Extra permissions granted to a user on top of their role defaults. */
export const userPermissions = pgTable(
  'user_permissions',
  {
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    permission: text().notNull(),
    grantedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    grantedAt: timestamp({ withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.permission] })],
);

export type UserRow = typeof users.$inferSelect;
export type NewUserRow = typeof users.$inferInsert;
