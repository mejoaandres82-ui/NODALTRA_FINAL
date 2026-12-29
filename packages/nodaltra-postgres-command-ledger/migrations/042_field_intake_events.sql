-- Append-only status events for producer requests, with producer-visible responses.
-- The parent intake stays immutable. The latest event is the effective workflow status.

INSERT INTO public.nodaltra_role_permissions (tenant_id, role_id, permission_code)
SELECT r.tenant_id, r.role_id, 'agro.reference.read'
FROM public.nodaltra_roles r
WHERE r.code = 'producer'
ON CONFLICT (tenant_id, role_id, permission_code) DO NOTHING;

-- Producers may read the sanitized public demand projection, never create or accept orders.
INSERT INTO public.nodaltra_role_permissions (tenant_id, role_id, permission_code)
SELECT r.tenant_id, r.role_id, 'agro.public_demand.read'
FROM public.nodaltra_roles r
WHERE r.code = 'producer'
ON CONFLICT (tenant_id, role_id, permission_code) DO NOTHING;

-- Owners and managers who invite producers must possess every permission
-- assigned to the producer role. These are read-only official references and
-- anonymized public demand, not commercial write permissions.
INSERT INTO public.nodaltra_role_permissions (tenant_id, role_id, permission_code)
SELECT r.tenant_id, r.role_id, permission.permission_code
FROM public.nodaltra_roles r
CROSS JOIN (VALUES ('agro.reference.read'),('agro.public_demand.read')) AS permission(permission_code)
WHERE r.code IN ('owner','manager')
ON CONFLICT (tenant_id, role_id, permission_code) DO NOTHING;

GRANT SELECT ON TABLE public.nodaltra_agro_public_demand TO nodaltra_app;

CREATE TABLE IF NOT EXISTS public.nodaltra_field_intake_events (
  tenant_id text NOT NULL,
  location_id text NOT NULL,
  event_id uuid NOT NULL,
  intake_id uuid NOT NULL,
  status text NOT NULL CHECK (status IN ('reviewed','contacted','completed')),
  public_message text NOT NULL DEFAULT '' CHECK (length(public_message) <= 500),
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, location_id, event_id),
  UNIQUE (tenant_id, location_id, intake_id, status),
  FOREIGN KEY (tenant_id, location_id, intake_id)
    REFERENCES public.nodaltra_field_intakes(tenant_id, location_id, intake_id)
    ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS nodaltra_field_intake_events_latest
  ON public.nodaltra_field_intake_events(tenant_id, location_id, intake_id, created_at DESC, event_id DESC);

ALTER TABLE public.nodaltra_field_intake_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nodaltra_field_intake_events FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS nodaltra_field_intake_events_read ON public.nodaltra_field_intake_events;
DROP POLICY IF EXISTS nodaltra_field_intake_events_insert ON public.nodaltra_field_intake_events;

-- Producers may read events for their own requests. Team managers may read within their scope.
CREATE POLICY nodaltra_field_intake_events_read
  ON public.nodaltra_field_intake_events
  FOR SELECT
  USING (
    tenant_id = current_setting('app.tenant_id', true)
    AND location_id = current_setting('app.location_id', true)
    AND EXISTS (
      SELECT 1
      FROM public.nodaltra_field_intakes i
      WHERE i.tenant_id = nodaltra_field_intake_events.tenant_id
        AND i.location_id = nodaltra_field_intake_events.location_id
        AND i.intake_id = nodaltra_field_intake_events.intake_id
        AND (
          i.created_by::text = current_setting('app.user_id', true)
          OR EXISTS (
            SELECT 1
            FROM public.nodaltra_memberships m
            JOIN public.nodaltra_membership_role_bindings b
              ON b.tenant_id = m.tenant_id AND b.membership_id = m.membership_id
            JOIN public.nodaltra_role_permissions rp
              ON rp.tenant_id = b.tenant_id AND rp.role_id = b.role_id
            WHERE m.tenant_id = nodaltra_field_intake_events.tenant_id
              AND m.user_id::text = current_setting('app.user_id', true)
              AND m.status = 'active'
              AND ((b.scope_type = 'tenant' AND b.scope_id = '*')
                OR (b.scope_type = 'location' AND b.scope_id = nodaltra_field_intake_events.location_id))
              AND rp.permission_code = 'team.manage'
          )
        )
    )
  );

-- Only team managers may append status changes and producer-visible messages.
CREATE POLICY nodaltra_field_intake_events_insert
  ON public.nodaltra_field_intake_events
  FOR INSERT
  WITH CHECK (
    tenant_id = current_setting('app.tenant_id', true)
    AND location_id = current_setting('app.location_id', true)
    AND created_by::text = current_setting('app.user_id', true)
    AND EXISTS (
      SELECT 1
      FROM public.nodaltra_memberships m
      JOIN public.nodaltra_membership_role_bindings b
        ON b.tenant_id = m.tenant_id AND b.membership_id = m.membership_id
      JOIN public.nodaltra_role_permissions rp
        ON rp.tenant_id = b.tenant_id AND rp.role_id = b.role_id
      WHERE m.tenant_id = nodaltra_field_intake_events.tenant_id
        AND m.user_id::text = current_setting('app.user_id', true)
        AND m.status = 'active'
        AND ((b.scope_type = 'tenant' AND b.scope_id = '*')
          OR (b.scope_type = 'location' AND b.scope_id = nodaltra_field_intake_events.location_id))
        AND rp.permission_code = 'team.manage'
    )
  );

REVOKE ALL ON TABLE public.nodaltra_field_intake_events
  FROM PUBLIC, anon, authenticated, service_role, nodaltra_app;
GRANT USAGE ON SCHEMA public TO nodaltra_app;
GRANT SELECT, INSERT ON TABLE public.nodaltra_field_intake_events TO nodaltra_app;

COMMENT ON TABLE public.nodaltra_field_intake_events IS
  'Append-only producer request lifecycle; producers can read events for their own requests and managers can append status changes.';


-- Protect immutable producer submissions and their history even from migration-owner mistakes.
CREATE OR REPLACE FUNCTION public.nodaltra_field_intake_events_reject_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path=pg_catalog,public
AS $$
BEGIN
  RAISE EXCEPTION 'Producer field records are append-only; add a new event instead'
    USING ERRCODE='55000';
END;
$$;
REVOKE ALL ON FUNCTION public.nodaltra_field_intake_events_reject_mutation() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.nodaltra_field_intake_events_reject_mutation() TO nodaltra_app;
DROP TRIGGER IF EXISTS nodaltra_field_intake_events_immutable ON public.nodaltra_field_intake_events;
CREATE TRIGGER nodaltra_field_intake_events_immutable
  BEFORE UPDATE OR DELETE ON public.nodaltra_field_intake_events
  FOR EACH ROW EXECUTE FUNCTION public.nodaltra_field_intake_events_reject_mutation();
