-- NODALTRA P1: resource assignments and append-only security audit.
-- Additive only. It does not create memberships, assign workers, or alter tenant data.

ALTER TABLE public.nodaltra_roles
  ADD COLUMN IF NOT EXISTS template_version integer NOT NULL DEFAULT 1
  CHECK (template_version BETWEEN 1 AND 2147483647);

UPDATE public.nodaltra_roles
SET template_version=3
WHERE is_system=true
  AND code IN ('owner','manager','operator','viewer')
  AND template_version<3;

INSERT INTO public.nodaltra_role_permissions(tenant_id,role_id,permission_code)
SELECT r.tenant_id,r.role_id,p.permission_code
FROM public.nodaltra_roles r
CROSS JOIN (VALUES
  ('security.assignments.manage'),
  ('security.audit.read'),
  ('procurement.assigned.read'),
  ('logistics.assigned.read'),
  ('field.assigned.read')
) AS p(permission_code)
WHERE r.is_system=true AND r.code IN ('owner','manager')
ON CONFLICT DO NOTHING;

-- Internal workforce roles are intentionally assignment-scoped; they do not
-- inherit tenant-wide read permissions for procurement, logistics or field cases.
INSERT INTO public.nodaltra_roles(tenant_id,role_id,code,name,is_system,template_version)
SELECT t.tenant_id,gen_random_uuid(),v.code,v.name,true,3
FROM public.nodaltra_tenants t
CROSS JOIN (VALUES
  ('procurement_clerk','Auxiliar de compras'),
  ('logistics_dispatcher','Coordinador de logística'),
  ('carrier_driver','Conductor'),
  ('field_advisor','Técnico de campo'),
  ('quality_inspector','Inspector de calidad'),
  ('case_owner','Responsable de expediente'),
  ('auditor_readonly','Auditor de solo lectura')
) AS v(code,name)
WHERE NOT EXISTS (
  SELECT 1 FROM public.nodaltra_roles existing
  WHERE existing.tenant_id=t.tenant_id AND existing.code=v.code
);

INSERT INTO public.nodaltra_role_permissions(tenant_id,role_id,permission_code)
SELECT r.tenant_id,r.role_id,p.permission_code
FROM public.nodaltra_roles r
JOIN (VALUES
  ('procurement_clerk','procurement.assigned.read'),
  ('logistics_dispatcher','logistics.assigned.read'),
  ('carrier_driver','logistics.assigned.read'),
  ('field_advisor','field.assigned.read'),
  ('quality_inspector','field.assigned.read'),
  ('case_owner','field.assigned.read'),
  ('auditor_readonly','security.audit.read')
) AS p(role_code,permission_code) ON p.role_code=r.code
WHERE r.is_system=true
ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION public.nodaltra_membership_has_permission(
  p_tenant_id text,p_location_id text,p_membership_id uuid,p_permission text
)
RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path=pg_catalog,public
SET row_security=off
AS $membership_permission$
BEGIN
  IF current_setting('app.tenant_id',true) IS DISTINCT FROM p_tenant_id
     OR current_setting('app.location_id',true) IS DISTINCT FROM p_location_id
     OR NOT EXISTS (
       SELECT 1 FROM public.nodaltra_memberships actor
       JOIN public.nodaltra_membership_role_bindings b
         ON b.tenant_id=actor.tenant_id AND b.membership_id=actor.membership_id
       JOIN public.nodaltra_role_permissions rp
         ON rp.tenant_id=b.tenant_id AND rp.role_id=b.role_id
       WHERE actor.tenant_id=p_tenant_id
         AND actor.user_id::text=current_setting('app.user_id',true)
         AND actor.status='active'
         AND rp.permission_code='security.assignments.manage'
         AND ((b.scope_type='tenant' AND b.scope_id='*')
           OR (b.scope_type='location' AND b.scope_id=p_location_id))
     ) THEN
    RAISE EXCEPTION 'resource assignment permission required' USING ERRCODE='42501';
  END IF;

  RETURN EXISTS (
    SELECT 1
    FROM public.nodaltra_memberships target
    JOIN public.nodaltra_membership_role_bindings b
      ON b.tenant_id=target.tenant_id AND b.membership_id=target.membership_id
    JOIN public.nodaltra_role_permissions rp
      ON rp.tenant_id=b.tenant_id AND rp.role_id=b.role_id
    WHERE target.tenant_id=p_tenant_id
      AND target.membership_id=p_membership_id
      AND target.status='active'
      AND rp.permission_code=p_permission
      AND ((b.scope_type='tenant' AND b.scope_id='*')
        OR (b.scope_type='location' AND b.scope_id=p_location_id))
  );
END;
$membership_permission$;

CREATE TABLE IF NOT EXISTS public.nodaltra_purchase_order_assignments (
  tenant_id text NOT NULL,
  location_id text NOT NULL,
  assignment_id uuid NOT NULL DEFAULT gen_random_uuid(),
  purchase_order_id uuid NOT NULL,
  membership_id uuid NOT NULL,
  work_role text NOT NULL CHECK (work_role IN ('procurement_clerk','observer')),
  assigned_by_membership_id uuid NOT NULL,
  starts_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','revoked')),
  revoked_at timestamptz,
  revoked_by_membership_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,location_id,assignment_id),
  FOREIGN KEY (tenant_id,location_id,purchase_order_id)
    REFERENCES public.nodaltra_purchase_orders(tenant_id,location_id,purchase_order_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,membership_id)
    REFERENCES public.nodaltra_memberships(tenant_id,membership_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,assigned_by_membership_id)
    REFERENCES public.nodaltra_memberships(tenant_id,membership_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,revoked_by_membership_id)
    REFERENCES public.nodaltra_memberships(tenant_id,membership_id) ON DELETE RESTRICT,
  CHECK (expires_at IS NULL OR expires_at>starts_at),
  CHECK (
    (status='active' AND revoked_at IS NULL AND revoked_by_membership_id IS NULL)
    OR (status='revoked' AND revoked_at IS NOT NULL AND revoked_by_membership_id IS NOT NULL)
  )
);
CREATE UNIQUE INDEX IF NOT EXISTS nodaltra_purchase_order_assignments_active_unique
  ON public.nodaltra_purchase_order_assignments(tenant_id,location_id,purchase_order_id,membership_id)
  WHERE status='active';
CREATE INDEX IF NOT EXISTS nodaltra_purchase_order_assignments_member
  ON public.nodaltra_purchase_order_assignments(tenant_id,location_id,membership_id,status,expires_at);

CREATE TABLE IF NOT EXISTS public.nodaltra_shipment_assignments (
  tenant_id text NOT NULL,
  location_id text NOT NULL,
  assignment_id uuid NOT NULL DEFAULT gen_random_uuid(),
  shipment_id uuid NOT NULL,
  membership_id uuid NOT NULL,
  work_role text NOT NULL CHECK (work_role IN ('driver','dispatcher','observer')),
  assigned_by_membership_id uuid NOT NULL,
  starts_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','revoked')),
  revoked_at timestamptz,
  revoked_by_membership_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,location_id,assignment_id),
  FOREIGN KEY (tenant_id,location_id,shipment_id)
    REFERENCES public.nodaltra_shipments(tenant_id,location_id,shipment_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,membership_id)
    REFERENCES public.nodaltra_memberships(tenant_id,membership_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,assigned_by_membership_id)
    REFERENCES public.nodaltra_memberships(tenant_id,membership_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,revoked_by_membership_id)
    REFERENCES public.nodaltra_memberships(tenant_id,membership_id) ON DELETE RESTRICT,
  CHECK (expires_at IS NULL OR expires_at>starts_at),
  CHECK (
    (status='active' AND revoked_at IS NULL AND revoked_by_membership_id IS NULL)
    OR (status='revoked' AND revoked_at IS NOT NULL AND revoked_by_membership_id IS NOT NULL)
  )
);
CREATE UNIQUE INDEX IF NOT EXISTS nodaltra_shipment_assignments_active_unique
  ON public.nodaltra_shipment_assignments(tenant_id,location_id,shipment_id,membership_id)
  WHERE status='active';
CREATE INDEX IF NOT EXISTS nodaltra_shipment_assignments_member
  ON public.nodaltra_shipment_assignments(tenant_id,location_id,membership_id,status,expires_at);

CREATE TABLE IF NOT EXISTS public.nodaltra_route_assignments (
  tenant_id text NOT NULL,
  location_id text NOT NULL,
  assignment_id uuid NOT NULL DEFAULT gen_random_uuid(),
  route_id uuid NOT NULL,
  membership_id uuid NOT NULL,
  work_role text NOT NULL CHECK (work_role IN ('driver','dispatcher','observer')),
  assigned_by_membership_id uuid NOT NULL,
  starts_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','revoked')),
  revoked_at timestamptz,
  revoked_by_membership_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,location_id,assignment_id),
  FOREIGN KEY (tenant_id,location_id,route_id)
    REFERENCES public.nodaltra_logistics_routes(tenant_id,location_id,route_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,membership_id)
    REFERENCES public.nodaltra_memberships(tenant_id,membership_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,assigned_by_membership_id)
    REFERENCES public.nodaltra_memberships(tenant_id,membership_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,revoked_by_membership_id)
    REFERENCES public.nodaltra_memberships(tenant_id,membership_id) ON DELETE RESTRICT,
  CHECK (expires_at IS NULL OR expires_at>starts_at),
  CHECK (
    (status='active' AND revoked_at IS NULL AND revoked_by_membership_id IS NULL)
    OR (status='revoked' AND revoked_at IS NOT NULL AND revoked_by_membership_id IS NOT NULL)
  )
);
CREATE UNIQUE INDEX IF NOT EXISTS nodaltra_route_assignments_active_unique
  ON public.nodaltra_route_assignments(tenant_id,location_id,route_id,membership_id)
  WHERE status='active';
CREATE INDEX IF NOT EXISTS nodaltra_route_assignments_member
  ON public.nodaltra_route_assignments(tenant_id,location_id,membership_id,status,expires_at);

CREATE TABLE IF NOT EXISTS public.nodaltra_problem_case_assignments (
  tenant_id text NOT NULL,
  location_id text NOT NULL,
  assignment_id uuid NOT NULL DEFAULT gen_random_uuid(),
  problem_case_id uuid NOT NULL,
  membership_id uuid NOT NULL,
  work_role text NOT NULL CHECK (work_role IN ('field_advisor','quality_inspector','case_owner')),
  assigned_by_membership_id uuid NOT NULL,
  starts_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','revoked')),
  revoked_at timestamptz,
  revoked_by_membership_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,location_id,assignment_id),
  FOREIGN KEY (tenant_id,location_id,problem_case_id)
    REFERENCES public.nodaltra_problem_cases(tenant_id,location_id,problem_case_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,membership_id)
    REFERENCES public.nodaltra_memberships(tenant_id,membership_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,assigned_by_membership_id)
    REFERENCES public.nodaltra_memberships(tenant_id,membership_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,revoked_by_membership_id)
    REFERENCES public.nodaltra_memberships(tenant_id,membership_id) ON DELETE RESTRICT,
  CHECK (expires_at IS NULL OR expires_at>starts_at),
  CHECK (
    (status='active' AND revoked_at IS NULL AND revoked_by_membership_id IS NULL)
    OR (status='revoked' AND revoked_at IS NOT NULL AND revoked_by_membership_id IS NOT NULL)
  )
);
CREATE UNIQUE INDEX IF NOT EXISTS nodaltra_problem_case_assignments_active_unique
  ON public.nodaltra_problem_case_assignments(tenant_id,location_id,problem_case_id,membership_id)
  WHERE status='active';
CREATE INDEX IF NOT EXISTS nodaltra_problem_case_assignments_member
  ON public.nodaltra_problem_case_assignments(tenant_id,location_id,membership_id,status,expires_at);

CREATE OR REPLACE FUNCTION public.nodaltra_actor_has_permission(p_permission text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER
SET search_path=pg_catalog,public
AS $actor_permission$
  SELECT EXISTS (
    SELECT 1
    FROM public.nodaltra_memberships actor
    JOIN public.nodaltra_membership_role_bindings binding
      ON binding.tenant_id=actor.tenant_id AND binding.membership_id=actor.membership_id
    JOIN public.nodaltra_role_permissions permission
      ON permission.tenant_id=binding.tenant_id AND permission.role_id=binding.role_id
    WHERE actor.tenant_id=current_setting('app.tenant_id',true)
      AND actor.user_id::text=current_setting('app.user_id',true)
      AND actor.status='active'
      AND permission.permission_code=p_permission
      AND (
        (binding.scope_type='tenant' AND binding.scope_id='*')
        OR (binding.scope_type='location' AND binding.scope_id=current_setting('app.location_id',true))
      )
  );
$actor_permission$;

DO $assignment_rls$
DECLARE table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'nodaltra_purchase_order_assignments',
    'nodaltra_shipment_assignments',
    'nodaltra_route_assignments',
    'nodaltra_problem_case_assignments'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',table_name);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY',table_name);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I',table_name||'_read',table_name);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR SELECT USING (' ||
      'tenant_id=current_setting(''app.tenant_id'',true) AND location_id=current_setting(''app.location_id'',true) AND (' ||
      'membership_id IN (SELECT m.membership_id FROM public.nodaltra_memberships m WHERE m.tenant_id=current_setting(''app.tenant_id'',true) AND m.user_id::text=current_setting(''app.user_id'',true) AND m.status=''active'') ' ||
      'AND status=''active'' AND starts_at<=now() AND (expires_at IS NULL OR expires_at>now()) ' ||
      'OR public.nodaltra_actor_has_permission(''security.assignments.manage'')))',
      table_name||'_read',table_name
    );
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I',table_name||'_insert',table_name);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR INSERT WITH CHECK (' ||
      'tenant_id=current_setting(''app.tenant_id'',true) AND location_id=current_setting(''app.location_id'',true) ' ||
      'AND public.nodaltra_actor_has_permission(''security.assignments.manage'') ' ||
      'AND assigned_by_membership_id IN (SELECT m.membership_id FROM public.nodaltra_memberships m WHERE m.tenant_id=current_setting(''app.tenant_id'',true) AND m.user_id::text=current_setting(''app.user_id'',true) AND m.status=''active''))',
      table_name||'_insert',table_name
    );
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I',table_name||'_update',table_name);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR UPDATE USING (' ||
      'tenant_id=current_setting(''app.tenant_id'',true) AND location_id=current_setting(''app.location_id'',true) ' ||
      'AND public.nodaltra_actor_has_permission(''security.assignments.manage'')) WITH CHECK (' ||
      'tenant_id=current_setting(''app.tenant_id'',true) AND location_id=current_setting(''app.location_id'',true) ' ||
      'AND public.nodaltra_actor_has_permission(''security.assignments.manage''))',
      table_name||'_update',table_name
    );
  END LOOP;
END;
$assignment_rls$;

CREATE TABLE IF NOT EXISTS public.nodaltra_security_audit_events (
  tenant_id text NOT NULL,
  location_id text NOT NULL,
  event_id uuid NOT NULL DEFAULT gen_random_uuid(),
  actor_user_id uuid NOT NULL,
  actor_membership_id uuid NOT NULL,
  action text NOT NULL CHECK (action ~ '^[a-z][a-z0-9_.-]{1,95}$'),
  resource_type text NOT NULL CHECK (resource_type IN ('purchase-order','shipment','route','problem-case','membership','role','assignment')),
  resource_id uuid,
  assignment_id uuid,
  target_membership_id uuid,
  decision text NOT NULL DEFAULT 'allow' CHECK (decision IN ('allow','deny')),
  reason_code text CHECK (reason_code IS NULL OR reason_code ~ '^[A-Z][A-Z0-9_]{1,63}$'),
  policy_version text NOT NULL DEFAULT 'nodaltra-access-v3',
  request_id uuid,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata)='object' AND octet_length(metadata::text)<=4096),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,location_id,event_id),
  FOREIGN KEY (tenant_id,location_id)
    REFERENCES public.nodaltra_locations(tenant_id,location_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,actor_membership_id)
    REFERENCES public.nodaltra_memberships(tenant_id,membership_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,target_membership_id)
    REFERENCES public.nodaltra_memberships(tenant_id,membership_id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS nodaltra_security_audit_events_scope_recent
  ON public.nodaltra_security_audit_events(tenant_id,location_id,occurred_at DESC);
CREATE INDEX IF NOT EXISTS nodaltra_security_audit_events_resource
  ON public.nodaltra_security_audit_events(tenant_id,location_id,resource_type,resource_id,occurred_at DESC);

ALTER TABLE public.nodaltra_security_audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nodaltra_security_audit_events FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS nodaltra_security_audit_events_read ON public.nodaltra_security_audit_events;
CREATE POLICY nodaltra_security_audit_events_read
  ON public.nodaltra_security_audit_events FOR SELECT
  USING (
    tenant_id=current_setting('app.tenant_id',true)
    AND location_id=current_setting('app.location_id',true)
    AND public.nodaltra_actor_has_permission('security.audit.read')
  );
DROP POLICY IF EXISTS nodaltra_security_audit_events_insert ON public.nodaltra_security_audit_events;
CREATE POLICY nodaltra_security_audit_events_insert
  ON public.nodaltra_security_audit_events FOR INSERT
  WITH CHECK (
    tenant_id=current_setting('app.tenant_id',true)
    AND location_id=current_setting('app.location_id',true)
    AND actor_user_id::text=current_setting('app.user_id',true)
    AND actor_membership_id IN (
      SELECT m.membership_id FROM public.nodaltra_memberships m
      WHERE m.tenant_id=current_setting('app.tenant_id',true)
        AND m.user_id::text=current_setting('app.user_id',true)
        AND m.status='active'
    )
  );

CREATE OR REPLACE FUNCTION public.nodaltra_reject_security_audit_mutation()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog
AS $security_audit_immutable$
BEGIN
  RAISE EXCEPTION 'NODALTRA security audit events are append-only' USING ERRCODE='55000';
END;
$security_audit_immutable$;
DROP TRIGGER IF EXISTS nodaltra_security_audit_events_immutable ON public.nodaltra_security_audit_events;
CREATE TRIGGER nodaltra_security_audit_events_immutable
  BEFORE UPDATE OR DELETE ON public.nodaltra_security_audit_events
  FOR EACH ROW EXECUTE FUNCTION public.nodaltra_reject_security_audit_mutation();

REVOKE ALL ON TABLE
  public.nodaltra_purchase_order_assignments,
  public.nodaltra_shipment_assignments,
  public.nodaltra_route_assignments,
  public.nodaltra_problem_case_assignments,
  public.nodaltra_security_audit_events
FROM PUBLIC,anon,authenticated,service_role;

REVOKE ALL ON FUNCTION public.nodaltra_actor_has_permission(text)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.nodaltra_actor_has_permission(text)
  TO nodaltra_app;
REVOKE ALL ON FUNCTION public.nodaltra_membership_has_permission(text,text,uuid,text)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.nodaltra_membership_has_permission(text,text,uuid,text)
  TO nodaltra_app;
