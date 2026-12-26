\set ON_ERROR_STOP on
DO $$
DECLARE
  v_tables integer;
  v_permissions integer;
  v_triggers integer;
BEGIN
  SELECT count(*) INTO v_tables
  FROM (VALUES
    ('requirement_rule_sets'),
    ('requirement_rule_versions'),
    ('requirement_rule_sources'),
    ('requirement_rule_approvals')
  ) expected(table_name)
  JOIN pg_namespace n ON n.nspname='onboarding'
  JOIN pg_class c ON c.relnamespace=n.oid AND c.relname=expected.table_name
  WHERE c.relrowsecurity AND c.relforcerowsecurity;

  IF v_tables <> 4 THEN
    RAISE EXCEPTION 'Expected RLS + FORCE RLS on all four requirement-rule tables, found %',v_tables;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid='onboarding.onboarding_requirements'::regclass
      AND conname='ck_onboarding_requirement_applicability_evaluation'
  ) THEN
    RAISE EXCEPTION 'Applicability evaluation evidence must be constrained to a JSON object';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE NOT tgisinternal
      AND tgname='trg_requirement_rule_approval_immutable'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE NOT tgisinternal
      AND tgname='trg_generated_requirement_update'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE NOT tgisinternal
      AND tgname='trg_generated_requirement_insert'
  ) THEN
    RAISE EXCEPTION 'Missing append-only approval or source-backed requirement triggers';
  END IF;

  SELECT count(*) INTO v_triggers
  FROM pg_trigger
  WHERE NOT tgisinternal
    AND tgname IN (
      'trg_requirement_rule_set_insert',
      'trg_requirement_rule_source_insert',
      'trg_requirement_rule_source_review',
      'trg_requirement_rule_version_transition',
      'trg_requirement_rule_approval_insert',
      'trg_requirement_rule_approval_immutable',
      'trg_generated_requirement_insert',
      'trg_generated_requirement_update',
      'trg_runtime_requirement_verification_guard'
    );
  IF v_triggers <> 9 THEN
    RAISE EXCEPTION 'Expected 9 database-enforced rule lifecycle triggers, found %',v_triggers;
  END IF;

  IF position('verified_by=NEW.reviewer_user_id' IN
       pg_get_functiondef('onboarding.guard_requirement_rule_approval_insert()'::regprocedure)) = 0
     OR position('verified_by=NEW.reviewed_by' IN
       pg_get_functiondef('onboarding.guard_requirement_rule_version_transition()'::regprocedure)) = 0 THEN
    RAISE EXCEPTION 'Final approver must differ from every source verifier';
  END IF;

  IF NOT has_column_privilege('nodaltra_api_runtime','onboarding.onboarding_requirements','applicability_status','UPDATE')
     OR NOT has_column_privilege('nodaltra_api_runtime','onboarding.onboarding_requirements','applicability_evaluation','UPDATE')
     OR has_column_privilege('nodaltra_api_runtime','onboarding.onboarding_requirements','source_rule_version_id','UPDATE')
     OR has_column_privilege('nodaltra_api_runtime','onboarding.onboarding_requirements','verified_at','UPDATE') THEN
    RAISE EXCEPTION 'Runtime may only update the constrained applicability result, not rule provenance or verification';
  END IF;

  IF NOT has_column_privilege('nodaltra_api_runtime','onboarding.onboarding_requirements','status','UPDATE')
     OR NOT has_column_privilege('nodaltra_api_runtime','onboarding.onboarding_requirements','not_applicable_reason','UPDATE') THEN
    RAISE EXCEPTION 'Runtime cannot safely refresh unevidenced applicability outcomes';
  END IF;

  IF NOT has_table_privilege('nodaltra_api_runtime','onboarding.requirement_rule_sets','SELECT')
     OR NOT has_table_privilege('nodaltra_api_runtime','onboarding.requirement_rule_versions','SELECT')
     OR NOT has_table_privilege('nodaltra_api_runtime','onboarding.requirement_rule_sources','SELECT')
     OR NOT has_table_privilege('nodaltra_api_runtime','onboarding.requirement_rule_approvals','SELECT') THEN
    RAISE EXCEPTION 'API runtime is missing scoped reads on requirement-rule tables';
  END IF;

  IF NOT has_column_privilege('nodaltra_api_runtime','onboarding.requirement_rule_versions','status','UPDATE')
     OR has_column_privilege('nodaltra_api_runtime','onboarding.requirement_rule_versions','applicability_expression','UPDATE')
     OR has_column_privilege('nodaltra_api_runtime','onboarding.requirement_rule_versions','requirement_title','UPDATE') THEN
    RAISE EXCEPTION 'Rule versions must freeze their content at submission/approval';
  END IF;

  IF NOT has_column_privilege('nodaltra_api_runtime','onboarding.requirement_rule_sources','source_status','UPDATE')
     OR has_column_privilege('nodaltra_api_runtime','onboarding.requirement_rule_sources','source_url','UPDATE')
     OR has_column_privilege('nodaltra_api_runtime','onboarding.requirement_rule_sources','source_snapshot_sha256','UPDATE') THEN
    RAISE EXCEPTION 'Source verification must not mutate the cited official source';
  END IF;

  IF NOT has_column_privilege('nodaltra_api_runtime','onboarding.requirement_rule_approvals','decision','INSERT')
     OR has_table_privilege('nodaltra_api_runtime','onboarding.requirement_rule_approvals','UPDATE')
     OR has_table_privilege('nodaltra_api_runtime','onboarding.requirement_rule_approvals','DELETE') THEN
    RAISE EXCEPTION 'Rule approvals must be append-only';
  END IF;

  IF NOT has_column_privilege('nodaltra_api_runtime','onboarding.onboarding_requirements','source_rule_version_id','INSERT')
     OR NOT has_column_privilege('nodaltra_api_runtime','onboarding.onboarding_requirements','applicability_status','INSERT')
     OR NOT has_column_privilege('nodaltra_api_runtime','onboarding.onboarding_requirements','applicability_evaluation','INSERT') THEN
    RAISE EXCEPTION 'The evaluator cannot persist its versioned applicability result';
  END IF;

  IF NOT has_column_privilege('nodaltra_api_runtime','onboarding.requirement_rule_sources','verified_by','UPDATE')
     OR has_column_privilege('nodaltra_api_runtime','onboarding.requirement_rule_sources','created_by','UPDATE') THEN
    RAISE EXCEPTION 'Source review must be independent and must not rewrite source ownership';
  END IF;

  IF NOT has_column_privilege('nodaltra_api_runtime','onboarding.requirement_rule_versions','reviewed_by','UPDATE')
     OR has_column_privilege('nodaltra_api_runtime','onboarding.requirement_rule_versions','created_by','UPDATE') THEN
    RAISE EXCEPTION 'Rule review cannot change authorship';
  END IF;

  IF NOT has_column_privilege('nodaltra_api_runtime','onboarding.requirement_rule_sets','rule_key','INSERT')
     OR has_column_privilege('nodaltra_api_runtime','onboarding.requirement_rule_sets','created_at','INSERT') THEN
    RAISE EXCEPTION 'Rule set inserts must not override identity timestamps';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid='onboarding.onboarding_requirements'::regclass
      AND conname='fk_onboarding_requirement_rule_version'
  ) THEN
    RAISE EXCEPTION 'Generated requirements must reference a real immutable rule version';
  END IF;

  IF position('inegi.org.mx' IN pg_get_constraintdef(
       'onboarding.ck_requirement_rule_source_url'::regclass
     )) = 0 THEN
    RAISE EXCEPTION 'Official INEGI source host must be permitted by the source URL constraint';
  END IF;

  IF NOT (
    'https://www.inegi.org.mx/temas/uma/' ~*
    '^https://(www[.])?inegi[.]org[.]mx(/[^[:space:]#]*)?
    RAISE EXCEPTION 'Requirement rules need a tenant/jurisdiction lookup index';
  END IF;

  SELECT count(*) INTO v_permissions
  FROM security.role_permissions
  WHERE (role_key='accountant' AND permission_key IN (
    'onboarding.rules.read','onboarding.rules.draft','onboarding.rules.submit','onboarding.requirements.evaluate'
  )) OR (role_key='reviewer' AND permission_key IN (
    'onboarding.rules.read','onboarding.rules.source.verify','onboarding.rules.approve'
  )) OR (role_key='auditor' AND permission_key='onboarding.rules.read');

  IF v_permissions <> 8 THEN
    RAISE EXCEPTION 'Expected 8 role-specific requirement-rule permissions, found %',v_permissions;
  END IF;

  IF has_table_privilege('nodaltra_api_runtime','onboarding.requirement_rule_approvals','TRUNCATE')
     OR has_table_privilege('nodaltra_api_runtime','onboarding.requirement_rule_versions','DELETE')
     OR has_table_privilege('nodaltra_api_runtime','onboarding.requirement_rule_sources','DELETE') THEN
    RAISE EXCEPTION 'Runtime must not erase the versioned source/approval history';
  END IF;

  RAISE NOTICE 'REQUIREMENT_RULE_ENGINE_PRIVILEGES=PASS (tenant RLS %, permissions %, append-only approvals)',v_tables,v_permissions;
END $$;

  ) OR (
    'https://inegi.org.mx.evil.example/temas/uma/' ~*
    '^https://(www[.])?inegi[.]org[.]mx(/[^[:space:]#]*)?
    RAISE EXCEPTION 'Requirement rules need a tenant/jurisdiction lookup index';
  END IF;

  SELECT count(*) INTO v_permissions
  FROM security.role_permissions
  WHERE (role_key='accountant' AND permission_key IN (
    'onboarding.rules.read','onboarding.rules.draft','onboarding.rules.submit','onboarding.requirements.evaluate'
  )) OR (role_key='reviewer' AND permission_key IN (
    'onboarding.rules.read','onboarding.rules.source.verify','onboarding.rules.approve'
  )) OR (role_key='auditor' AND permission_key='onboarding.rules.read');

  IF v_permissions <> 8 THEN
    RAISE EXCEPTION 'Expected 8 role-specific requirement-rule permissions, found %',v_permissions;
  END IF;

  IF has_table_privilege('nodaltra_api_runtime','onboarding.requirement_rule_approvals','TRUNCATE')
     OR has_table_privilege('nodaltra_api_runtime','onboarding.requirement_rule_versions','DELETE')
     OR has_table_privilege('nodaltra_api_runtime','onboarding.requirement_rule_sources','DELETE') THEN
    RAISE EXCEPTION 'Runtime must not erase the versioned source/approval history';
  END IF;

  RAISE NOTICE 'REQUIREMENT_RULE_ENGINE_PRIVILEGES=PASS (tenant RLS %, permissions %, append-only approvals)',v_tables,v_permissions;
END $$;

  ) THEN
    RAISE EXCEPTION 'INEGI source host allowlist must accept official URLs and reject deceptive domains';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname='onboarding' AND indexname='ix_requirement_rule_sets_jurisdiction'
  ) THEN
    RAISE EXCEPTION 'Requirement rules need a tenant/jurisdiction lookup index';
  END IF;

  SELECT count(*) INTO v_permissions
  FROM security.role_permissions
  WHERE (role_key='accountant' AND permission_key IN (
    'onboarding.rules.read','onboarding.rules.draft','onboarding.rules.submit','onboarding.requirements.evaluate'
  )) OR (role_key='reviewer' AND permission_key IN (
    'onboarding.rules.read','onboarding.rules.source.verify','onboarding.rules.approve'
  )) OR (role_key='auditor' AND permission_key='onboarding.rules.read');

  IF v_permissions <> 8 THEN
    RAISE EXCEPTION 'Expected 8 role-specific requirement-rule permissions, found %',v_permissions;
  END IF;

  IF has_table_privilege('nodaltra_api_runtime','onboarding.requirement_rule_approvals','TRUNCATE')
     OR has_table_privilege('nodaltra_api_runtime','onboarding.requirement_rule_versions','DELETE')
     OR has_table_privilege('nodaltra_api_runtime','onboarding.requirement_rule_sources','DELETE') THEN
    RAISE EXCEPTION 'Runtime must not erase the versioned source/approval history';
  END IF;

  RAISE NOTICE 'REQUIREMENT_RULE_ENGINE_PRIVILEGES=PASS (tenant RLS %, permissions %, append-only approvals)',v_tables,v_permissions;
END $$;
