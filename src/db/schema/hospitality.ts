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
} from 'drizzle-orm/pg-core';
import { tenants } from './platform';
import { members } from './membership';

export type DocketStatus =
  | 'OPEN'
  | 'BILL_CLOSURE_REQUESTED'
  | 'AWAITING_PAYMENT'
  | 'PAYMENT_VERIFICATION'
  | 'PENDING_PAYMENT'
  | 'PARTIALLY_PAID'
  | 'SETTLED'
  | 'CANCELLED';

export type OrderStatus = 'SUBMITTED' | 'ISSUED' | 'PARTIALLY_ISSUED' | 'CANCELLED';

export type EodItemDisposition = {
  docketId: string;
  docketRef: string;
  status: string;
  disposition: 'CARRY_FORWARD' | 'ESCALATED' | 'BILLED' | 'SUPERVISOR_REVIEW';
  note: string;
};

export const productCategories = pgTable('product_categories', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id')
    .notNull()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  name: varchar('name', { length: 100 }).notNull(),
  kind: varchar('kind', { length: 24 }).notNull().default('DRINK'),
  sortOrder: integer('sort_order').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const products = pgTable(
  'products',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => productCategories.id),
    sku: varchar('sku', { length: 48 }).notNull(),
    name: varchar('name', { length: 140 }).notNull(),
    description: text('description'),
    unitPriceMinor: bigint('unit_price_minor', { mode: 'number' }).notNull(),
    currency: varchar('currency', { length: 8 }).notNull().default('NGN'),
    isAvailable: boolean('is_available').notNull().default(true),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('products_tenant_sku_uidx').on(table.tenantId, table.sku)]
);

export const dockets = pgTable('dockets', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id')
    .notNull()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  docketRef: varchar('docket_ref', { length: 64 }).notNull().unique(),
  memberUuid: uuid('member_uuid')
    .notNull()
    .references(() => members.id, { onDelete: 'cascade' }),
  status: varchar('status', { length: 32 }).$type<DocketStatus>().notNull().default('OPEN'),
  runningTotalMinor: bigint('running_total_minor', { mode: 'number' }).notNull().default(0),
  openedByUserId: uuid('opened_by_user_id').notNull(),
  openedAt: timestamp('opened_at', { withTimezone: true }).defaultNow().notNull(),
  billClosureRequestedAt: timestamp('bill_closure_requested_at', { withTimezone: true }),
  billClosureRequestedByUserId: uuid('bill_closure_requested_by_user_id'),
  closedAt: timestamp('closed_at', { withTimezone: true }),
  settledAt: timestamp('settled_at', { withTimezone: true }),
  cancelReason: text('cancel_reason'),
  cancelledByUserId: uuid('cancelled_by_user_id'),
  operatingDate: varchar('operating_date', { length: 16 }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const orders = pgTable('orders', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id')
    .notNull()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  orderRef: varchar('order_ref', { length: 64 }).notNull().unique(),
  docketId: uuid('docket_id').references(() => dockets.id, { onDelete: 'set null' }),
  memberUuid: uuid('member_uuid')
    .notNull()
    .references(() => members.id, { onDelete: 'cascade' }),
  isGuestOrder: boolean('is_guest_order').notNull().default(false),
  guestName: varchar('guest_name', { length: 160 }),
  guestNote: text('guest_note'),
  waiterUserId: uuid('waiter_user_id').notNull(),
  barmanUserId: uuid('barman_user_id'),
  status: varchar('status', { length: 24 }).$type<OrderStatus>().notNull().default('SUBMITTED'),
  idempotencyKey: varchar('idempotency_key', { length: 160 }).unique(),
  notes: text('notes'),
  submittedAt: timestamp('submitted_at', { withTimezone: true }).defaultNow().notNull(),
  issuedAt: timestamp('issued_at', { withTimezone: true }),
  cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
  cancelReason: text('cancel_reason'),
});

export const docketLines = pgTable('docket_lines', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id')
    .notNull()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  docketId: uuid('docket_id').references(() => dockets.id, { onDelete: 'cascade' }),
  orderId: uuid('order_id')
    .notNull()
    .references(() => orders.id, { onDelete: 'cascade' }),
  productId: uuid('product_id')
    .notNull()
    .references(() => products.id),
  productNameSnapshot: varchar('product_name_snapshot', { length: 140 }).notNull(),
  unitPriceSnapshotMinor: bigint('unit_price_snapshot_minor', { mode: 'number' }).notNull(),
  qtyOrdered: integer('qty_ordered').notNull(),
  qtyIssued: integer('qty_issued').notNull().default(0),
  lineTotalMinor: bigint('line_total_minor', { mode: 'number' }).notNull().default(0),
  status: varchar('status', { length: 24 }).notNull().default('PENDING'),
  adjustmentReason: text('adjustment_reason'),
  adjustedByUserId: uuid('adjusted_by_user_id'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const bills = pgTable('bills', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id')
    .notNull()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  billRef: varchar('bill_ref', { length: 64 }).notNull().unique(),
  docketId: uuid('docket_id')
    .notNull()
    .references(() => dockets.id, { onDelete: 'cascade' }),
  memberUuid: uuid('member_uuid')
    .notNull()
    .references(() => members.id, { onDelete: 'cascade' }),
  subtotalMinor: bigint('subtotal_minor', { mode: 'number' }).notNull(),
  totalMinor: bigint('total_minor', { mode: 'number' }).notNull(),
  verifiedPaidMinor: bigint('verified_paid_minor', { mode: 'number' }).notNull().default(0),
  remainingMinor: bigint('remaining_minor', { mode: 'number' }).notNull(),
  financialStatus: varchar('financial_status', { length: 24 }).notNull().default('UNPAID'),
  generatedByUserId: uuid('generated_by_user_id').notNull(),
  generatedAt: timestamp('generated_at', { withTimezone: true }).defaultNow().notNull(),
  settledAt: timestamp('settled_at', { withTimezone: true }),
});

export const outstandingBalances = pgTable('outstanding_balances', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id')
    .notNull()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  memberUuid: uuid('member_uuid')
    .notNull()
    .references(() => members.id, { onDelete: 'cascade' }),
  billId: uuid('bill_id')
    .notNull()
    .unique()
    .references(() => bills.id, { onDelete: 'cascade' }),
  docketId: uuid('docket_id')
    .notNull()
    .references(() => dockets.id, { onDelete: 'cascade' }),
  originalAmountMinor: bigint('original_amount_minor', { mode: 'number' }).notNull(),
  verifiedPaidMinor: bigint('verified_paid_minor', { mode: 'number' }).notNull().default(0),
  remainingAmountMinor: bigint('remaining_amount_minor', { mode: 'number' }).notNull(),
  deferralReason: text('deferral_reason').notNull(),
  approvedByUserId: uuid('approved_by_user_id').notNull(),
  approvedAt: timestamp('approved_at', { withTimezone: true }).defaultNow().notNull(),
  status: varchar('status', { length: 24 }).notNull().default('OPEN'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const creditExceptions = pgTable('credit_exceptions', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id')
    .notNull()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  memberUuid: uuid('member_uuid')
    .notNull()
    .references(() => members.id, { onDelete: 'cascade' }),
  billId: uuid('bill_id')
    .notNull()
    .references(() => bills.id, { onDelete: 'cascade' }),
  currentExposureMinor: bigint('current_exposure_minor', { mode: 'number' }).notNull(),
  requestedDeferralMinor: bigint('requested_deferral_minor', { mode: 'number' }).notNull(),
  thresholdMinor: bigint('threshold_minor', { mode: 'number' }).notNull(),
  reason: text('reason').notNull(),
  approvedByUserId: uuid('approved_by_user_id').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const eodReconciliations = pgTable('eod_reconciliations', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id')
    .notNull()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  operatingDate: varchar('operating_date', { length: 16 }).notNull(),
  policyApplied: varchar('policy_applied', { length: 48 }).notNull(),
  operatorUserId: uuid('operator_user_id').notNull(),
  openDocketsCount: integer('open_dockets_count').notNull(),
  awaitingPaymentCount: integer('awaiting_payment_count').notNull(),
  pendingVerificationCount: integer('pending_verification_count').notNull(),
  deferredBalancesTotalMinor: bigint('deferred_balances_total_minor', { mode: 'number' }).notNull(),
  verifiedCollectionsMinor: bigint('verified_collections_minor', { mode: 'number' }).notNull(),
  itemDispositions: jsonb('item_dispositions').$type<EodItemDisposition[]>().notNull(),
  notes: text('notes'),
  reconciledAt: timestamp('reconciled_at', { withTimezone: true }).defaultNow().notNull(),
});
