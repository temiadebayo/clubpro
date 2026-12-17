import {
  pgTable,
  uuid,
  varchar,
  text,
  integer,
  bigint,
  boolean,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { tenants } from './platform';
import { membershipCategories, members } from './membership';

export type SubscriptionStatus =
  | 'ACTIVE'
  | 'EXPIRING_SOON'
  | 'PENDING_PAYMENT'
  | 'EXPIRED'
  | 'GRACE_PERIOD'
  | 'SUSPENDED'
  | 'EXEMPTED';

export type BillingPeriod = 'ANNUAL' | 'SEMI_ANNUAL' | 'QUARTERLY' | 'MONTHLY';
export type RenewalRule = 'EXTEND_FROM_EXPIRY' | 'START_FROM_PAYMENT';

export const subscriptionPlans = pgTable(
  'subscription_plans',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    code: varchar('code', { length: 48 }).notNull(),
    name: varchar('name', { length: 140 }).notNull(),
    categoryId: uuid('category_id').references(() => membershipCategories.id),
    billingPeriod: varchar('billing_period', { length: 24 }).$type<BillingPeriod>().notNull(),
    durationDays: integer('duration_days').notNull(),
    feeMinor: bigint('fee_minor', { mode: 'number' }).notNull(),
    currency: varchar('currency', { length: 8 }).notNull().default('NGN'),
    renewalRule: varchar('renewal_rule', { length: 32 })
      .$type<RenewalRule>()
      .notNull()
      .default('EXTEND_FROM_EXPIRY'),
    effectiveFrom: timestamp('effective_from', { withTimezone: true }).defaultNow().notNull(),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('subscription_plans_tenant_code_uidx').on(table.tenantId, table.code)]
);

export const memberSubscriptions = pgTable('member_subscriptions', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id')
    .notNull()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  memberUuid: uuid('member_uuid')
    .notNull()
    .references(() => members.id, { onDelete: 'cascade' }),
  planId: uuid('plan_id')
    .notNull()
    .references(() => subscriptionPlans.id),
  status: varchar('status', { length: 24 }).$type<SubscriptionStatus>().notNull(),
  feeSnapshotMinor: bigint('fee_snapshot_minor', { mode: 'number' }).notNull(),
  discountOrOverrideMinor: bigint('discount_or_override_minor', { mode: 'number' })
    .notNull()
    .default(0),
  overrideReason: text('override_reason'),
  approvedByUserId: uuid('approved_by_user_id'),
  startDate: timestamp('start_date', { withTimezone: true }).notNull(),
  expiryDate: timestamp('expiry_date', { withTimezone: true }).notNull(),
  graceUntil: timestamp('grace_until', { withTimezone: true }),
  isCurrent: boolean('is_current').notNull().default(true),
  lastPaymentId: uuid('last_payment_id'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const subscriptionEvents = pgTable('subscription_events', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id')
    .notNull()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  memberSubscriptionId: uuid('member_subscription_id')
    .notNull()
    .references(() => memberSubscriptions.id, { onDelete: 'cascade' }),
  memberUuid: uuid('member_uuid')
    .notNull()
    .references(() => members.id, { onDelete: 'cascade' }),
  eventType: varchar('event_type', { length: 32 }).notNull(),
  previousStatus: varchar('previous_status', { length: 24 }),
  newStatus: varchar('new_status', { length: 24 }).notNull(),
  previousExpiry: timestamp('previous_expiry', { withTimezone: true }),
  newExpiry: timestamp('new_expiry', { withTimezone: true }),
  paymentId: uuid('payment_id'),
  actorUserId: uuid('actor_user_id').notNull(),
  reason: text('reason'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const reminderLogs = pgTable('reminder_logs', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id')
    .notNull()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  memberSubscriptionId: uuid('member_subscription_id')
    .notNull()
    .references(() => memberSubscriptions.id, { onDelete: 'cascade' }),
  memberUuid: uuid('member_uuid')
    .notNull()
    .references(() => members.id, { onDelete: 'cascade' }),
  reminderStage: varchar('reminder_stage', { length: 32 }).notNull(),
  idempotencyKey: varchar('idempotency_key', { length: 160 }).notNull().unique(),
  channel: varchar('channel', { length: 16 }).notNull(),
  notificationId: uuid('notification_id'),
  sentAt: timestamp('sent_at', { withTimezone: true }).defaultNow().notNull(),
});
