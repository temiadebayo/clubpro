import {
  pgTable,
  uuid,
  varchar,
  text,
  integer,
  bigint,
  boolean,
  timestamp,
  jsonb,
  uniqueIndex,
  index,
} from 'drizzle-orm/pg-core';
import { tenants } from './platform';

export type MemberStanding = 'ACTIVE' | 'SUSPENDED' | 'INACTIVE' | 'DECEASED' | 'RESIGNED';

export type NotificationPreferences = {
  inApp: boolean;
  email: boolean;
  sms: boolean;
};

export const membershipCategories = pgTable(
  'membership_categories',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    code: varchar('code', { length: 40 }).notNull(),
    name: varchar('name', { length: 120 }).notNull(),
    description: text('description'),
    defaultCreditThresholdMinor: bigint('default_credit_threshold_minor', { mode: 'number' }),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('membership_categories_tenant_code_uidx').on(table.tenantId, table.code)]
);

export const importBatches = pgTable('import_batches', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id')
    .notNull()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  sourceFilename: varchar('source_filename', { length: 255 }).notNull(),
  fileFormat: varchar('file_format', { length: 16 }).notNull(),
  status: varchar('status', { length: 24 }).notNull().default('PREVIEW'),
  totalRows: integer('total_rows').notNull().default(0),
  validRows: integer('valid_rows').notNull().default(0),
  warningRows: integer('warning_rows').notNull().default(0),
  errorRows: integer('error_rows').notNull().default(0),
  duplicateRows: integer('duplicate_rows').notNull().default(0),
  importedCount: integer('imported_count').notNull().default(0),
  uploadedByUserId: uuid('uploaded_by_user_id').notNull(),
  committedByUserId: uuid('committed_by_user_id'),
  committedAt: timestamp('committed_at', { withTimezone: true }),
  reconciliationSummary: jsonb('reconciliation_summary').$type<Record<string, unknown>>(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const members = pgTable(
  'members',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    memberId: varchar('member_id', { length: 64 }).notNull(),
    firstName: varchar('first_name', { length: 100 }).notNull(),
    lastName: varchar('last_name', { length: 100 }).notNull(),
    email: varchar('email', { length: 160 }),
    phone: varchar('phone', { length: 40 }),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => membershipCategories.id),
    standing: varchar('standing', { length: 24 })
      .$type<MemberStanding>()
      .notNull()
      .default('ACTIVE'),
    dateJoined: timestamp('date_joined', { withTimezone: true }).defaultNow().notNull(),
    address: text('address'),
    emergencyContact: varchar('emergency_contact', { length: 200 }),
    photoUrl: text('photo_url'),
    creditThresholdOverrideMinor: bigint('credit_threshold_override_minor', { mode: 'number' }),
    notificationPreferences: jsonb('notification_preferences')
      .$type<NotificationPreferences>()
      .notNull()
      .default({ inApp: true, email: true, sms: false }),
    importBatchId: uuid('import_batch_id').references(() => importBatches.id),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('members_tenant_member_id_uidx').on(table.tenantId, table.memberId),
    index('members_tenant_name_idx').on(table.tenantId, table.lastName, table.firstName),
  ]
);

export const memberHistory = pgTable('member_history', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id')
    .notNull()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  memberUuid: uuid('member_uuid')
    .notNull()
    .references(() => members.id, { onDelete: 'cascade' }),
  changedByUserId: uuid('changed_by_user_id').notNull(),
  changeType: varchar('change_type', { length: 48 }).notNull(),
  previousValues: jsonb('previous_values').$type<Record<string, unknown>>().notNull(),
  newValues: jsonb('new_values').$type<Record<string, unknown>>().notNull(),
  reason: text('reason'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const memberRelationships = pgTable('member_relationships', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id')
    .notNull()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  sponsorMemberUuid: uuid('sponsor_member_uuid')
    .notNull()
    .references(() => members.id, { onDelete: 'cascade' }),
  relatedMemberUuid: uuid('related_member_uuid').references(() => members.id, {
    onDelete: 'set null',
  }),
  relatedName: varchar('related_name', { length: 160 }).notNull(),
  relationshipType: varchar('relationship_type', { length: 32 }).notNull(),
  financialResponsibility: varchar('financial_responsibility', { length: 16 })
    .notNull()
    .default('SPONSOR'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const importRows = pgTable('import_rows', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id')
    .notNull()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  batchId: uuid('batch_id')
    .notNull()
    .references(() => importBatches.id, { onDelete: 'cascade' }),
  rowNumber: integer('row_number').notNull(),
  rawData: jsonb('raw_data').$type<Record<string, unknown>>().notNull(),
  parsedData: jsonb('parsed_data').$type<Record<string, unknown>>().notNull(),
  validationStatus: varchar('validation_status', { length: 24 }).notNull(),
  messages: jsonb('messages').$type<string[]>().notNull(),
  committedMemberUuid: uuid('committed_member_uuid').references(() => members.id),
});
