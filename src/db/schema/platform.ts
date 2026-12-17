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
} from 'drizzle-orm/pg-core';

export type ModuleKey =
  | 'membership'
  | 'subscriptions'
  | 'payments'
  | 'access_control'
  | 'hospitality'
  | 'member_portal'
  | 'notifications'
  | 'reporting';

export type TenantLifecycleStatus =
  | 'PROVISIONING'
  | 'PILOT_TRIAL'
  | 'ACTIVE'
  | 'PAST_DUE'
  | 'RESTRICTED'
  | 'SUSPENDED'
  | 'OFFBOARDING'
  | 'ARCHIVED';

export type SaasPlanCode = 'CORE' | 'PROFESSIONAL' | 'ENTERPRISE';

export type SaasInvoiceLineItem = {
  type: 'ANNUAL_LICENCE' | 'ONBOARDING' | 'MIGRATION' | 'INTEGRATION' | 'SUPPORT' | 'MODULE';
  description: string;
  amountMinor: number;
};

export type TenantBrandingConfig = {
  logoText: string;
  primaryColor: string;
  accentColor: string;
  supportEmail: string;
  supportPhone: string;
  address: string;
};

export type MembershipPolicyConfig = {
  allowSelfProfileEditFields: string[];
  allowDependants: boolean;
  requireMemberIdPrefix?: string;
};

export type ReminderPolicyConfig = {
  initialDaysBefore: number;
  weeklyStartDaysBefore: number;
  dailyStartDaysBefore: number;
  channels: Array<'IN_APP' | 'EMAIL' | 'SMS'>;
  approved: boolean;
  approvedAt: string | null;
  approvedBy: string | null;
};

export type GracePolicyConfig = {
  durationHours: number;
  eligibleCategoryCodes: string[];
  permitAccessDuringGrace: boolean;
  approved: boolean;
  approvedAt: string | null;
  approvedBy: string | null;
};

export type AccessStateMap = {
  ACTIVE: 'PERMITTED' | 'RESTRICTED';
  EXPIRING_SOON: 'PERMITTED' | 'RESTRICTED';
  PENDING_PAYMENT: 'USE_PRIOR' | 'PERMITTED' | 'RESTRICTED';
  EXPIRED: 'PERMITTED' | 'RESTRICTED';
  GRACE_PERIOD: 'PERMITTED' | 'RESTRICTED';
  SUSPENDED: 'PERMITTED' | 'RESTRICTED';
  EXEMPTED: 'PERMITTED' | 'RESTRICTED';
};

export type AccessPolicyConfig = {
  stateAccessMap: AccessStateMap;
  providerType: 'SIMULATED' | 'WEBHOOK_REST' | 'MANUAL_FALLBACK';
  providerConfig: {
    endpointUrl?: string;
    vendorName?: string;
  };
  simulateFailure: boolean;
};

export type HospitalityPolicyConfig = {
  allowMultipleOpenDockets: boolean;
  defaultCreditThresholdMinor: number;
  warningThresholdPercent: number;
  requireDualControlPaymentVerification: boolean;
  acceptedPaymentMethods: Array<'CASH' | 'POS_CARD' | 'BANK_TRANSFER' | 'ONLINE_GATEWAY'>;
  eodCloseTime: string;
  eodOpenTabPolicy: 'SUPERVISOR_REVIEW' | 'CARRY_FORWARD' | 'REQUIRE_BILL_OR_DEFER';
  approved: boolean;
  approvedAt: string | null;
  approvedBy: string | null;
};

export type PaymentPolicyConfig = {
  gatewayProvider: 'SANDBOX' | 'PAYSTACK';
  acceptedOfflineMethods: Array<'CASH' | 'POS_CARD' | 'BANK_TRANSFER'>;
};

export type NotificationPolicyConfig = {
  enabledChannels: Array<'IN_APP' | 'EMAIL' | 'SMS'>;
  emailSenderName: string;
  smsSenderId: string;
};

export type SessionPolicyConfig = {
  idleTimeoutMinutes: number;
  absoluteTimeoutHours: number;
  requireMfaForPrivileged: boolean;
};

export const saasPlans = pgTable('saas_plans', {
  id: uuid('id').defaultRandom().primaryKey(),
  code: varchar('code', { length: 32 }).notNull().unique(),
  name: varchar('name', { length: 120 }).notNull(),
  annualFeeMinor: bigint('annual_fee_minor', { mode: 'number' }).notNull(),
  currency: varchar('currency', { length: 8 }).notNull().default('NGN'),
  defaultModules: jsonb('default_modules').$type<ModuleKey[]>().notNull(),
  maxMembers: integer('max_members').notNull().default(1000),
  maxStaff: integer('max_staff').notNull().default(50),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const tenants = pgTable('tenants', {
  id: uuid('id').defaultRandom().primaryKey(),
  slug: varchar('slug', { length: 80 }).notNull().unique(),
  shortCode: varchar('short_code', { length: 16 }).notNull().unique(),
  legalName: varchar('legal_name', { length: 200 }).notNull(),
  displayName: varchar('display_name', { length: 160 }).notNull(),
  lifecycleStatus: varchar('lifecycle_status', { length: 32 })
    .$type<TenantLifecycleStatus>()
    .notNull()
    .default('PROVISIONING'),
  saasPlanId: uuid('saas_plan_id')
    .notNull()
    .references(() => saasPlans.id),
  enabledModules: jsonb('enabled_modules').$type<ModuleKey[]>().notNull(),
  maxMembers: integer('max_members').notNull().default(1000),
  maxStaff: integer('max_staff').notNull().default(50),
  supportTier: varchar('support_tier', { length: 32 }).notNull().default('STANDARD'),
  timezone: varchar('timezone', { length: 64 }).notNull().default('Africa/Lagos'),
  currency: varchar('currency', { length: 8 }).notNull().default('NGN'),
  locale: varchar('locale', { length: 16 }).notNull().default('en-NG'),
  primaryContactName: varchar('primary_contact_name', { length: 160 }).notNull(),
  primaryContactEmail: varchar('primary_contact_email', { length: 160 }).notNull(),
  primaryContactPhone: varchar('primary_contact_phone', { length: 40 }).notNull(),
  billingContactEmail: varchar('billing_contact_email', { length: 160 }).notNull(),
  licenceStartAt: timestamp('licence_start_at', { withTimezone: true }),
  licenceEndAt: timestamp('licence_end_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const tenantConfigs = pgTable('tenant_configs', {
  tenantId: uuid('tenant_id')
    .primaryKey()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  branding: jsonb('branding').$type<TenantBrandingConfig>().notNull(),
  membershipPolicy: jsonb('membership_policy').$type<MembershipPolicyConfig>().notNull(),
  reminderPolicy: jsonb('reminder_policy').$type<ReminderPolicyConfig>().notNull(),
  gracePolicy: jsonb('grace_policy').$type<GracePolicyConfig>().notNull(),
  accessPolicy: jsonb('access_policy').$type<AccessPolicyConfig>().notNull(),
  hospitalityPolicy: jsonb('hospitality_policy').$type<HospitalityPolicyConfig>().notNull(),
  paymentPolicy: jsonb('payment_policy').$type<PaymentPolicyConfig>().notNull(),
  notificationPolicy: jsonb('notification_policy').$type<NotificationPolicyConfig>().notNull(),
  sessionPolicy: jsonb('session_policy').$type<SessionPolicyConfig>().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const saasInvoices = pgTable('saas_invoices', {
  id: uuid('id').defaultRandom().primaryKey(),
  invoiceRef: varchar('invoice_ref', { length: 64 }).notNull().unique(),
  tenantId: uuid('tenant_id')
    .notNull()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  termStart: timestamp('term_start', { withTimezone: true }).notNull(),
  termEnd: timestamp('term_end', { withTimezone: true }).notNull(),
  lineItems: jsonb('line_items').$type<SaasInvoiceLineItem[]>().notNull(),
  totalMinor: bigint('total_minor', { mode: 'number' }).notNull(),
  paidMinor: bigint('paid_minor', { mode: 'number' }).notNull().default(0),
  currency: varchar('currency', { length: 8 }).notNull().default('NGN'),
  status: varchar('status', { length: 32 }).notNull().default('ISSUED'),
  dueAt: timestamp('due_at', { withTimezone: true }).notNull(),
  issuedAt: timestamp('issued_at', { withTimezone: true }).defaultNow().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const saasPayments = pgTable('saas_payments', {
  id: uuid('id').defaultRandom().primaryKey(),
  saasInvoiceId: uuid('saas_invoice_id')
    .notNull()
    .references(() => saasInvoices.id, { onDelete: 'cascade' }),
  tenantId: uuid('tenant_id')
    .notNull()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  paymentRef: varchar('payment_ref', { length: 64 }).notNull().unique(),
  amountMinor: bigint('amount_minor', { mode: 'number' }).notNull(),
  method: varchar('method', { length: 40 }).notNull(),
  receivedAt: timestamp('received_at', { withTimezone: true }).defaultNow().notNull(),
  recordedByUserId: uuid('recorded_by_user_id').notNull(),
  notes: text('notes'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const supportSessions = pgTable('support_sessions', {
  id: uuid('id').defaultRandom().primaryKey(),
  platformUserId: uuid('platform_user_id').notNull(),
  tenantId: uuid('tenant_id')
    .notNull()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  purpose: text('purpose').notNull(),
  ticketRef: varchar('ticket_ref', { length: 80 }).notNull(),
  startedAt: timestamp('started_at', { withTimezone: true }).defaultNow().notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  endedAt: timestamp('ended_at', { withTimezone: true }),
  status: varchar('status', { length: 24 }).notNull().default('ACTIVE'),
});
