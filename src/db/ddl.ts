export const SCHEMA_DDL = `
CREATE TABLE IF NOT EXISTS saas_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code varchar(32) NOT NULL UNIQUE,
  name varchar(120) NOT NULL,
  annual_fee_minor bigint NOT NULL,
  currency varchar(8) NOT NULL DEFAULT 'NGN',
  default_modules jsonb NOT NULL,
  max_members integer NOT NULL DEFAULT 1000,
  max_staff integer NOT NULL DEFAULT 50,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS tenants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug varchar(80) NOT NULL UNIQUE,
  short_code varchar(16) NOT NULL UNIQUE,
  legal_name varchar(200) NOT NULL,
  display_name varchar(160) NOT NULL,
  lifecycle_status varchar(32) NOT NULL DEFAULT 'PROVISIONING',
  saas_plan_id uuid NOT NULL REFERENCES saas_plans(id),
  enabled_modules jsonb NOT NULL,
  max_members integer NOT NULL DEFAULT 1000,
  max_staff integer NOT NULL DEFAULT 50,
  support_tier varchar(32) NOT NULL DEFAULT 'STANDARD',
  timezone varchar(64) NOT NULL DEFAULT 'Africa/Lagos',
  currency varchar(8) NOT NULL DEFAULT 'NGN',
  locale varchar(16) NOT NULL DEFAULT 'en-NG',
  primary_contact_name varchar(160) NOT NULL,
  primary_contact_email varchar(160) NOT NULL,
  primary_contact_phone varchar(40) NOT NULL,
  billing_contact_email varchar(160) NOT NULL,
  licence_start_at timestamptz,
  licence_end_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS tenant_configs (
  tenant_id uuid PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
  branding jsonb NOT NULL,
  membership_policy jsonb NOT NULL,
  reminder_policy jsonb NOT NULL,
  grace_policy jsonb NOT NULL,
  access_policy jsonb NOT NULL,
  hospitality_policy jsonb NOT NULL,
  payment_policy jsonb NOT NULL,
  notification_policy jsonb NOT NULL,
  session_policy jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS saas_invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_ref varchar(64) NOT NULL UNIQUE,
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  term_start timestamptz NOT NULL,
  term_end timestamptz NOT NULL,
  line_items jsonb NOT NULL,
  total_minor bigint NOT NULL,
  paid_minor bigint NOT NULL DEFAULT 0,
  currency varchar(8) NOT NULL DEFAULT 'NGN',
  status varchar(32) NOT NULL DEFAULT 'ISSUED',
  due_at timestamptz NOT NULL,
  issued_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS saas_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  saas_invoice_id uuid NOT NULL REFERENCES saas_invoices(id) ON DELETE CASCADE,
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  payment_ref varchar(64) NOT NULL UNIQUE,
  amount_minor bigint NOT NULL,
  method varchar(40) NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  recorded_by_user_id uuid NOT NULL,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS support_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  platform_user_id uuid NOT NULL,
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  purpose text NOT NULL,
  ticket_ref varchar(80) NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  ended_at timestamptz,
  status varchar(24) NOT NULL DEFAULT 'ACTIVE'
);

CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scope varchar(16) NOT NULL,
  tenant_id uuid REFERENCES tenants(id) ON DELETE CASCADE,
  member_uuid uuid,
  email varchar(160) NOT NULL,
  full_name varchar(160) NOT NULL,
  phone varchar(40),
  password_hash text NOT NULL,
  role varchar(32) NOT NULL,
  custom_permissions jsonb NOT NULL DEFAULT '{"grant":[],"revoke":[]}'::jsonb,
  is_active boolean NOT NULL DEFAULT true,
  mfa_enabled boolean NOT NULL DEFAULT false,
  mfa_secret text,
  last_login_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS users_platform_email_uidx ON users (email) WHERE scope = 'PLATFORM';
CREATE UNIQUE INDEX IF NOT EXISTS users_tenant_email_uidx ON users (tenant_id, email) WHERE scope = 'TENANT';

CREATE TABLE IF NOT EXISTS sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash varchar(128) NOT NULL UNIQUE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tenant_id uuid REFERENCES tenants(id) ON DELETE CASCADE,
  support_session_id uuid REFERENCES support_sessions(id) ON DELETE SET NULL,
  expires_at timestamptz NOT NULL,
  last_active_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash varchar(128) NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS membership_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  code varchar(40) NOT NULL,
  name varchar(120) NOT NULL,
  description text,
  default_credit_threshold_minor bigint,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS membership_categories_tenant_code_uidx
  ON membership_categories (tenant_id, code);

CREATE TABLE IF NOT EXISTS import_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  source_filename varchar(255) NOT NULL,
  file_format varchar(16) NOT NULL,
  status varchar(24) NOT NULL DEFAULT 'PREVIEW',
  total_rows integer NOT NULL DEFAULT 0,
  valid_rows integer NOT NULL DEFAULT 0,
  warning_rows integer NOT NULL DEFAULT 0,
  error_rows integer NOT NULL DEFAULT 0,
  duplicate_rows integer NOT NULL DEFAULT 0,
  imported_count integer NOT NULL DEFAULT 0,
  uploaded_by_user_id uuid NOT NULL,
  committed_by_user_id uuid,
  committed_at timestamptz,
  reconciliation_summary jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  member_id varchar(64) NOT NULL,
  first_name varchar(100) NOT NULL,
  last_name varchar(100) NOT NULL,
  email varchar(160),
  phone varchar(40),
  category_id uuid NOT NULL REFERENCES membership_categories(id),
  standing varchar(24) NOT NULL DEFAULT 'ACTIVE',
  date_joined timestamptz NOT NULL DEFAULT now(),
  address text,
  emergency_contact varchar(200),
  photo_url text,
  credit_threshold_override_minor bigint,
  notification_preferences jsonb NOT NULL DEFAULT '{"inApp":true,"email":true,"sms":false}'::jsonb,
  import_batch_id uuid REFERENCES import_batches(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS members_tenant_member_id_uidx ON members (tenant_id, member_id);
CREATE INDEX IF NOT EXISTS members_tenant_name_idx ON members (tenant_id, last_name, first_name);

CREATE TABLE IF NOT EXISTS member_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  member_uuid uuid NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  changed_by_user_id uuid NOT NULL,
  change_type varchar(48) NOT NULL,
  previous_values jsonb NOT NULL,
  new_values jsonb NOT NULL,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS member_relationships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  sponsor_member_uuid uuid NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  related_member_uuid uuid REFERENCES members(id) ON DELETE SET NULL,
  related_name varchar(160) NOT NULL,
  relationship_type varchar(32) NOT NULL,
  financial_responsibility varchar(16) NOT NULL DEFAULT 'SPONSOR',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS import_rows (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  batch_id uuid NOT NULL REFERENCES import_batches(id) ON DELETE CASCADE,
  row_number integer NOT NULL,
  raw_data jsonb NOT NULL,
  parsed_data jsonb NOT NULL,
  validation_status varchar(24) NOT NULL,
  messages jsonb NOT NULL,
  committed_member_uuid uuid REFERENCES members(id)
);

CREATE TABLE IF NOT EXISTS subscription_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  code varchar(48) NOT NULL,
  name varchar(140) NOT NULL,
  category_id uuid REFERENCES membership_categories(id),
  billing_period varchar(24) NOT NULL,
  duration_days integer NOT NULL,
  fee_minor bigint NOT NULL,
  currency varchar(8) NOT NULL DEFAULT 'NGN',
  renewal_rule varchar(32) NOT NULL DEFAULT 'EXTEND_FROM_EXPIRY',
  effective_from timestamptz NOT NULL DEFAULT now(),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS subscription_plans_tenant_code_uidx
  ON subscription_plans (tenant_id, code);

CREATE TABLE IF NOT EXISTS member_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  member_uuid uuid NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  plan_id uuid NOT NULL REFERENCES subscription_plans(id),
  status varchar(24) NOT NULL,
  fee_snapshot_minor bigint NOT NULL,
  discount_or_override_minor bigint NOT NULL DEFAULT 0,
  override_reason text,
  approved_by_user_id uuid,
  start_date timestamptz NOT NULL,
  expiry_date timestamptz NOT NULL,
  grace_until timestamptz,
  is_current boolean NOT NULL DEFAULT true,
  last_payment_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS subscription_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  member_subscription_id uuid NOT NULL REFERENCES member_subscriptions(id) ON DELETE CASCADE,
  member_uuid uuid NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  event_type varchar(32) NOT NULL,
  previous_status varchar(24),
  new_status varchar(24) NOT NULL,
  previous_expiry timestamptz,
  new_expiry timestamptz,
  payment_id uuid,
  actor_user_id uuid NOT NULL,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS reminder_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  member_subscription_id uuid NOT NULL REFERENCES member_subscriptions(id) ON DELETE CASCADE,
  member_uuid uuid NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  reminder_stage varchar(32) NOT NULL,
  idempotency_key varchar(160) NOT NULL UNIQUE,
  channel varchar(16) NOT NULL,
  notification_id uuid,
  sent_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  payment_ref varchar(80) NOT NULL UNIQUE,
  member_uuid uuid NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  obligation_type varchar(32) NOT NULL,
  obligation_id uuid NOT NULL,
  amount_minor bigint NOT NULL,
  currency varchar(8) NOT NULL DEFAULT 'NGN',
  method varchar(24) NOT NULL,
  provider varchar(32) NOT NULL DEFAULT 'OFFLINE',
  provider_reference varchar(120),
  payer_name varchar(160),
  status varchar(24) NOT NULL DEFAULT 'INITIATED',
  idempotency_key varchar(160) UNIQUE,
  recorded_by_user_id uuid NOT NULL,
  verified_by_user_id uuid,
  verified_at timestamptz,
  verification_source varchar(32),
  notes text,
  metadata jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS receipts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  receipt_ref varchar(80) NOT NULL UNIQUE,
  payment_id uuid NOT NULL UNIQUE REFERENCES payments(id) ON DELETE CASCADE,
  member_uuid uuid NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  obligation_type varchar(32) NOT NULL,
  obligation_summary text NOT NULL,
  amount_minor bigint NOT NULL,
  currency varchar(8) NOT NULL DEFAULT 'NGN',
  payment_method varchar(24) NOT NULL,
  issued_at timestamptz NOT NULL DEFAULT now(),
  issued_by_user_id uuid NOT NULL
);

CREATE TABLE IF NOT EXISTS payment_adjustments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  payment_id uuid NOT NULL REFERENCES payments(id) ON DELETE CASCADE,
  adjustment_type varchar(24) NOT NULL,
  amount_minor bigint NOT NULL,
  reason text NOT NULL,
  actor_user_id uuid NOT NULL,
  approved_by_user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS webhook_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid REFERENCES tenants(id) ON DELETE SET NULL,
  provider varchar(32) NOT NULL,
  event_id varchar(160) NOT NULL,
  event_type varchar(64) NOT NULL,
  payment_ref varchar(80),
  signature_valid boolean NOT NULL,
  processed_status varchar(32) NOT NULL,
  error_message text,
  received_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz
);

CREATE UNIQUE INDEX IF NOT EXISTS webhook_events_provider_event_uidx
  ON webhook_events (provider, event_id);

CREATE TABLE IF NOT EXISTS access_credentials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  member_uuid uuid NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  credential_uid varchar(100) NOT NULL,
  credential_type varchar(24) NOT NULL DEFAULT 'RFID_CARD',
  provider_name varchar(64) NOT NULL DEFAULT 'SIMULATED',
  is_active boolean NOT NULL DEFAULT true,
  assigned_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS access_credentials_tenant_uid_uidx
  ON access_credentials (tenant_id, credential_uid);

CREATE TABLE IF NOT EXISTS access_eligibility_states (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  member_uuid uuid NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  computed_eligibility varchar(24) NOT NULL,
  effective_eligibility varchar(32) NOT NULL,
  basis_summary text NOT NULL,
  sync_state varchar(32) NOT NULL DEFAULT 'NOT_MAPPED',
  provider_reported_state varchar(32),
  last_synced_at timestamptz,
  active_override_id uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS access_eligibility_tenant_member_uidx
  ON access_eligibility_states (tenant_id, member_uuid);

CREATE TABLE IF NOT EXISTS access_overrides (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  member_uuid uuid NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  override_effect varchar(24) NOT NULL,
  reason text NOT NULL,
  effective_from timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  revoked_by_user_id uuid,
  created_by_user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS access_sync_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  member_uuid uuid NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  credential_id uuid REFERENCES access_credentials(id) ON DELETE SET NULL,
  previous_eligibility varchar(32),
  target_eligibility varchar(32) NOT NULL,
  trigger_reason text NOT NULL,
  provider_name varchar(64) NOT NULL,
  status varchar(24) NOT NULL DEFAULT 'PENDING',
  attempt_count integer NOT NULL DEFAULT 0,
  max_attempts integer NOT NULL DEFAULT 3,
  next_retry_at timestamptz,
  provider_request_id varchar(120),
  provider_response_summary text,
  error_message text,
  actor_user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS product_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name varchar(100) NOT NULL,
  kind varchar(24) NOT NULL DEFAULT 'DRINK',
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  category_id uuid NOT NULL REFERENCES product_categories(id),
  sku varchar(48) NOT NULL,
  name varchar(140) NOT NULL,
  description text,
  unit_price_minor bigint NOT NULL,
  currency varchar(8) NOT NULL DEFAULT 'NGN',
  is_available boolean NOT NULL DEFAULT true,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS products_tenant_sku_uidx ON products (tenant_id, sku);

CREATE TABLE IF NOT EXISTS dockets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  docket_ref varchar(64) NOT NULL UNIQUE,
  member_uuid uuid NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  status varchar(32) NOT NULL DEFAULT 'OPEN',
  running_total_minor bigint NOT NULL DEFAULT 0,
  opened_by_user_id uuid NOT NULL,
  opened_at timestamptz NOT NULL DEFAULT now(),
  bill_closure_requested_at timestamptz,
  bill_closure_requested_by_user_id uuid,
  closed_at timestamptz,
  settled_at timestamptz,
  cancel_reason text,
  cancelled_by_user_id uuid,
  operating_date varchar(16) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  order_ref varchar(64) NOT NULL UNIQUE,
  docket_id uuid REFERENCES dockets(id) ON DELETE SET NULL,
  member_uuid uuid NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  is_guest_order boolean NOT NULL DEFAULT false,
  guest_name varchar(160),
  guest_note text,
  waiter_user_id uuid NOT NULL,
  barman_user_id uuid,
  status varchar(24) NOT NULL DEFAULT 'SUBMITTED',
  idempotency_key varchar(160) UNIQUE,
  notes text,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  issued_at timestamptz,
  cancelled_at timestamptz,
  cancel_reason text
);

CREATE TABLE IF NOT EXISTS docket_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  docket_id uuid REFERENCES dockets(id) ON DELETE CASCADE,
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES products(id),
  product_name_snapshot varchar(140) NOT NULL,
  unit_price_snapshot_minor bigint NOT NULL,
  qty_ordered integer NOT NULL,
  qty_issued integer NOT NULL DEFAULT 0,
  line_total_minor bigint NOT NULL DEFAULT 0,
  status varchar(24) NOT NULL DEFAULT 'PENDING',
  adjustment_reason text,
  adjusted_by_user_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS bills (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  bill_ref varchar(64) NOT NULL UNIQUE,
  docket_id uuid NOT NULL REFERENCES dockets(id) ON DELETE CASCADE,
  member_uuid uuid NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  subtotal_minor bigint NOT NULL,
  total_minor bigint NOT NULL,
  verified_paid_minor bigint NOT NULL DEFAULT 0,
  remaining_minor bigint NOT NULL,
  financial_status varchar(24) NOT NULL DEFAULT 'UNPAID',
  generated_by_user_id uuid NOT NULL,
  generated_at timestamptz NOT NULL DEFAULT now(),
  settled_at timestamptz
);

CREATE TABLE IF NOT EXISTS outstanding_balances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  member_uuid uuid NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  bill_id uuid NOT NULL UNIQUE REFERENCES bills(id) ON DELETE CASCADE,
  docket_id uuid NOT NULL REFERENCES dockets(id) ON DELETE CASCADE,
  original_amount_minor bigint NOT NULL,
  verified_paid_minor bigint NOT NULL DEFAULT 0,
  remaining_amount_minor bigint NOT NULL,
  deferral_reason text NOT NULL,
  approved_by_user_id uuid NOT NULL,
  approved_at timestamptz NOT NULL DEFAULT now(),
  status varchar(24) NOT NULL DEFAULT 'OPEN',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS credit_exceptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  member_uuid uuid NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  bill_id uuid NOT NULL REFERENCES bills(id) ON DELETE CASCADE,
  current_exposure_minor bigint NOT NULL,
  requested_deferral_minor bigint NOT NULL,
  threshold_minor bigint NOT NULL,
  reason text NOT NULL,
  approved_by_user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS eod_reconciliations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  operating_date varchar(16) NOT NULL,
  policy_applied varchar(48) NOT NULL,
  operator_user_id uuid NOT NULL,
  open_dockets_count integer NOT NULL,
  awaiting_payment_count integer NOT NULL,
  pending_verification_count integer NOT NULL,
  deferred_balances_total_minor bigint NOT NULL,
  verified_collections_minor bigint NOT NULL,
  item_dispositions jsonb NOT NULL,
  notes text,
  reconciled_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS notification_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  event_code varchar(64) NOT NULL,
  channel varchar(16) NOT NULL,
  subject_template text NOT NULL,
  body_template text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  recipient_user_id uuid,
  member_uuid uuid REFERENCES members(id) ON DELETE CASCADE,
  recipient_address varchar(180) NOT NULL,
  event_code varchar(64) NOT NULL,
  channel varchar(16) NOT NULL,
  title varchar(200) NOT NULL,
  body text NOT NULL,
  entity_type varchar(48),
  entity_id uuid,
  idempotency_key varchar(180) UNIQUE,
  delivery_status varchar(24) NOT NULL DEFAULT 'QUEUED',
  provider_reference varchar(140),
  error_message text,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid REFERENCES tenants(id) ON DELETE SET NULL,
  actor_user_id uuid NOT NULL,
  actor_name varchar(160) NOT NULL,
  actor_role varchar(32) NOT NULL,
  support_session_id uuid,
  category varchar(24) NOT NULL,
  action varchar(80) NOT NULL,
  target_type varchar(48) NOT NULL,
  target_id varchar(80) NOT NULL,
  target_label varchar(200),
  reason text,
  before_state jsonb,
  after_state jsonb,
  ip_address varchar(64),
  created_at timestamptz NOT NULL DEFAULT now()
);
`;

export const RLS_SQL = `-- Club Pro Row-Level Security & Immutability Baseline

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'clubpro_app') THEN
    CREATE ROLE clubpro_app NOLOGIN NOBYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE;
  END IF;
  IF current_user <> 'clubpro_app' THEN
    EXECUTE format('GRANT clubpro_app TO %I', current_user);
  END IF;
END
$$;

GRANT USAGE ON SCHEMA public TO clubpro_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO clubpro_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO clubpro_app;

-- Lock down Supabase PostgREST roles if present (Club Pro only accesses DB server-side)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
    REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON ALL TABLES IN SCHEMA public FROM authenticated;
    REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM authenticated;
  END IF;
END
$$;

-- Enforce append-only immutability on audit_logs
REVOKE UPDATE, DELETE ON public.audit_logs FROM clubpro_app;

CREATE OR REPLACE FUNCTION public.prevent_audit_log_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is immutable and append-only';
END;
$$;

DROP TRIGGER IF EXISTS audit_logs_immutable_trigger ON public.audit_logs;
CREATE TRIGGER audit_logs_immutable_trigger
  BEFORE UPDATE OR DELETE ON public.audit_logs
  FOR EACH ROW EXECUTE FUNCTION public.prevent_audit_log_mutation();

-- Helper functions for tenant & platform context inside RLS policies
CREATE OR REPLACE FUNCTION public.current_app_tenant_id()
RETURNS uuid
LANGUAGE sql
STABLE
SET search_path = pg_catalog
AS $$
  SELECT NULLIF(current_setting('app.tenant_id', true), '')::uuid;
$$;

CREATE OR REPLACE FUNCTION public.is_platform_scope()
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = pg_catalog
AS $$
  SELECT COALESCE(current_setting('app.scope', true), '') = 'platform_admin';
$$;

GRANT EXECUTE ON FUNCTION public.current_app_tenant_id(), public.is_platform_scope() TO clubpro_app;

-- Enable RLS on platform & auth tables (blocks anon/authenticated Data API access; permits scoped clubpro_app)
DO $$
DECLARE
  tbl text;
  platform_tables text[] := ARRAY[
    'saas_plans',
    'tenants',
    'tenant_configs',
    'saas_invoices',
    'saas_payments',
    'support_sessions',
    'users',
    'sessions',
    'password_reset_tokens',
    'webhook_events'
  ];
BEGIN
  FOREACH tbl IN ARRAY platform_tables LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS clubpro_app_policy ON public.%I', tbl);
    EXECUTE format(
      'CREATE POLICY clubpro_app_policy ON public.%I
       FOR ALL TO clubpro_app
       USING (public.is_platform_scope() OR public.current_app_tenant_id() IS NOT NULL)
       WITH CHECK (public.is_platform_scope() OR public.current_app_tenant_id() IS NOT NULL)',
      tbl
    );
  END LOOP;
END
$$;

-- Enable and FORCE RLS on all 29 tenant-owned tables
DO $$
DECLARE
  tbl text;
  tenant_tables text[] := ARRAY[
    'membership_categories',
    'import_batches',
    'members',
    'member_history',
    'member_relationships',
    'import_rows',
    'subscription_plans',
    'member_subscriptions',
    'subscription_events',
    'reminder_logs',
    'payments',
    'receipts',
    'payment_adjustments',
    'access_credentials',
    'access_eligibility_states',
    'access_overrides',
    'access_sync_events',
    'product_categories',
    'products',
    'dockets',
    'orders',
    'docket_lines',
    'bills',
    'outstanding_balances',
    'credit_exceptions',
    'eod_reconciliations',
    'notification_templates',
    'notifications',
    'audit_logs'
  ];
BEGIN
  FOREACH tbl IN ARRAY tenant_tables LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_policy ON public.%I', tbl);
    EXECUTE format(
      'CREATE POLICY tenant_isolation_policy ON public.%I
       FOR ALL TO clubpro_app
       USING (public.is_platform_scope() OR tenant_id = public.current_app_tenant_id())
       WITH CHECK (public.is_platform_scope() OR tenant_id = public.current_app_tenant_id())',
      tbl
    );
  END LOOP;
END
$$;
`;

export function loadRlsSql(): string {
  return RLS_SQL;
}
