-- Club Pro Row-Level Security & Immutability Baseline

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
