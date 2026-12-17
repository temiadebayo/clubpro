import {
  pgTable,
  uuid,
  varchar,
  text,
  boolean,
  timestamp,
  jsonb,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { tenants, supportSessions } from './platform';

export type UserScope = 'PLATFORM' | 'TENANT';

export type UserRole =
  | 'PLATFORM_ADMIN'
  | 'PLATFORM_BILLING'
  | 'PLATFORM_SUPPORT'
  | 'CLUB_ADMIN'
  | 'MEMBERSHIP_ADMIN'
  | 'FINANCE_OFFICER'
  | 'ACCESS_ADMIN'
  | 'BAR_ADMIN'
  | 'WAITER'
  | 'BARMAN'
  | 'MEMBER';

export type CustomPermissions = {
  grant: string[];
  revoke: string[];
};

export const users = pgTable(
  'users',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    scope: varchar('scope', { length: 16 }).$type<UserScope>().notNull(),
    tenantId: uuid('tenant_id').references(() => tenants.id, { onDelete: 'cascade' }),
    memberUuid: uuid('member_uuid'),
    email: varchar('email', { length: 160 }).notNull(),
    fullName: varchar('full_name', { length: 160 }).notNull(),
    phone: varchar('phone', { length: 40 }),
    passwordHash: text('password_hash').notNull(),
    role: varchar('role', { length: 32 }).$type<UserRole>().notNull(),
    customPermissions: jsonb('custom_permissions')
      .$type<CustomPermissions>()
      .notNull()
      .default({ grant: [], revoke: [] }),
    isActive: boolean('is_active').notNull().default(true),
    mfaEnabled: boolean('mfa_enabled').notNull().default(false),
    mfaSecret: text('mfa_secret'),
    lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('users_platform_email_uidx')
      .on(table.email)
      .where(sql`${table.scope} = 'PLATFORM'`),
    uniqueIndex('users_tenant_email_uidx')
      .on(table.tenantId, table.email)
      .where(sql`${table.scope} = 'TENANT'`),
  ]
);

export const sessions = pgTable('sessions', {
  id: uuid('id').defaultRandom().primaryKey(),
  tokenHash: varchar('token_hash', { length: 128 }).notNull().unique(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  tenantId: uuid('tenant_id').references(() => tenants.id, { onDelete: 'cascade' }),
  supportSessionId: uuid('support_session_id').references(() => supportSessions.id, {
    onDelete: 'set null',
  }),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  lastActiveAt: timestamp('last_active_at', { withTimezone: true }).defaultNow().notNull(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  userAgent: text('user_agent'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const passwordResetTokens = pgTable('password_reset_tokens', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  tokenHash: varchar('token_hash', { length: 128 }).notNull().unique(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  usedAt: timestamp('used_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});
