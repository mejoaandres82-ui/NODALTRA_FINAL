\set ON_ERROR_STOP on
DO $$
DECLARE
  v_permissions integer;
  v_table text;
BEGIN
  IF NOT has_schema_privilege('nodaltra_api_runtime','onboarding','USAGE') THEN
    RAISE EXCEPTION 'API runtime is missing onboarding schema usage';
  END IF;

  FOREACH v_table IN ARRAY ARRAY[
    'onboarding.onboarding_cases',
    'onboarding.onboarding_requirements',
    'onboarding.opening_balance_batches',
    'onboarding.migration_batches',
    'onboarding.migration_reconciliations',
    'onboarding.external_registrations',
    'onboarding.business_flow_mappings'
  ] LOOP
    IF NOT has_table_privilege('nodaltra_api_runtime',v_table,'SELECT') THEN
      RAISE EXCEPTION 'API runtime is missing scoped SELECT on %',v_table;
    END IF;
  END LOOP;

  IF NOT has_column_privilege('nodaltra_api_runtime','onboarding.onboarding_cases','business_start_date','UPDATE')
     OR has_column_privilege('nodaltra_api_runtime','onboarding.onboarding_cases','status','UPDATE')
     OR has_column_privilege('nodaltra_api_runtime','onboarding.onboarding_cases','approved_by','UPDATE')
     OR has_column_privilege('nodaltra_api_runtime','onboarding.onboarding_cases','activated_at','UPDATE')
     OR has_column_privilege('nodaltra_api_runtime','onboarding.onboarding_cases','accounting_framework','UPDATE') THEN
    RAISE EXCEPTION 'Onboarding case update privileges are broader than the editable draft fields';
  END IF;

  IF NOT has_column_privilege('nodaltra_api_runtime','onboarding.onboarding_requirements','status','UPDATE')
     OR has_column_privilege('nodaltra_api_runtime','onboarding.onboarding_requirements','verified_by','UPDATE')
     OR has_column_privilege('nodaltra_api_runtime','onboarding.onboarding_requirements','verified_at','UPDATE') THEN
    RAISE EXCEPTION 'Requirement evidence submit permissions can alter professional verification fields';
  END IF;

  IF has_column_privilege('nodaltra_api_runtime','onboarding.external_registrations','verified_by','INSERT')
     OR has_column_privilege('nodaltra_api_runtime','onboarding.external_registrations','verified_at','INSERT')
     OR has_column_privilege('nodaltra_api_runtime','onboarding.external_registrations','secure_vault_reference','INSERT') THEN
    RAISE EXCEPTION 'API runtime may write registration verification or vault secrets';
  END IF;

  IF has_column_privilege('nodaltra_api_runtime','onboarding.business_flow_mappings','approved_by','INSERT')
     OR has_column_privilege('nodaltra_api_runtime','onboarding.business_flow_mappings','target_account_id','INSERT')
     OR has_column_privilege('nodaltra_api_runtime','onboarding.business_flow_mappings','status','UPDATE') THEN
    RAISE EXCEPTION 'API runtime may approve or assign accounting flow targets';
  END IF;

  IF has_column_privilege('nodaltra_api_runtime','onboarding.opening_balance_batches','posted_journal_entry_id','INSERT')
     OR has_column_privilege('nodaltra_api_runtime','onboarding.opening_balance_batches','approved_by','INSERT')
     OR has_column_privilege('nodaltra_api_runtime','onboarding.opening_balance_batches','status','UPDATE') THEN
    RAISE EXCEPTION 'API runtime may approve or post opening balances';
  END IF;

  IF has_table_privilege('nodaltra_api_runtime','onboarding.accounting_templates','SELECT')
     OR has_table_privilege('nodaltra_api_runtime','onboarding.accounting_templates','INSERT')
     OR has_table_privilege('nodaltra_api_runtime','onboarding.accounting_templates','UPDATE')
     OR has_table_privilege('nodaltra_api_runtime','onboarding.accounting_templates','DELETE') THEN
    RAISE EXCEPTION 'Accounting template catalog must remain denied to runtime until its review workflow ships';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='onboarding' AND c.relname='onboarding_cases'
      AND c.relrowsecurity AND c.relforcerowsecurity
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='onboarding' AND c.relname='business_flow_mappings'
      AND c.relrowsecurity AND c.relforcerowsecurity
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='onboarding' AND c.relname='external_registrations'
      AND c.relrowsecurity AND c.relforcerowsecurity
  ) THEN
    RAISE EXCEPTION 'M28 runtime tables must retain RLS and FORCE RLS';
  END IF;

  SELECT count(*) INTO v_permissions
  FROM security.role_permissions
  WHERE (role_key='accountant' AND permission_key IN (
    'onboarding.read','onboarding.case.create','onboarding.case.update',
    'onboarding.evidence.submit','onboarding.opening_batch.create',
    'onboarding.registration.write','onboarding.flow.write'
  )) OR (role_key='reviewer' AND permission_key IN ('onboarding.read','onboarding.review'))
     OR (role_key='auditor' AND permission_key='onboarding.read');

  IF v_permissions <> 10 THEN
    RAISE EXCEPTION 'Expected 10 scoped M28 permissions for accountant/reviewer/auditor, found %',v_permissions;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid='onboarding.opening_balance_batches'::regclass
      AND conname='fk_opening_balance_batches_external_reference'
  ) THEN
    RAISE EXCEPTION 'Opening batches are missing the customer-managed source reference FK';
  END IF;

  RAISE NOTICE 'ONBOARDING_RUNTIME_PRIVILEGES=PASS (role permissions %, draft-only financial controls enforced)',v_permissions;
END $$;
