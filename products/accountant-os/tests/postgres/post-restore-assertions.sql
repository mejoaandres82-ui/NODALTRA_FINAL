-- Synthetic PostgreSQL restore drill assertion.
-- This database must be restored from the CI-created custom-format pg_dump.
\set ON_ERROR_STOP on
DO $$
DECLARE
  v_rls integer;
  v_force integer;
  v_columns integer;
BEGIN
  IF to_regclass('accounting.journal_entries') IS NULL THEN
    RAISE EXCEPTION 'Restored database is missing the general ledger';
  END IF;
  IF to_regclass('onboarding.accounting_templates') IS NULL THEN
    RAISE EXCEPTION 'Restored database is missing v4 accounting templates';
  END IF;
  IF to_regclass('practice.in_app_notifications') IS NULL THEN
    RAISE EXCEPTION 'Restored database is missing in-app notification data';
  END IF;
  IF to_regclass('integrations.nodaltra_agro_connections') IS NULL THEN
    RAISE EXCEPTION 'Restored database is missing Agro integration configuration';
  END IF;

  SELECT count(*) INTO v_rls
  FROM pg_class c
  JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE c.relkind='r' AND c.relrowsecurity;

  SELECT count(*) INTO v_force
  FROM pg_class c
  JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE c.relkind='r' AND c.relforcerowsecurity;

  IF v_rls < 130 OR v_force < 130 THEN
    RAISE EXCEPTION 'Restore lost row-level security: RLS %, FORCE RLS %',v_rls,v_force;
  END IF;

  SELECT count(*) INTO v_columns
  FROM information_schema.columns
  WHERE table_schema='onboarding'
    AND table_name IN (
      'opening_subledger_items','opening_bank_positions','opening_inventory_positions',
      'opening_asset_positions','opening_debt_positions','opening_payroll_positions',
      'opening_tax_positions','opening_equity_positions','opening_estimate_positions',
      'migration_reconciliations','readiness_checks'
    )
    AND column_name IN (
      'tax_amount','source_application_snapshot','as_of_date','ledger_balance',
      'deposits_in_transit','outstanding_payments','statement_document_id',
      'reconciliation_payload','item_id','warehouse_id','lot_reference','expires_on',
      'extended_cost','count_document_id','counted_at','approved_by','fixed_asset_id',
      'historical_cost','accumulated_depreciation_book','impairment_book','net_book_value',
      'remaining_useful_life_months','tax_basis','schedule_snapshot','counterparty_id',
      'contract_document_id','debt_type','accrued_interest','interest_rate','rate_type',
      'next_due_date','amortization_schedule','confirmation_document_id','employee_id',
      'unpaid_wages','accrued_vacation','accrued_vacation_premium','accrued_bonus',
      'tax_withholding_payable','social_security_payable','source_schedule_document_id',
      'tax_period','amount_declared','amount_paid','amount_outstanding','credit_carryforward',
      'loss_carryforward','source_return_document_id','payment_evidence_document_id',
      'effective_from','effective_to','verification_status','holder_counterparty_id',
      'effective_date','legal_resolution_document_id','bank_evidence_document_id',
      'classification_decision_id','gross_amount','outstanding_amount','recognition_schedule',
      'accounting_basis','tax_basis_snapshot','onboarding_case_id','source_amount',
      'target_amount','difference_amount','tolerance_amount','status','explanation',
      'evidence_refs','module_scope','is_required','result_payload','evaluated_at','evaluated_by'
    );

  IF v_columns < 80 THEN
    RAISE EXCEPTION 'Restore lost reconciled v4 columns: found % of 80',v_columns;
  END IF;

  IF (SELECT count(*) FROM tenancy.organizations) < 2 THEN
    RAISE EXCEPTION 'Restore lost committed synthetic organization fixtures';
  END IF;
  IF (SELECT count(*) FROM audit.audit_events) < 1 THEN
    RAISE EXCEPTION 'Restore lost committed synthetic audit evidence';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_roles
    WHERE rolname='nodaltra_api_runtime'
      AND NOT rolcanlogin
      AND NOT rolsuper
      AND NOT rolbypassrls
  ) THEN
    RAISE EXCEPTION 'Restore did not preserve the non-login least-privilege API runtime role';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_roles
    WHERE rolname='nodaltra_worker_runtime'
      AND NOT rolcanlogin
      AND NOT rolsuper
      AND NOT rolbypassrls
  ) THEN
    RAISE EXCEPTION 'Restore did not preserve the non-login least-privilege worker runtime role';
  END IF;

  IF has_table_privilege('nodaltra_api_runtime','onboarding.accounting_templates','SELECT')
     OR has_table_privilege('nodaltra_api_runtime','onboarding.accounting_templates','INSERT')
     OR has_table_privilege('nodaltra_api_runtime','onboarding.accounting_templates','UPDATE')
     OR has_table_privilege('nodaltra_api_runtime','onboarding.accounting_templates','DELETE') THEN
    RAISE EXCEPTION 'Restore changed the fail-closed privilege boundary for accounting_templates';
  END IF;

  RAISE NOTICE 'POSTGRES_RESTORE=PASS (RLS %, FORCE RLS %, v4 source columns %)',v_rls,v_force,v_columns;
END $$;
