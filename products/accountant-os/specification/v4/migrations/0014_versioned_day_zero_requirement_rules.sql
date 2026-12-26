-- NODALTRA Accounting OS — versioned, source-backed Day Zero requirement rules.
-- Rules are tenant-authored; no statutory requirements are seeded or inferred.
-- Independent source verification and independent reviewer approval are mandatory.
BEGIN;

CREATE TABLE IF NOT EXISTS onboarding.requirement_rule_sets (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  organization_id uuid NOT NULL REFERENCES tenancy.organizations(id),
  rule_key text NOT NULL,
  jurisdiction_code text NOT NULL,
  created_by uuid NOT NULL REFERENCES identity.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_requirement_rule_sets_org_id UNIQUE (organization_id,id),
  CONSTRAINT uq_requirement_rule_sets_key UNIQUE (organization_id,rule_key,jurisdiction_code),
  CONSTRAINT ck_requirement_rule_sets_key CHECK (rule_key ~ '^[a-z][a-z0-9_]{2,63}$'),
  CONSTRAINT ck_requirement_rule_sets_jurisdiction CHECK (jurisdiction_code ~ '^[A-Z0-9][A-Z0-9._-]{1,31}$')
);

CREATE TABLE IF NOT EXISTS onboarding.requirement_rule_versions (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  organization_id uuid NOT NULL,
  rule_set_id uuid NOT NULL,
  version_no integer NOT NULL CHECK (version_no > 0),
  requirement_title text NOT NULL,
  requirement_domain text NOT NULL,
  owner_role text,
  is_blocking boolean NOT NULL DEFAULT true,
  applicability_expression jsonb NOT NULL,
  required_evidence_types jsonb NOT NULL DEFAULT '[]'::jsonb,
  effective_from date NOT NULL,
  effective_to date,
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft','review_pending','approved','rejected')),
  created_by uuid NOT NULL REFERENCES identity.users(id),
  reviewed_by uuid REFERENCES identity.users(id),
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_requirement_rule_versions_org_id UNIQUE (organization_id,id),
  CONSTRAINT uq_requirement_rule_versions_no UNIQUE (organization_id,rule_set_id,version_no),
  CONSTRAINT fk_requirement_rule_version_set FOREIGN KEY (organization_id,rule_set_id)
    REFERENCES onboarding.requirement_rule_sets(organization_id,id),
  CONSTRAINT ck_requirement_rule_version_title CHECK (length(btrim(requirement_title)) BETWEEN 3 AND 240),
  CONSTRAINT ck_requirement_rule_version_domain CHECK (requirement_domain ~ '^[a-z][a-z0-9_]{1,47}$'),
  CONSTRAINT ck_requirement_rule_expression_object CHECK (jsonb_typeof(applicability_expression)='object'),
  CONSTRAINT ck_requirement_rule_evidence_array CHECK (jsonb_typeof(required_evidence_types)='array'),
  CONSTRAINT ck_requirement_rule_version_dates CHECK (effective_to IS NULL OR effective_to >= effective_from),
  CONSTRAINT ck_requirement_rule_review_metadata CHECK (
    (status IN ('draft','review_pending') AND reviewed_by IS NULL AND reviewed_at IS NULL)
    OR (status IN ('approved','rejected') AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL)
  )
);

CREATE TABLE IF NOT EXISTS onboarding.requirement_rule_sources (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  organization_id uuid NOT NULL,
  rule_version_id uuid NOT NULL,
  authority_name text NOT NULL,
  authority_reference text NOT NULL,
  source_url text NOT NULL,
  source_snapshot_sha256 char(64) NOT NULL,
  source_status text NOT NULL DEFAULT 'pending_review'
    CHECK (source_status IN ('pending_review','verified','rejected')),
  verified_by uuid REFERENCES identity.users(id),
  verified_at timestamptz,
  verification_note text,
  created_by uuid NOT NULL REFERENCES identity.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_requirement_rule_sources_org_id UNIQUE (organization_id,id),
  CONSTRAINT fk_requirement_rule_source_version FOREIGN KEY (organization_id,rule_version_id)
    REFERENCES onboarding.requirement_rule_versions(organization_id,id),
  CONSTRAINT ck_requirement_rule_source_authority CHECK (length(btrim(authority_name)) BETWEEN 2 AND 160),
  CONSTRAINT ck_requirement_rule_source_reference CHECK (length(btrim(authority_reference)) BETWEEN 2 AND 240),
  CONSTRAINT ck_requirement_rule_source_url CHECK (
    source_url ~* '^https://([a-z0-9-]+\\.)*gob\\.mx(/[^[:space:]#]*)?$'
  ),
  CONSTRAINT ck_requirement_rule_source_sha CHECK (source_snapshot_sha256 ~ '^[a-f0-9]{64}$'),
  CONSTRAINT ck_requirement_rule_source_verification CHECK (
    (source_status='pending_review' AND verified_by IS NULL AND verified_at IS NULL)
    OR (source_status IN ('verified','rejected') AND verified_by IS NOT NULL AND verified_at IS NOT NULL)
  )
);

CREATE TABLE IF NOT EXISTS onboarding.requirement_rule_approvals (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  organization_id uuid NOT NULL,
  rule_version_id uuid NOT NULL,
  reviewer_user_id uuid NOT NULL REFERENCES identity.users(id),
  decision text NOT NULL CHECK (decision IN ('approve','reject')),
  rationale text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_requirement_rule_approval_version FOREIGN KEY (organization_id,rule_version_id)
    REFERENCES onboarding.requirement_rule_versions(organization_id,id),
  CONSTRAINT uq_requirement_rule_approval_version UNIQUE (organization_id,rule_version_id),
  CONSTRAINT ck_requirement_rule_approval_rationale CHECK (length(btrim(rationale)) >= 15)
);

ALTER TABLE onboarding.requirement_rule_sets ENABLE ROW LEVEL SECURITY;
ALTER TABLE onboarding.requirement_rule_sets FORCE ROW LEVEL SECURITY;
CREATE POLICY pol_requirement_rule_sets_tenant ON onboarding.requirement_rule_sets
  USING (organization_id=platform.current_organization_id())
  WITH CHECK (organization_id=platform.current_organization_id());

ALTER TABLE onboarding.requirement_rule_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE onboarding.requirement_rule_versions FORCE ROW LEVEL SECURITY;
CREATE POLICY pol_requirement_rule_versions_tenant ON onboarding.requirement_rule_versions
  USING (organization_id=platform.current_organization_id())
  WITH CHECK (organization_id=platform.current_organization_id());

ALTER TABLE onboarding.requirement_rule_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE onboarding.requirement_rule_sources FORCE ROW LEVEL SECURITY;
CREATE POLICY pol_requirement_rule_sources_tenant ON onboarding.requirement_rule_sources
  USING (organization_id=platform.current_organization_id())
  WITH CHECK (organization_id=platform.current_organization_id());

ALTER TABLE onboarding.requirement_rule_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE onboarding.requirement_rule_approvals FORCE ROW LEVEL SECURITY;
CREATE POLICY pol_requirement_rule_approvals_tenant ON onboarding.requirement_rule_approvals
  USING (organization_id=platform.current_organization_id())
  WITH CHECK (organization_id=platform.current_organization_id());

ALTER TABLE onboarding.onboarding_requirements
  ADD COLUMN IF NOT EXISTS applicability_evaluation jsonb NOT NULL DEFAULT '{}'::jsonb;

DO $r$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname='ck_onboarding_requirement_applicability_evaluation'
      AND conrelid='onboarding.onboarding_requirements'::regclass
  ) THEN
    ALTER TABLE onboarding.onboarding_requirements
      ADD CONSTRAINT ck_onboarding_requirement_applicability_evaluation
      CHECK (jsonb_typeof(applicability_evaluation)='object');
  END IF;
END $r$;

DO $r$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname='ck_onboarding_requirement_applicability_evaluation'
      AND conrelid='onboarding.onboarding_requirements'::regclass
  ) THEN
    ALTER TABLE onboarding.onboarding_requirements
      ADD CONSTRAINT ck_onboarding_requirement_applicability_evaluation
      CHECK (jsonb_typeof(applicability_evaluation)='object');
  END IF;
END $r$;

DO $r$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname='fk_onboarding_requirement_rule_version'
      AND conrelid='onboarding.onboarding_requirements'::regclass
  ) THEN
    ALTER TABLE onboarding.onboarding_requirements
      ADD CONSTRAINT fk_onboarding_requirement_rule_version
      FOREIGN KEY (organization_id,source_rule_version_id)
      REFERENCES onboarding.requirement_rule_versions(organization_id,id);
  END IF;
END $r$;

CREATE INDEX IF NOT EXISTS ix_onboarding_requirements_source_rule
  ON onboarding.onboarding_requirements(organization_id,source_rule_version_id)
  WHERE source_rule_version_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS ix_requirement_rule_sets_jurisdiction
  ON onboarding.requirement_rule_sets(organization_id,jurisdiction_code,rule_key);
CREATE INDEX IF NOT EXISTS ix_requirement_rule_versions_status
  ON onboarding.requirement_rule_versions(organization_id,rule_set_id,status,version_no DESC);
CREATE INDEX IF NOT EXISTS ix_requirement_rule_sources_status
  ON onboarding.requirement_rule_sources(organization_id,rule_version_id,source_status);
CREATE INDEX IF NOT EXISTS ix_requirement_rule_approvals_reviewer
  ON onboarding.requirement_rule_approvals(organization_id,reviewer_user_id,created_at DESC);

CREATE OR REPLACE FUNCTION onboarding.guard_requirement_rule_set_insert()
RETURNS trigger
LANGUAGE plpgsql
SET search_path=pg_catalog,onboarding,platform
AS $r$
BEGIN
  IF NEW.created_by IS DISTINCT FROM platform.current_user_id()
     OR NOT platform.has_permission('onboarding.rules.draft') THEN
    RAISE EXCEPTION 'Creating a requirement rule set requires the draft permission and authenticated actor ownership' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END;
$r$;

CREATE TRIGGER trg_requirement_rule_set_insert
BEFORE INSERT ON onboarding.requirement_rule_sets
FOR EACH ROW EXECUTE FUNCTION onboarding.guard_requirement_rule_set_insert();

CREATE OR REPLACE FUNCTION onboarding.guard_requirement_rule_source_insert()
RETURNS trigger
LANGUAGE plpgsql
SET search_path=pg_catalog,onboarding,platform
AS $r$
DECLARE
  v_version_status text;
BEGIN
  IF NEW.created_by IS DISTINCT FROM platform.current_user_id()
     OR NOT platform.has_permission('onboarding.rules.draft') THEN
    RAISE EXCEPTION 'Creating a requirement source requires the draft permission and authenticated actor ownership' USING ERRCODE='42501';
  END IF;
  SELECT status INTO v_version_status
  FROM onboarding.requirement_rule_versions
  WHERE organization_id=NEW.organization_id AND id=NEW.rule_version_id;
  IF v_version_status IS DISTINCT FROM 'draft' THEN
    RAISE EXCEPTION 'Sources may only be attached to a draft rule version' USING ERRCODE='42501';
  END IF;
  IF NEW.source_status <> 'pending_review' OR NEW.verified_by IS NOT NULL OR NEW.verified_at IS NOT NULL THEN
    RAISE EXCEPTION 'A new source citation must start pending independent review' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END;
$r$;

CREATE TRIGGER trg_requirement_rule_source_insert
BEFORE INSERT ON onboarding.requirement_rule_sources
FOR EACH ROW EXECUTE FUNCTION onboarding.guard_requirement_rule_source_insert();

-- Evidence sources are immutable once reviewed. The person verifying a source
-- must be authenticated, distinct from its creator, and explicitly permissioned by the API.
CREATE OR REPLACE FUNCTION onboarding.guard_requirement_rule_source_review()
RETURNS trigger
LANGUAGE plpgsql
SET search_path=pg_catalog,onboarding,platform
AS $$
BEGIN
  IF OLD.source_status <> 'pending_review' THEN
    RAISE EXCEPTION 'Reviewed rule sources are immutable' USING ERRCODE='42501';
  END IF;
  IF NOT platform.has_permission('onboarding.rules.source.verify') THEN
    RAISE EXCEPTION 'Source verification requires the onboarding.rules.source.verify permission' USING ERRCODE='42501';
  END IF;
  IF NEW.source_status NOT IN ('verified','rejected')
     OR NEW.verified_by IS DISTINCT FROM platform.current_user_id()
     OR NEW.verified_by IS NULL
     OR NEW.verified_by = OLD.created_by
     OR NEW.verified_at IS NULL
     OR length(btrim(coalesce(NEW.verification_note,''))) < 15 THEN
    RAISE EXCEPTION 'Rule source review requires an independent reviewer, timestamp and rationale' USING ERRCODE='42501';
  END IF;
  IF (to_jsonb(NEW) - ARRAY['source_status','verified_by','verified_at','verification_note'])
     IS DISTINCT FROM
     (to_jsonb(OLD) - ARRAY['source_status','verified_by','verified_at','verification_note']) THEN
    RAISE EXCEPTION 'Source citation metadata cannot be changed during verification' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_requirement_rule_source_review
BEFORE UPDATE ON onboarding.requirement_rule_sources
FOR EACH ROW EXECUTE FUNCTION onboarding.guard_requirement_rule_source_review();

-- Versions can be edited only while draft. Submission requires at least one
-- independently verified official source. A review_pending version is immutable.
CREATE OR REPLACE FUNCTION onboarding.guard_requirement_rule_version_transition()
RETURNS trigger
LANGUAGE plpgsql
SET search_path=pg_catalog,onboarding,platform
AS $$
DECLARE
  v_verified_sources integer;
  v_approval_decision text;
  v_approval_reviewer uuid;
  v_expected_decision text;
BEGIN
  IF TG_OP='INSERT' THEN
    IF NEW.status <> 'draft'
       OR NEW.created_by IS DISTINCT FROM platform.current_user_id()
       OR NOT platform.has_permission('onboarding.rules.draft') THEN
      RAISE EXCEPTION 'Requirement rule versions must begin as actor-owned drafts with the draft permission' USING ERRCODE='42501';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.status='draft' AND NEW.status='draft' THEN
    IF NEW.created_by IS DISTINCT FROM OLD.created_by
       OR NEW.organization_id IS DISTINCT FROM OLD.organization_id
       OR NEW.rule_set_id IS DISTINCT FROM OLD.rule_set_id
       OR NEW.version_no IS DISTINCT FROM OLD.version_no THEN
      RAISE EXCEPTION 'Requirement rule version identity is immutable' USING ERRCODE='42501';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.status='draft' AND NEW.status='review_pending' THEN
    IF NOT platform.has_permission('onboarding.rules.submit') THEN
      RAISE EXCEPTION 'Submitting requirement rules requires the onboarding.rules.submit permission' USING ERRCODE='42501';
    END IF;
    SELECT count(*) INTO v_verified_sources
    FROM onboarding.requirement_rule_sources s
    WHERE s.organization_id=OLD.organization_id
      AND s.rule_version_id=OLD.id
      AND s.source_status='verified'
      AND s.verified_by IS DISTINCT FROM OLD.created_by;
    IF v_verified_sources < 1 THEN
      RAISE EXCEPTION 'At least one independently verified official source is required before rule submission' USING ERRCODE='23514';
    END IF;
    IF (to_jsonb(NEW) - ARRAY['status','reviewed_by','reviewed_at','updated_at'])
       IS DISTINCT FROM
       (to_jsonb(OLD) - ARRAY['status','reviewed_by','reviewed_at','updated_at']) THEN
      RAISE EXCEPTION 'Rule content is frozen when submitted for approval' USING ERRCODE='42501';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.status='review_pending' AND NEW.status IN ('approved','rejected') THEN
    IF NOT platform.has_permission('onboarding.rules.approve') THEN
      RAISE EXCEPTION 'Requirement rule decisions require the onboarding.rules.approve permission' USING ERRCODE='42501';
    END IF;
    IF NEW.reviewed_by IS NULL
       OR NEW.reviewed_by IS DISTINCT FROM platform.current_user_id()
       OR NEW.reviewed_by = OLD.created_by
       OR EXISTS (
         SELECT 1 FROM onboarding.requirement_rule_sources s
         WHERE s.organization_id=OLD.organization_id
           AND s.rule_version_id=OLD.id
           AND s.source_status='verified'
           AND s.verified_by=NEW.reviewed_by
       )
       OR NEW.reviewed_at IS NULL THEN
      RAISE EXCEPTION 'Rule approval requires an independent authenticated reviewer' USING ERRCODE='42501';
    END IF;
    SELECT a.decision,a.reviewer_user_id INTO v_approval_decision,v_approval_reviewer
    FROM onboarding.requirement_rule_approvals a
    WHERE a.organization_id=OLD.organization_id
      AND a.rule_version_id=OLD.id;
    v_expected_decision := CASE WHEN NEW.status='approved' THEN 'approve' ELSE 'reject' END;
    IF v_approval_reviewer IS DISTINCT FROM NEW.reviewed_by
       OR v_approval_decision IS DISTINCT FROM v_expected_decision THEN
      RAISE EXCEPTION 'A matching independent approval record is required for the rule decision' USING ERRCODE='23514';
    END IF;
    IF (to_jsonb(NEW) - ARRAY['status','reviewed_by','reviewed_at','updated_at'])
       IS DISTINCT FROM
       (to_jsonb(OLD) - ARRAY['status','reviewed_by','reviewed_at','updated_at']) THEN
      RAISE EXCEPTION 'Rule content cannot change during approval' USING ERRCODE='42501';
    END IF;
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Invalid requirement rule version state transition: % -> %',OLD.status,NEW.status USING ERRCODE='42501';
END;
$$;

CREATE TRIGGER trg_requirement_rule_version_transition
BEFORE INSERT OR UPDATE ON onboarding.requirement_rule_versions
FOR EACH ROW EXECUTE FUNCTION onboarding.guard_requirement_rule_version_transition();

CREATE OR REPLACE FUNCTION onboarding.guard_requirement_rule_approval_insert()
RETURNS trigger
LANGUAGE plpgsql
SET search_path=pg_catalog,onboarding,platform
AS $$
DECLARE
  v_creator uuid;
  v_status text;
BEGIN
  IF NEW.reviewer_user_id IS DISTINCT FROM platform.current_user_id()
     OR NOT platform.has_permission('onboarding.rules.approve') THEN
    RAISE EXCEPTION 'Approval reviewer must match the authenticated context and hold the approval permission' USING ERRCODE='42501';
  END IF;
  SELECT created_by,status INTO v_creator,v_status
  FROM onboarding.requirement_rule_versions
  WHERE organization_id=NEW.organization_id AND id=NEW.rule_version_id
  FOR UPDATE;
  IF v_creator IS NULL OR v_status <> 'review_pending' OR NEW.reviewer_user_id=v_creator
     OR EXISTS (
       SELECT 1 FROM onboarding.requirement_rule_sources s
       WHERE s.organization_id=NEW.organization_id
         AND s.rule_version_id=NEW.rule_version_id
         AND s.source_status='verified'
         AND s.verified_by=NEW.reviewer_user_id
     ) THEN
    RAISE EXCEPTION 'Only a reviewer distinct from the author and source verifier may decide a submitted rule version' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_requirement_rule_approval_insert
BEFORE INSERT ON onboarding.requirement_rule_approvals
FOR EACH ROW EXECUTE FUNCTION onboarding.guard_requirement_rule_approval_insert();

-- Explicit role permissions; no role receives statutory source content by default.
INSERT INTO security.role_permissions(role_key,permission_key,effect) VALUES
  ('accountant','onboarding.rules.read','allow'),
  ('accountant','onboarding.rules.draft','allow'),
  ('accountant','onboarding.rules.submit','allow'),
  ('accountant','onboarding.requirements.evaluate','allow'),
  ('reviewer','onboarding.rules.read','allow'),
  ('reviewer','onboarding.rules.source.verify','allow'),
  ('reviewer','onboarding.rules.approve','allow'),
  ('auditor','onboarding.rules.read','allow')
ON CONFLICT(role_key,permission_key) DO UPDATE SET effect=EXCLUDED.effect;

GRANT SELECT ON
  onboarding.requirement_rule_sets,
  onboarding.requirement_rule_versions,
  onboarding.requirement_rule_sources,
  onboarding.requirement_rule_approvals
TO nodaltra_api_runtime;

GRANT INSERT (organization_id,rule_key,jurisdiction_code,created_by)
  ON onboarding.requirement_rule_sets TO nodaltra_api_runtime;

GRANT INSERT (
  organization_id,rule_set_id,version_no,requirement_title,requirement_domain,
  owner_role,is_blocking,applicability_expression,required_evidence_types,
  effective_from,effective_to,status,created_by
) ON onboarding.requirement_rule_versions TO nodaltra_api_runtime;

GRANT UPDATE (status,reviewed_by,reviewed_at,updated_at)
  ON onboarding.requirement_rule_versions TO nodaltra_api_runtime;

GRANT INSERT (
  organization_id,rule_version_id,authority_name,authority_reference,source_url,
  source_snapshot_sha256,source_status,created_by
) ON onboarding.requirement_rule_sources TO nodaltra_api_runtime;

GRANT UPDATE (source_status,verified_by,verified_at,verification_note)
  ON onboarding.requirement_rule_sources TO nodaltra_api_runtime;

GRANT INSERT (
  organization_id,rule_version_id,reviewer_user_id,decision,rationale
) ON onboarding.requirement_rule_approvals TO nodaltra_api_runtime;

GRANT INSERT (
  organization_id,onboarding_case_id,requirement_key,requirement_domain,title,
  applicability_status,status,is_blocking,owner_role,source_authority_ref,
  source_rule_version_id,required_evidence_types,evidence_refs,not_applicable_reason,
  applicability_evaluation
) ON onboarding.onboarding_requirements TO nodaltra_api_runtime;

GRANT UPDATE (
  applicability_status,status,is_blocking,not_applicable_reason,applicability_evaluation,updated_at
) ON onboarding.onboarding_requirements TO nodaltra_api_runtime;

CREATE OR REPLACE FUNCTION onboarding.guard_generated_requirement_insert()
RETURNS trigger
LANGUAGE plpgsql
SET search_path=pg_catalog,onboarding,platform
AS $r$
DECLARE
  v_rule_status text;
BEGIN
  IF pg_has_role(session_user,'nodaltra_api_runtime','member') THEN
    IF NOT platform.has_permission('onboarding.requirements.evaluate') THEN
      RAISE EXCEPTION 'Persisting generated requirements requires the evaluate permission' USING ERRCODE='42501';
    END IF;
    IF NEW.source_rule_version_id IS NULL THEN
      RAISE EXCEPTION 'The API runtime may only create requirements from approved source-backed rule versions' USING ERRCODE='42501';
    END IF;
    IF NEW.applicability_status NOT IN ('required','unknown','not_applicable')
       OR ((NEW.applicability_status='unknown' AND NEW.status <> 'blocked')
       OR (NEW.applicability_status<>'unknown' AND NEW.status <> 'open'))
       OR NEW.applicability_evaluation->>'evaluationStatus' IS DISTINCT FROM NEW.applicability_status
       OR NEW.applicability_evaluation->>'ruleVersionId' IS DISTINCT FROM NEW.source_rule_version_id::text
       OR jsonb_typeof(NEW.applicability_evaluation->'missingProfileFields') IS DISTINCT FROM 'array'
       OR NEW.evidence_refs <> '[]'::jsonb
       OR NEW.verified_by IS NOT NULL OR NEW.verified_at IS NOT NULL THEN
      RAISE EXCEPTION 'Generated requirement must start with a consistent evaluation, no evidence, and no verification' USING ERRCODE='23514';
    END IF;
    SELECT status INTO v_rule_status
    FROM onboarding.requirement_rule_versions
    WHERE organization_id=NEW.organization_id AND id=NEW.source_rule_version_id;
    IF v_rule_status IS DISTINCT FROM 'approved'
       OR NOT EXISTS (
         SELECT 1 FROM onboarding.requirement_rule_sources s
         WHERE s.organization_id=NEW.organization_id
           AND s.rule_version_id=NEW.source_rule_version_id
           AND s.source_status='verified'
       ) THEN
      RAISE EXCEPTION 'Generated requirements must reference an approved rule with an independently verified source' USING ERRCODE='23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$r$;

CREATE TRIGGER trg_generated_requirement_insert
BEFORE INSERT ON onboarding.onboarding_requirements
FOR EACH ROW EXECUTE FUNCTION onboarding.guard_generated_requirement_insert();


CREATE OR REPLACE FUNCTION onboarding.prevent_requirement_rule_approval_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path=pg_catalog,onboarding
AS $rule$
BEGIN
  RAISE EXCEPTION 'Requirement-rule approval records are append-only' USING ERRCODE='42501';
END;
$rule$;

CREATE TRIGGER trg_requirement_rule_approval_immutable
BEFORE UPDATE OR DELETE ON onboarding.requirement_rule_approvals
FOR EACH ROW EXECUTE FUNCTION onboarding.prevent_requirement_rule_approval_mutation();

CREATE OR REPLACE FUNCTION onboarding.prevent_runtime_requirement_verification()
RETURNS trigger
LANGUAGE plpgsql
SET search_path=pg_catalog,onboarding,platform
AS $r$
BEGIN
  IF pg_has_role(session_user,'nodaltra_api_runtime','member')
     AND NEW.status IS DISTINCT FROM OLD.status THEN
    IF NEW.status='submitted'
       AND platform.has_permission('onboarding.evidence.submit') THEN
      RETURN NEW;
    END IF;
    IF OLD.status IN ('open','blocked')
       AND NEW.status IN ('open','blocked')
       AND platform.has_permission('onboarding.requirements.evaluate')
       AND OLD.evidence_refs='[]'::jsonb
       AND NEW.evidence_refs='[]'::jsonb
       AND NEW.verified_by IS NULL
       AND NEW.verified_at IS NULL THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Runtime may submit evidence or safely re-evaluate an untouched requirement, but cannot verify or waive it' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END;
$r$;

CREATE OR REPLACE FUNCTION onboarding.guard_generated_requirement_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path=pg_catalog,onboarding,platform
AS $r$
DECLARE
  v_rule_status text;
BEGIN
  IF pg_has_role(session_user,'nodaltra_api_runtime','member') THEN
    IF NOT platform.has_permission('onboarding.requirements.evaluate')
       OR OLD.source_rule_version_id IS NULL
       OR NEW.source_rule_version_id IS DISTINCT FROM OLD.source_rule_version_id
       OR OLD.status NOT IN ('open','blocked')
       OR OLD.evidence_refs <> '[]'::jsonb
       OR OLD.verified_by IS NOT NULL OR OLD.verified_at IS NOT NULL THEN
      RAISE EXCEPTION 'Only untouched generated requirements may be re-evaluated' USING ERRCODE='42501';
    END IF;
    IF NEW.applicability_status NOT IN ('required','unknown','not_applicable')
       OR ((NEW.applicability_status='unknown' AND NEW.status <> 'blocked')
       OR (NEW.applicability_status<>'unknown' AND NEW.status <> 'open'))
       OR NEW.applicability_evaluation->>'evaluationStatus' IS DISTINCT FROM NEW.applicability_status
       OR NEW.applicability_evaluation->>'ruleVersionId' IS DISTINCT FROM NEW.source_rule_version_id::text
       OR jsonb_typeof(NEW.applicability_evaluation->'missingProfileFields') IS DISTINCT FROM 'array'
       OR NEW.evidence_refs <> OLD.evidence_refs
       OR NEW.verified_by IS NOT NULL OR NEW.verified_at IS NOT NULL
       OR (to_jsonb(NEW) - ARRAY['applicability_status','status','not_applicable_reason','applicability_evaluation','updated_at'])
          IS DISTINCT FROM
          (to_jsonb(OLD) - ARRAY['applicability_status','status','not_applicable_reason','applicability_evaluation','updated_at']) THEN
      RAISE EXCEPTION 'Requirement re-evaluation may update only the applicability result while preserving submitted evidence and identity' USING ERRCODE='42501';
    END IF;
    SELECT status INTO v_rule_status
    FROM onboarding.requirement_rule_versions
    WHERE organization_id=NEW.organization_id AND id=NEW.source_rule_version_id;
    IF v_rule_status IS DISTINCT FROM 'approved'
       OR NOT EXISTS (
         SELECT 1 FROM onboarding.requirement_rule_sources s
         WHERE s.organization_id=NEW.organization_id
           AND s.rule_version_id=NEW.source_rule_version_id
           AND s.source_status='verified'
       ) THEN
      RAISE EXCEPTION 'Re-evaluation requires an approved rule and independently verified source' USING ERRCODE='23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$r$;

CREATE TRIGGER trg_generated_requirement_update
BEFORE UPDATE ON onboarding.onboarding_requirements
FOR EACH ROW EXECUTE FUNCTION onboarding.guard_generated_requirement_update();

REVOKE ALL ON FUNCTION onboarding.guard_requirement_rule_set_insert() FROM PUBLIC;
REVOKE ALL ON FUNCTION onboarding.guard_requirement_rule_source_insert() FROM PUBLIC;
REVOKE ALL ON FUNCTION onboarding.guard_generated_requirement_insert() FROM PUBLIC;
REVOKE ALL ON FUNCTION onboarding.guard_requirement_rule_source_review() FROM PUBLIC;
REVOKE ALL ON FUNCTION onboarding.guard_requirement_rule_version_transition() FROM PUBLIC;
REVOKE ALL ON FUNCTION onboarding.guard_requirement_rule_approval_insert() FROM PUBLIC;
REVOKE ALL ON FUNCTION onboarding.prevent_requirement_rule_approval_mutation() FROM PUBLIC;
REVOKE ALL ON FUNCTION onboarding.guard_generated_requirement_update() FROM PUBLIC;

COMMIT;
