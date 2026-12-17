import {
  pgTable,
  uuid,
  varchar,
  text,
  bigint,
  boolean,
  timestamp,
  jsonb,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { tenants } from './platform';
import { members } from './membership';

export type PaymentStatus =
  | 'INITIATED'
  | 'PENDING'
  | 'VERIFIED'
  | 'FAILED'
  | 'REFUNDED'
  | 'REVERSED';

export type PaymentMethod = 'ONLINE_GATEWAY' | 'CASH' | 'POS_CARD' | 'BANK_TRANSFER';
export type PaymentObligationType = 'SUBSCRIPTION' | 'HOSPITALITY_BILL' | 'OUTSTANDING_BALANCE';

export const payments = pgTable('payments', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id')
    .notNull()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  paymentRef: varchar('payment_ref', { length: 80 }).notNull().unique(),
  memberUuid: uuid('member_uuid')
    .notNull()
    .references(() => members.id, { onDelete: 'cascade' }),
  obligationType: varchar('obligation_type', { length: 32 })
    .$type<PaymentObligationType>()
    .notNull(),
  obligationId: uuid('obligation_id').notNull(),
  amountMinor: bigint('amount_minor', { mode: 'number' }).notNull(),
  currency: varchar('currency', { length: 8 }).notNull().default('NGN'),
  method: varchar('method', { length: 24 }).$type<PaymentMethod>().notNull(),
  provider: varchar('provider', { length: 32 }).notNull().default('OFFLINE'),
  providerReference: varchar('provider_reference', { length: 120 }),
  payerName: varchar('payer_name', { length: 160 }),
  status: varchar('status', { length: 24 }).$type<PaymentStatus>().notNull().default('INITIATED'),
  idempotencyKey: varchar('idempotency_key', { length: 160 }).unique(),
  recordedByUserId: uuid('recorded_by_user_id').notNull(),
  verifiedByUserId: uuid('verified_by_user_id'),
  verifiedAt: timestamp('verified_at', { withTimezone: true }),
  verificationSource: varchar('verification_source', { length: 32 }),
  notes: text('notes'),
  metadata: jsonb('metadata').$type<Record<string, unknown>>(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const receipts = pgTable('receipts', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id')
    .notNull()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  receiptRef: varchar('receipt_ref', { length: 80 }).notNull().unique(),
  paymentId: uuid('payment_id')
    .notNull()
    .unique()
    .references(() => payments.id, { onDelete: 'cascade' }),
  memberUuid: uuid('member_uuid')
    .notNull()
    .references(() => members.id, { onDelete: 'cascade' }),
  obligationType: varchar('obligation_type', { length: 32 }).notNull(),
  obligationSummary: text('obligation_summary').notNull(),
  amountMinor: bigint('amount_minor', { mode: 'number' }).notNull(),
  currency: varchar('currency', { length: 8 }).notNull().default('NGN'),
  paymentMethod: varchar('payment_method', { length: 24 }).notNull(),
  issuedAt: timestamp('issued_at', { withTimezone: true }).defaultNow().notNull(),
  issuedByUserId: uuid('issued_by_user_id').notNull(),
});

export const paymentAdjustments = pgTable('payment_adjustments', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id')
    .notNull()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  paymentId: uuid('payment_id')
    .notNull()
    .references(() => payments.id, { onDelete: 'cascade' }),
  adjustmentType: varchar('adjustment_type', { length: 24 }).notNull(),
  amountMinor: bigint('amount_minor', { mode: 'number' }).notNull(),
  reason: text('reason').notNull(),
  actorUserId: uuid('actor_user_id').notNull(),
  approvedByUserId: uuid('approved_by_user_id').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const webhookEvents = pgTable(
  'webhook_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id').references(() => tenants.id, { onDelete: 'set null' }),
    provider: varchar('provider', { length: 32 }).notNull(),
    eventId: varchar('event_id', { length: 160 }).notNull(),
    eventType: varchar('event_type', { length: 64 }).notNull(),
    paymentRef: varchar('payment_ref', { length: 80 }),
    signatureValid: boolean('signature_valid').notNull(),
    processedStatus: varchar('processed_status', { length: 32 }).notNull(),
    errorMessage: text('error_message'),
    receivedAt: timestamp('received_at', { withTimezone: true }).defaultNow().notNull(),
    processedAt: timestamp('processed_at', { withTimezone: true }),
  },
  (table) => [uniqueIndex('webhook_events_provider_event_uidx').on(table.provider, table.eventId)]
);
