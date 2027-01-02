-- NODALTRA Agro unit economics: auditable cost coverage declarations.
-- A unit-cost or break-even calculation is not production-ready until a responsible
-- manager declares which actual costs are complete for the specific output lot/period.

CREATE TABLE public.nodaltra_agro_cost_coverage_attestations (
  tenant_id text NOT NULL,
  location_id text NOT NULL,
  attestation_id uuid NOT NULL,
  production_lot_id uuid NOT NULL,
  coverage_status text NOT NULL CHECK (coverage_status IN ('partial','complete')),
  cost_scope text NOT NULL CHECK (cost_scope IN ('cash_operating','full_economic')),
  period_start date NOT NULL,
  period_end date NOT NULL,
  included_cost_codes text[] NOT NULL CHECK (cardinality(included_cost_codes)>0),
  excluded_cost_codes text[] NOT NULL DEFAULT '{}',
  evidence jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(evidence)='array' AND pg_column_size(evidence)<=8192),
  note text NOT NULL CHECK (length(trim(note)) BETWEEN 12 AND 1200),
  idempotency_key text NOT NULL CHECK (length(trim(idempotency_key)) BETWEEN 12 AND 180),
  request_sha256 char(64) NOT NULL CHECK (request_sha256 ~ '^[a-f0-9]{64}$'),
  actor_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,location_id,attestation_id),
  UNIQUE (tenant_id,location_id,idempotency_key),
  FOREIGN KEY (tenant_id,location_id,production_lot_id)
    REFERENCES public.nodaltra_agro_lots(tenant_id,location_id,production_lot_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,location_id)
    REFERENCES public.nodaltra_locations(tenant_id,location_id) ON DELETE RESTRICT,
  CHECK (period_end>=period_start),
  CHECK (included_cost_codes <@ ARRAY[
    'seed','fertilizer','crop_protection','feed','veterinary','medicine','breeding',
    'labor','family_labor','water','energy','fuel','machinery_rental',
    'machinery_depreciation','land_rent','land_opportunity','harvesting',
    'packaging','sorting','storage','cold_storage','transport','commission',
    'insurance','maintenance','financing','administration','other'
  ]::text[]),
  CHECK (excluded_cost_codes <@ ARRAY[
    'seed','fertilizer','crop_protection','feed','veterinary','medicine','breeding',
    'labor','family_labor','water','energy','fuel','machinery_rental',
    'machinery_depreciation','land_rent','land_opportunity','harvesting',
    'packaging','sorting','storage','cold_storage','transport','commission',
    'insurance','maintenance','financing','administration','other'
  ]::text[]),
  CHECK (
    coverage_status<>'complete'
    OR (
      NOT (included_cost_codes && excluded_cost_codes)
      AND (included_cost_codes || excluded_cost_codes) @> ARRAY[
        'seed','fertilizer','crop_protection','feed','veterinary','medicine','breeding',
        'labor','family_labor','water','energy','fuel','machinery_rental',
        'machinery_depreciation','land_rent','land_opportunity','harvesting',
        'packaging','sorting','storage','cold_storage','transport','commission',
        'insurance','maintenance','financing','administration','other'
      ]::text[]
    )
  )
);

ALTER TABLE public.nodaltra_agro_cost_coverage_attestations
  ADD CONSTRAINT nodaltra_agro_cost_coverage_cash_scope_check
  CHECK (
    cost_scope<>'cash_operating'
    OR NOT (included_cost_codes && ARRAY['family_labor','machinery_depreciation','land_opportunity']::text[])
  );

CREATE INDEX nodaltra_agro_cost_coverage_lot_period
  ON public.nodaltra_agro_cost_coverage_attestations(
    tenant_id,location_id,production_lot_id,period_end DESC,created_at DESC
  );

CREATE OR REPLACE FUNCTION public.nodaltra_agro_cost_coverage_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$
BEGIN
  IF NEW.tenant_id IS DISTINCT FROM current_setting('app.tenant_id',true)
     OR NEW.location_id IS DISTINCT FROM current_setting('app.location_id',true)
     OR NEW.actor_id::text IS DISTINCT FROM current_setting('app.user_id',true) THEN
    RAISE EXCEPTION 'Agro cost coverage attestation scope/actor mismatch' USING ERRCODE='42501';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(
    'nodaltra_agro_cost_coverage:'||NEW.tenant_id||':'||NEW.location_id||':'||NEW.production_lot_id::text,
    0
  ));
  RETURN NEW;
END;
$function$;

CREATE TRIGGER nodaltra_agro_cost_coverage_scope_guard
BEFORE INSERT ON public.nodaltra_agro_cost_coverage_attestations
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_cost_coverage_guard();

CREATE OR REPLACE FUNCTION public.nodaltra_agro_cost_coverage_reject_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$
BEGIN
  RAISE EXCEPTION 'NODALTRA Agro cost coverage attestations are append-only; record a newer attestation'
    USING ERRCODE='55000';
END;
$function$;

CREATE TRIGGER nodaltra_agro_cost_coverage_no_update
BEFORE UPDATE OR DELETE ON public.nodaltra_agro_cost_coverage_attestations
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_cost_coverage_reject_mutation();

ALTER TABLE public.nodaltra_agro_cost_coverage_attestations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nodaltra_agro_cost_coverage_attestations FORCE ROW LEVEL SECURITY;

CREATE POLICY nodaltra_agro_cost_coverage_scope
  ON public.nodaltra_agro_cost_coverage_attestations
  USING (tenant_id=current_setting('app.tenant_id',true)
    AND location_id=current_setting('app.location_id',true))
  WITH CHECK (tenant_id=current_setting('app.tenant_id',true)
    AND location_id=current_setting('app.location_id',true));

REVOKE ALL PRIVILEGES ON TABLE public.nodaltra_agro_cost_coverage_attestations
  FROM PUBLIC,anon,authenticated,service_role,nodaltra_app;
GRANT SELECT,INSERT ON TABLE public.nodaltra_agro_cost_coverage_attestations TO nodaltra_app;

REVOKE ALL ON FUNCTION public.nodaltra_agro_cost_coverage_guard() FROM PUBLIC,anon,authenticated,service_role,nodaltra_app;
REVOKE ALL ON FUNCTION public.nodaltra_agro_cost_coverage_reject_mutation() FROM PUBLIC,anon,authenticated;

UPDATE public.nodaltra_roles
   SET template_version=7
 WHERE is_system=true
   AND template_version<7;

INSERT INTO public.nodaltra_role_permissions(tenant_id,role_id,permission_code)
SELECT r.tenant_id,r.role_id,p.permission_code
  FROM public.nodaltra_roles r
  CROSS JOIN (VALUES
    ('agro.economics.read'),('agro.cost.coverage.attest')
  ) AS p(permission_code)
 WHERE r.is_system=true
   AND r.code IN ('owner','manager')
ON CONFLICT DO NOTHING;

COMMENT ON TABLE public.nodaltra_agro_cost_coverage_attestations IS
  'Append-only manager attestation of actual cost coverage for an Agro output lot and period; required before full-cost break-even or target-margin price calculations.';
