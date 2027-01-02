-- NODALTRA Agro: tenant/location-scoped append-only cost evidence per production lot.
-- This ledger records cost facts, not accounting approvals or tax determinations.
-- Only the owning organization can read its rows; runtime writes are INSERT-only.

CREATE TABLE IF NOT EXISTS public.nodaltra_agro_cost_entries (
  tenant_id text NOT NULL,
  location_id text NOT NULL,
  cost_entry_id uuid NOT NULL DEFAULT gen_random_uuid(),
  production_lot_id uuid NOT NULL,
  cost_code text NOT NULL CHECK (cost_code IN (
    'seed','fertilizer','crop_protection','feed','veterinary','labor','fuel',
    'irrigation','energy','machinery','packaging','storage','transport',
    'commission','testing','processing','insurance','finance','other'
  )),
  description text NOT NULL CHECK (length(trim(description)) BETWEEN 1 AND 240),
  record_basis text NOT NULL CHECK (record_basis IN ('actual','estimated','budget','forecast')),
  evidence_status text NOT NULL CHECK (evidence_status IN ('declared','disputed')),
  allocation_status text NOT NULL CHECK (allocation_status IN ('direct','allocated','unallocated')),
  allocation_method text CHECK (allocation_method IS NULL OR allocation_method IN (
    'direct_invoice','by_area','by_quantity','by_output','labor_hours','machine_hours','manual'
  )),
  allocation_note text,
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  currency char(3) NOT NULL DEFAULT 'MXN' CHECK (currency ~ '^[A-Z]{3}$'),
  occurred_on date NOT NULL,
  source_ref text NOT NULL CHECK (length(trim(source_ref)) BETWEEN 1 AND 240),
  evidence_refs jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (
    jsonb_typeof(evidence_refs)='array' AND jsonb_array_length(evidence_refs)<=20
  ),
  idempotency_key text NOT NULL CHECK (length(trim(idempotency_key)) BETWEEN 12 AND 180),
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,location_id,cost_entry_id),
  UNIQUE (tenant_id,location_id,idempotency_key),
  FOREIGN KEY (tenant_id,location_id,production_lot_id)
    REFERENCES public.nodaltra_agro_lots(tenant_id,location_id,production_lot_id)
    ON DELETE RESTRICT,
  CHECK (evidence_status<>'documented' OR jsonb_array_length(evidence_refs)>0),
  CHECK (allocation_status<>'allocated' OR (allocation_method IS NOT NULL AND length(trim(coalesce(allocation_note,'')))>0)),
  CHECK (allocation_status<>'direct' OR allocation_method IS NULL OR allocation_method='direct_invoice')
);

CREATE INDEX IF NOT EXISTS nodaltra_agro_cost_entries_lot_recent
  ON public.nodaltra_agro_cost_entries(tenant_id,location_id,production_lot_id,occurred_on DESC,created_at DESC);
CREATE INDEX IF NOT EXISTS nodaltra_agro_cost_entries_type_period
  ON public.nodaltra_agro_cost_entries(tenant_id,location_id,cost_code,occurred_on DESC);

ALTER TABLE public.nodaltra_agro_cost_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nodaltra_agro_cost_entries FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS nodaltra_agro_cost_entries_owner_scope ON public.nodaltra_agro_cost_entries;
CREATE POLICY nodaltra_agro_cost_entries_owner_scope
  ON public.nodaltra_agro_cost_entries
  USING (
    tenant_id=current_setting('app.tenant_id',true)
    AND location_id=current_setting('app.location_id',true)
  )
  WITH CHECK (
    tenant_id=current_setting('app.tenant_id',true)
    AND location_id=current_setting('app.location_id',true)
  );

DROP TRIGGER IF EXISTS nodaltra_agro_cost_entries_immutable ON public.nodaltra_agro_cost_entries;
CREATE TRIGGER nodaltra_agro_cost_entries_immutable
  BEFORE UPDATE OR DELETE ON public.nodaltra_agro_cost_entries
  FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_reject_event_mutation();

-- Independent review is an append-only event and must be authored by a different member.
CREATE TABLE IF NOT EXISTS public.nodaltra_agro_cost_reviews (
  tenant_id text NOT NULL,
  location_id text NOT NULL,
  cost_review_id uuid NOT NULL DEFAULT gen_random_uuid(),
  cost_entry_id uuid NOT NULL,
  review_status text NOT NULL CHECK (review_status IN ('verified','rejected')),
  review_note text NOT NULL CHECK (length(trim(review_note)) BETWEEN 1 AND 1000),
  evidence_refs jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (
    jsonb_typeof(evidence_refs)='array' AND jsonb_array_length(evidence_refs)<=20
  ),
  idempotency_key text NOT NULL CHECK (length(trim(idempotency_key)) BETWEEN 12 AND 180),
  reviewed_by uuid NOT NULL,
  reviewed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,location_id,cost_review_id),
  UNIQUE (tenant_id,location_id,idempotency_key),
  FOREIGN KEY (tenant_id,location_id,cost_entry_id)
    REFERENCES public.nodaltra_agro_cost_entries(tenant_id,location_id,cost_entry_id)
    ON DELETE RESTRICT,
  CHECK (review_status<>'verified' OR jsonb_array_length(evidence_refs)>0)
);
CREATE INDEX IF NOT EXISTS nodaltra_agro_cost_reviews_latest
  ON public.nodaltra_agro_cost_reviews(tenant_id,location_id,cost_entry_id,reviewed_at DESC,cost_review_id DESC);
ALTER TABLE public.nodaltra_agro_cost_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nodaltra_agro_cost_reviews FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS nodaltra_agro_cost_reviews_owner_scope ON public.nodaltra_agro_cost_reviews;
CREATE POLICY nodaltra_agro_cost_reviews_owner_scope
  ON public.nodaltra_agro_cost_reviews
  USING (
    tenant_id=current_setting('app.tenant_id',true)
    AND location_id=current_setting('app.location_id',true)
  )
  WITH CHECK (
    tenant_id=current_setting('app.tenant_id',true)
    AND location_id=current_setting('app.location_id',true)
  );
DROP TRIGGER IF EXISTS nodaltra_agro_cost_reviews_immutable ON public.nodaltra_agro_cost_reviews;
CREATE TRIGGER nodaltra_agro_cost_reviews_immutable
  BEFORE UPDATE OR DELETE ON public.nodaltra_agro_cost_reviews
  FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_reject_event_mutation();
REVOKE ALL ON TABLE public.nodaltra_agro_cost_reviews
  FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT ON TABLE public.nodaltra_agro_cost_reviews TO nodaltra_app;
REVOKE UPDATE,DELETE,TRUNCATE ON TABLE public.nodaltra_agro_cost_reviews FROM nodaltra_app;


CREATE OR REPLACE FUNCTION public.nodaltra_agro_cost_entry_identity_guard()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.tenant_id IS DISTINCT FROM current_setting('app.tenant_id',true)
     OR NEW.location_id IS DISTINCT FROM current_setting('app.location_id',true) THEN
    RAISE EXCEPTION 'Agro cost entry scope does not match the authorized session'
      USING ERRCODE='42501';
  END IF;
  IF NEW.created_by::text IS DISTINCT FROM current_setting('app.user_id',true) THEN
    RAISE EXCEPTION 'Agro cost entry author must match the authenticated actor'
      USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS nodaltra_agro_cost_entries_identity_guard
  ON public.nodaltra_agro_cost_entries;
CREATE TRIGGER nodaltra_agro_cost_entries_identity_guard
  BEFORE INSERT ON public.nodaltra_agro_cost_entries
  FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_cost_entry_identity_guard();

CREATE OR REPLACE FUNCTION public.nodaltra_agro_cost_review_identity_guard()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  capture_actor uuid;
BEGIN
  IF NEW.tenant_id IS DISTINCT FROM current_setting('app.tenant_id',true)
     OR NEW.location_id IS DISTINCT FROM current_setting('app.location_id',true) THEN
    RAISE EXCEPTION 'Agro cost review scope does not match the authorized session'
      USING ERRCODE='42501';
  END IF;
  IF NEW.reviewed_by::text IS DISTINCT FROM current_setting('app.user_id',true) THEN
    RAISE EXCEPTION 'Agro cost reviewer must match the authenticated actor'
      USING ERRCODE='42501';
  END IF;
  SELECT created_by INTO capture_actor
    FROM public.nodaltra_agro_cost_entries
   WHERE tenant_id=NEW.tenant_id
     AND location_id=NEW.location_id
     AND cost_entry_id=NEW.cost_entry_id;
  IF capture_actor IS NULL THEN
    RAISE EXCEPTION 'Agro cost entry not found within the authorized scope'
      USING ERRCODE='23503';
  END IF;
  IF capture_actor=NEW.reviewed_by THEN
    RAISE EXCEPTION 'Agro cost evidence must be reviewed by a different authorized actor'
      USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS nodaltra_agro_cost_reviews_identity_guard
  ON public.nodaltra_agro_cost_reviews;
CREATE TRIGGER nodaltra_agro_cost_reviews_identity_guard
  BEFORE INSERT ON public.nodaltra_agro_cost_reviews
  FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_cost_review_identity_guard();

REVOKE ALL ON TABLE public.nodaltra_agro_cost_entries
  FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT ON TABLE public.nodaltra_agro_cost_entries TO nodaltra_app;
REVOKE UPDATE,DELETE,TRUNCATE ON TABLE public.nodaltra_agro_cost_entries FROM nodaltra_app;
