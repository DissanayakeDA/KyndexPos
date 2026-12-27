import {
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { auditOutcomeEnum } from './enums';
import { shops } from './shops';
import { users } from './users';

/** Append-only record of security-relevant and administrative activity. */
export const auditLogs = pgTable(
  'audit_logs',
  {
    id: uuid().primaryKey().defaultRandom(),
    shopId: uuid().references(() => shops.id, { onDelete: 'set null' }),
    actorId: uuid().references(() => users.id, { onDelete: 'set null' }),
    action: text().notNull(),
    outcome: auditOutcomeEnum().notNull().default('success'),
    targetType: text(),
    targetId: text(),
    metadata: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    ip: text(),
    userAgent: text(),
    requestId: text(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index('audit_logs_created_at_idx').on(t.createdAt.desc()),
    index('audit_logs_shop_id_created_at_idx').on(t.shopId, t.createdAt.desc()),
    index('audit_logs_actor_id_created_at_idx').on(
      t.actorId,
      t.createdAt.desc(),
    ),
    index('audit_logs_action_idx').on(t.action),
  ],
);

export type AuditLogRow = typeof auditLogs.$inferSelect;
export type NewAuditLogRow = typeof auditLogs.$inferInsert;
