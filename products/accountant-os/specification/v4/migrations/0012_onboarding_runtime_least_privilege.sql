-- NODALTRA Accounting OS — M28 initial runtime permissions.
-- The API may draft onboarding records and submit evidence references.
-- It may not verify, approve, activate, post, or execute mapped flows.
BEGIN;

INSERT INTO security.role_permissions(role_key,permission_key,effect) VALUES
  ('accountant','onboarding.read','allow'),
  ('accountant','onboarding.case.create','allow'),
  ('accountant','onboarding.case.update','allow'),
  ('accountant','onboarding.evidence.submit','allow'),
  ('accountant','onboarding.opening_batch.create','allow'),
  ('accountant','onboarding.registration.write','allow'),
  ('accountant','onboarding.flow.write','allow'),
  ('reviewer','onboarding.read','allow'),
  ('reviewer','onboarding.review','allow'),
  ('auditor','onboarding.read','allow')
ON CONFLICT(role_key,permission_key) DO UPDATE SET effect=EXCLUDED.effect;

GRANT USAGE ON SCHEMA onboarding TO nodaltra_api_runtime;

GRANT SELECT ON
  onboarding.onboarding_cases,
  onboarding.onboarding_requirements,
  onboarding.opening_balance_batches,
  onboarding.migration_batches,
  onboarding.readiness_checks,
  onboarding.migration_reconciliations,
  onboarding.external_registrations,
  onboarding.business_flow_mappings
TO nodaltra_api_runtime;

GRANT INSERT (
  organization_id,legal_entity_id,case_number,case_type,business_start_date,
  accounting_cutover_date,fiscal_year_start_month,accounting_framework,
  tax_profile_snapshot,business_profile_snapshot,source_system,status,owner_user_id,opened_by
) ON onboarding.onboarding_cases TO nodaltra_api_runtime;

GRANT UPDATE (
  business_start_date,accounting_cutover_date,fiscal_year_start_month,
  tax_profile_snapshot,business_profile_snapshot,source_system,updated_at
) ON onboarding.onboarding_cases TO nodaltra_api_runtime;

GRANT UPDATE (status,evidence_refs,updated_at)
ON onboarding.onboarding_requirements TO nodaltra_api_runtime;

GRANT INSERT (
  organization_id,legal_entity_id,onboarding_case_id,migration_batch_id,as_of_date,
  currency_code,source_trial_balance_document_id,source_hash,status,created_by
) ON onboarding.opening_balance_batches TO nodaltra_api_runtime;

GRANT INSERT (
  organization_id,legal_entity_id,onboarding_case_id,registration_type,jurisdiction_code,
  authority_name,external_reference,status,effective_from,expires_at,renewal_due_at,
  public_certificate_metadata,source_document_id,responsible_user_id,metadata_snapshot
) ON onboarding.external_registrations TO nodaltra_api_runtime;

GRANT INSERT (
  organization_id,legal_entity_id,onboarding_case_id,flow_code,source_system,source_channel,
  target_module,target_subledger,idempotency_namespace,event_mapping,dimension_mapping,
  required_documents,control_totals_schema,cadence,status,effective_from,effective_to,created_by
) ON onboarding.business_flow_mappings TO nodaltra_api_runtime;

-- Runtime can create a case only in collecting state and cannot directly activate it.
CREATE OR REPLACE FUNCTION onboarding.enforce_runtime_workflow_state()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, onboarding
AS $$
BEGIN
  IF pg_has_role(session_user, 'nodaltra_api_runtime', 'member') THEN
    IF TG_TABLE_NAME = 'onboarding_cases' AND NEW.status <> 'collecting' THEN
      RAISE EXCEPTION 'Runtime may only create collecting onboarding cases' USING ERRCODE='42501';
    ELSIF TG_TABLE_NAME = 'opening_balance_batches' AND NEW.status <> 'draft' THEN
      RAISE EXCEPTION 'Runtime may only create draft opening batches' USING ERRCODE='42501';
    ELSIF TG_TABLE_NAME = 'external_registrations' AND NEW.status NOT IN ('not_started','in_progress') THEN
      RAISE EXCEPTION 'Runtime may not mark external registrations verified or active' USING ERRCODE='42501';
    ELSIF TG_TABLE_NAME = 'business_flow_mappings' AND NEW.status <> 'draft' THEN
      RAISE EXCEPTION 'Runtime may only create draft business-flow mappings' USING ERRCODE='42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_runtime_onboarding_case_state ON onboarding.onboarding_cases;
CREATE TRIGGER trg_runtime_onboarding_case_state
BEFORE INSERT ON onboarding.onboarding_cases
FOR EACH ROW EXECUTE FUNCTION onboarding.enforce_runtime_workflow_state();

DROP TRIGGER IF EXISTS trg_runtime_opening_batch_state ON onboarding.opening_balance_batches;
CREATE TRIGGER trg_runtime_opening_batch_state
BEFORE INSERT ON onboarding.opening_balance_batches
FOR EACH ROW EXECUTE FUNCTION onboarding.enforce_runtime_workflow_state();

DROP TRIGGER IF EXISTS trg_runtime_registration_state ON onboarding.external_registrations;
CREATE TRIGGER trg_runtime_registration_state
BEFORE INSERT ON onboarding.external_registrations
FOR EACH ROW EXECUTE FUNCTION onboarding.enforce_runtime_workflow_state();

DROP TRIGGER IF EXISTS trg_runtime_business_flow_state ON onboarding.business_flow_mappings;
CREATE TRIGGER trg_runtime_business_flow_state
BEFORE INSERT ON onboarding.business_flow_mappings
FOR EACH ROW EXECUTE FUNCTION onboarding.enforce_runtime_workflow_state();

DROP TRIGGER IF EXISTS trg_runtime_requirement_verification_guard ON onboarding.onboarding_requirements;
CREATE OR REPLACE FUNCTION onboarding.prevent_runtime_requirement_verification()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, onboarding
AS $$
BEGIN
  IF pg_has_role(session_user, 'nodaltra_api_runtime', 'member')
     AND NEW.status <> 'submitted'
     AND NEW.status IS DISTINCT FROM OLD.status THEN
    RAISE EXCEPTION 'Runtime may submit evidence but cannot verify or waive onboarding requirements' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER trg_runtime_requirement_verification_guard
BEFORE UPDATE ON onboarding.onboarding_requirements
FOR EACH ROW EXECUTE FUNCTION onboarding.prevent_runtime_requirement_verification();

REVOKE ALL ON FUNCTION onboarding.enforce_runtime_workflow_state() FROM PUBLIC;
REVOKE ALL ON FUNCTION onboarding.prevent_runtime_requirement_verification() FROM PUBLIC;

COMMIT;
