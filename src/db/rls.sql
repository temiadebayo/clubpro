-- Club Pro Row-Level Security & Immutability Baseline

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'clubpro_app') THEN
    CREATE ROLE clubpro_app NOLOGIN NOBYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE;
  END IF;
END
$$;

GRANT USAGE ON SCHEMA public TO clubpro_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO clubpro_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO clubpro_app;

-- Enforce append-only immutability on audit_logs
REVOKE UPDATE, DELETE ON audit_logs FROM clubpro_app;

CREATE OR REPLACE FUNCTION prevent_audit_log_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is immutable and append-only';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS audit_logs_immutable_trigger ON audit_logs;
CREATE TRIGGER audit_logs_immutable_trigger
  BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION prevent_audit_log_mutation();

-- Helper function to check tenant context cleanly inside RLS policies
CREATE OR REPLACE FUNCTION current_app_tenant_id()
RETURNS uuid AS $$
  SELECT NULLIF(current_setting('app.tenant_id', true), '')::uuid;
$$ LANGUAGE sql STABLE;

CREATE OR REPLACE FUNCTION is_platform_scope()
RETURNS boolean AS $$
  SELECT COALESCE(current_setting('app.scope', true), '') = 'platform_admin';
$$ LANGUAGE sql STABLE;

-- Enable and FORCE RLS on all tenant-owned tables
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
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_policy ON %I', tbl);
    EXECUTE format(
      'CREATE POLICY tenant_isolation_policy ON %I
       USING (is_platform_scope() OR tenant_id = current_app_tenant_id())
       WITH CHECK (is_platform_scope() OR tenant_id = current_app_tenant_id())',
      tbl
    );
  END LOOP;
END
$$;
