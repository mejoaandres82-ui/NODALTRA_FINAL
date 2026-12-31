-- NODALTRA agent capability grants and atomic read-tool quota reservations v1.
-- Tenant/location scoped, append-only, bound to the exact approved OS baseline.
-- This migration does not enable agent side effects or cross-tenant access.

INSERT INTO public.nodaltra_role_permissions (tenant_id, role_id, permission_code)
SELECT r.tenant_id, r.role_id, permission.permission_code
FROM public.nodaltra_roles r
CROSS JOIN (VALUES
  ('agent.grant.read'),
  ('agent.grant.manage'),
  ('agent.grant.approve'),
  ('agent.grant.revoke'),
  ('agent.grant.execute')
) AS permission(permission_code)
WHERE r.code='owner'
ON CONFLICT (tenant_id, role_id, permission_code) DO NOTHING;

INSERT INTO public.nodaltra_role_permissions (tenant_id, role_id, permission_code)
SELECT r.tenant_id, r.role_id, permission.permission_code
FROM public.nodaltra_roles r
CROSS JOIN (VALUES
  ('agent.grant.read'),
  ('agent.grant.approve'),
  ('agent.grant.execute')
) AS permission(permission_code)
WHERE r.code='manager'
ON CONFLICT (tenant_id, role_id, permission_code) DO NOTHING;

INSERT INTO public.nodaltra_role_permissions (tenant_id, role_id, permission_code)
SELECT r.tenant_id, r.role_id, 'agent.grant.execute'
FROM public.nodaltra_roles r
WHERE r.code='operator'
ON CONFLICT (tenant_id, role_id, permission_code) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.nodaltra_agent_authorization_grants (
  tenant_id text NOT NULL,
  location_id text NOT NULL,
  grant_id text NOT NULL CHECK (grant_id ~ '^[a-z][a-z0-9_.-]{1,63}$'),
  version integer NOT NULL CHECK (version > 0),
  agent_id text NOT NULL CHECK (agent_id ~ '^[a-z][a-z0-9_.-]{1,63}$'),
  service_id text NOT NULL CHECK (service_id ~ '^[a-z][a-z0-9_.-]{1,63}$'),
  service_version integer NOT NULL CHECK (service_version > 0),
  baseline_id text NOT NULL,
  baseline_version integer NOT NULL CHECK (baseline_version > 0),
  status text NOT NULL CHECK (status IN ('pending','active','revoked')),
  issued_by_actor_id uuid NOT NULL,
  approved_by_actor_id uuid,
  revoked_by_actor_id uuid,
  expires_at timestamptz NOT NULL,
  grant_json jsonb NOT NULL CHECK (jsonb_typeof(grant_json)='object'),
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,location_id,grant_id,version),
  FOREIGN KEY (tenant_id,location_id)
    REFERENCES public.nodaltra_locations(tenant_id,location_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,location_id,baseline_id,baseline_version)
    REFERENCES public.nodaltra_operating_system_baselines(tenant_id,location_id,baseline_id,version) ON DELETE RESTRICT,
  CHECK (grant_json->>'tenantId'=tenant_id),
  CHECK (grant_json->>'grantId'=grant_id),
  CHECK ((grant_json->>'version')::integer=version),
  CHECK (grant_json->>'agentId'=agent_id),
  CHECK (grant_json->>'serviceId'=service_id),
  CHECK ((grant_json->>'serviceVersion')::integer=service_version),
  CHECK (grant_json->>'baselineId'=baseline_id),
  CHECK ((grant_json->>'baselineVersion')::integer=baseline_version),
  CHECK (grant_json->>'status'=status),
  CHECK (grant_json->>'issuedByActorId'=issued_by_actor_id::text),
  CHECK (NULLIF(grant_json->>'expiresAt','')::timestamptz IS NOT DISTINCT FROM expires_at),
  CHECK (
    (status='pending' AND approved_by_actor_id IS NULL AND revoked_by_actor_id IS NULL
      AND grant_json->>'approvedByActorId' IS NULL AND grant_json->>'approvedAt' IS NULL
      AND grant_json->>'revokedAt' IS NULL AND grant_json->>'revocationReason' IS NULL)
    OR
    (status='active' AND approved_by_actor_id IS NOT NULL AND approved_by_actor_id<>issued_by_actor_id
      AND revoked_by_actor_id IS NULL
      AND grant_json->>'approvedByActorId'=approved_by_actor_id::text
      AND grant_json->>'approvedAt' IS NOT NULL
      AND grant_json->>'revokedAt' IS NULL AND grant_json->>'revocationReason' IS NULL)
    OR
    (status='revoked' AND approved_by_actor_id IS NOT NULL AND approved_by_actor_id<>issued_by_actor_id
      AND revoked_by_actor_id IS NOT NULL
      AND grant_json->>'approvedByActorId'=approved_by_actor_id::text
      AND grant_json->>'approvedAt' IS NOT NULL
      AND grant_json->>'revokedAt' IS NOT NULL
      AND COALESCE(grant_json->>'revocationReason','')<>'')
  )
);

CREATE INDEX IF NOT EXISTS nodaltra_agent_grants_scope_latest
  ON public.nodaltra_agent_authorization_grants
  (tenant_id,location_id,agent_id,service_id,grant_id,version DESC);

CREATE TABLE IF NOT EXISTS public.nodaltra_agent_tool_call_reservations (
  tenant_id text NOT NULL,
  location_id text NOT NULL,
  reservation_id uuid NOT NULL,
  grant_id text NOT NULL,
  grant_version integer NOT NULL CHECK (grant_version > 0),
  run_id uuid NOT NULL,
  agent_id text NOT NULL,
  service_id text NOT NULL,
  service_version integer NOT NULL CHECK (service_version > 0),
  system_id text NOT NULL,
  pathway_id text NOT NULL,
  resource_type text NOT NULL,
  data_class text NOT NULL,
  purpose_code text NOT NULL,
  tool_code text NOT NULL,
  action_code text NOT NULL,
  action_level text NOT NULL CHECK (action_level IN ('L0','L1','L2','L3')),
  record_count integer NOT NULL CHECK (record_count >= 0),
  result_bytes integer NOT NULL CHECK (result_bytes >= 0),
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,location_id,reservation_id),
  FOREIGN KEY (tenant_id,location_id,grant_id,grant_version)
    REFERENCES public.nodaltra_agent_authorization_grants(tenant_id,location_id,grant_id,version) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS nodaltra_agent_tool_call_quota
  ON public.nodaltra_agent_tool_call_reservations
  (tenant_id,location_id,grant_id,grant_version,created_at DESC);
CREATE INDEX IF NOT EXISTS nodaltra_agent_tool_call_run
  ON public.nodaltra_agent_tool_call_reservations
  (tenant_id,location_id,grant_id,grant_version,run_id,created_at DESC);

-- Column grants are independent of table-level ACLs. Clear any direct column
-- privilege for the API roles before granting the runtime's table-level allowlist.
DO $agent_column_acl$
DECLARE
  column_row record;
BEGIN
  FOR column_row IN
    SELECT c.relname,a.attname
    FROM pg_attribute a
    JOIN pg_class c ON c.oid=a.attrelid
    JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public'
      AND c.relname IN ('nodaltra_agent_authorization_grants','nodaltra_agent_tool_call_reservations')
      AND a.attnum>0
      AND NOT a.attisdropped
  LOOP
    EXECUTE format(
      'REVOKE SELECT (%1$I), INSERT (%1$I), UPDATE (%1$I), REFERENCES (%1$I) ON TABLE public.%2$I FROM PUBLIC, anon, authenticated, service_role, nodaltra_app',
      column_row.attname,column_row.relname
    );
  END LOOP;
END;
$agent_column_acl$;

ALTER TABLE public.nodaltra_agent_authorization_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nodaltra_agent_authorization_grants FORCE ROW LEVEL SECURITY;
ALTER TABLE public.nodaltra_agent_tool_call_reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nodaltra_agent_tool_call_reservations FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS nodaltra_agent_grants_read ON public.nodaltra_agent_authorization_grants;
CREATE POLICY nodaltra_agent_grants_read
  ON public.nodaltra_agent_authorization_grants FOR SELECT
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
      WHERE m.tenant_id=nodaltra_agent_authorization_grants.tenant_id
        AND m.user_id::text=current_setting('app.user_id',true)
        AND m.status='active'
        AND ((b.scope_type='tenant' AND b.scope_id='*')
          OR (b.scope_type='location' AND b.scope_id=nodaltra_agent_authorization_grants.location_id))
        AND rp.permission_code IN (
          'agent.grant.read','agent.grant.manage','agent.grant.approve',
          'agent.grant.revoke','agent.grant.execute'
        )
    )
  );

DROP POLICY IF EXISTS nodaltra_agent_grants_insert ON public.nodaltra_agent_authorization_grants;
CREATE POLICY nodaltra_agent_grants_insert
  ON public.nodaltra_agent_authorization_grants FOR INSERT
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
      WHERE m.tenant_id=nodaltra_agent_authorization_grants.tenant_id
        AND m.user_id::text=current_setting('app.user_id',true)
        AND m.status='active'
        AND ((b.scope_type='tenant' AND b.scope_id='*')
          OR (b.scope_type='location' AND b.scope_id=nodaltra_agent_authorization_grants.location_id))
        AND (
          (nodaltra_agent_authorization_grants.status='pending'
            AND nodaltra_agent_authorization_grants.issued_by_actor_id::text=current_setting('app.user_id',true)
            AND rp.permission_code='agent.grant.manage')
          OR
          (nodaltra_agent_authorization_grants.status='active'
            AND nodaltra_agent_authorization_grants.approved_by_actor_id::text=current_setting('app.user_id',true)
            AND rp.permission_code='agent.grant.approve')
          OR
          (nodaltra_agent_authorization_grants.status='revoked'
            AND nodaltra_agent_authorization_grants.revoked_by_actor_id::text=current_setting('app.user_id',true)
            AND rp.permission_code='agent.grant.revoke')
        )
    )
  );

DROP POLICY IF EXISTS nodaltra_agent_tool_calls_read ON public.nodaltra_agent_tool_call_reservations;
CREATE POLICY nodaltra_agent_tool_calls_read
  ON public.nodaltra_agent_tool_call_reservations FOR SELECT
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
      WHERE m.tenant_id=nodaltra_agent_tool_call_reservations.tenant_id
        AND m.user_id::text=current_setting('app.user_id',true)
        AND m.status='active'
        AND ((b.scope_type='tenant' AND b.scope_id='*')
          OR (b.scope_type='location' AND b.scope_id=nodaltra_agent_tool_call_reservations.location_id))
        AND rp.permission_code IN ('agent.grant.read','agent.grant.execute')
    )
  );

DROP POLICY IF EXISTS nodaltra_agent_tool_calls_insert ON public.nodaltra_agent_tool_call_reservations;
CREATE POLICY nodaltra_agent_tool_calls_insert
  ON public.nodaltra_agent_tool_call_reservations FOR INSERT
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
      WHERE m.tenant_id=nodaltra_agent_tool_call_reservations.tenant_id
        AND m.user_id::text=current_setting('app.user_id',true)
        AND m.status='active'
        AND ((b.scope_type='tenant' AND b.scope_id='*')
          OR (b.scope_type='location' AND b.scope_id=nodaltra_agent_tool_call_reservations.location_id))
        AND rp.permission_code='agent.grant.execute'
    )
    AND EXISTS (
      SELECT 1
      FROM public.nodaltra_agent_authorization_grants g
      WHERE g.tenant_id=nodaltra_agent_tool_call_reservations.tenant_id
        AND g.location_id=nodaltra_agent_tool_call_reservations.location_id
        AND g.grant_id=nodaltra_agent_tool_call_reservations.grant_id
        AND g.version=nodaltra_agent_tool_call_reservations.grant_version
        AND g.status='active'
        AND g.version=(
          SELECT MAX(latest.version)
          FROM public.nodaltra_agent_authorization_grants latest
          WHERE latest.tenant_id=g.tenant_id
            AND latest.location_id=g.location_id
            AND latest.grant_id=g.grant_id
        )
    )
  );

CREATE OR REPLACE FUNCTION public.nodaltra_validate_agent_grant_append()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,public
SET row_security=off
AS $$
DECLARE
  current_actor text;
  previous_version integer;
  previous_status text;
  previous_json jsonb;
  previous_issued_by uuid;
  previous_approved_by uuid;
  previous_approved_at timestamptz;
  baseline_snapshot jsonb;
BEGIN
  current_actor := current_setting('app.user_id',true);
  IF current_actor IS NULL
    OR NEW.tenant_id IS DISTINCT FROM current_setting('app.tenant_id',true)
    OR NEW.location_id IS DISTINCT FROM current_setting('app.location_id',true)
    OR NEW.created_by::text IS DISTINCT FROM current_actor THEN
    RAISE EXCEPTION 'Agent grant scope or actor does not match the authorized context'
      USING ERRCODE='42501';
  END IF;

  SELECT version,status,grant_json,issued_by_actor_id,approved_by_actor_id,
         NULLIF(grant_json->>'approvedAt','')::timestamptz
    INTO previous_version,previous_status,previous_json,previous_issued_by,
         previous_approved_by,previous_approved_at
  FROM public.nodaltra_agent_authorization_grants
  WHERE tenant_id=NEW.tenant_id
    AND location_id=NEW.location_id
    AND grant_id=NEW.grant_id
  ORDER BY version DESC
  LIMIT 1;

  IF NEW.version IS DISTINCT FROM COALESCE(previous_version,0)+1 THEN
    RAISE EXCEPTION 'Agent grant version must append exactly the next version'
      USING ERRCODE='23514';
  END IF;

  -- Revocation must remain available even if the owner has since suspended or revised the baseline.
  IF NEW.status <> 'revoked' THEN
    SELECT baseline_json INTO baseline_snapshot
    FROM public.nodaltra_operating_system_baselines b
    WHERE b.tenant_id=NEW.tenant_id
      AND b.location_id=NEW.location_id
      AND b.baseline_id=NEW.baseline_id
      AND b.version=NEW.baseline_version
      AND b.version=(
        SELECT MAX(latest.version)
        FROM public.nodaltra_operating_system_baselines latest
        WHERE latest.tenant_id=b.tenant_id
          AND latest.location_id=b.location_id
          AND latest.baseline_id=b.baseline_id
      )
      AND b.status IN ('approved','monitoring')
      AND b.baseline_json #>> '{monitoringConsent,status}'='granted';
  
    IF baseline_snapshot IS NULL THEN
      RAISE EXCEPTION 'Agent grant must reference the latest owner-approved baseline with active consent'
        USING ERRCODE='23514';
    END IF;
  
    IF EXISTS (
      SELECT 1 FROM jsonb_array_elements_text(NEW.grant_json #> '{scope,systemIds}') AS requested(value)
      WHERE NOT EXISTS (
        SELECT 1 FROM jsonb_array_elements(baseline_snapshot->'systems') AS configured(system)
        WHERE configured.system->>'systemId'=requested.value
          AND configured.system->>'accessMode'='read_only'
      )
    ) THEN
      RAISE EXCEPTION 'Agent grant requires an explicitly read-only system in the approved baseline'
        USING ERRCODE='23514';
    END IF;
  
    IF EXISTS (
      SELECT 1 FROM jsonb_array_elements_text(NEW.grant_json #> '{scope,pathwayIds}') AS requested(value)
      WHERE NOT EXISTS (
        SELECT 1 FROM jsonb_array_elements(baseline_snapshot->'pathways') AS configured(pathway)
        WHERE configured.pathway->>'pathwayId'=requested.value
          AND EXISTS (
            SELECT 1 FROM jsonb_array_elements_text(configured.pathway->'systemRefs') AS system_ref(value)
            WHERE system_ref.value IN (
              SELECT jsonb_array_elements_text(NEW.grant_json #> '{scope,systemIds}')
            )
          )
      )
    ) THEN
      RAISE EXCEPTION 'Agent grant references a pathway outside the approved system scope'
        USING ERRCODE='23514';
    END IF;
  
    IF EXISTS (
      SELECT 1 FROM jsonb_array_elements_text(NEW.grant_json #> '{scope,dataClasses}') AS requested(value)
      WHERE NOT (COALESCE(baseline_snapshot #> '{dataPolicy,permittedDataClasses}','[]'::jsonb) @> jsonb_build_array(requested.value))
         OR NOT EXISTS (
           SELECT 1
           FROM jsonb_array_elements(baseline_snapshot->'systems') AS configured(system)
           WHERE configured.system->>'systemId' IN (
             SELECT jsonb_array_elements_text(NEW.grant_json #> '{scope,systemIds}')
           )
             AND COALESCE(configured.system->'dataClasses','[]'::jsonb) @> jsonb_build_array(requested.value)
         )
         OR NOT EXISTS (
           SELECT 1
           FROM jsonb_array_elements(baseline_snapshot->'pathways') AS configured(pathway)
           WHERE configured.pathway->>'pathwayId' IN (
             SELECT jsonb_array_elements_text(NEW.grant_json #> '{scope,pathwayIds}')
           )
             AND COALESCE(configured.pathway->'dataClasses','[]'::jsonb) @> jsonb_build_array(requested.value)
             AND EXISTS (
               SELECT 1 FROM jsonb_array_elements_text(configured.pathway->'systemRefs') AS system_ref(value)
               WHERE system_ref.value IN (
                 SELECT jsonb_array_elements_text(NEW.grant_json #> '{scope,systemIds}')
               )
             )
         )
    ) OR EXISTS (
      SELECT 1 FROM jsonb_array_elements_text(NEW.grant_json->'purposeCodes') AS requested(value)
      WHERE NOT (COALESCE(baseline_snapshot #> '{dataPolicy,permittedPurposes}','[]'::jsonb) @> jsonb_build_array(requested.value))
         OR NOT (COALESCE(baseline_snapshot #> '{monitoringConsent,purposeCodes}','[]'::jsonb) @> jsonb_build_array(requested.value))
    ) THEN
      RAISE EXCEPTION 'Agent grant exceeds the owner-approved system, pathway, purpose or data class policy'
        USING ERRCODE='23514';
    END IF;

    IF jsonb_typeof(NEW.grant_json->'actionGrants') IS DISTINCT FROM 'array'
      OR jsonb_array_length(NEW.grant_json->'actionGrants')=0
      OR EXISTS (
        SELECT 1
        FROM jsonb_array_elements(NEW.grant_json->'actionGrants') AS delegated(item)
        WHERE delegated.item->>'actionLevel' IN ('L4','L5')
          OR delegated.item->>'toolCode' IS NULL
          OR NOT (COALESCE(NEW.grant_json->'toolCodes','[]'::jsonb) @> jsonb_build_array(delegated.item->>'toolCode'))
          OR NOT (COALESCE(NEW.grant_json->'allowedActionLevels','[]'::jsonb) @> jsonb_build_array(delegated.item->>'actionLevel'))
          OR NOT (COALESCE(NEW.grant_json->'purposeCodes','[]'::jsonb) @> jsonb_build_array(delegated.item->>'purposeCode'))
          OR NOT (COALESCE(NEW.grant_json #> '{scope,resourceTypes}','[]'::jsonb) @> COALESCE(delegated.item->'resourceTypes','[]'::jsonb))
      )
      OR EXISTS (
        SELECT 1 FROM jsonb_array_elements_text(NEW.grant_json->'allowedActionLevels') AS level(value)
        WHERE level.value IN ('L4','L5')
      )
      OR (EXISTS (
        SELECT 1 FROM jsonb_array_elements(NEW.grant_json->'actionGrants') AS delegated(item)
        WHERE delegated.item->>'actionLevel'='L3'
      ) AND jsonb_array_length(COALESCE(NEW.grant_json->'requiredHumanRoles','[]'::jsonb))=0)
      OR NEW.grant_json #>> '{sharingPolicy,crossTenantAccess}' IS DISTINCT FROM 'false'
      OR NEW.grant_json #>> '{sharingPolicy,externalDisclosure}' IS DISTINCT FROM 'false'
      OR NEW.grant_json #>> '{sharingPolicy,modelTraining}' IS DISTINCT FROM 'false'
    THEN
      RAISE EXCEPTION 'Agent grant contains an invalid delegated action, missing human role, or expanded data boundary'
        USING ERRCODE='23514';
    END IF;
  
    END IF;

  IF previous_version IS NULL THEN
    IF NEW.status<>'pending'
      OR NEW.issued_by_actor_id::text IS DISTINCT FROM current_actor
      OR NEW.approved_by_actor_id IS NOT NULL
      OR NEW.revoked_by_actor_id IS NOT NULL
      OR NEW.grant_json->>'approvedByActorId' IS NOT NULL
      OR NEW.grant_json->>'approvedAt' IS NOT NULL
      OR NEW.grant_json->>'revokedAt' IS NOT NULL
      OR NEW.grant_json->>'revocationReason' IS NOT NULL THEN
      RAISE EXCEPTION 'A new agent grant must begin pending with no approval or revocation'
        USING ERRCODE='23514';
    END IF;
  ELSE
    IF previous_status<>'pending' AND previous_status<>'active' THEN
      RAISE EXCEPTION 'A revoked agent grant cannot be reopened'
        USING ERRCODE='23514';
    END IF;

    IF (NEW.grant_json - 'version' - 'status' - 'approvedByActorId' - 'approvedAt' - 'revokedAt' - 'revocationReason')
       IS DISTINCT FROM
       (previous_json - 'version' - 'status' - 'approvedByActorId' - 'approvedAt' - 'revokedAt' - 'revocationReason') THEN
      RAISE EXCEPTION 'Agent grant terms are immutable; create a new grant for changed scope'
        USING ERRCODE='23514';
    END IF;

    IF NEW.status='active' THEN
      IF previous_status<>'pending'
        OR NEW.issued_by_actor_id IS DISTINCT FROM previous_issued_by
        OR NEW.approved_by_actor_id::text IS DISTINCT FROM current_actor
        OR NEW.approved_by_actor_id IS NULL
        OR NEW.approved_by_actor_id IS NOT DISTINCT FROM NEW.issued_by_actor_id
        OR NEW.grant_json->>'approvedAt' IS NULL
        OR NEW.grant_json->>'approvedByActorId' IS DISTINCT FROM current_actor
        OR NEW.revoked_by_actor_id IS NOT NULL THEN
        RAISE EXCEPTION 'Agent grant approval requires a different authenticated actor and pending terms'
          USING ERRCODE='23514';
      END IF;
    ELSIF NEW.status='revoked' THEN
      IF previous_status<>'active'
        OR NEW.issued_by_actor_id IS DISTINCT FROM previous_issued_by
        OR NEW.approved_by_actor_id IS DISTINCT FROM previous_approved_by
        OR NEW.revoked_by_actor_id::text IS DISTINCT FROM current_actor
        OR NEW.grant_json->>'approvedAt' IS DISTINCT FROM previous_json->>'approvedAt'
        OR NEW.grant_json->>'approvedByActorId' IS DISTINCT FROM previous_json->>'approvedByActorId'
        OR NEW.grant_json->>'revokedAt' IS NULL
        OR COALESCE(NEW.grant_json->>'revocationReason','')='' THEN
        RAISE EXCEPTION 'Agent grant revocation requires an active grant, its original approval, and a reason'
          USING ERRCODE='23514';
      END IF;
    ELSE
      RAISE EXCEPTION 'Unsupported agent grant transition'
        USING ERRCODE='23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS nodaltra_agent_grant_validate_append ON public.nodaltra_agent_authorization_grants;
CREATE TRIGGER nodaltra_agent_grant_validate_append
  BEFORE INSERT ON public.nodaltra_agent_authorization_grants
  FOR EACH ROW EXECUTE FUNCTION public.nodaltra_validate_agent_grant_append();

CREATE OR REPLACE FUNCTION public.nodaltra_agent_governance_reject_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path=pg_catalog,public
AS $$
BEGIN
  RAISE EXCEPTION 'NODALTRA agent grants and tool-call evidence are append-only; append a new version or reservation'
    USING ERRCODE='55000';
END;
$$;

DROP TRIGGER IF EXISTS nodaltra_agent_grants_reject_mutation ON public.nodaltra_agent_authorization_grants;
CREATE TRIGGER nodaltra_agent_grants_reject_mutation
  BEFORE UPDATE OR DELETE ON public.nodaltra_agent_authorization_grants
  FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agent_governance_reject_mutation();
DROP TRIGGER IF EXISTS nodaltra_agent_tool_calls_reject_mutation ON public.nodaltra_agent_tool_call_reservations;
CREATE TRIGGER nodaltra_agent_tool_calls_reject_mutation
  BEFORE UPDATE OR DELETE ON public.nodaltra_agent_tool_call_reservations
  FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agent_governance_reject_mutation();

REVOKE ALL ON FUNCTION public.nodaltra_validate_agent_grant_append()
  FROM PUBLIC,anon,authenticated,service_role,nodaltra_app;
REVOKE ALL ON FUNCTION public.nodaltra_agent_governance_reject_mutation()
  FROM PUBLIC,anon,authenticated,service_role,nodaltra_app;
REVOKE ALL ON TABLE
  public.nodaltra_agent_authorization_grants,
  public.nodaltra_agent_tool_call_reservations
  FROM PUBLIC,anon,authenticated,service_role,nodaltra_app;
GRANT USAGE ON SCHEMA public TO nodaltra_app;
GRANT SELECT,INSERT ON TABLE
  public.nodaltra_agent_authorization_grants,
  public.nodaltra_agent_tool_call_reservations
  TO nodaltra_app;

COMMENT ON TABLE public.nodaltra_agent_authorization_grants IS
  'Append-only, maker-checker agent capability grants, bound to one latest approved baseline version and one tenant/location.';
COMMENT ON TABLE public.nodaltra_agent_tool_call_reservations IS
  'Append-only completed read-tool call evidence, including rejected over-limit results; stores metadata and measured limits, never tool payloads.';
