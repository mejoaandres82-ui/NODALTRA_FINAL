-- NODALTRA Accounting OS — M28 Business Lifecycle & Accounting Initialization
-- Development migration. Execute only after 0001-0003 in disposable PostgreSQL staging;
-- review constraints, privileges, RLS and domain rules before production.
BEGIN;
CREATE SCHEMA IF NOT EXISTS onboarding;

CREATE TABLE IF NOT EXISTS onboarding.onboarding_cases (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  organization_id uuid NOT NULL,
  legal_entity_id uuid NOT NULL,
  case_number text NOT NULL,
  case_type text NOT NULL CHECK (case_type IN ('greenfield','existing_business_migration','accountant_transition','fiscal_year_cutover','multi_entity_addition')),
  business_start_date date NOT NULL,
  accounting_cutover_date date NOT NULL,
  fiscal_year_start_month smallint NOT NULL CHECK (fiscal_year_start_month BETWEEN 1 AND 12),
  accounting_framework text NOT NULL,
  tax_profile_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  business_profile_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  source_system text,
  status text NOT NULL CHECK (status IN ('draft','collecting','validating','ready_for_review','approved','active','blocked','rejected','cancelled')),
  owner_user_id uuid,
  opened_by uuid,
  approved_by uuid,
  approved_at timestamptz,
  activated_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_onboarding_cases_org_id UNIQUE (organization_id,id),
  CONSTRAINT uq_onboarding_cases_number UNIQUE (organization_id,case_number),
  CONSTRAINT fk_onboarding_cases_entity FOREIGN KEY (organization_id,legal_entity_id) REFERENCES tenancy.legal_entities(organization_id,id),
  CONSTRAINT ck_onboarding_cutover_date CHECK (accounting_cutover_date >= business_start_date OR case_type <> 'greenfield')
);

CREATE TABLE IF NOT EXISTS onboarding.accounting_books (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  organization_id uuid NOT NULL,
  legal_entity_id uuid NOT NULL,
  onboarding_case_id uuid,
  book_code text NOT NULL CHECK (book_code IN ('financial','tax','management','budget','government','statutory')),
  accounting_framework text NOT NULL,
  accounting_basis text NOT NULL CHECK (accounting_basis IN ('accrual','cash','modified_accrual','regulatory','management')),
  currency_code char(3) NOT NULL,
  effective_from date NOT NULL,
  effective_to date,
  status text NOT NULL CHECK (status IN ('draft','approved','active','retired')),
  policy_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  approved_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_accounting_books_org_id UNIQUE (organization_id,id),
  CONSTRAINT uq_accounting_books_entity_code UNIQUE (organization_id,legal_entity_id,book_code,effective_from),
  CONSTRAINT fk_accounting_books_entity FOREIGN KEY (organization_id,legal_entity_id) REFERENCES tenancy.legal_entities(organization_id,id),
  CONSTRAINT fk_accounting_books_case FOREIGN KEY (organization_id,onboarding_case_id) REFERENCES onboarding.onboarding_cases(organization_id,id)
);

CREATE TABLE IF NOT EXISTS onboarding.accounting_templates (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  organization_id uuid NOT NULL,
  template_key text NOT NULL,
  industry_code text NOT NULL,
  entity_type text NOT NULL,
  tax_regime_code text,
  framework_code text NOT NULL,
  version text NOT NULL,
  chart_payload jsonb NOT NULL,
  policy_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL CHECK (status IN ('draft','reviewed','approved','retired')),
  source_reference text,
  approved_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_accounting_templates_org_id UNIQUE (organization_id,id),
  CONSTRAINT uq_accounting_templates_key UNIQUE (organization_id,template_key,version)
);

CREATE TABLE IF NOT EXISTS onboarding.chart_account_mappings (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  organization_id uuid NOT NULL,
  onboarding_case_id uuid NOT NULL,
  source_system text NOT NULL,
  source_account_code text NOT NULL,
  source_account_name text NOT NULL,
  target_account_id uuid,
  mapping_type text NOT NULL CHECK (mapping_type IN ('one_to_one','many_to_one','split_rule','not_applicable')),
  mapping_rule jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL CHECK (status IN ('unmapped','proposed','approved','rejected')),
  rationale text,
  approved_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_chart_account_mappings_org_id UNIQUE (organization_id,id),
  CONSTRAINT uq_chart_account_mappings_source UNIQUE (organization_id,onboarding_case_id,source_system,source_account_code),
  CONSTRAINT fk_chart_map_case FOREIGN KEY (organization_id,onboarding_case_id) REFERENCES onboarding.onboarding_cases(organization_id,id),
  CONSTRAINT fk_chart_map_target FOREIGN KEY (organization_id,target_account_id) REFERENCES accounting.chart_accounts(organization_id,id)
);

CREATE TABLE IF NOT EXISTS onboarding.migration_batches (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  organization_id uuid NOT NULL,
  legal_entity_id uuid NOT NULL,
  onboarding_case_id uuid NOT NULL,
  source_system text NOT NULL,
  source_version text,
  source_file_document_id uuid,
  source_hash char(64) NOT NULL,
  source_extracted_at timestamptz NOT NULL,
  cutover_date date NOT NULL,
  row_count bigint NOT NULL DEFAULT 0 CHECK (row_count >= 0),
  imported_count bigint NOT NULL DEFAULT 0 CHECK (imported_count >= 0),
  rejected_count bigint NOT NULL DEFAULT 0 CHECK (rejected_count >= 0),
  status text NOT NULL CHECK (status IN ('received','mapping','validating','rejected','validated','approved','posted','archived')),
  mapping_version text,
  created_by uuid,
  approved_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_migration_batches_org_id UNIQUE (organization_id,id),
  CONSTRAINT fk_migration_batch_case FOREIGN KEY (organization_id,onboarding_case_id) REFERENCES onboarding.onboarding_cases(organization_id,id),
  CONSTRAINT fk_migration_batch_entity FOREIGN KEY (organization_id,legal_entity_id) REFERENCES tenancy.legal_entities(organization_id,id),
  CONSTRAINT fk_migration_batch_document FOREIGN KEY (organization_id,source_file_document_id) REFERENCES documents.documents(organization_id,id),
  CONSTRAINT ck_migration_batch_counts CHECK (imported_count + rejected_count <= row_count)
);

CREATE TABLE IF NOT EXISTS onboarding.opening_balance_batches (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  organization_id uuid NOT NULL,
  legal_entity_id uuid NOT NULL,
  onboarding_case_id uuid NOT NULL,
  migration_batch_id uuid,
  as_of_date date NOT NULL,
  currency_code char(3) NOT NULL,
  source_trial_balance_document_id uuid,
  source_hash char(64),
  debit_total numeric(20,6) NOT NULL DEFAULT 0 CHECK (debit_total >= 0),
  credit_total numeric(20,6) NOT NULL DEFAULT 0 CHECK (credit_total >= 0),
  line_count integer NOT NULL DEFAULT 0 CHECK (line_count >= 0),
  status text NOT NULL CHECK (status IN ('draft','imported','validating','rejected','reconciled','approved','posted','superseded')),
  posted_journal_entry_id uuid,
  created_by uuid,
  approved_by uuid,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_opening_balance_batches_org_id UNIQUE (organization_id,id),
  CONSTRAINT fk_opening_batch_case FOREIGN KEY (organization_id,onboarding_case_id) REFERENCES onboarding.onboarding_cases(organization_id,id),
  CONSTRAINT fk_opening_batch_migration FOREIGN KEY (organization_id,migration_batch_id) REFERENCES onboarding.migration_batches(organization_id,id),
  CONSTRAINT fk_opening_batch_entity FOREIGN KEY (organization_id,legal_entity_id) REFERENCES tenancy.legal_entities(organization_id,id),
  CONSTRAINT fk_opening_batch_source_doc FOREIGN KEY (organization_id,source_trial_balance_document_id) REFERENCES documents.documents(organization_id,id),
  CONSTRAINT fk_opening_batch_journal FOREIGN KEY (organization_id,posted_journal_entry_id) REFERENCES accounting.journal_entries(organization_id,id)
);

CREATE TABLE IF NOT EXISTS onboarding.opening_balance_lines (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  organization_id uuid NOT NULL,
  opening_batch_id uuid NOT NULL,
  line_number integer NOT NULL CHECK (line_number > 0),
  source_account_code text NOT NULL,
  account_id uuid NOT NULL,
  description text,
  debit numeric(20,6) NOT NULL DEFAULT 0 CHECK (debit >= 0),
  credit numeric(20,6) NOT NULL DEFAULT 0 CHECK (credit >= 0),
  currency_code char(3) NOT NULL,
  counterparty_id uuid,
  dimension_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  source_line_reference text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_opening_balance_lines_org_id UNIQUE (organization_id,id),
  CONSTRAINT uq_opening_balance_line_no UNIQUE (organization_id,opening_batch_id,line_number),
  CONSTRAINT fk_opening_line_batch FOREIGN KEY (organization_id,opening_batch_id) REFERENCES onboarding.opening_balance_batches(organization_id,id),
  CONSTRAINT fk_opening_line_account FOREIGN KEY (organization_id,account_id) REFERENCES accounting.chart_accounts(organization_id,id),
  CONSTRAINT fk_opening_line_counterparty FOREIGN KEY (organization_id,counterparty_id) REFERENCES master.counterparties(organization_id,id),
  CONSTRAINT ck_opening_line_one_side CHECK ((debit > 0 AND credit = 0) OR (credit > 0 AND debit = 0))
);

CREATE TABLE IF NOT EXISTS onboarding.opening_subledger_items (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  organization_id uuid NOT NULL,
  legal_entity_id uuid NOT NULL,
  onboarding_case_id uuid NOT NULL,
  subledger_type text NOT NULL CHECK (subledger_type IN ('accounts_receivable','accounts_payable')),
  counterparty_id uuid NOT NULL,
  source_document_id uuid,
  external_item_reference text NOT NULL,
  issued_on date NOT NULL,
  due_on date,
  currency_code char(3) NOT NULL,
  original_amount numeric(20,6) NOT NULL CHECK (original_amount >= 0),
  outstanding_amount numeric(20,6) NOT NULL CHECK (outstanding_amount >= 0),
  tax_amount numeric(20,6) NOT NULL DEFAULT 0 CHECK (tax_amount >= 0),
  source_application_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL CHECK (status IN ('open','partially_settled','settled','disputed','rejected')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_opening_subledger_items_org_id UNIQUE (organization_id,id),
  CONSTRAINT uq_opening_subledger_external_ref UNIQUE (organization_id,onboarding_case_id,subledger_type,counterparty_id,external_item_reference),
  CONSTRAINT fk_open_subledger_case FOREIGN KEY (organization_id,onboarding_case_id) REFERENCES onboarding.onboarding_cases(organization_id,id),
  CONSTRAINT fk_open_subledger_entity FOREIGN KEY (organization_id,legal_entity_id) REFERENCES tenancy.legal_entities(organization_id,id),
  CONSTRAINT fk_open_subledger_party FOREIGN KEY (organization_id,counterparty_id) REFERENCES master.counterparties(organization_id,id),
  CONSTRAINT fk_open_subledger_doc FOREIGN KEY (organization_id,source_document_id) REFERENCES documents.documents(organization_id,id),
  CONSTRAINT ck_opening_subledger_outstanding CHECK (outstanding_amount <= original_amount)
);

CREATE TABLE IF NOT EXISTS onboarding.opening_bank_positions (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  organization_id uuid NOT NULL,
  onboarding_case_id uuid NOT NULL,
  bank_account_id uuid NOT NULL,
  as_of_date date NOT NULL,
  statement_balance numeric(20,6) NOT NULL,
  ledger_balance numeric(20,6) NOT NULL,
  deposits_in_transit numeric(20,6) NOT NULL DEFAULT 0,
  outstanding_payments numeric(20,6) NOT NULL DEFAULT 0,
  statement_document_id uuid NOT NULL,
  reconciliation_status text NOT NULL CHECK (reconciliation_status IN ('pending','reconciled','exception')),
  reconciliation_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  CONSTRAINT uq_opening_bank_positions_org_id UNIQUE (organization_id,id),
  CONSTRAINT fk_open_bank_case FOREIGN KEY (organization_id,onboarding_case_id) REFERENCES onboarding.onboarding_cases(organization_id,id),
  CONSTRAINT fk_open_bank_account FOREIGN KEY (organization_id,bank_account_id) REFERENCES treasury.bank_accounts(organization_id,id),
  CONSTRAINT fk_open_bank_statement FOREIGN KEY (organization_id,statement_document_id) REFERENCES documents.documents(organization_id,id)
);

CREATE TABLE IF NOT EXISTS onboarding.opening_inventory_positions (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  organization_id uuid NOT NULL,
  onboarding_case_id uuid NOT NULL,
  item_id uuid NOT NULL,
  warehouse_id uuid NOT NULL,
  lot_reference text,
  expires_on date,
  quantity numeric(20,6) NOT NULL CHECK (quantity >= 0),
  unit_cost numeric(20,6) NOT NULL CHECK (unit_cost >= 0),
  extended_cost numeric(20,6) NOT NULL CHECK (extended_cost >= 0),
  valuation_method text NOT NULL,
  count_document_id uuid NOT NULL,
  counted_at timestamptz NOT NULL,
  approved_by uuid,
  CONSTRAINT uq_opening_inventory_positions_org_id UNIQUE (organization_id,id),
  CONSTRAINT fk_open_inventory_case FOREIGN KEY (organization_id,onboarding_case_id) REFERENCES onboarding.onboarding_cases(organization_id,id),
  CONSTRAINT fk_open_inventory_item FOREIGN KEY (organization_id,item_id) REFERENCES inventory.items(organization_id,id),
  CONSTRAINT fk_open_inventory_warehouse FOREIGN KEY (organization_id,warehouse_id) REFERENCES inventory.warehouses(organization_id,id),
  CONSTRAINT fk_open_inventory_doc FOREIGN KEY (organization_id,count_document_id) REFERENCES documents.documents(organization_id,id),
  CONSTRAINT ck_open_inventory_extension CHECK (abs(extended_cost - quantity * unit_cost) <= 0.01)
);

CREATE TABLE IF NOT EXISTS onboarding.opening_asset_positions (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  organization_id uuid NOT NULL,
  onboarding_case_id uuid NOT NULL,
  fixed_asset_id uuid NOT NULL,
  as_of_date date NOT NULL,
  historical_cost numeric(20,6) NOT NULL CHECK (historical_cost >= 0),
  accumulated_depreciation_book numeric(20,6) NOT NULL CHECK (accumulated_depreciation_book >= 0),
  impairment_book numeric(20,6) NOT NULL DEFAULT 0 CHECK (impairment_book >= 0),
  net_book_value numeric(20,6) NOT NULL,
  remaining_useful_life_months integer CHECK (remaining_useful_life_months >= 0),
  tax_basis numeric(20,6),
  source_document_id uuid NOT NULL,
  schedule_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  CONSTRAINT uq_opening_asset_positions_org_id UNIQUE (organization_id,id),
  CONSTRAINT fk_open_asset_case FOREIGN KEY (organization_id,onboarding_case_id) REFERENCES onboarding.onboarding_cases(organization_id,id),
  CONSTRAINT fk_open_asset_fixed FOREIGN KEY (organization_id,fixed_asset_id) REFERENCES assets.fixed_assets(organization_id,id),
  CONSTRAINT fk_open_asset_doc FOREIGN KEY (organization_id,source_document_id) REFERENCES documents.documents(organization_id,id),
  CONSTRAINT ck_open_asset_nbv CHECK (abs(net_book_value - (historical_cost - accumulated_depreciation_book - impairment_book)) <= 0.01)
);

CREATE TABLE IF NOT EXISTS onboarding.opening_debt_positions (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  organization_id uuid NOT NULL,
  onboarding_case_id uuid NOT NULL,
  counterparty_id uuid NOT NULL,
  contract_document_id uuid NOT NULL,
  debt_type text NOT NULL,
  principal_outstanding numeric(20,6) NOT NULL CHECK (principal_outstanding >= 0),
  accrued_interest numeric(20,6) NOT NULL DEFAULT 0 CHECK (accrued_interest >= 0),
  currency_code char(3) NOT NULL,
  interest_rate numeric(12,8),
  rate_type text,
  next_due_date date,
  maturity_date date,
  amortization_schedule jsonb NOT NULL,
  confirmation_document_id uuid,
  CONSTRAINT uq_opening_debt_positions_org_id UNIQUE (organization_id,id),
  CONSTRAINT fk_open_debt_case FOREIGN KEY (organization_id,onboarding_case_id) REFERENCES onboarding.onboarding_cases(organization_id,id),
  CONSTRAINT fk_open_debt_party FOREIGN KEY (organization_id,counterparty_id) REFERENCES master.counterparties(organization_id,id),
  CONSTRAINT fk_open_debt_contract_doc FOREIGN KEY (organization_id,contract_document_id) REFERENCES documents.documents(organization_id,id),
  CONSTRAINT fk_open_debt_confirm_doc FOREIGN KEY (organization_id,confirmation_document_id) REFERENCES documents.documents(organization_id,id),
  CONSTRAINT ck_open_debt_dates CHECK (maturity_date IS NULL OR next_due_date IS NULL OR maturity_date >= next_due_date)
);

CREATE TABLE IF NOT EXISTS onboarding.opening_payroll_positions (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  organization_id uuid NOT NULL,
  onboarding_case_id uuid NOT NULL,
  employee_id uuid NOT NULL,
  as_of_date date NOT NULL,
  unpaid_wages numeric(20,6) NOT NULL DEFAULT 0 CHECK (unpaid_wages >= 0),
  accrued_vacation numeric(20,6) NOT NULL DEFAULT 0 CHECK (accrued_vacation >= 0),
  accrued_vacation_premium numeric(20,6) NOT NULL DEFAULT 0 CHECK (accrued_vacation_premium >= 0),
  accrued_bonus numeric(20,6) NOT NULL DEFAULT 0 CHECK (accrued_bonus >= 0),
  tax_withholding_payable numeric(20,6) NOT NULL DEFAULT 0 CHECK (tax_withholding_payable >= 0),
  social_security_payable numeric(20,6) NOT NULL DEFAULT 0 CHECK (social_security_payable >= 0),
  source_schedule_document_id uuid NOT NULL,
  CONSTRAINT uq_opening_payroll_positions_org_id UNIQUE (organization_id,id),
  CONSTRAINT uq_opening_payroll_employee UNIQUE (organization_id,onboarding_case_id,employee_id),
  CONSTRAINT fk_open_payroll_case FOREIGN KEY (organization_id,onboarding_case_id) REFERENCES onboarding.onboarding_cases(organization_id,id),
  CONSTRAINT fk_open_payroll_employee FOREIGN KEY (organization_id,employee_id) REFERENCES payroll.employees(organization_id,id),
  CONSTRAINT fk_open_payroll_doc FOREIGN KEY (organization_id,source_schedule_document_id) REFERENCES documents.documents(organization_id,id)
);

CREATE TABLE IF NOT EXISTS onboarding.opening_tax_positions (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  organization_id uuid NOT NULL,
  onboarding_case_id uuid NOT NULL,
  tax_type text NOT NULL,
  tax_period text NOT NULL,
  amount_declared numeric(20,6) NOT NULL DEFAULT 0,
  amount_paid numeric(20,6) NOT NULL DEFAULT 0,
  amount_outstanding numeric(20,6) NOT NULL DEFAULT 0,
  credit_carryforward numeric(20,6) NOT NULL DEFAULT 0,
  loss_carryforward numeric(20,6) NOT NULL DEFAULT 0,
  currency_code char(3) NOT NULL,
  source_return_document_id uuid NOT NULL,
  payment_evidence_document_id uuid,
  effective_from date NOT NULL,
  effective_to date,
  verification_status text NOT NULL CHECK (verification_status IN ('unverified','verified','rejected','expired')),
  CONSTRAINT uq_opening_tax_positions_org_id UNIQUE (organization_id,id),
  CONSTRAINT fk_open_tax_case FOREIGN KEY (organization_id,onboarding_case_id) REFERENCES onboarding.onboarding_cases(organization_id,id),
  CONSTRAINT fk_open_tax_return_doc FOREIGN KEY (organization_id,source_return_document_id) REFERENCES documents.documents(organization_id,id),
  CONSTRAINT fk_open_tax_payment_doc FOREIGN KEY (organization_id,payment_evidence_document_id) REFERENCES documents.documents(organization_id,id)
);

CREATE TABLE IF NOT EXISTS onboarding.opening_equity_positions (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  organization_id uuid NOT NULL,
  onboarding_case_id uuid NOT NULL,
  equity_type text NOT NULL CHECK (equity_type IN ('capital_subscribed','capital_paid','capital_contribution','shareholder_loan','retained_earnings','prior_year_result','distribution','other')),
  holder_counterparty_id uuid,
  amount numeric(20,6) NOT NULL,
  currency_code char(3) NOT NULL,
  effective_date date NOT NULL,
  legal_resolution_document_id uuid,
  bank_evidence_document_id uuid,
  classification_decision_id uuid,
  verification_status text NOT NULL CHECK (verification_status IN ('unverified','verified','rejected','review')),
  CONSTRAINT uq_opening_equity_positions_org_id UNIQUE (organization_id,id),
  CONSTRAINT fk_open_equity_case FOREIGN KEY (organization_id,onboarding_case_id) REFERENCES onboarding.onboarding_cases(organization_id,id),
  CONSTRAINT fk_open_equity_holder FOREIGN KEY (organization_id,holder_counterparty_id) REFERENCES master.counterparties(organization_id,id),
  CONSTRAINT fk_open_equity_resolution FOREIGN KEY (organization_id,legal_resolution_document_id) REFERENCES documents.documents(organization_id,id),
  CONSTRAINT fk_open_equity_bank_doc FOREIGN KEY (organization_id,bank_evidence_document_id) REFERENCES documents.documents(organization_id,id)
);

CREATE TABLE IF NOT EXISTS onboarding.opening_estimate_positions (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  organization_id uuid NOT NULL,
  onboarding_case_id uuid NOT NULL,
  estimate_type text NOT NULL CHECK (estimate_type IN ('prepaid','accrual','provision','deferred_revenue','lease','contract_commitment','other')),
  description text NOT NULL,
  counterparty_id uuid,
  contract_document_id uuid,
  currency_code char(3) NOT NULL,
  gross_amount numeric(20,6) NOT NULL,
  outstanding_amount numeric(20,6) NOT NULL,
  recognition_schedule jsonb NOT NULL DEFAULT '{}'::jsonb,
  accounting_basis text NOT NULL,
  tax_basis_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  verification_status text NOT NULL CHECK (verification_status IN ('unverified','verified','rejected','review')),
  CONSTRAINT uq_opening_estimate_positions_org_id UNIQUE (organization_id,id),
  CONSTRAINT fk_open_estimate_case FOREIGN KEY (organization_id,onboarding_case_id) REFERENCES onboarding.onboarding_cases(organization_id,id),
  CONSTRAINT fk_open_estimate_party FOREIGN KEY (organization_id,counterparty_id) REFERENCES master.counterparties(organization_id,id),
  CONSTRAINT fk_open_estimate_doc FOREIGN KEY (organization_id,contract_document_id) REFERENCES documents.documents(organization_id,id),
  CONSTRAINT ck_open_estimate_amount CHECK (abs(outstanding_amount) <= abs(gross_amount))
);

CREATE TABLE IF NOT EXISTS onboarding.migration_reconciliations (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  organization_id uuid NOT NULL,
  onboarding_case_id uuid NOT NULL,
  migration_batch_id uuid,
  reconciliation_key text NOT NULL,
  source_amount numeric(20,6) NOT NULL,
  target_amount numeric(20,6) NOT NULL,
  difference_amount numeric(20,6) NOT NULL,
  tolerance_amount numeric(20,6) NOT NULL DEFAULT 0,
  status text NOT NULL CHECK (status IN ('pending','matched','exception','waived_with_approval')),
  explanation text,
  evidence_refs jsonb NOT NULL DEFAULT '[]'::jsonb,
  reviewed_by uuid,
  reviewed_at timestamptz,
  CONSTRAINT uq_migration_reconciliations_org_id UNIQUE (organization_id,id),
  CONSTRAINT uq_migration_reconciliation_key UNIQUE (organization_id,onboarding_case_id,reconciliation_key),
  CONSTRAINT fk_migration_recon_case FOREIGN KEY (organization_id,onboarding_case_id) REFERENCES onboarding.onboarding_cases(organization_id,id),
  CONSTRAINT fk_migration_recon_batch FOREIGN KEY (organization_id,migration_batch_id) REFERENCES onboarding.migration_batches(organization_id,id),
  CONSTRAINT ck_migration_recon_difference CHECK (abs(difference_amount - (source_amount - target_amount)) <= 0.01)
);

CREATE TABLE IF NOT EXISTS onboarding.readiness_checks (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  organization_id uuid NOT NULL,
  onboarding_case_id uuid NOT NULL,
  check_key text NOT NULL,
  module_scope text NOT NULL,
  is_required boolean NOT NULL DEFAULT true,
  status text NOT NULL CHECK (status IN ('not_started','pending','pass','warn','review','block','not_applicable')),
  result_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  evidence_refs jsonb NOT NULL DEFAULT '[]'::jsonb,
  evaluated_at timestamptz NOT NULL DEFAULT now(),
  evaluated_by text NOT NULL,
  CONSTRAINT uq_readiness_checks_org_id UNIQUE (organization_id,id),
  CONSTRAINT uq_readiness_check_latest UNIQUE (organization_id,onboarding_case_id,check_key,evaluated_at),
  CONSTRAINT fk_readiness_case FOREIGN KEY (organization_id,onboarding_case_id) REFERENCES onboarding.onboarding_cases(organization_id,id)
);

-- Tenant isolation: all onboarding records require organization_id and are RLS protected.
ALTER TABLE onboarding.onboarding_cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE onboarding.onboarding_cases FORCE ROW LEVEL SECURITY;
CREATE POLICY pol_onboarding_cases_tenant ON onboarding.onboarding_cases USING (organization_id = platform.current_organization_id()) WITH CHECK (organization_id = platform.current_organization_id());
ALTER TABLE onboarding.accounting_books ENABLE ROW LEVEL SECURITY;
ALTER TABLE onboarding.accounting_books FORCE ROW LEVEL SECURITY;
CREATE POLICY pol_accounting_books_tenant ON onboarding.accounting_books USING (organization_id = platform.current_organization_id()) WITH CHECK (organization_id = platform.current_organization_id());
ALTER TABLE onboarding.accounting_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE onboarding.accounting_templates FORCE ROW LEVEL SECURITY;
CREATE POLICY pol_accounting_templates_tenant ON onboarding.accounting_templates USING (organization_id = platform.current_organization_id()) WITH CHECK (organization_id = platform.current_organization_id());
ALTER TABLE onboarding.chart_account_mappings ENABLE ROW LEVEL SECURITY;
ALTER TABLE onboarding.chart_account_mappings FORCE ROW LEVEL SECURITY;
CREATE POLICY pol_chart_account_mappings_tenant ON onboarding.chart_account_mappings USING (organization_id = platform.current_organization_id()) WITH CHECK (organization_id = platform.current_organization_id());
ALTER TABLE onboarding.migration_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE onboarding.migration_batches FORCE ROW LEVEL SECURITY;
CREATE POLICY pol_migration_batches_tenant ON onboarding.migration_batches USING (organization_id = platform.current_organization_id()) WITH CHECK (organization_id = platform.current_organization_id());
ALTER TABLE onboarding.opening_balance_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE onboarding.opening_balance_batches FORCE ROW LEVEL SECURITY;
CREATE POLICY pol_opening_balance_batches_tenant ON onboarding.opening_balance_batches USING (organization_id = platform.current_organization_id()) WITH CHECK (organization_id = platform.current_organization_id());
ALTER TABLE onboarding.opening_balance_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE onboarding.opening_balance_lines FORCE ROW LEVEL SECURITY;
CREATE POLICY pol_opening_balance_lines_tenant ON onboarding.opening_balance_lines USING (organization_id = platform.current_organization_id()) WITH CHECK (organization_id = platform.current_organization_id());
ALTER TABLE onboarding.opening_subledger_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE onboarding.opening_subledger_items FORCE ROW LEVEL SECURITY;
CREATE POLICY pol_opening_subledger_items_tenant ON onboarding.opening_subledger_items USING (organization_id = platform.current_organization_id()) WITH CHECK (organization_id = platform.current_organization_id());
ALTER TABLE onboarding.opening_bank_positions ENABLE ROW LEVEL SECURITY;
ALTER TABLE onboarding.opening_bank_positions FORCE ROW LEVEL SECURITY;
CREATE POLICY pol_opening_bank_positions_tenant ON onboarding.opening_bank_positions USING (organization_id = platform.current_organization_id()) WITH CHECK (organization_id = platform.current_organization_id());
ALTER TABLE onboarding.opening_inventory_positions ENABLE ROW LEVEL SECURITY;
ALTER TABLE onboarding.opening_inventory_positions FORCE ROW LEVEL SECURITY;
CREATE POLICY pol_opening_inventory_positions_tenant ON onboarding.opening_inventory_positions USING (organization_id = platform.current_organization_id()) WITH CHECK (organization_id = platform.current_organization_id());
ALTER TABLE onboarding.opening_asset_positions ENABLE ROW LEVEL SECURITY;
ALTER TABLE onboarding.opening_asset_positions FORCE ROW LEVEL SECURITY;
CREATE POLICY pol_opening_asset_positions_tenant ON onboarding.opening_asset_positions USING (organization_id = platform.current_organization_id()) WITH CHECK (organization_id = platform.current_organization_id());
ALTER TABLE onboarding.opening_debt_positions ENABLE ROW LEVEL SECURITY;
ALTER TABLE onboarding.opening_debt_positions FORCE ROW LEVEL SECURITY;
CREATE POLICY pol_opening_debt_positions_tenant ON onboarding.opening_debt_positions USING (organization_id = platform.current_organization_id()) WITH CHECK (organization_id = platform.current_organization_id());
ALTER TABLE onboarding.opening_payroll_positions ENABLE ROW LEVEL SECURITY;
ALTER TABLE onboarding.opening_payroll_positions FORCE ROW LEVEL SECURITY;
CREATE POLICY pol_opening_payroll_positions_tenant ON onboarding.opening_payroll_positions USING (organization_id = platform.current_organization_id()) WITH CHECK (organization_id = platform.current_organization_id());
ALTER TABLE onboarding.opening_tax_positions ENABLE ROW LEVEL SECURITY;
ALTER TABLE onboarding.opening_tax_positions FORCE ROW LEVEL SECURITY;
CREATE POLICY pol_opening_tax_positions_tenant ON onboarding.opening_tax_positions USING (organization_id = platform.current_organization_id()) WITH CHECK (organization_id = platform.current_organization_id());
ALTER TABLE onboarding.opening_equity_positions ENABLE ROW LEVEL SECURITY;
ALTER TABLE onboarding.opening_equity_positions FORCE ROW LEVEL SECURITY;
CREATE POLICY pol_opening_equity_positions_tenant ON onboarding.opening_equity_positions USING (organization_id = platform.current_organization_id()) WITH CHECK (organization_id = platform.current_organization_id());
ALTER TABLE onboarding.opening_estimate_positions ENABLE ROW LEVEL SECURITY;
ALTER TABLE onboarding.opening_estimate_positions FORCE ROW LEVEL SECURITY;
CREATE POLICY pol_opening_estimate_positions_tenant ON onboarding.opening_estimate_positions USING (organization_id = platform.current_organization_id()) WITH CHECK (organization_id = platform.current_organization_id());
ALTER TABLE onboarding.migration_reconciliations ENABLE ROW LEVEL SECURITY;
ALTER TABLE onboarding.migration_reconciliations FORCE ROW LEVEL SECURITY;
CREATE POLICY pol_migration_reconciliations_tenant ON onboarding.migration_reconciliations USING (organization_id = platform.current_organization_id()) WITH CHECK (organization_id = platform.current_organization_id());
ALTER TABLE onboarding.readiness_checks ENABLE ROW LEVEL SECURITY;
ALTER TABLE onboarding.readiness_checks FORCE ROW LEVEL SECURITY;
CREATE POLICY pol_readiness_checks_tenant ON onboarding.readiness_checks USING (organization_id = platform.current_organization_id()) WITH CHECK (organization_id = platform.current_organization_id());

CREATE INDEX IF NOT EXISTS ix_onboarding_cases_entity_status ON onboarding.onboarding_cases(organization_id,legal_entity_id,status);
CREATE INDEX IF NOT EXISTS ix_onboarding_cases_cutover ON onboarding.onboarding_cases(organization_id,accounting_cutover_date);
CREATE INDEX IF NOT EXISTS ix_opening_batches_case_status ON onboarding.opening_balance_batches(organization_id,onboarding_case_id,status);
CREATE INDEX IF NOT EXISTS ix_opening_lines_account ON onboarding.opening_balance_lines(organization_id,account_id);
CREATE INDEX IF NOT EXISTS ix_open_subledger_due ON onboarding.opening_subledger_items(organization_id,subledger_type,due_on);
CREATE INDEX IF NOT EXISTS ix_open_inventory_item ON onboarding.opening_inventory_positions(organization_id,item_id,warehouse_id);
CREATE INDEX IF NOT EXISTS ix_readiness_case_status ON onboarding.readiness_checks(organization_id,onboarding_case_id,status);

-- The opening batch is staged data only. A separate controlled posting workflow must
-- generate an economic_event + approved transaction + journal entry; no direct posting here.
COMMIT;
