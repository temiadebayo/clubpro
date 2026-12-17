import {
  pgTable,
  uuid,
  varchar,
  text,
  integer,
  boolean,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { tenants } from './platform';
import { members } from './membership';

export const accessCredentials = pgTable(
  'access_credentials',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    memberUuid: uuid('member_uuid')
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    credentialUid: varchar('credential_uid', { length: 100 }).notNull(),
    credentialType: varchar('credential_type', { length: 24 }).notNull().default('RFID_CARD'),
    providerName: varchar('provider_name', { length: 64 }).notNull().default('SIMULATED'),
    isActive: boolean('is_active').notNull().default(true),
    assignedAt: timestamp('assigned_at', { withTimezone: true }).defaultNow().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('access_credentials_tenant_uid_uidx').on(table.tenantId, table.credentialUid)]
);

export const accessEligibilityStates = pgTable(
  'access_eligibility_states',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    memberUuid: uuid('member_uuid')
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    computedEligibility: varchar('computed_eligibility', { length: 24 }).notNull(),
    effectiveEligibility: varchar('effective_eligibility', { length: 32 }).notNull(),
    basisSummary: text('basis_summary').notNull(),
    syncState: varchar('sync_state', { length: 32 }).notNull().default('NOT_MAPPED'),
    providerReportedState: varchar('provider_reported_state', { length: 32 }),
    lastSyncedAt: timestamp('last_synced_at', { withTimezone: true }),
    activeOverrideId: uuid('active_override_id'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('access_eligibility_tenant_member_uidx').on(table.tenantId, table.memberUuid)]
);

export const accessOverrides = pgTable('access_overrides', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id')
    .notNull()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  memberUuid: uuid('member_uuid')
    .notNull()
    .references(() => members.id, { onDelete: 'cascade' }),
  overrideEffect: varchar('override_effect', { length: 24 }).notNull(),
  reason: text('reason').notNull(),
  effectiveFrom: timestamp('effective_from', { withTimezone: true }).defaultNow().notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  revokedByUserId: uuid('revoked_by_user_id'),
  createdByUserId: uuid('created_by_user_id').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const accessSyncEvents = pgTable('access_sync_events', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id')
    .notNull()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  memberUuid: uuid('member_uuid')
    .notNull()
    .references(() => members.id, { onDelete: 'cascade' }),
  credentialId: uuid('credential_id').references(() => accessCredentials.id, {
    onDelete: 'set null',
  }),
  previousEligibility: varchar('previous_eligibility', { length: 32 }),
  targetEligibility: varchar('target_eligibility', { length: 32 }).notNull(),
  triggerReason: text('trigger_reason').notNull(),
  providerName: varchar('provider_name', { length: 64 }).notNull(),
  status: varchar('status', { length: 24 }).notNull().default('PENDING'),
  attemptCount: integer('attempt_count').notNull().default(0),
  maxAttempts: integer('max_attempts').notNull().default(3),
  nextRetryAt: timestamp('next_retry_at', { withTimezone: true }),
  providerRequestId: varchar('provider_request_id', { length: 120 }),
  providerResponseSummary: text('provider_response_summary'),
  errorMessage: text('error_message'),
  actorUserId: uuid('actor_user_id').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});
