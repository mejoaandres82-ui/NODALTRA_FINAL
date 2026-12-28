-- Producer Voice / Evidence: private, consent-aware field reports and append-only review history.
-- A report is not a verified fact, commercial listing, or Problem Resolution case.
INSERT INTO public.nodaltra_role_permissions (tenant_id, role_id, permission_code)
SELECT r.tenant_id, r.role_id, 'field.sensitive.read'
FROM public.nodaltra_roles r
WHERE r.code = 'owner'
ON CONFLICT (tenant_id, role_id, permission_code) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.nodaltra_producer_signals (
  tenant_id text NOT NULL,
  location_id text NOT NULL,
  signal_id uuid NOT NULL,
  created_by uuid NOT NULL,
  follow_up_email text CHECK (follow_up_email IS NULL OR (length(follow_up_email) BETWEEN 3 AND 254 AND follow_up_email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+
  issue_code text NOT NULL CHECK (issue_code ~ '^[a-z][a-z0-9_]{1,63}$'),
  domain text NOT NULL CHECK (domain IN (
    'production','commercial','financial','water_climate','plant_health',
    'animal_health','logistics','security','labor_social','regulatory',
    'institutional','other'
  )),
  summary text NOT NULL CHECK (length(btrim(summary)) BETWEEN 1 AND 240),
  narrative text NOT NULL CHECK (length(btrim(narrative)) BETWEEN 1 AND 6000),
  reported_at timestamptz NOT NULL,
  state_code text NOT NULL CHECK (state_code ~ '^MX-[A-Z]{3}$'),
  municipality text NOT NULL CHECK (length(btrim(municipality)) BETWEEN 1 AND 120),
  participant_role text NOT NULL CHECK (participant_role IN (
    'farmer','livestock_producer','dairy_producer','poultry_producer',
    'swine_producer','beekeeper','worker','buyer','supplier','carrier',
    'cooperative_member','organization_representative','other','not_disclosed'
  )),
  participant_scale text NOT NULL CHECK (participant_scale IN (
    'subsistence','micro','small','small_medium','medium','large','unknown'
  )),
  production_sector text NOT NULL CHECK (production_sector IN (
    'crop','livestock','mixed_agro','apiculture','aquaculture','agroindustry',
    'logistics','other','unknown'
  )),
  product text CHECK (product IS NULL OR length(product)<=120),
  production_stage text NOT NULL CHECK (production_stage IN (
    'inputs','land_preparation','planting','production','harvest','storage',
    'transport','marketing','delivery','payment','post_sale','multiple','unknown'
  )),
  impact jsonb CHECK (impact IS NULL OR jsonb_typeof(impact)='object'),
  attempted_actions jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(attempted_actions)='array'),
  requested_support text CHECK (requested_support IS NULL OR requested_support IN (
    'information','technical_assistance','find_buyer','find_supplier','find_transport',
    'payment_follow_up','financial_guidance','institutional_guidance','report_problem',
    'other','not_specified'
  )),
  consent jsonb NOT NULL CHECK (
    jsonb_typeof(consent)='object'
    AND consent->>'storeReport'='true'
    AND jsonb_typeof(consent->'contactForFollowUp')='boolean'
    AND jsonb_typeof(consent->'useInAnonymizedResearch')='boolean'
    AND jsonb_typeof(consent->'publishAnonymizedSummary')='boolean'
  ),
  privacy_mode text NOT NULL CHECK (privacy_mode IN ('restricted','tenant_only')),
  safety_sensitive boolean NOT NULL DEFAULT false,
  capture_channel text NOT NULL CHECK (capture_channel IN (
    'field_portal','assisted_interview','phone','whatsapp','organization_meeting','other'
  )),
  related_operation_ref text CHECK (related_operation_ref IS NULL OR length(related_operation_ref)<=160),
  request_sha256 char(64) NOT NULL CHECK (request_sha256 ~ '^[0-9a-f]{64}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,location_id,signal_id),
  FOREIGN KEY (tenant_id,location_id)
    REFERENCES public.nodaltra_locations(tenant_id,location_id) ON DELETE RESTRICT,
  CHECK (NOT safety_sensitive OR privacy_mode='restricted'),
  CHECK ((issue_code<>'insecurity_or_extortion' AND domain<>'security') OR (safety_sensitive AND privacy_mode='restricted')),
  CHECK ((consent->>'contactForFollowUp'='true' AND follow_up_email IS NOT NULL) OR (consent->>'contactForFollowUp'='false' AND follow_up_email IS NULL)),
  CHECK (consent->>'publishAnonymizedSummary'<>'true' OR consent->>'useInAnonymizedResearch'='true')
);

CREATE INDEX IF NOT EXISTS nodaltra_producer_signals_scope_recent
  ON public.nodaltra_producer_signals(tenant_id,location_id,created_at DESC);
CREATE INDEX IF NOT EXISTS nodaltra_producer_signals_creator_recent
  ON public.nodaltra_producer_signals(tenant_id,location_id,created_by,created_at DESC);
CREATE INDEX IF NOT EXISTS nodaltra_producer_signals_issue_recent
  ON public.nodaltra_producer_signals(tenant_id,location_id,issue_code,reported_at DESC);
CREATE INDEX IF NOT EXISTS nodaltra_producer_signals_geography
  ON public.nodaltra_producer_signals(tenant_id,location_id,state_code,municipality,reported_at DESC);

ALTER TABLE public.nodaltra_producer_signals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nodaltra_producer_signals FORCE ROW LEVEL SECURITY;

CREATE POLICY nodaltra_producer_signals_read
  ON public.nodaltra_producer_signals
  FOR SELECT
  USING (
    tenant_id=current_setting('app.tenant_id',true)
    AND location_id=current_setting('app.location_id',true)
    AND (
      created_by::text=current_setting('app.user_id',true)
      OR (
        privacy_mode='tenant_only'
        AND EXISTS (
          SELECT 1
          FROM public.nodaltra_memberships m
          JOIN public.nodaltra_membership_role_bindings b
            ON b.tenant_id=m.tenant_id AND b.membership_id=m.membership_id
          JOIN public.nodaltra_role_permissions rp
            ON rp.tenant_id=b.tenant_id AND rp.role_id=b.role_id
          WHERE m.tenant_id=nodaltra_producer_signals.tenant_id
            AND m.user_id::text=current_setting('app.user_id',true)
            AND m.status='active'
            AND ((b.scope_type='tenant' AND b.scope_id='*')
              OR (b.scope_type='location' AND b.scope_id=nodaltra_producer_signals.location_id))
            AND rp.permission_code='team.manage'
        )
      )
      OR (
        privacy_mode='restricted'
        AND EXISTS (
          SELECT 1
          FROM public.nodaltra_memberships m
          JOIN public.nodaltra_membership_role_bindings b
            ON b.tenant_id=m.tenant_id AND b.membership_id=m.membership_id
          JOIN public.nodaltra_role_permissions rp
            ON rp.tenant_id=b.tenant_id AND rp.role_id=b.role_id
          WHERE m.tenant_id=nodaltra_producer_signals.tenant_id
            AND m.user_id::text=current_setting('app.user_id',true)
            AND m.status='active'
            AND ((b.scope_type='tenant' AND b.scope_id='*')
              OR (b.scope_type='location' AND b.scope_id=nodaltra_producer_signals.location_id))
            AND rp.permission_code='field.sensitive.read'
        )
      )
    )
  );

CREATE POLICY nodaltra_producer_signals_insert
  ON public.nodaltra_producer_signals
  FOR INSERT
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
      WHERE m.tenant_id=nodaltra_producer_signals.tenant_id
        AND m.user_id::text=current_setting('app.user_id',true)
        AND m.status='active'
        AND ((b.scope_type='tenant' AND b.scope_id='*')
          OR (b.scope_type='location' AND b.scope_id=nodaltra_producer_signals.location_id))
        AND rp.permission_code='field.intake.submit'
    )
  );

CREATE TABLE IF NOT EXISTS public.nodaltra_producer_signal_events (
  tenant_id text NOT NULL,
  location_id text NOT NULL,
  event_id uuid NOT NULL,
  signal_id uuid NOT NULL,
  event_sequence integer NOT NULL CHECK (event_sequence>0),
  status text NOT NULL CHECK (status IN ('reviewed','referred','closed')),
  public_message text NOT NULL DEFAULT '' CHECK (length(public_message)<=500),
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,location_id,event_id),
  UNIQUE (tenant_id,location_id,signal_id,event_sequence),
  FOREIGN KEY (tenant_id,location_id,signal_id)
    REFERENCES public.nodaltra_producer_signals(tenant_id,location_id,signal_id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS nodaltra_producer_signal_events_timeline
  ON public.nodaltra_producer_signal_events(tenant_id,location_id,signal_id,event_sequence,created_at DESC);

ALTER TABLE public.nodaltra_producer_signal_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nodaltra_producer_signal_events FORCE ROW LEVEL SECURITY;

CREATE POLICY nodaltra_producer_signal_events_read
  ON public.nodaltra_producer_signal_events
  FOR SELECT
  USING (
    tenant_id=current_setting('app.tenant_id',true)
    AND location_id=current_setting('app.location_id',true)
    AND EXISTS (
      SELECT 1 FROM public.nodaltra_producer_signals s
      WHERE s.tenant_id=nodaltra_producer_signal_events.tenant_id
        AND s.location_id=nodaltra_producer_signal_events.location_id
        AND s.signal_id=nodaltra_producer_signal_events.signal_id
    )
  );

CREATE POLICY nodaltra_producer_signal_events_insert
  ON public.nodaltra_producer_signal_events
  FOR INSERT
  WITH CHECK (
    tenant_id=current_setting('app.tenant_id',true)
    AND location_id=current_setting('app.location_id',true)
    AND created_by::text=current_setting('app.user_id',true)
    AND EXISTS (
      SELECT 1
      FROM public.nodaltra_producer_signals s
      JOIN public.nodaltra_memberships m ON m.tenant_id=s.tenant_id
      JOIN public.nodaltra_membership_role_bindings b
        ON b.tenant_id=m.tenant_id AND b.membership_id=m.membership_id
      JOIN public.nodaltra_role_permissions rp
        ON rp.tenant_id=b.tenant_id AND rp.role_id=b.role_id
      WHERE s.tenant_id=nodaltra_producer_signal_events.tenant_id
        AND s.location_id=nodaltra_producer_signal_events.location_id
        AND s.signal_id=nodaltra_producer_signal_events.signal_id
        AND m.user_id::text=current_setting('app.user_id',true)
        AND m.status='active'
        AND ((b.scope_type='tenant' AND b.scope_id='*')
          OR (b.scope_type='location' AND b.scope_id=s.location_id))
        AND rp.permission_code=CASE WHEN s.privacy_mode='restricted' THEN 'field.sensitive.read' ELSE 'team.manage' END
    )
  );

CREATE OR REPLACE FUNCTION public.nodaltra_producer_evidence_reject_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path=pg_catalog,public
AS $$
BEGIN
  RAISE EXCEPTION 'Producer signal evidence is append-only; add a new event instead'
    USING ERRCODE='55000';
END;
$$;

REVOKE ALL ON FUNCTION public.nodaltra_producer_evidence_reject_mutation() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.nodaltra_producer_evidence_reject_mutation() TO nodaltra_app;

DROP TRIGGER IF EXISTS nodaltra_producer_signals_immutable ON public.nodaltra_producer_signals;
CREATE TRIGGER nodaltra_producer_signals_immutable
  BEFORE UPDATE OR DELETE ON public.nodaltra_producer_signals
  FOR EACH ROW EXECUTE FUNCTION public.nodaltra_producer_evidence_reject_mutation();

DROP TRIGGER IF EXISTS nodaltra_producer_signal_events_immutable ON public.nodaltra_producer_signal_events;
CREATE TRIGGER nodaltra_producer_signal_events_immutable
  BEFORE UPDATE OR DELETE ON public.nodaltra_producer_signal_events
  FOR EACH ROW EXECUTE FUNCTION public.nodaltra_producer_evidence_reject_mutation();

REVOKE ALL ON TABLE public.nodaltra_producer_signals
  FROM PUBLIC, anon, authenticated, service_role, nodaltra_app;
GRANT USAGE ON SCHEMA public TO nodaltra_app;
GRANT SELECT, INSERT ON TABLE public.nodaltra_producer_signals TO nodaltra_app;

REVOKE ALL ON TABLE public.nodaltra_producer_signal_events
  FROM PUBLIC, anon, authenticated, service_role, nodaltra_app;
GRANT SELECT, INSERT ON TABLE public.nodaltra_producer_signal_events TO nodaltra_app;

COMMENT ON TABLE public.nodaltra_producer_signals IS
  'Private producer reports; tenant/location isolated, consent-aware, restricted by safety sensitivity and immutable after creation.';
COMMENT ON TABLE public.nodaltra_producer_signal_events IS
  'Append-only review history for producer reports. Public messages are visible only to the report creator and authorized reviewer.';

)),
  issue_code text NOT NULL CHECK (issue_code ~ '^[a-z][a-z0-9_]{1,63}$'),
  domain text NOT NULL CHECK (domain IN (
    'production','commercial','financial','water_climate','plant_health',
    'animal_health','logistics','security','labor_social','regulatory',
    'institutional','other'
  )),
  summary text NOT NULL CHECK (length(btrim(summary)) BETWEEN 1 AND 240),
  narrative text NOT NULL CHECK (length(btrim(narrative)) BETWEEN 1 AND 6000),
  reported_at timestamptz NOT NULL,
  state_code text NOT NULL CHECK (state_code ~ '^MX-[A-Z]{3}$'),
  municipality text NOT NULL CHECK (length(btrim(municipality)) BETWEEN 1 AND 120),
  participant_role text NOT NULL CHECK (participant_role IN (
    'farmer','livestock_producer','dairy_producer','poultry_producer',
    'swine_producer','beekeeper','worker','buyer','supplier','carrier',
    'cooperative_member','organization_representative','other','not_disclosed'
  )),
  participant_scale text NOT NULL CHECK (participant_scale IN (
    'subsistence','micro','small','small_medium','medium','large','unknown'
  )),
  production_sector text NOT NULL CHECK (production_sector IN (
    'crop','livestock','mixed_agro','apiculture','aquaculture','agroindustry',
    'logistics','other','unknown'
  )),
  product text CHECK (product IS NULL OR length(product)<=120),
  production_stage text NOT NULL CHECK (production_stage IN (
    'inputs','land_preparation','planting','production','harvest','storage',
    'transport','marketing','delivery','payment','post_sale','multiple','unknown'
  )),
  impact jsonb CHECK (impact IS NULL OR jsonb_typeof(impact)='object'),
  attempted_actions jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(attempted_actions)='array'),
  requested_support text CHECK (requested_support IS NULL OR requested_support IN (
    'information','technical_assistance','find_buyer','find_supplier','find_transport',
    'payment_follow_up','financial_guidance','institutional_guidance','report_problem',
    'other','not_specified'
  )),
  consent jsonb NOT NULL CHECK (
    jsonb_typeof(consent)='object'
    AND consent->>'storeReport'='true'
    AND jsonb_typeof(consent->'contactForFollowUp')='boolean'
    AND jsonb_typeof(consent->'useInAnonymizedResearch')='boolean'
    AND jsonb_typeof(consent->'publishAnonymizedSummary')='boolean'
  ),
  privacy_mode text NOT NULL CHECK (privacy_mode IN ('restricted','tenant_only')),
  safety_sensitive boolean NOT NULL DEFAULT false,
  capture_channel text NOT NULL CHECK (capture_channel IN (
    'field_portal','assisted_interview','phone','whatsapp','organization_meeting','other'
  )),
  related_operation_ref text CHECK (related_operation_ref IS NULL OR length(related_operation_ref)<=160),
  request_sha256 char(64) NOT NULL CHECK (request_sha256 ~ '^[0-9a-f]{64}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,location_id,signal_id),
  FOREIGN KEY (tenant_id,location_id)
    REFERENCES public.nodaltra_locations(tenant_id,location_id) ON DELETE RESTRICT,
  CHECK (NOT safety_sensitive OR privacy_mode='restricted'),
  CHECK ((issue_code<>'insecurity_or_extortion' AND domain<>'security') OR (safety_sensitive AND privacy_mode='restricted')),
  CHECK ((consent->>'contactForFollowUp'='true' AND follow_up_email IS NOT NULL) OR (consent->>'contactForFollowUp'='false' AND follow_up_email IS NULL)),
  CHECK (consent->>'publishAnonymizedSummary'<>'true' OR consent->>'useInAnonymizedResearch'='true')
);

CREATE INDEX IF NOT EXISTS nodaltra_producer_signals_scope_recent
  ON public.nodaltra_producer_signals(tenant_id,location_id,created_at DESC);
CREATE INDEX IF NOT EXISTS nodaltra_producer_signals_creator_recent
  ON public.nodaltra_producer_signals(tenant_id,location_id,created_by,created_at DESC);
CREATE INDEX IF NOT EXISTS nodaltra_producer_signals_issue_recent
  ON public.nodaltra_producer_signals(tenant_id,location_id,issue_code,reported_at DESC);
CREATE INDEX IF NOT EXISTS nodaltra_producer_signals_geography
  ON public.nodaltra_producer_signals(tenant_id,location_id,state_code,municipality,reported_at DESC);

ALTER TABLE public.nodaltra_producer_signals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nodaltra_producer_signals FORCE ROW LEVEL SECURITY;

CREATE POLICY nodaltra_producer_signals_read
  ON public.nodaltra_producer_signals
  FOR SELECT
  USING (
    tenant_id=current_setting('app.tenant_id',true)
    AND location_id=current_setting('app.location_id',true)
    AND (
      created_by::text=current_setting('app.user_id',true)
      OR (
        privacy_mode='tenant_only'
        AND EXISTS (
          SELECT 1
          FROM public.nodaltra_memberships m
          JOIN public.nodaltra_membership_role_bindings b
            ON b.tenant_id=m.tenant_id AND b.membership_id=m.membership_id
          JOIN public.nodaltra_role_permissions rp
            ON rp.tenant_id=b.tenant_id AND rp.role_id=b.role_id
          WHERE m.tenant_id=nodaltra_producer_signals.tenant_id
            AND m.user_id::text=current_setting('app.user_id',true)
            AND m.status='active'
            AND ((b.scope_type='tenant' AND b.scope_id='*')
              OR (b.scope_type='location' AND b.scope_id=nodaltra_producer_signals.location_id))
            AND rp.permission_code='team.manage'
        )
      )
      OR (
        privacy_mode='restricted'
        AND EXISTS (
          SELECT 1
          FROM public.nodaltra_memberships m
          JOIN public.nodaltra_membership_role_bindings b
            ON b.tenant_id=m.tenant_id AND b.membership_id=m.membership_id
          JOIN public.nodaltra_role_permissions rp
            ON rp.tenant_id=b.tenant_id AND rp.role_id=b.role_id
          WHERE m.tenant_id=nodaltra_producer_signals.tenant_id
            AND m.user_id::text=current_setting('app.user_id',true)
            AND m.status='active'
            AND ((b.scope_type='tenant' AND b.scope_id='*')
              OR (b.scope_type='location' AND b.scope_id=nodaltra_producer_signals.location_id))
            AND rp.permission_code='field.sensitive.read'
        )
      )
    )
  );

CREATE POLICY nodaltra_producer_signals_insert
  ON public.nodaltra_producer_signals
  FOR INSERT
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
      WHERE m.tenant_id=nodaltra_producer_signals.tenant_id
        AND m.user_id::text=current_setting('app.user_id',true)
        AND m.status='active'
        AND ((b.scope_type='tenant' AND b.scope_id='*')
          OR (b.scope_type='location' AND b.scope_id=nodaltra_producer_signals.location_id))
        AND rp.permission_code='field.intake.submit'
    )
  );

CREATE TABLE IF NOT EXISTS public.nodaltra_producer_signal_events (
  tenant_id text NOT NULL,
  location_id text NOT NULL,
  event_id uuid NOT NULL,
  signal_id uuid NOT NULL,
  event_sequence integer NOT NULL CHECK (event_sequence>0),
  status text NOT NULL CHECK (status IN ('reviewed','referred','closed')),
  public_message text NOT NULL DEFAULT '' CHECK (length(public_message)<=500),
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,location_id,event_id),
  UNIQUE (tenant_id,location_id,signal_id,event_sequence),
  FOREIGN KEY (tenant_id,location_id,signal_id)
    REFERENCES public.nodaltra_producer_signals(tenant_id,location_id,signal_id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS nodaltra_producer_signal_events_timeline
  ON public.nodaltra_producer_signal_events(tenant_id,location_id,signal_id,event_sequence,created_at DESC);

ALTER TABLE public.nodaltra_producer_signal_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nodaltra_producer_signal_events FORCE ROW LEVEL SECURITY;

CREATE POLICY nodaltra_producer_signal_events_read
  ON public.nodaltra_producer_signal_events
  FOR SELECT
  USING (
    tenant_id=current_setting('app.tenant_id',true)
    AND location_id=current_setting('app.location_id',true)
    AND EXISTS (
      SELECT 1 FROM public.nodaltra_producer_signals s
      WHERE s.tenant_id=nodaltra_producer_signal_events.tenant_id
        AND s.location_id=nodaltra_producer_signal_events.location_id
        AND s.signal_id=nodaltra_producer_signal_events.signal_id
    )
  );

CREATE POLICY nodaltra_producer_signal_events_insert
  ON public.nodaltra_producer_signal_events
  FOR INSERT
  WITH CHECK (
    tenant_id=current_setting('app.tenant_id',true)
    AND location_id=current_setting('app.location_id',true)
    AND created_by::text=current_setting('app.user_id',true)
    AND EXISTS (
      SELECT 1
      FROM public.nodaltra_producer_signals s
      JOIN public.nodaltra_memberships m ON m.tenant_id=s.tenant_id
      JOIN public.nodaltra_membership_role_bindings b
        ON b.tenant_id=m.tenant_id AND b.membership_id=m.membership_id
      JOIN public.nodaltra_role_permissions rp
        ON rp.tenant_id=b.tenant_id AND rp.role_id=b.role_id
      WHERE s.tenant_id=nodaltra_producer_signal_events.tenant_id
        AND s.location_id=nodaltra_producer_signal_events.location_id
        AND s.signal_id=nodaltra_producer_signal_events.signal_id
        AND m.user_id::text=current_setting('app.user_id',true)
        AND m.status='active'
        AND ((b.scope_type='tenant' AND b.scope_id='*')
          OR (b.scope_type='location' AND b.scope_id=s.location_id))
        AND rp.permission_code=CASE WHEN s.privacy_mode='restricted' THEN 'field.sensitive.read' ELSE 'team.manage' END
    )
  );

CREATE OR REPLACE FUNCTION public.nodaltra_producer_evidence_reject_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path=pg_catalog,public
AS $$
BEGIN
  RAISE EXCEPTION 'Producer signal evidence is append-only; add a new event instead'
    USING ERRCODE='55000';
END;
$$;

REVOKE ALL ON FUNCTION public.nodaltra_producer_evidence_reject_mutation() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.nodaltra_producer_evidence_reject_mutation() TO nodaltra_app;

DROP TRIGGER IF EXISTS nodaltra_producer_signals_immutable ON public.nodaltra_producer_signals;
CREATE TRIGGER nodaltra_producer_signals_immutable
  BEFORE UPDATE OR DELETE ON public.nodaltra_producer_signals
  FOR EACH ROW EXECUTE FUNCTION public.nodaltra_producer_evidence_reject_mutation();

DROP TRIGGER IF EXISTS nodaltra_producer_signal_events_immutable ON public.nodaltra_producer_signal_events;
CREATE TRIGGER nodaltra_producer_signal_events_immutable
  BEFORE UPDATE OR DELETE ON public.nodaltra_producer_signal_events
  FOR EACH ROW EXECUTE FUNCTION public.nodaltra_producer_evidence_reject_mutation();

REVOKE ALL ON TABLE public.nodaltra_producer_signals
  FROM PUBLIC, anon, authenticated, service_role, nodaltra_app;
GRANT USAGE ON SCHEMA public TO nodaltra_app;
GRANT SELECT, INSERT ON TABLE public.nodaltra_producer_signals TO nodaltra_app;

REVOKE ALL ON TABLE public.nodaltra_producer_signal_events
  FROM PUBLIC, anon, authenticated, service_role, nodaltra_app;
GRANT SELECT, INSERT ON TABLE public.nodaltra_producer_signal_events TO nodaltra_app;

COMMENT ON TABLE public.nodaltra_producer_signals IS
  'Private producer reports; tenant/location isolated, consent-aware, restricted by safety sensitivity and immutable after creation.';
COMMENT ON TABLE public.nodaltra_producer_signal_events IS
  'Append-only review history for producer reports. Public messages are visible only to the report creator and authorized reviewer.';

