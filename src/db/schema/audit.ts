import { pgTable, uuid, varchar, text, timestamp, jsonb } from 'drizzle-orm/pg-core';
import { tenants } from './platform';

export type AuditCategory =
  | 'PLATFORM'
  | 'IAM'
  | 'MEMBERSHIP'
  | 'SUBSCRIPTION'
  | 'PAYMENT'
  | 'ACCESS'
  | 'HOSPITALITY'
  | 'CONFIG'
  | 'EXPORT';

export const auditLogs = pgTable('audit_logs', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id').references(() => tenants.id, { onDelete: 'set null' }),
  actorUserId: uuid('actor_user_id').notNull(),
  actorName: varchar('actor_name', { length: 160 }).notNull(),
  actorRole: varchar('actor_role', { length: 32 }).notNull(),
  supportSessionId: uuid('support_session_id'),
  category: varchar('category', { length: 24 }).$type<AuditCategory>().notNull(),
  action: varchar('action', { length: 80 }).notNull(),
  targetType: varchar('target_type', { length: 48 }).notNull(),
  targetId: varchar('target_id', { length: 80 }).notNull(),
  targetLabel: varchar('target_label', { length: 200 }),
  reason: text('reason'),
  beforeState: jsonb('before_state').$type<Record<string, unknown>>(),
  afterState: jsonb('after_state').$type<Record<string, unknown>>(),
  ipAddress: varchar('ip_address', { length: 64 }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});
