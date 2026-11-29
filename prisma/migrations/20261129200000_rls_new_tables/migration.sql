-- Extend the tenant-isolation RLS pattern (see 20260620170000_rls_policies) to the
-- tenant tables added since: Company Brain, Goals, Webhooks, Outputs, Usage ledger,
-- Activity, Recruitment, Wallet. Same SAFE policy: permissive when no tenant is
-- pinned (so un-wrapped queries behave as before), enforced inside a withTenant
-- transaction that SET LOCAL app.current_tenant_id. FORCE so the app role is
-- subject to it too.
DO $$
DECLARE
  t text;
  tables text[] := ARRAY[
    'KnowledgeItem','Goal','Webhook','AgentOutput','JobProposal',
    'UsageEvent','ActivityEvent','Wallet','WalletTransaction'
  ];
  cond text := $c$(
    current_setting('app.current_tenant_id', true) IS NULL
    OR current_setting('app.current_tenant_id', true) = ''
    OR "companyId" = current_setting('app.current_tenant_id', true)
  )$c$;
BEGIN
  FOREACH t IN ARRAY tables LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I USING %s WITH CHECK %s',
      t, cond, cond
    );
  END LOOP;
END $$;
