-- NODALTRA Accounting OS — v4 source reconciliation
-- Additive reconciliation only: preserve consolidated columns and existing records.
-- New source fields are nullable until the onboarding runtime supplies and validates them.
-- No accounting amounts are fabricated, backfilled with zero, or mapped by guesswork.
BEGIN;

CREATE TABLE IF NOT EXISTS onboarding.accounting_templates (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  organization_id uuid NOT NULL REFERENCES tenancy.organizations(id),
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
  approved_by uuid REFERENCES identity.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_accounting_templates_org_id UNIQUE (organization_id,id),
  CONSTRAINT uq_accounting_templates_key UNIQUE (organization_id,template_key,version)
);

ALTER TABLE onboarding.accounting_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE onboarding.accounting_templates FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_accounting_templates
  ON onboarding.accounting_templates
  USING (organization_id = platform.current_organization_id())
  WITH CHECK (organization_id = platform.current_organization_id());

COMMENT ON TABLE onboarding.accounting_templates IS
  'Tenant-scoped versioned chart and policy templates. Templates are source configuration, not posted accounting records.';

-- Restore fields present in the original v4 source model; preserve the current consolidated fields.
ALTER TABLE onboarding.opening_subledger_items ADD COLUMN IF NOT EXISTS tax_amount numeric(20,6);
ALTER TABLE onboarding.opening_subledger_items ADD COLUMN IF NOT EXISTS source_application_snapshot jsonb;

-- Restore fields present in the original v4 source model; preserve the current consolidated fields.
ALTER TABLE onboarding.opening_bank_positions ADD COLUMN IF NOT EXISTS as_of_date date;
ALTER TABLE onboarding.opening_bank_positions ADD COLUMN IF NOT EXISTS ledger_balance numeric(20,6);
ALTER TABLE onboarding.opening_bank_positions ADD COLUMN IF NOT EXISTS deposits_in_transit numeric(20,6);
ALTER TABLE onboarding.opening_bank_positions ADD COLUMN IF NOT EXISTS outstanding_payments numeric(20,6);
ALTER TABLE onboarding.opening_bank_positions ADD COLUMN IF NOT EXISTS statement_document_id uuid;
ALTER TABLE onboarding.opening_bank_positions ADD COLUMN IF NOT EXISTS reconciliation_payload jsonb;

-- Restore fields present in the original v4 source model; preserve the current consolidated fields.
ALTER TABLE onboarding.opening_inventory_positions ADD COLUMN IF NOT EXISTS item_id uuid;
ALTER TABLE onboarding.opening_inventory_positions ADD COLUMN IF NOT EXISTS warehouse_id uuid;
ALTER TABLE onboarding.opening_inventory_positions ADD COLUMN IF NOT EXISTS lot_reference text;
ALTER TABLE onboarding.opening_inventory_positions ADD COLUMN IF NOT EXISTS expires_on date;
ALTER TABLE onboarding.opening_inventory_positions ADD COLUMN IF NOT EXISTS extended_cost numeric(20,6);
ALTER TABLE onboarding.opening_inventory_positions ADD COLUMN IF NOT EXISTS count_document_id uuid;
ALTER TABLE onboarding.opening_inventory_positions ADD COLUMN IF NOT EXISTS counted_at timestamptz;
ALTER TABLE onboarding.opening_inventory_positions ADD COLUMN IF NOT EXISTS approved_by uuid;

-- Restore fields present in the original v4 source model; preserve the current consolidated fields.
ALTER TABLE onboarding.opening_asset_positions ADD COLUMN IF NOT EXISTS fixed_asset_id uuid;
ALTER TABLE onboarding.opening_asset_positions ADD COLUMN IF NOT EXISTS as_of_date date;
ALTER TABLE onboarding.opening_asset_positions ADD COLUMN IF NOT EXISTS historical_cost numeric(20,6);
ALTER TABLE onboarding.opening_asset_positions ADD COLUMN IF NOT EXISTS accumulated_depreciation_book numeric(20,6);
ALTER TABLE onboarding.opening_asset_positions ADD COLUMN IF NOT EXISTS impairment_book numeric(20,6);
ALTER TABLE onboarding.opening_asset_positions ADD COLUMN IF NOT EXISTS net_book_value numeric(20,6);
ALTER TABLE onboarding.opening_asset_positions ADD COLUMN IF NOT EXISTS remaining_useful_life_months integer;
ALTER TABLE onboarding.opening_asset_positions ADD COLUMN IF NOT EXISTS tax_basis numeric(20,6);
ALTER TABLE onboarding.opening_asset_positions ADD COLUMN IF NOT EXISTS schedule_snapshot jsonb;

-- Restore fields present in the original v4 source model; preserve the current consolidated fields.
ALTER TABLE onboarding.opening_debt_positions ADD COLUMN IF NOT EXISTS counterparty_id uuid;
ALTER TABLE onboarding.opening_debt_positions ADD COLUMN IF NOT EXISTS contract_document_id uuid;
ALTER TABLE onboarding.opening_debt_positions ADD COLUMN IF NOT EXISTS debt_type text;
ALTER TABLE onboarding.opening_debt_positions ADD COLUMN IF NOT EXISTS accrued_interest numeric(20,6);
ALTER TABLE onboarding.opening_debt_positions ADD COLUMN IF NOT EXISTS interest_rate numeric(12,8);
ALTER TABLE onboarding.opening_debt_positions ADD COLUMN IF NOT EXISTS rate_type text;
ALTER TABLE onboarding.opening_debt_positions ADD COLUMN IF NOT EXISTS next_due_date date;
ALTER TABLE onboarding.opening_debt_positions ADD COLUMN IF NOT EXISTS amortization_schedule jsonb;
ALTER TABLE onboarding.opening_debt_positions ADD COLUMN IF NOT EXISTS confirmation_document_id uuid;

-- Restore fields present in the original v4 source model; preserve the current consolidated fields.
ALTER TABLE onboarding.opening_payroll_positions ADD COLUMN IF NOT EXISTS employee_id uuid;
ALTER TABLE onboarding.opening_payroll_positions ADD COLUMN IF NOT EXISTS unpaid_wages numeric(20,6);
ALTER TABLE onboarding.opening_payroll_positions ADD COLUMN IF NOT EXISTS accrued_vacation numeric(20,6);
ALTER TABLE onboarding.opening_payroll_positions ADD COLUMN IF NOT EXISTS accrued_vacation_premium numeric(20,6);
ALTER TABLE onboarding.opening_payroll_positions ADD COLUMN IF NOT EXISTS accrued_bonus numeric(20,6);
ALTER TABLE onboarding.opening_payroll_positions ADD COLUMN IF NOT EXISTS tax_withholding_payable numeric(20,6);
ALTER TABLE onboarding.opening_payroll_positions ADD COLUMN IF NOT EXISTS social_security_payable numeric(20,6);
ALTER TABLE onboarding.opening_payroll_positions ADD COLUMN IF NOT EXISTS source_schedule_document_id uuid;

-- Restore fields present in the original v4 source model; preserve the current consolidated fields.
ALTER TABLE onboarding.opening_tax_positions ADD COLUMN IF NOT EXISTS tax_period text;
ALTER TABLE onboarding.opening_tax_positions ADD COLUMN IF NOT EXISTS amount_declared numeric(20,6);
ALTER TABLE onboarding.opening_tax_positions ADD COLUMN IF NOT EXISTS amount_paid numeric(20,6);
ALTER TABLE onboarding.opening_tax_positions ADD COLUMN IF NOT EXISTS amount_outstanding numeric(20,6);
ALTER TABLE onboarding.opening_tax_positions ADD COLUMN IF NOT EXISTS credit_carryforward numeric(20,6);
ALTER TABLE onboarding.opening_tax_positions ADD COLUMN IF NOT EXISTS loss_carryforward numeric(20,6);
ALTER TABLE onboarding.opening_tax_positions ADD COLUMN IF NOT EXISTS source_return_document_id uuid;
ALTER TABLE onboarding.opening_tax_positions ADD COLUMN IF NOT EXISTS payment_evidence_document_id uuid;
ALTER TABLE onboarding.opening_tax_positions ADD COLUMN IF NOT EXISTS effective_from date;
ALTER TABLE onboarding.opening_tax_positions ADD COLUMN IF NOT EXISTS effective_to date;
ALTER TABLE onboarding.opening_tax_positions ADD COLUMN IF NOT EXISTS verification_status text;

-- Restore fields present in the original v4 source model; preserve the current consolidated fields.
ALTER TABLE onboarding.opening_equity_positions ADD COLUMN IF NOT EXISTS holder_counterparty_id uuid;
ALTER TABLE onboarding.opening_equity_positions ADD COLUMN IF NOT EXISTS effective_date date;
ALTER TABLE onboarding.opening_equity_positions ADD COLUMN IF NOT EXISTS legal_resolution_document_id uuid;
ALTER TABLE onboarding.opening_equity_positions ADD COLUMN IF NOT EXISTS bank_evidence_document_id uuid;
ALTER TABLE onboarding.opening_equity_positions ADD COLUMN IF NOT EXISTS classification_decision_id uuid;
ALTER TABLE onboarding.opening_equity_positions ADD COLUMN IF NOT EXISTS verification_status text;

-- Restore fields present in the original v4 source model; preserve the current consolidated fields.
ALTER TABLE onboarding.opening_estimate_positions ADD COLUMN IF NOT EXISTS counterparty_id uuid;
ALTER TABLE onboarding.opening_estimate_positions ADD COLUMN IF NOT EXISTS contract_document_id uuid;
ALTER TABLE onboarding.opening_estimate_positions ADD COLUMN IF NOT EXISTS gross_amount numeric(20,6);
ALTER TABLE onboarding.opening_estimate_positions ADD COLUMN IF NOT EXISTS outstanding_amount numeric(20,6);
ALTER TABLE onboarding.opening_estimate_positions ADD COLUMN IF NOT EXISTS recognition_schedule jsonb;
ALTER TABLE onboarding.opening_estimate_positions ADD COLUMN IF NOT EXISTS accounting_basis text;
ALTER TABLE onboarding.opening_estimate_positions ADD COLUMN IF NOT EXISTS tax_basis_snapshot jsonb;
ALTER TABLE onboarding.opening_estimate_positions ADD COLUMN IF NOT EXISTS verification_status text;

-- Restore fields present in the original v4 source model; preserve the current consolidated fields.
ALTER TABLE onboarding.migration_reconciliations ADD COLUMN IF NOT EXISTS onboarding_case_id uuid;
ALTER TABLE onboarding.migration_reconciliations ADD COLUMN IF NOT EXISTS source_amount numeric(20,6);
ALTER TABLE onboarding.migration_reconciliations ADD COLUMN IF NOT EXISTS target_amount numeric(20,6);
ALTER TABLE onboarding.migration_reconciliations ADD COLUMN IF NOT EXISTS difference_amount numeric(20,6);
ALTER TABLE onboarding.migration_reconciliations ADD COLUMN IF NOT EXISTS tolerance_amount numeric(20,6);
ALTER TABLE onboarding.migration_reconciliations ADD COLUMN IF NOT EXISTS status text;
ALTER TABLE onboarding.migration_reconciliations ADD COLUMN IF NOT EXISTS explanation text;
ALTER TABLE onboarding.migration_reconciliations ADD COLUMN IF NOT EXISTS evidence_refs jsonb;

-- Restore fields present in the original v4 source model; preserve the current consolidated fields.
ALTER TABLE onboarding.readiness_checks ADD COLUMN IF NOT EXISTS module_scope text;
ALTER TABLE onboarding.readiness_checks ADD COLUMN IF NOT EXISTS is_required boolean;
ALTER TABLE onboarding.readiness_checks ADD COLUMN IF NOT EXISTS result_payload jsonb;
ALTER TABLE onboarding.readiness_checks ADD COLUMN IF NOT EXISTS evaluated_at timestamptz;
ALTER TABLE onboarding.readiness_checks ADD COLUMN IF NOT EXISTS evaluated_by text;

-- Supporting indexes present in the v4 source package but absent from the consolidated M27/M28 migrations.
CREATE INDEX IF NOT EXISTS ix_update_observations_publication_effective
  ON platform_update.source_observations(publication_status,effective_from);
CREATE INDEX IF NOT EXISTS ix_change_catalog_category_created
  ON platform_update.change_catalog(change_category,created_at DESC);
CREATE INDEX IF NOT EXISTS ix_coverage_profiles_org_status
  ON platform_update.coverage_profiles(organization_id,status);
CREATE INDEX IF NOT EXISTS ix_impact_assessments_org_case
  ON platform_update.impact_assessments(organization_id,change_case_id);
CREATE INDEX IF NOT EXISTS ix_update_test_runs_package
  ON platform_update.update_test_runs(organization_id,package_id,executed_at DESC);
CREATE INDEX IF NOT EXISTS ix_update_approvals_package
  ON platform_update.update_approvals(organization_id,package_id,decided_at DESC);
CREATE INDEX IF NOT EXISTS ix_update_deployments_status
  ON platform_update.deployments(organization_id,status,effective_at);
CREATE INDEX IF NOT EXISTS ix_component_pins_component_env
  ON platform_update.component_pins(organization_id,component_id,environment,status);
CREATE INDEX IF NOT EXISTS ix_open_inventory_item
  ON onboarding.opening_inventory_positions(organization_id,item_id,warehouse_id);

COMMENT ON COLUMN onboarding.opening_bank_positions.ledger_balance IS
  'Original v4 source field. Do not assume it is equivalent to book_balance without a source mapping.';
COMMENT ON COLUMN onboarding.opening_inventory_positions.item_id IS
  'Original v4 item reference. item_code remains preserved; no automatic code-to-ID resolution is performed.';
COMMENT ON COLUMN onboarding.opening_asset_positions.fixed_asset_id IS
  'Original v4 fixed-asset reference. asset_code remains preserved; no automatic resolution is performed.';
COMMENT ON COLUMN onboarding.opening_tax_positions.amount_outstanding IS
  'Original v4 tax-position field. Values must be tied to source return/payment evidence before approval.';

COMMIT;
