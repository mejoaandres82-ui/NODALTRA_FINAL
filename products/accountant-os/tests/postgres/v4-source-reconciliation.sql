\set ON_ERROR_STOP on
-- Structural and RLS checks for source-to-consolidated v4 reconciliation.
DO $$
DECLARE
  v_rls integer;
  v_columns integer;
  v_indexes integer;
  v_policy integer;
BEGIN
  SELECT count(*) INTO v_rls
  FROM (VALUES
    ('platform_update','coverage_profiles'),
    ('platform_update','entity_coverage_profiles'),
    ('platform_update','source_subscriptions'),
    ('platform_update','change_cases'),
    ('platform_update','impact_assessments'),
    ('platform_update','update_packages'),
    ('platform_update','update_test_runs'),
    ('platform_update','update_approvals'),
    ('platform_update','deployments'),
    ('platform_update','parameter_versions'),
    ('platform_update','component_pins'),
    ('onboarding','onboarding_cases'),
    ('onboarding','accounting_books'),
    ('onboarding','accounting_templates'),
    ('onboarding','chart_account_mappings'),
    ('onboarding','migration_batches'),
    ('onboarding','opening_balance_batches'),
    ('onboarding','opening_balance_lines'),
    ('onboarding','opening_subledger_items'),
    ('onboarding','opening_bank_positions'),
    ('onboarding','opening_inventory_positions'),
    ('onboarding','opening_asset_positions'),
    ('onboarding','opening_debt_positions'),
    ('onboarding','opening_payroll_positions'),
    ('onboarding','opening_tax_positions'),
    ('onboarding','opening_equity_positions'),
    ('onboarding','opening_estimate_positions'),
    ('onboarding','migration_reconciliations'),
    ('onboarding','readiness_checks')
  ) AS expected(schema_name,table_name)
  JOIN pg_namespace n ON n.nspname=expected.schema_name
  JOIN pg_class c ON c.relnamespace=n.oid AND c.relname=expected.table_name
  WHERE c.relrowsecurity AND c.relforcerowsecurity;

  IF v_rls <> 29 THEN
    RAISE EXCEPTION 'Expected RLS + FORCE RLS on 29 M27/M28 tenant tables, found %',v_rls;
  END IF;

  SELECT count(*) INTO v_columns
  FROM (VALUES
    ('onboarding','opening_subledger_items','tax_amount'),
    ('onboarding','opening_subledger_items','source_application_snapshot'),
    ('onboarding','opening_bank_positions','as_of_date'),
    ('onboarding','opening_bank_positions','ledger_balance'),
    ('onboarding','opening_bank_positions','deposits_in_transit'),
    ('onboarding','opening_bank_positions','outstanding_payments'),
    ('onboarding','opening_bank_positions','statement_document_id'),
    ('onboarding','opening_bank_positions','reconciliation_payload'),
    ('onboarding','opening_inventory_positions','item_id'),
    ('onboarding','opening_inventory_positions','warehouse_id'),
    ('onboarding','opening_inventory_positions','lot_reference'),
    ('onboarding','opening_inventory_positions','expires_on'),
    ('onboarding','opening_inventory_positions','extended_cost'),
    ('onboarding','opening_inventory_positions','count_document_id'),
    ('onboarding','opening_inventory_positions','counted_at'),
    ('onboarding','opening_inventory_positions','approved_by'),
    ('onboarding','opening_asset_positions','fixed_asset_id'),
    ('onboarding','opening_asset_positions','as_of_date'),
    ('onboarding','opening_asset_positions','historical_cost'),
    ('onboarding','opening_asset_positions','accumulated_depreciation_book'),
    ('onboarding','opening_asset_positions','impairment_book'),
    ('onboarding','opening_asset_positions','net_book_value'),
    ('onboarding','opening_asset_positions','remaining_useful_life_months'),
    ('onboarding','opening_asset_positions','tax_basis'),
    ('onboarding','opening_asset_positions','schedule_snapshot'),
    ('onboarding','opening_debt_positions','counterparty_id'),
    ('onboarding','opening_debt_positions','contract_document_id'),
    ('onboarding','opening_debt_positions','debt_type'),
    ('onboarding','opening_debt_positions','accrued_interest'),
    ('onboarding','opening_debt_positions','interest_rate'),
    ('onboarding','opening_debt_positions','rate_type'),
    ('onboarding','opening_debt_positions','next_due_date'),
    ('onboarding','opening_debt_positions','amortization_schedule'),
    ('onboarding','opening_debt_positions','confirmation_document_id'),
    ('onboarding','opening_payroll_positions','employee_id'),
    ('onboarding','opening_payroll_positions','unpaid_wages'),
    ('onboarding','opening_payroll_positions','accrued_vacation'),
    ('onboarding','opening_payroll_positions','accrued_vacation_premium'),
    ('onboarding','opening_payroll_positions','accrued_bonus'),
    ('onboarding','opening_payroll_positions','tax_withholding_payable'),
    ('onboarding','opening_payroll_positions','social_security_payable'),
    ('onboarding','opening_payroll_positions','source_schedule_document_id'),
    ('onboarding','opening_tax_positions','tax_period'),
    ('onboarding','opening_tax_positions','amount_declared'),
    ('onboarding','opening_tax_positions','amount_paid'),
    ('onboarding','opening_tax_positions','amount_outstanding'),
    ('onboarding','opening_tax_positions','credit_carryforward'),
    ('onboarding','opening_tax_positions','loss_carryforward'),
    ('onboarding','opening_tax_positions','source_return_document_id'),
    ('onboarding','opening_tax_positions','payment_evidence_document_id'),
    ('onboarding','opening_tax_positions','effective_from'),
    ('onboarding','opening_tax_positions','effective_to'),
    ('onboarding','opening_tax_positions','verification_status'),
    ('onboarding','opening_equity_positions','holder_counterparty_id'),
    ('onboarding','opening_equity_positions','effective_date'),
    ('onboarding','opening_equity_positions','legal_resolution_document_id'),
    ('onboarding','opening_equity_positions','bank_evidence_document_id'),
    ('onboarding','opening_equity_positions','classification_decision_id'),
    ('onboarding','opening_equity_positions','verification_status'),
    ('onboarding','opening_estimate_positions','counterparty_id'),
    ('onboarding','opening_estimate_positions','contract_document_id'),
    ('onboarding','opening_estimate_positions','gross_amount'),
    ('onboarding','opening_estimate_positions','outstanding_amount'),
    ('onboarding','opening_estimate_positions','recognition_schedule'),
    ('onboarding','opening_estimate_positions','accounting_basis'),
    ('onboarding','opening_estimate_positions','tax_basis_snapshot'),
    ('onboarding','opening_estimate_positions','verification_status'),
    ('onboarding','migration_reconciliations','onboarding_case_id'),
    ('onboarding','migration_reconciliations','source_amount'),
    ('onboarding','migration_reconciliations','target_amount'),
    ('onboarding','migration_reconciliations','difference_amount'),
    ('onboarding','migration_reconciliations','tolerance_amount'),
    ('onboarding','migration_reconciliations','status'),
    ('onboarding','migration_reconciliations','explanation'),
    ('onboarding','migration_reconciliations','evidence_refs'),
    ('onboarding','readiness_checks','module_scope'),
    ('onboarding','readiness_checks','is_required'),
    ('onboarding','readiness_checks','result_payload'),
    ('onboarding','readiness_checks','evaluated_at'),
    ('onboarding','readiness_checks','evaluated_by')
  ) AS expected(schema_name,table_name,column_name)
  JOIN information_schema.columns c
    ON c.table_schema=expected.schema_name
   AND c.table_name=expected.table_name
   AND c.column_name=expected.column_name;

  IF v_columns <> 80 THEN
    RAISE EXCEPTION 'Expected 80 restored original-v4 columns, found %',v_columns;
  END IF;

  SELECT count(*) INTO v_indexes
  FROM pg_indexes
  WHERE indexname IN ('ix_update_observations_publication_effective','ix_change_catalog_category_created','ix_coverage_profiles_org_status','ix_impact_assessments_org_case','ix_update_test_runs_package','ix_update_approvals_package','ix_update_deployments_status','ix_component_pins_component_env','ix_open_inventory_item');

  IF v_indexes <> 9 THEN
    RAISE EXCEPTION 'Expected 9 reconciled source indexes, found %',v_indexes;
  END IF;

  SELECT count(*) INTO v_policy
  FROM pg_policies
  WHERE schemaname='onboarding'
    AND tablename='accounting_templates'
    AND policyname='tenant_accounting_templates';

  IF v_policy <> 1 THEN
    RAISE EXCEPTION 'Missing tenant policy for accounting_templates';
  END IF;

  IF has_table_privilege('nodaltra_api_runtime','onboarding.accounting_templates','SELECT')
     OR has_table_privilege('nodaltra_api_runtime','onboarding.accounting_templates','INSERT')
     OR has_table_privilege('nodaltra_api_runtime','onboarding.accounting_templates','UPDATE')
     OR has_table_privilege('nodaltra_api_runtime','onboarding.accounting_templates','DELETE') THEN
    RAISE EXCEPTION 'Unimplemented M28 table must not be exposed to API runtime by default';
  END IF;

  RAISE NOTICE 'V4_SOURCE_RECONCILIATION=PASS (RLS %, fields %, indexes %)',v_rls,v_columns,v_indexes;
END $$;
