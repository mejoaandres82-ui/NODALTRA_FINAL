-- NODALTRA customer-owned operating system monitoring and evidence governance v1.
-- Tenant/location local, append-only evidence. No cross-tenant sharing or agent execution is enabled here.

INSERT INTO public.nodaltra_role_permissions (tenant_id, role_id, permission_code)
SELECT r.tenant_id, r.role_id, permission.permission_code
FROM public.nodaltra_roles r
CROSS JOIN (VALUES
  ('operating_system.baseline.read'),
  ('operating_system.baseline.manage'),
  ('operating_system.monitoring.read'),
  ('operating_system.monitoring.write'),
  ('operating_system.outcome.review')
) AS permission(permission_code)
WHERE r.code='owner'
ON CONFLICT (tenant_id, role_id, permission_code) DO NOTHING;

INSERT INTO public.nodaltra_role_permissions (tenant_id, role_id, permission_code)
SELECT r.tenant_id, r.role_id, permission.permission_code
FROM public.nodaltra_roles r
CROSS JOIN (VALUES
  ('operating_system.baseline.read'),
  ('operating_system.monitoring.read'),
  ('operating_system.monitoring.write')
) AS permission(permission_code)
WHERE r.code='manager'
ON CONFLICT (tenant_id, role_id, permission_code) DO NOTHING;

INSERT INTO public.nodaltra_role_permissions (tenant_id, role_id, permission_code)
SELECT r.tenant_id, r.role_id, permission.permission_code
FROM public.nodaltra_roles r
CROSS JOIN (VALUES ('operating_system.baseline.read'),('operating_system.monitoring.read')) AS permission(permission_code)
WHERE r.code='operator'
ON CONFLICT (tenant_id, role_id, permission_code) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.nodaltra_operating_system_baselines (
  tenant_id text NOT NULL,
  location_id text NOT NULL,
  baseline_id text NOT NULL CHECK (baseline_id ~ '^[a-z][a-z0-9_.-]{1,63}$'),
  version integer NOT NULL CHECK (version > 0),
  owner_actor_id uuid NOT NULL,
  status text NOT NULL CHECK (status IN ('draft','owner_review_pending','approved','monitoring','suspended','retired')),
  baseline_json jsonb NOT NULL CHECK (jsonb_typeof(baseline_json)='object'),
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, location_id, baseline_id, version),
  FOREIGN KEY (tenant_id, location_id)
    REFERENCES public.nodaltra_locations(tenant_id, location_id) ON DELETE RESTRICT,
  CHECK (baseline_json->>'tenantId'=tenant_id),
  CHECK (baseline_json->>'locationId'=location_id),
  CHECK (baseline_json->>'baselineId'=baseline_id),
  CHECK ((baseline_json->>'version')::integer=version),
  CHECK (baseline_json->>'status'=status),
  CHECK (baseline_json->>'ownerActorId'=owner_actor_id::text)
);

CREATE INDEX IF NOT EXISTS nodaltra_os_baselines_scope_recent
  ON public.nodaltra_operating_system_baselines(tenant_id,location_id,created_at DESC);
CREATE INDEX IF NOT EXISTS nodaltra_os_baselines_latest
  ON public.nodaltra_operating_system_baselines(tenant_id,location_id,baseline_id,version DESC);

CREATE TABLE IF NOT EXISTS public.nodaltra_operational_monitoring_observations (
  tenant_id text NOT NULL,
  location_id text NOT NULL,
  observation_id text NOT NULL CHECK (observation_id ~ '^[a-z][a-z0-9_.-]{1,63}$'),
  baseline_id text NOT NULL,
  baseline_version integer NOT NULL CHECK (baseline_version > 0),
  system_id text NOT NULL CHECK (system_id ~ '^[a-z][a-z0-9_.-]{1,63}$'),
  pathway_id text NOT NULL CHECK (pathway_id ~ '^[a-z][a-z0-9_.-]{1,63}$'),
  observed_at timestamptz NOT NULL,
  recorded_at timestamptz NOT NULL,
  observation_json jsonb NOT NULL CHECK (jsonb_typeof(observation_json)='object'),
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,location_id,observation_id),
  FOREIGN KEY (tenant_id,location_id,baseline_id,baseline_version)
    REFERENCES public.nodaltra_operating_system_baselines(tenant_id,location_id,baseline_id,version) ON DELETE RESTRICT,
  CHECK (recorded_at >= observed_at),
  CHECK (observation_json->>'tenantId'=tenant_id),
  CHECK (observation_json->>'baselineId'=baseline_id),
  CHECK ((observation_json->>'baselineVersion')::integer=baseline_version),
  CHECK (observation_json->>'systemId'=system_id),
  CHECK (observation_json->>'pathwayId'=pathway_id),
  CHECK ((observation_json->>'observedAt')::timestamptz=observed_at),
  CHECK ((observation_json->>'recordedAt')::timestamptz=recorded_at)
);

CREATE INDEX IF NOT EXISTS nodaltra_os_observations_scope_recent
  ON public.nodaltra_operational_monitoring_observations(tenant_id,location_id,baseline_id,baseline_version,observed_at DESC,recorded_at DESC);
CREATE INDEX IF NOT EXISTS nodaltra_os_observations_system_recent
  ON public.nodaltra_operational_monitoring_observations(tenant_id,location_id,system_id,observed_at DESC);

CREATE TABLE IF NOT EXISTS public.nodaltra_operating_outcome_assessments (
  tenant_id text NOT NULL,
  location_id text NOT NULL,
  assessment_id uuid NOT NULL,
  baseline_id text NOT NULL,
  baseline_version integer NOT NULL CHECK (baseline_version > 0),
  outcome_evidence jsonb NOT NULL CHECK (jsonb_typeof(outcome_evidence)='array'),
  owner_review jsonb NOT NULL CHECK (jsonb_typeof(owner_review)='object'),
  readiness_snapshot jsonb NOT NULL CHECK (jsonb_typeof(readiness_snapshot)='object'),
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,location_id,assessment_id),
  FOREIGN KEY (tenant_id,location_id,baseline_id,baseline_version)
    REFERENCES public.nodaltra_operating_system_baselines(tenant_id,location_id,baseline_id,version) ON DELETE RESTRICT,
  CHECK (owner_review->>'actorId'=created_by::text)
);

CREATE INDEX IF NOT EXISTS nodaltra_os_outcomes_scope_recent
  ON public.nodaltra_operating_outcome_assessments(tenant_id,location_id,baseline_id,baseline_version,created_at DESC);

ALTER TABLE public.nodaltra_operating_system_baselines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nodaltra_operating_system_baselines FORCE ROW LEVEL SECURITY;
ALTER TABLE public.nodaltra_operational_monitoring_observations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nodaltra_operational_monitoring_observations FORCE ROW LEVEL SECURITY;
ALTER TABLE public.nodaltra_operating_outcome_assessments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nodaltra_operating_outcome_assessments FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS nodaltra_os_baselines_read ON public.nodaltra_operating_system_baselines;
CREATE POLICY nodaltra_os_baselines_read
  ON public.nodaltra_operating_system_baselines FOR SELECT
  USING (
    tenant_id=current_setting('app.tenant_id',true)
    AND location_id=current_setting('app.location_id',true)
    AND EXISTS (
      SELECT 1
      FROM public.nodaltra_memberships m
      JOIN public.nodaltra_membership_role_bindings b
        ON b.tenant_id=m.tenant_id AND b.membership_id=m.membership_id
      JOIN public.nodaltra_role_permissions rp
        ON rp.tenant_id=b.tenant_id AND rp.role_id=b.role_id
      WHERE m.tenant_id=nodaltra_operating_system_baselines.tenant_id
        AND m.user_id::text=current_setting('app.user_id',true)
        AND m.status='active'
        AND ((b.scope_type='tenant' AND b.scope_id='*')
          OR (b.scope_type='location' AND b.scope_id=nodaltra_operating_system_baselines.location_id))
        AND rp.permission_code IN ('operating_system.baseline.read','operating_system.monitoring.read')
    )
  );

DROP POLICY IF EXISTS nodaltra_os_baselines_insert ON public.nodaltra_operating_system_baselines;
CREATE POLICY nodaltra_os_baselines_insert
  ON public.nodaltra_operating_system_baselines FOR INSERT
  WITH CHECK (
    tenant_id=current_setting('app.tenant_id',true)
    AND location_id=current_setting('app.location_id',true)
    AND owner_actor_id::text=current_setting('app.user_id',true)
    AND created_by::text=current_setting('app.user_id',true)
    AND EXISTS (
      SELECT 1
      FROM public.nodaltra_memberships m
      JOIN public.nodaltra_membership_role_bindings b
        ON b.tenant_id=m.tenant_id AND b.membership_id=m.membership_id
      JOIN public.nodaltra_role_permissions rp
        ON rp.tenant_id=b.tenant_id AND rp.role_id=b.role_id
      WHERE m.tenant_id=nodaltra_operating_system_baselines.tenant_id
        AND m.user_id::text=current_setting('app.user_id',true)
        AND m.status='active'
        AND ((b.scope_type='tenant' AND b.scope_id='*')
          OR (b.scope_type='location' AND b.scope_id=nodaltra_operating_system_baselines.location_id))
        AND rp.permission_code='operating_system.baseline.manage'
    )
  );

-- Validate version order and owner-consent state transitions without recursively
-- querying this table through its own INSERT RLS policy. The function runs as the
-- migration owner, uses a fixed search_path, and reads only this tenant-scoped key.
CREATE OR REPLACE FUNCTION public.nodaltra_validate_operating_baseline_append()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,public
SET row_security=off
AS $$
DECLARE
  previous_version integer;
  previous_status text;
  previous_owner uuid;
  current_actor text;
  consent_status text;
BEGIN
  current_actor := current_setting('app.user_id',true);
  IF current_actor IS NULL
    OR NEW.tenant_id IS DISTINCT FROM current_setting('app.tenant_id',true)
    OR NEW.location_id IS DISTINCT FROM current_setting('app.location_id',true)
    OR NEW.owner_actor_id::text IS DISTINCT FROM current_actor
    OR NEW.created_by::text IS DISTINCT FROM current_actor THEN
    RAISE EXCEPTION 'Operating baseline scope or owner does not match the authorized actor'
      USING ERRCODE='42501';
  END IF;

  SELECT version,status,owner_actor_id
    INTO previous_version,previous_status,previous_owner
  FROM public.nodaltra_operating_system_baselines
  WHERE tenant_id=NEW.tenant_id
    AND location_id=NEW.location_id
    AND baseline_id=NEW.baseline_id
  ORDER BY version DESC
  LIMIT 1;

  IF NEW.version IS DISTINCT FROM COALESCE(previous_version,0)+1 THEN
    RAISE EXCEPTION 'Operating baseline version must append exactly the next version'
      USING ERRCODE='23514';
  END IF;

  consent_status := NEW.baseline_json #>> '{monitoringConsent,status}';

  IF previous_version IS NULL THEN
    IF NEW.status <> 'owner_review_pending'
      OR consent_status <> 'not_granted'
      OR NEW.baseline_json->>'approvedAt' IS NOT NULL
      OR NEW.baseline_json->>'approvedByActorId' IS NOT NULL THEN
      RAISE EXCEPTION 'A new operating baseline must begin pending owner review without monitoring consent'
        USING ERRCODE='23514';
    END IF;
  ELSE
    IF previous_status IN ('suspended','retired')
      OR previous_owner IS DISTINCT FROM NEW.owner_actor_id THEN
      RAISE EXCEPTION 'A suspended, retired, or reassigned operating baseline cannot be reopened'
        USING ERRCODE='23514';
    END IF;

    IF NEW.status='owner_review_pending' THEN
      IF consent_status <> 'not_granted'
        OR NEW.baseline_json->>'approvedAt' IS NOT NULL
        OR NEW.baseline_json->>'approvedByActorId' IS NOT NULL THEN
        RAISE EXCEPTION 'A pending baseline version cannot carry monitoring consent or approval'
          USING ERRCODE='23514';
      END IF;
    ELSIF NEW.status='approved' THEN
      IF previous_status <> 'owner_review_pending'
        OR consent_status <> 'granted'
        OR NEW.baseline_json->>'approvedByActorId' IS DISTINCT FROM current_actor
        OR NEW.baseline_json #>> '{monitoringConsent,grantedByActorId}' IS DISTINCT FROM current_actor
        OR NEW.baseline_json->>'approvedAt' IS NULL
        OR NEW.baseline_json #>> '{monitoringConsent,grantedAt}' IS NULL
        OR jsonb_array_length(COALESCE(NEW.baseline_json #> '{monitoringConsent,purposeCodes}','[]'::jsonb))=0 THEN
        RAISE EXCEPTION 'Only the owner can approve a pending baseline and grant a non-empty monitoring purpose'
          USING ERRCODE='23514';
      END IF;
    ELSIF NEW.status='suspended' THEN
      IF previous_status NOT IN ('approved','monitoring')
        OR consent_status <> 'revoked'
        OR NEW.baseline_json #>> '{monitoringConsent,revokedAt}' IS NULL
        OR COALESCE(NEW.baseline_json #>> '{monitoringConsent,revocationReason}','')='' THEN
        RAISE EXCEPTION 'Only an active baseline can be suspended with an explicit revocation reason'
          USING ERRCODE='23514';
      END IF;
    ELSE
      RAISE EXCEPTION 'Unsupported operating baseline state transition'
        USING ERRCODE='23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS nodaltra_os_baseline_validate_append ON public.nodaltra_operating_system_baselines;
CREATE TRIGGER nodaltra_os_baseline_validate_append
  BEFORE INSERT ON public.nodaltra_operating_system_baselines
  FOR EACH ROW EXECUTE FUNCTION public.nodaltra_validate_operating_baseline_append();

REVOKE ALL ON FUNCTION public.nodaltra_validate_operating_baseline_append()
  FROM PUBLIC,anon,authenticated,service_role,nodaltra_app;

DROP POLICY IF EXISTS nodaltra_os_observations_read ON public.nodaltra_operational_monitoring_observations;
CREATE POLICY nodaltra_os_observations_read
  ON public.nodaltra_operational_monitoring_observations FOR SELECT
  USING (
    tenant_id=current_setting('app.tenant_id',true)
    AND location_id=current_setting('app.location_id',true)
    AND EXISTS (
      SELECT 1
      FROM public.nodaltra_memberships m
      JOIN public.nodaltra_membership_role_bindings b
        ON b.tenant_id=m.tenant_id AND b.membership_id=m.membership_id
      JOIN public.nodaltra_role_permissions rp
        ON rp.tenant_id=b.tenant_id AND rp.role_id=b.role_id
      WHERE m.tenant_id=nodaltra_operational_monitoring_observations.tenant_id
        AND m.user_id::text=current_setting('app.user_id',true)
        AND m.status='active'
        AND ((b.scope_type='tenant' AND b.scope_id='*')
          OR (b.scope_type='location' AND b.scope_id=nodaltra_operational_monitoring_observations.location_id))
        AND rp.permission_code='operating_system.monitoring.read'
    )
  );

DROP POLICY IF EXISTS nodaltra_os_observations_insert ON public.nodaltra_operational_monitoring_observations;
CREATE POLICY nodaltra_os_observations_insert
  ON public.nodaltra_operational_monitoring_observations FOR INSERT
  WITH CHECK (
    tenant_id=current_setting('app.tenant_id',true)
    AND location_id=current_setting('app.location_id',true)
    AND created_by::text=current_setting('app.user_id',true)
    AND EXISTS (
      SELECT 1
      FROM public.nodaltra_memberships m
      JOIN public.nodaltra_membership_role_bindings b
        ON b.tenant_id=m.tenant_id AND b.membership_id=m.membership_id
      JOIN public.nodaltra_role_permissions rp
        ON rp.tenant_id=b.tenant_id AND rp.role_id=b.role_id
      WHERE m.tenant_id=nodaltra_operational_monitoring_observations.tenant_id
        AND m.user_id::text=current_setting('app.user_id',true)
        AND m.status='active'
        AND ((b.scope_type='tenant' AND b.scope_id='*')
          OR (b.scope_type='location' AND b.scope_id=nodaltra_operational_monitoring_observations.location_id))
        AND rp.permission_code='operating_system.monitoring.write'
    )
    AND EXISTS (
      SELECT 1
      FROM public.nodaltra_operating_system_baselines baseline
      WHERE baseline.tenant_id=nodaltra_operational_monitoring_observations.tenant_id
        AND baseline.location_id=nodaltra_operational_monitoring_observations.location_id
        AND baseline.baseline_id=nodaltra_operational_monitoring_observations.baseline_id
        AND baseline.version=nodaltra_operational_monitoring_observations.baseline_version
        AND baseline.version=(
          SELECT MAX(latest.version)
          FROM public.nodaltra_operating_system_baselines latest
          WHERE latest.tenant_id=baseline.tenant_id
            AND latest.location_id=baseline.location_id
            AND latest.baseline_id=baseline.baseline_id
        )
        AND baseline.status IN ('approved','monitoring')
        AND baseline.baseline_json #>> '{monitoringConsent,status}'='granted'
    )
  );

DROP POLICY IF EXISTS nodaltra_os_outcomes_read ON public.nodaltra_operating_outcome_assessments;
CREATE POLICY nodaltra_os_outcomes_read
  ON public.nodaltra_operating_outcome_assessments FOR SELECT
  USING (
    tenant_id=current_setting('app.tenant_id',true)
    AND location_id=current_setting('app.location_id',true)
    AND EXISTS (
      SELECT 1
      FROM public.nodaltra_memberships m
      JOIN public.nodaltra_membership_role_bindings b
        ON b.tenant_id=m.tenant_id AND b.membership_id=m.membership_id
      JOIN public.nodaltra_role_permissions rp
        ON rp.tenant_id=b.tenant_id AND rp.role_id=b.role_id
      WHERE m.tenant_id=nodaltra_operating_outcome_assessments.tenant_id
        AND m.user_id::text=current_setting('app.user_id',true)
        AND m.status='active'
        AND ((b.scope_type='tenant' AND b.scope_id='*')
          OR (b.scope_type='location' AND b.scope_id=nodaltra_operating_outcome_assessments.location_id))
        AND rp.permission_code='operating_system.monitoring.read'
    )
  );

DROP POLICY IF EXISTS nodaltra_os_outcomes_insert ON public.nodaltra_operating_outcome_assessments;
CREATE POLICY nodaltra_os_outcomes_insert
  ON public.nodaltra_operating_outcome_assessments FOR INSERT
  WITH CHECK (
    tenant_id=current_setting('app.tenant_id',true)
    AND location_id=current_setting('app.location_id',true)
    AND created_by::text=current_setting('app.user_id',true)
    AND owner_review->>'actorId'=current_setting('app.user_id',true)
    AND EXISTS (
      SELECT 1
      FROM public.nodaltra_memberships m
      JOIN public.nodaltra_membership_role_bindings b
        ON b.tenant_id=m.tenant_id AND b.membership_id=m.membership_id
      JOIN public.nodaltra_role_permissions rp
        ON rp.tenant_id=b.tenant_id AND rp.role_id=b.role_id
      WHERE m.tenant_id=nodaltra_operating_outcome_assessments.tenant_id
        AND m.user_id::text=current_setting('app.user_id',true)
        AND m.status='active'
        AND ((b.scope_type='tenant' AND b.scope_id='*')
          OR (b.scope_type='location' AND b.scope_id=nodaltra_operating_outcome_assessments.location_id))
        AND rp.permission_code='operating_system.outcome.review'
    )
    AND EXISTS (
      SELECT 1
      FROM public.nodaltra_operating_system_baselines baseline
      WHERE baseline.tenant_id=nodaltra_operating_outcome_assessments.tenant_id
        AND baseline.location_id=nodaltra_operating_outcome_assessments.location_id
        AND baseline.baseline_id=nodaltra_operating_outcome_assessments.baseline_id
        AND baseline.version=nodaltra_operating_outcome_assessments.baseline_version
        AND baseline.version=(
          SELECT MAX(latest.version)
          FROM public.nodaltra_operating_system_baselines latest
          WHERE latest.tenant_id=baseline.tenant_id
            AND latest.location_id=baseline.location_id
            AND latest.baseline_id=baseline.baseline_id
        )
        AND baseline.status IN ('approved','monitoring')
        AND baseline.baseline_json #>> '{monitoringConsent,status}'='granted'
        AND baseline.owner_actor_id::text=current_setting('app.user_id',true)
    )
  );

CREATE OR REPLACE FUNCTION public.nodaltra_operating_governance_reject_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path=pg_catalog,public
AS $$
BEGIN
  RAISE EXCEPTION 'NODALTRA operating governance evidence is append-only; append a new version or observation instead'
    USING ERRCODE='55000';
END;
$$;

DROP TRIGGER IF EXISTS nodaltra_os_baselines_reject_mutation ON public.nodaltra_operating_system_baselines;
CREATE TRIGGER nodaltra_os_baselines_reject_mutation
  BEFORE UPDATE OR DELETE ON public.nodaltra_operating_system_baselines
  FOR EACH ROW EXECUTE FUNCTION public.nodaltra_operating_governance_reject_mutation();
DROP TRIGGER IF EXISTS nodaltra_os_observations_reject_mutation ON public.nodaltra_operational_monitoring_observations;
CREATE TRIGGER nodaltra_os_observations_reject_mutation
  BEFORE UPDATE OR DELETE ON public.nodaltra_operational_monitoring_observations
  FOR EACH ROW EXECUTE FUNCTION public.nodaltra_operating_governance_reject_mutation();
DROP TRIGGER IF EXISTS nodaltra_os_outcomes_reject_mutation ON public.nodaltra_operating_outcome_assessments;
CREATE TRIGGER nodaltra_os_outcomes_reject_mutation
  BEFORE UPDATE OR DELETE ON public.nodaltra_operating_outcome_assessments
  FOR EACH ROW EXECUTE FUNCTION public.nodaltra_operating_governance_reject_mutation();

REVOKE ALL ON FUNCTION public.nodaltra_operating_governance_reject_mutation()
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE
  public.nodaltra_operating_system_baselines,
  public.nodaltra_operational_monitoring_observations,
  public.nodaltra_operating_outcome_assessments
  FROM PUBLIC, anon, authenticated, service_role, nodaltra_app;
GRANT USAGE ON SCHEMA public TO nodaltra_app;
GRANT SELECT, INSERT ON TABLE
  public.nodaltra_operating_system_baselines,
  public.nodaltra_operational_monitoring_observations,
  public.nodaltra_operating_outcome_assessments
  TO nodaltra_app;

COMMENT ON TABLE public.nodaltra_operating_system_baselines IS
  'Append-only, versioned map of each customer own operating systems and pathways; explicit owner consent, tenant/location scoped.';
COMMENT ON TABLE public.nodaltra_operational_monitoring_observations IS
  'Append-only evidence records for read-only monitoring against an exact approved operating baseline version.';
COMMENT ON TABLE public.nodaltra_operating_outcome_assessments IS
  'Append-only outcome and owner-review evidence; readiness is recalculated from baselines and observations.';
