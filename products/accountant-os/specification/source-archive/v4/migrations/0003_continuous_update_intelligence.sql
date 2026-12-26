-- NODALTRA Accounting OS — M27 Continuous Update & Ecosystem Intelligence
-- Draft migration: review and execute in disposable PostgreSQL staging before production.
-- Platform-global source tables are platform-service controlled; tenant tables have RLS.
BEGIN;
CREATE SCHEMA IF NOT EXISTS "platform_update";

CREATE TABLE IF NOT EXISTS "platform_update"."source_registry" (
  "source_id" text,
  "authority" text,
  "title" text,
  "category" text[],
  "authority_tier" text,
  "jurisdiction" text,
  "scope_tags" jsonb,
  "canonical_url" text,
  "retrieval_method" text,
  "polling_cadence" text,
  "freshness_slo_hours" integer,
  "license_status" text,
  "terms_reference" text NULL,
  "status" text,
  "owner_role" text,
  "parser_key" text NULL,
  "last_success_at" timestamptz NULL,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "pk_source_registry" PRIMARY KEY (source_id),
  CONSTRAINT "ck_source_tier" CHECK (authority_tier IN ('A1_PRIMARY_LEGAL','A2_OFFICIAL_AUTHORITY','A3_LICENSED_STANDARD','B1_VENDOR','B2_SECURITY_ADVISORY','C_SECONDARY_SIGNAL','I_INTERNAL_POLICY')),
  CONSTRAINT "ck_source_status" CHECK (status IN ('active','paused','deprecated')),
  CONSTRAINT "ck_source_freshness" CHECK (freshness_slo_hours > 0)
);

CREATE TABLE IF NOT EXISTS "platform_update"."source_observations" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "source_id" text,
  "external_id" text NULL,
  "canonical_url" text,
  "observed_at" timestamptz,
  "published_at" timestamptz NULL,
  "announced_at" timestamptz NULL,
  "effective_from" date NULL,
  "effective_to" date NULL,
  "publication_status" text,
  "content_hash" char(64),
  "etag" text NULL,
  "content_type" text NULL,
  "artifact_ref" text NULL,
  "parsed_metadata" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "parser_version" text,
  "verification_status" text,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "pk_source_observations" PRIMARY KEY (id),
  CONSTRAINT "fk_observation_source" FOREIGN KEY (source_id) REFERENCES platform_update.source_registry(source_id),
  CONSTRAINT "uq_observation_hash" UNIQUE (source_id,content_hash),
  CONSTRAINT "ck_observation_publication_status" CHECK (publication_status IN ('DRAFT','ANTICIPATED','PUBLISHED','EFFECTIVE','REPEALED','WITHDRAWN','UNKNOWN')),
  CONSTRAINT "ck_observation_verification" CHECK (verification_status IN ('unverified','verified','rejected')),
  CONSTRAINT "ck_observation_effective_range" CHECK (effective_to IS NULL OR effective_from IS NULL OR effective_to >= effective_from)
);

CREATE TABLE IF NOT EXISTS "platform_update"."source_health" (
  "source_id" text,
  "last_attempt_at" timestamptz NULL,
  "last_success_at" timestamptz NULL,
  "last_change_at" timestamptz NULL,
  "health_status" text,
  "consecutive_failures" integer NOT NULL DEFAULT 0,
  "last_http_status" integer NULL,
  "last_error_code" text NULL,
  "last_error_summary" text NULL,
  "computed_staleness_hours" numeric(12,2) NULL,
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "pk_source_health" PRIMARY KEY (source_id),
  CONSTRAINT "fk_health_source" FOREIGN KEY (source_id) REFERENCES platform_update.source_registry(source_id),
  CONSTRAINT "ck_health_status" CHECK (health_status IN ('fresh','aging','stale','unavailable','not_covered')),
  CONSTRAINT "ck_health_failures" CHECK (consecutive_failures >= 0)
);

CREATE TABLE IF NOT EXISTS "platform_update"."change_catalog" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "source_observation_id" uuid,
  "change_key" text,
  "change_category" text,
  "change_kind" text,
  "summary" text,
  "diff_payload" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "authority_state" text,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "pk_change_catalog" PRIMARY KEY (id),
  CONSTRAINT "fk_change_observation" FOREIGN KEY (source_observation_id) REFERENCES platform_update.source_observations(id),
  CONSTRAINT "uq_change_key" UNIQUE (change_key),
  CONSTRAINT "ck_change_authority_state" CHECK (authority_state IN ('unverified','anticipated','published','effective','repealed'))
);

CREATE TABLE IF NOT EXISTS "platform_update"."component_registry" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "component_key" text,
  "component_type" text,
  "ecosystem" text,
  "current_version" text NULL,
  "approved_version" text NULL,
  "latest_observed_version" text NULL,
  "criticality" text,
  "repository_or_vendor_url" text NULL,
  "owner_role" text,
  "sbom_ref" text NULL,
  "status" text,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "pk_component_registry" PRIMARY KEY (id),
  CONSTRAINT "uq_component_key" UNIQUE (component_key),
  CONSTRAINT "ck_component_criticality" CHECK (criticality IN ('low','medium','high','critical')),
  CONSTRAINT "ck_component_status" CHECK (status IN ('active','retiring','retired'))
);

CREATE TABLE IF NOT EXISTS "platform_update"."coverage_profiles" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "organization_id" uuid,
  "profile_key" text,
  "jurisdictions" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "industries" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "tax_regimes" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "accounting_frameworks" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "workforce_profiles" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "enabled_modules" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "approved_sources" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "owner_user_id" uuid NULL,
  "status" text,
  "version_no" integer NOT NULL DEFAULT 1,
  "effective_from" date,
  "effective_to" date NULL,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "pk_coverage_profiles" PRIMARY KEY (id),
  CONSTRAINT "fk_coverage_org" FOREIGN KEY (organization_id) REFERENCES tenancy.organizations(id),
  CONSTRAINT "fk_coverage_owner" FOREIGN KEY (owner_user_id) REFERENCES identity.users(id),
  CONSTRAINT "uq_coverage_profile_version" UNIQUE (organization_id,profile_key,version_no),
  CONSTRAINT "ck_coverage_status" CHECK (status IN ('draft','active','suspended')),
  CONSTRAINT "ck_coverage_dates" CHECK (effective_to IS NULL OR effective_to >= effective_from),
  CONSTRAINT "uq_coverage_profiles_org_id" UNIQUE (organization_id,id)
);

CREATE TABLE IF NOT EXISTS "platform_update"."entity_coverage_profiles" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "organization_id" uuid,
  "legal_entity_id" uuid,
  "coverage_profile_id" uuid,
  "entity_specific_overrides" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "status" text,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "pk_entity_coverage_profiles" PRIMARY KEY (id),
  CONSTRAINT "fk_entity_coverage_org" FOREIGN KEY (organization_id) REFERENCES tenancy.organizations(id),
  CONSTRAINT "fk_entity_coverage_entity" FOREIGN KEY (organization_id,legal_entity_id) REFERENCES tenancy.legal_entities(organization_id,id),
  CONSTRAINT "fk_entity_coverage_profile" FOREIGN KEY (organization_id,coverage_profile_id) REFERENCES platform_update.coverage_profiles(organization_id,id),
  CONSTRAINT "uq_entity_coverage" UNIQUE (organization_id,legal_entity_id)
);

CREATE TABLE IF NOT EXISTS "platform_update"."source_subscriptions" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "organization_id" uuid,
  "legal_entity_id" uuid NULL,
  "source_id" text,
  "enabled" boolean NOT NULL DEFAULT true,
  "cadence_override" text NULL,
  "freshness_slo_override_hours" integer NULL,
  "stale_action" text NOT NULL DEFAULT 'warn',
  "last_observed_at" timestamptz NULL,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "pk_source_subscriptions" PRIMARY KEY (id),
  CONSTRAINT "fk_subscription_org" FOREIGN KEY (organization_id) REFERENCES tenancy.organizations(id),
  CONSTRAINT "fk_subscription_entity" FOREIGN KEY (organization_id,legal_entity_id) REFERENCES tenancy.legal_entities(organization_id,id),
  CONSTRAINT "fk_subscription_source" FOREIGN KEY (source_id) REFERENCES platform_update.source_registry(source_id),
  CONSTRAINT "ck_subscription_stale_action" CHECK (stale_action IN ('warn','review','block')),
  CONSTRAINT "ck_subscription_freshness" CHECK (freshness_slo_override_hours IS NULL OR freshness_slo_override_hours > 0),
  CONSTRAINT "uq_subscription_entity_source" UNIQUE (organization_id,legal_entity_id,source_id)
);

CREATE TABLE IF NOT EXISTS "platform_update"."change_cases" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "organization_id" uuid,
  "change_catalog_id" uuid,
  "legal_entity_id" uuid NULL,
  "status" text,
  "priority" text,
  "assigned_role" text,
  "assigned_user_id" uuid NULL,
  "due_at" timestamptz NULL,
  "resolution_summary" text NULL,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "closed_at" timestamptz NULL,
  CONSTRAINT "pk_update_change_cases" PRIMARY KEY (id),
  CONSTRAINT "fk_change_case_org" FOREIGN KEY (organization_id) REFERENCES tenancy.organizations(id),
  CONSTRAINT "fk_change_case_catalog" FOREIGN KEY (change_catalog_id) REFERENCES platform_update.change_catalog(id),
  CONSTRAINT "fk_change_case_entity" FOREIGN KEY (organization_id,legal_entity_id) REFERENCES tenancy.legal_entities(organization_id,id),
  CONSTRAINT "fk_change_case_assignee" FOREIGN KEY (assigned_user_id) REFERENCES identity.users(id),
  CONSTRAINT "ck_change_case_priority" CHECK (priority IN ('low','medium','high','critical')),
  CONSTRAINT "ck_change_case_status" CHECK (status IN ('new','triage','impact_review','testing','approval','scheduled','active','closed','rejected')),
  CONSTRAINT "uq_change_cases_org_id" UNIQUE (organization_id,id)
);

CREATE TABLE IF NOT EXISTS "platform_update"."impact_assessments" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "organization_id" uuid,
  "change_case_id" uuid,
  "affected_entities" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "affected_modules" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "affected_rules" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "affected_parameters" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "affected_components" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "affected_periods" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "affected_transactions" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "financial_impact_estimate" numeric(20,4) NULL,
  "risk_level" text,
  "unknowns" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "assessed_by" uuid NULL,
  "assessed_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "pk_impact_assessments" PRIMARY KEY (id),
  CONSTRAINT "fk_impact_org" FOREIGN KEY (organization_id) REFERENCES tenancy.organizations(id),
  CONSTRAINT "fk_impact_case" FOREIGN KEY (organization_id,change_case_id) REFERENCES platform_update.change_cases(organization_id,id),
  CONSTRAINT "fk_impact_assessor" FOREIGN KEY (assessed_by) REFERENCES identity.users(id),
  CONSTRAINT "ck_impact_risk" CHECK (risk_level IN ('low','medium','high','critical','unknown'))
);

CREATE TABLE IF NOT EXISTS "platform_update"."update_packages" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "organization_id" uuid,
  "change_case_id" uuid,
  "package_key" text,
  "version_no" integer,
  "change_type" text,
  "manifest" jsonb,
  "source_evidence_hashes" jsonb,
  "test_plan" jsonb,
  "rollback_plan" jsonb,
  "manifest_hash" char(64),
  "signature_ref" text NULL,
  "status" text,
  "created_by" uuid,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "approved_at" timestamptz NULL,
  CONSTRAINT "pk_update_packages" PRIMARY KEY (id),
  CONSTRAINT "fk_package_org" FOREIGN KEY (organization_id) REFERENCES tenancy.organizations(id),
  CONSTRAINT "fk_package_case" FOREIGN KEY (organization_id,change_case_id) REFERENCES platform_update.change_cases(organization_id,id),
  CONSTRAINT "fk_package_creator" FOREIGN KEY (created_by) REFERENCES identity.users(id),
  CONSTRAINT "uq_package_version" UNIQUE (organization_id,package_key,version_no),
  CONSTRAINT "ck_package_version" CHECK (version_no > 0),
  CONSTRAINT "ck_package_type" CHECK (change_type IN ('legal_rule','accounting_standard','parameter','labor','api','dependency','security','ai_model','policy','schema')),
  CONSTRAINT "ck_package_status" CHECK (status IN ('draft','testing','blocked','approval','approved','scheduled','deployed','rejected','rolled_back')),
  CONSTRAINT "uq_update_packages_org_id" UNIQUE (organization_id,id)
);

CREATE TABLE IF NOT EXISTS "platform_update"."update_test_runs" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "organization_id" uuid,
  "package_id" uuid,
  "suite_key" text,
  "run_type" text,
  "status" text,
  "tests_total" integer,
  "tests_passed" integer,
  "tests_failed" integer,
  "report_ref" text NULL,
  "result_hash" char(64),
  "executed_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "pk_update_test_runs" PRIMARY KEY (id),
  CONSTRAINT "fk_test_run_org" FOREIGN KEY (organization_id) REFERENCES tenancy.organizations(id),
  CONSTRAINT "fk_test_run_package" FOREIGN KEY (organization_id,package_id) REFERENCES platform_update.update_packages(organization_id,id),
  CONSTRAINT "ck_test_run_type" CHECK (run_type IN ('unit','regression','backtest','shadow','integration','security','performance')),
  CONSTRAINT "ck_test_status" CHECK (status IN ('passed','failed','warning','skipped')),
  CONSTRAINT "ck_test_counts" CHECK (tests_total >= 0 AND tests_passed >= 0 AND tests_failed >= 0 AND tests_passed + tests_failed <= tests_total)
);

CREATE TABLE IF NOT EXISTS "platform_update"."update_approvals" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "organization_id" uuid,
  "package_id" uuid,
  "approver_user_id" uuid,
  "approval_role" text,
  "decision" text,
  "rationale" text,
  "scope_hash" char(64),
  "decided_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "pk_update_approvals" PRIMARY KEY (id),
  CONSTRAINT "fk_update_approval_org" FOREIGN KEY (organization_id) REFERENCES tenancy.organizations(id),
  CONSTRAINT "fk_update_approval_package" FOREIGN KEY (organization_id,package_id) REFERENCES platform_update.update_packages(organization_id,id),
  CONSTRAINT "fk_update_approver" FOREIGN KEY (approver_user_id) REFERENCES identity.users(id),
  CONSTRAINT "ck_update_approval_decision" CHECK (decision IN ('approved','rejected','request_changes','deferred'))
);

CREATE TABLE IF NOT EXISTS "platform_update"."deployments" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "organization_id" uuid,
  "package_id" uuid,
  "environment" text,
  "rollout_strategy" text,
  "rollout_percent" numeric(5,2) NOT NULL DEFAULT 0,
  "effective_at" timestamptz,
  "started_at" timestamptz NULL,
  "completed_at" timestamptz NULL,
  "status" text,
  "rollback_of_deployment_id" uuid NULL,
  "health_snapshot" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "pk_update_deployments" PRIMARY KEY (id),
  CONSTRAINT "fk_deployment_org" FOREIGN KEY (organization_id) REFERENCES tenancy.organizations(id),
  CONSTRAINT "fk_deployment_package" FOREIGN KEY (organization_id,package_id) REFERENCES platform_update.update_packages(organization_id,id),
  CONSTRAINT "fk_deployment_rollback" FOREIGN KEY (organization_id,rollback_of_deployment_id) REFERENCES platform_update.deployments(organization_id,id),
  CONSTRAINT "uq_deployment_org_id" UNIQUE (organization_id,id),
  CONSTRAINT "ck_deployment_env" CHECK (environment IN ('sandbox','staging','canary','production')),
  CONSTRAINT "ck_deployment_status" CHECK (status IN ('scheduled','running','healthy','aborted','rolled_back','failed')),
  CONSTRAINT "ck_rollout_percent" CHECK (rollout_percent >= 0 AND rollout_percent <= 100)
);

CREATE TABLE IF NOT EXISTS "platform_update"."parameter_versions" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "organization_id" uuid,
  "legal_entity_id" uuid NULL,
  "parameter_key" text,
  "parameter_value" jsonb,
  "unit" text,
  "geographic_scope" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "occupational_scope" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "effective_from" date,
  "effective_to" date NULL,
  "source_observation_id" uuid,
  "status" text,
  "approved_by" uuid NULL,
  "approved_at" timestamptz NULL,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "pk_parameter_versions" PRIMARY KEY (id),
  CONSTRAINT "fk_parameter_org" FOREIGN KEY (organization_id) REFERENCES tenancy.organizations(id),
  CONSTRAINT "fk_parameter_entity" FOREIGN KEY (organization_id,legal_entity_id) REFERENCES tenancy.legal_entities(organization_id,id),
  CONSTRAINT "fk_parameter_source" FOREIGN KEY (source_observation_id) REFERENCES platform_update.source_observations(id),
  CONSTRAINT "fk_parameter_approver" FOREIGN KEY (approved_by) REFERENCES identity.users(id),
  CONSTRAINT "ck_parameter_status" CHECK (status IN ('staged','approved','active','rejected','expired')),
  CONSTRAINT "ck_parameter_dates" CHECK (effective_to IS NULL OR effective_to >= effective_from)
);

CREATE TABLE IF NOT EXISTS "platform_update"."component_pins" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "organization_id" uuid,
  "component_id" uuid,
  "environment" text,
  "pinned_version" text,
  "effective_from" date,
  "effective_to" date NULL,
  "status" text,
  "approved_by" uuid NULL,
  "manifest_hash" char(64),
  "created_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "pk_component_pins" PRIMARY KEY (id),
  CONSTRAINT "fk_component_pin_org" FOREIGN KEY (organization_id) REFERENCES tenancy.organizations(id),
  CONSTRAINT "fk_component_pin_component" FOREIGN KEY (component_id) REFERENCES platform_update.component_registry(id),
  CONSTRAINT "fk_component_pin_approver" FOREIGN KEY (approved_by) REFERENCES identity.users(id),
  CONSTRAINT "ck_component_pin_env" CHECK (environment IN ('sandbox','staging','canary','production')),
  CONSTRAINT "ck_component_pin_status" CHECK (status IN ('proposed','approved','active','retired')),
  CONSTRAINT "ck_component_pin_dates" CHECK (effective_to IS NULL OR effective_to >= effective_from)
);

CREATE INDEX IF NOT EXISTS "ix_update_observations_source_observed" ON "platform_update"."source_observations" ("source_id", "observed_at" DESC);
CREATE INDEX IF NOT EXISTS "ix_update_observations_publication_effective" ON "platform_update"."source_observations" ("publication_status", "effective_from");
CREATE INDEX IF NOT EXISTS "ix_change_catalog_category_created" ON "platform_update"."change_catalog" ("change_category", "created_at" DESC);
CREATE INDEX IF NOT EXISTS "ix_coverage_profiles_org_status" ON "platform_update"."coverage_profiles" ("organization_id", "status");
CREATE INDEX IF NOT EXISTS "ix_update_cases_org_status_priority" ON "platform_update"."change_cases" ("organization_id", "status", "priority");
CREATE INDEX IF NOT EXISTS "ix_impact_assessments_org_case" ON "platform_update"."impact_assessments" ("organization_id", "change_case_id");
CREATE INDEX IF NOT EXISTS "ix_update_packages_org_status" ON "platform_update"."update_packages" ("organization_id", "status", "created_at" DESC);
CREATE INDEX IF NOT EXISTS "ix_update_test_runs_package" ON "platform_update"."update_test_runs" ("organization_id", "package_id", "executed_at" DESC);
CREATE INDEX IF NOT EXISTS "ix_update_approvals_package" ON "platform_update"."update_approvals" ("organization_id", "package_id", "decided_at" DESC);
CREATE INDEX IF NOT EXISTS "ix_update_deployments_status" ON "platform_update"."deployments" ("organization_id", "status", "effective_at");
CREATE INDEX IF NOT EXISTS "ix_parameter_versions_key_dates" ON "platform_update"."parameter_versions" ("organization_id", "parameter_key", "effective_from", "effective_to");
CREATE INDEX IF NOT EXISTS "ix_component_pins_component_env" ON "platform_update"."component_pins" ("organization_id", "component_id", "environment", "status");
CREATE UNIQUE INDEX IF NOT EXISTS "uq_source_subscriptions_org_global" ON "platform_update"."source_subscriptions" ("organization_id", "source_id") WHERE "legal_entity_id" IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "uq_source_subscriptions_org_entity" ON "platform_update"."source_subscriptions" ("organization_id", "legal_entity_id", "source_id") WHERE "legal_entity_id" IS NOT NULL;

ALTER TABLE "platform_update"."coverage_profiles" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "platform_update"."coverage_profiles" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "pol_coverage_profiles_tenant" ON "platform_update"."coverage_profiles";
CREATE POLICY "pol_coverage_profiles_tenant" ON "platform_update"."coverage_profiles" USING ("organization_id" = platform.current_organization_id()) WITH CHECK ("organization_id" = platform.current_organization_id());
ALTER TABLE "platform_update"."entity_coverage_profiles" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "platform_update"."entity_coverage_profiles" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "pol_entity_coverage_profiles_tenant" ON "platform_update"."entity_coverage_profiles";
CREATE POLICY "pol_entity_coverage_profiles_tenant" ON "platform_update"."entity_coverage_profiles" USING ("organization_id" = platform.current_organization_id()) WITH CHECK ("organization_id" = platform.current_organization_id());
ALTER TABLE "platform_update"."source_subscriptions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "platform_update"."source_subscriptions" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "pol_source_subscriptions_tenant" ON "platform_update"."source_subscriptions";
CREATE POLICY "pol_source_subscriptions_tenant" ON "platform_update"."source_subscriptions" USING ("organization_id" = platform.current_organization_id()) WITH CHECK ("organization_id" = platform.current_organization_id());
ALTER TABLE "platform_update"."change_cases" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "platform_update"."change_cases" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "pol_change_cases_tenant" ON "platform_update"."change_cases";
CREATE POLICY "pol_change_cases_tenant" ON "platform_update"."change_cases" USING ("organization_id" = platform.current_organization_id()) WITH CHECK ("organization_id" = platform.current_organization_id());
ALTER TABLE "platform_update"."impact_assessments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "platform_update"."impact_assessments" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "pol_impact_assessments_tenant" ON "platform_update"."impact_assessments";
CREATE POLICY "pol_impact_assessments_tenant" ON "platform_update"."impact_assessments" USING ("organization_id" = platform.current_organization_id()) WITH CHECK ("organization_id" = platform.current_organization_id());
ALTER TABLE "platform_update"."update_packages" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "platform_update"."update_packages" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "pol_update_packages_tenant" ON "platform_update"."update_packages";
CREATE POLICY "pol_update_packages_tenant" ON "platform_update"."update_packages" USING ("organization_id" = platform.current_organization_id()) WITH CHECK ("organization_id" = platform.current_organization_id());
ALTER TABLE "platform_update"."update_test_runs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "platform_update"."update_test_runs" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "pol_update_test_runs_tenant" ON "platform_update"."update_test_runs";
CREATE POLICY "pol_update_test_runs_tenant" ON "platform_update"."update_test_runs" USING ("organization_id" = platform.current_organization_id()) WITH CHECK ("organization_id" = platform.current_organization_id());
ALTER TABLE "platform_update"."update_approvals" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "platform_update"."update_approvals" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "pol_update_approvals_tenant" ON "platform_update"."update_approvals";
CREATE POLICY "pol_update_approvals_tenant" ON "platform_update"."update_approvals" USING ("organization_id" = platform.current_organization_id()) WITH CHECK ("organization_id" = platform.current_organization_id());
ALTER TABLE "platform_update"."deployments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "platform_update"."deployments" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "pol_deployments_tenant" ON "platform_update"."deployments";
CREATE POLICY "pol_deployments_tenant" ON "platform_update"."deployments" USING ("organization_id" = platform.current_organization_id()) WITH CHECK ("organization_id" = platform.current_organization_id());
ALTER TABLE "platform_update"."parameter_versions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "platform_update"."parameter_versions" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "pol_parameter_versions_tenant" ON "platform_update"."parameter_versions";
CREATE POLICY "pol_parameter_versions_tenant" ON "platform_update"."parameter_versions" USING ("organization_id" = platform.current_organization_id()) WITH CHECK ("organization_id" = platform.current_organization_id());
ALTER TABLE "platform_update"."component_pins" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "platform_update"."component_pins" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "pol_component_pins_tenant" ON "platform_update"."component_pins";
CREATE POLICY "pol_component_pins_tenant" ON "platform_update"."component_pins" USING ("organization_id" = platform.current_organization_id()) WITH CHECK ("organization_id" = platform.current_organization_id());

-- Global tables are accessible only through the trusted platform update service.
-- Do not grant global source-registry writes to tenant API roles.
-- Tenant API roles receive scoped SELECT/INSERT/UPDATE privileges on tenant tables and are subject to RLS.
COMMIT;
