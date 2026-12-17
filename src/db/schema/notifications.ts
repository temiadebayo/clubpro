import { pgTable, uuid, varchar, text, boolean, timestamp } from 'drizzle-orm/pg-core';
import { tenants } from './platform';
import { members } from './membership';

export const notificationTemplates = pgTable('notification_templates', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id')
    .notNull()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  eventCode: varchar('event_code', { length: 64 }).notNull(),
  channel: varchar('channel', { length: 16 }).notNull(),
  subjectTemplate: text('subject_template').notNull(),
  bodyTemplate: text('body_template').notNull(),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const notifications = pgTable('notifications', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id')
    .notNull()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  recipientUserId: uuid('recipient_user_id'),
  memberUuid: uuid('member_uuid').references(() => members.id, { onDelete: 'cascade' }),
  recipientAddress: varchar('recipient_address', { length: 180 }).notNull(),
  eventCode: varchar('event_code', { length: 64 }).notNull(),
  channel: varchar('channel', { length: 16 }).notNull(),
  title: varchar('title', { length: 200 }).notNull(),
  body: text('body').notNull(),
  entityType: varchar('entity_type', { length: 48 }),
  entityId: uuid('entity_id'),
  idempotencyKey: varchar('idempotency_key', { length: 180 }).unique(),
  deliveryStatus: varchar('delivery_status', { length: 24 }).notNull().default('QUEUED'),
  providerReference: varchar('provider_reference', { length: 140 }),
  errorMessage: text('error_message'),
  readAt: timestamp('read_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  sentAt: timestamp('sent_at', { withTimezone: true }),
});
