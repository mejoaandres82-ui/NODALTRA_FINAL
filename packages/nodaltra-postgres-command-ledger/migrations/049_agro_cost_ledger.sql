-- NODALTRA Agro cost ledger v1.
-- Append-only cost facts plus typed, scope-checked allocations.
-- Purchase orders/receipts/payments are not duplicated as production cost events.

CREATE TABLE public.nodaltra_agro_cost_entries (
  tenant_id text NOT NULL,
  location_id text NOT NULL,
  cost_entry_id uuid NOT NULL,
  entry_type text NOT NULL DEFAULT 'cost'
    CHECK (entry_type IN ('cost','reversal')),
  domain text NOT NULL
    CHECK (domain IN ('crop','livestock','shared','postharvest')),
  cost_code text NOT NULL
    CHECK (cost_code IN (
      'seed','fertilizer','crop_protection','feed','veterinary','medicine',
      'breeding','labor','family_labor','water','energy','fuel','machinery_rental',
      'machinery_depreciation','land_rent','land_opportunity','harvesting',
      'packaging','sorting','storage','cold_storage','transport','commission',
      'insurance','maintenance','financing','administration','other'
    )),
  record_basis text NOT NULL
    CHECK (record_basis IN ('actual','estimated','budget','forecast')),
  recognition_basis text NOT NULL
    CHECK (recognition_basis IN (
      'consumed_input','service_received','capital_service','imputed_labor',
      'opportunity_cost','financing_cost'
    )),
  incurred_at timestamptz NOT NULL,
  service_period_start date,
  service_period_end date,
  quantity numeric(20,6) CHECK (quantity IS NULL OR quantity > 0),
  quantity_unit text CHECK (quantity_unit IS NULL OR length(trim(quantity_unit)) BETWEEN 1 AND 40),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  currency char(3) NOT NULL DEFAULT 'MXN' CHECK (currency ~ '^[A-Z]{3}$'),
  source_type text NOT NULL
    CHECK (source_type IN ('manual','external_document','feed_record','reversal')),
  source_id text NOT NULL CHECK (length(trim(source_id)) BETWEEN 1 AND 180),
  source_component text NOT NULL DEFAULT 'primary'
    CHECK (length(trim(source_component)) BETWEEN 1 AND 80),
  evidence_status text NOT NULL DEFAULT 'declared'
    CHECK (evidence_status IN ('declared','documented','verified','disputed')),
  evidence jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(evidence)='array' AND pg_column_size(evidence)<=8192),
  reversal_of_entry_id uuid,
  idempotency_key text NOT NULL CHECK (length(trim(idempotency_key)) BETWEEN 12 AND 180),
  request_sha256 char(64) NOT NULL CHECK (request_sha256 ~ '^[a-f0-9]{64}$'),
  actor_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,location_id,cost_entry_id),
  UNIQUE (tenant_id,location_id,idempotency_key),
  FOREIGN KEY (tenant_id,location_id)
    REFERENCES public.nodaltra_locations(tenant_id,location_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,location_id,reversal_of_entry_id)
    REFERENCES public.nodaltra_agro_cost_entries(tenant_id,location_id,cost_entry_id) ON DELETE RESTRICT,
  CHECK ((quantity IS NULL AND quantity_unit IS NULL) OR (quantity IS NOT NULL AND quantity_unit IS NOT NULL)),
  CHECK (service_period_end IS NULL OR service_period_start IS NULL OR service_period_end>=service_period_start),
  CHECK (
    (entry_type='cost' AND reversal_of_entry_id IS NULL AND source_type<>'reversal')
    OR
    (entry_type='reversal' AND reversal_of_entry_id IS NOT NULL AND source_type='reversal'
      AND source_component='reversal')
  )
);

CREATE UNIQUE INDEX nodaltra_agro_cost_source_once
  ON public.nodaltra_agro_cost_entries(tenant_id,location_id,source_type,source_id,source_component)
  WHERE entry_type='cost';

CREATE INDEX nodaltra_agro_cost_entries_period
  ON public.nodaltra_agro_cost_entries(tenant_id,location_id,incurred_at DESC,cost_code);

CREATE INDEX nodaltra_agro_cost_entries_basis
  ON public.nodaltra_agro_cost_entries(tenant_id,location_id,record_basis,domain,created_at DESC);

CREATE INDEX nodaltra_agro_cost_entries_reversal
  ON public.nodaltra_agro_cost_entries(tenant_id,location_id,reversal_of_entry_id)
  WHERE reversal_of_entry_id IS NOT NULL;

CREATE TABLE public.nodaltra_agro_cost_allocations (
  tenant_id text NOT NULL,
  location_id text NOT NULL,
  allocation_id uuid NOT NULL,
  cost_entry_id uuid NOT NULL,
  allocation_type text NOT NULL DEFAULT 'allocation'
    CHECK (allocation_type IN ('allocation','reversal')),
  reversal_of_allocation_id uuid,
  target_type text NOT NULL
    CHECK (target_type IN ('production_unit','production_cycle','production_lot','herd_batch','animal')),
  production_unit_id uuid,
  production_cycle_id uuid,
  production_lot_id uuid,
  herd_batch_id uuid,
  animal_id uuid,
  allocated_amount_minor bigint NOT NULL CHECK (allocated_amount_minor > 0),
  allocation_method text NOT NULL
    CHECK (allocation_method IN (
      'direct','productive_area','animal_days','consumed_quantity','harvested_quantity',
      'measured_hours','machine_hours','energy_kwh','manual_weighted'
    )),
  driver_value numeric(20,6) CHECK (driver_value IS NULL OR driver_value > 0),
  driver_unit text CHECK (driver_unit IS NULL OR length(trim(driver_unit)) BETWEEN 1 AND 40),
  allocation_period_start date,
  allocation_period_end date,
  formula_version integer NOT NULL DEFAULT 1 CHECK (formula_version > 0),
  allocation_note text CHECK (allocation_note IS NULL OR length(allocation_note)<=500),
  idempotency_key text NOT NULL CHECK (length(trim(idempotency_key)) BETWEEN 12 AND 180),
  request_sha256 char(64) NOT NULL CHECK (request_sha256 ~ '^[a-f0-9]{64}
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,location_id,allocation_id),
  UNIQUE (tenant_id,location_id,idempotency_key),
  FOREIGN KEY (tenant_id,location_id,cost_entry_id)
    REFERENCES public.nodaltra_agro_cost_entries(tenant_id,location_id,cost_entry_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,location_id,reversal_of_allocation_id)
    REFERENCES public.nodaltra_agro_cost_allocations(tenant_id,location_id,allocation_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,location_id,production_unit_id)
    REFERENCES public.nodaltra_agro_production_units(tenant_id,location_id,production_unit_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,location_id,production_cycle_id)
    REFERENCES public.nodaltra_agro_production_cycles(tenant_id,location_id,production_cycle_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,location_id,production_lot_id)
    REFERENCES public.nodaltra_agro_lots(tenant_id,location_id,production_lot_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,location_id,herd_batch_id)
    REFERENCES public.nodaltra_agro_herd_batches(tenant_id,location_id,herd_batch_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,location_id,animal_id)
    REFERENCES public.nodaltra_agro_animals(tenant_id,location_id,animal_id) ON DELETE RESTRICT,
  CHECK (
    (target_type='production_unit' AND production_unit_id IS NOT NULL
      AND num_nonnulls(production_cycle_id,production_lot_id,herd_batch_id,animal_id)=0)
    OR
    (target_type='production_cycle' AND production_cycle_id IS NOT NULL
      AND num_nonnulls(production_unit_id,production_lot_id,herd_batch_id,animal_id)=0)
    OR
    (target_type='production_lot' AND production_lot_id IS NOT NULL
      AND num_nonnulls(production_unit_id,production_cycle_id,herd_batch_id,animal_id)=0)
    OR
    (target_type='herd_batch' AND herd_batch_id IS NOT NULL
      AND num_nonnulls(production_unit_id,production_cycle_id,production_lot_id,animal_id)=0)
    OR
    (target_type='animal' AND animal_id IS NOT NULL
      AND num_nonnulls(production_unit_id,production_cycle_id,production_lot_id,herd_batch_id)=0)
  ),
  CHECK ((driver_value IS NULL AND driver_unit IS NULL) OR (driver_value IS NOT NULL AND driver_unit IS NOT NULL)),
  CHECK (allocation_method='direct' OR driver_value IS NOT NULL),
  CHECK (allocation_method<>'direct' OR driver_value IS NULL),
  CHECK (allocation_period_end IS NULL OR allocation_period_start IS NULL OR allocation_period_end>=allocation_period_start),
  CHECK (
    (allocation_type='allocation' AND reversal_of_allocation_id IS NULL)
    OR
    (allocation_type='reversal' AND reversal_of_allocation_id IS NOT NULL)
  )),
  actor_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,location_id,allocation_id),
  UNIQUE (tenant_id,location_id,idempotency_key),
  FOREIGN KEY (tenant_id,location_id,cost_entry_id)
    REFERENCES public.nodaltra_agro_cost_entries(tenant_id,location_id,cost_entry_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,location_id,reversal_of_allocation_id)
    REFERENCES public.nodaltra_agro_cost_allocations(tenant_id,location_id,allocation_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,location_id,production_unit_id)
    REFERENCES public.nodaltra_agro_production_units(tenant_id,location_id,production_unit_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,location_id,production_cycle_id)
    REFERENCES public.nodaltra_agro_production_cycles(tenant_id,location_id,production_cycle_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,location_id,production_lot_id)
    REFERENCES public.nodaltra_agro_lots(tenant_id,location_id,production_lot_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,location_id,herd_batch_id)
    REFERENCES public.nodaltra_agro_herd_batches(tenant_id,location_id,herd_batch_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,location_id,animal_id)
    REFERENCES public.nodaltra_agro_animals(tenant_id,location_id,animal_id) ON DELETE RESTRICT,
  CHECK (
    (target_type='production_unit' AND production_unit_id IS NOT NULL
      AND num_nonnulls(production_cycle_id,production_lot_id,herd_batch_id,animal_id)=0)
    OR
    (target_type='production_cycle' AND production_cycle_id IS NOT NULL
      AND num_nonnulls(production_unit_id,production_lot_id,herd_batch_id,animal_id)=0)
    OR
    (target_type='production_lot' AND production_lot_id IS NOT NULL
      AND num_nonnulls(production_unit_id,production_cycle_id,herd_batch_id,animal_id)=0)
    OR
    (target_type='herd_batch' AND herd_batch_id IS NOT NULL
      AND num_nonnulls(production_unit_id,production_cycle_id,production_lot_id,animal_id)=0)
    OR
    (target_type='animal' AND animal_id IS NOT NULL
      AND num_nonnulls(production_unit_id,production_cycle_id,production_lot_id,herd_batch_id)=0)
  ),
  CHECK ((driver_value IS NULL AND driver_unit IS NULL) OR (driver_value IS NOT NULL AND driver_unit IS NOT NULL)),
  CHECK (allocation_method='direct' OR driver_value IS NOT NULL),
  CHECK (allocation_method<>'direct' OR driver_value IS NULL),
  CHECK (allocation_period_end IS NULL OR allocation_period_start IS NULL OR allocation_period_end>=allocation_period_start),
  CHECK (
    (allocation_type='allocation' AND reversal_of_allocation_id IS NULL)
    OR
    (allocation_type='reversal' AND reversal_of_allocation_id IS NOT NULL)
  )
);

CREATE INDEX nodaltra_agro_cost_allocations_entry
  ON public.nodaltra_agro_cost_allocations(tenant_id,location_id,cost_entry_id);

CREATE INDEX nodaltra_agro_cost_allocations_cycle
  ON public.nodaltra_agro_cost_allocations(tenant_id,location_id,production_cycle_id)
  WHERE production_cycle_id IS NOT NULL;

CREATE INDEX nodaltra_agro_cost_allocations_lot
  ON public.nodaltra_agro_cost_allocations(tenant_id,location_id,production_lot_id)
  WHERE production_lot_id IS NOT NULL;

CREATE INDEX nodaltra_agro_cost_allocations_herd
  ON public.nodaltra_agro_cost_allocations(tenant_id,location_id,herd_batch_id)
  WHERE herd_batch_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.nodaltra_agro_cost_guard_entry_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  original public.nodaltra_agro_cost_entries%ROWTYPE;
  already_reversed bigint;
BEGIN
  IF NEW.tenant_id IS DISTINCT FROM current_setting('app.tenant_id',true)
     OR NEW.location_id IS DISTINCT FROM current_setting('app.location_id',true)
     OR NEW.actor_id::text IS DISTINCT FROM current_setting('app.user_id',true) THEN
    RAISE EXCEPTION 'Agro cost entry scope/actor mismatch' USING ERRCODE='42501';
  END IF;

  IF NEW.entry_type='reversal' THEN
    SELECT * INTO original
      FROM public.nodaltra_agro_cost_entries
     WHERE tenant_id=NEW.tenant_id
       AND location_id=NEW.location_id
       AND cost_entry_id=NEW.reversal_of_entry_id
     FOR UPDATE;

    IF NOT FOUND OR original.entry_type<>'cost' THEN
      RAISE EXCEPTION 'Cost reversal source is missing or is not a source entry' USING ERRCODE='23514';
    END IF;

    IF NEW.source_id<>original.cost_entry_id::text
       OR NEW.domain<>original.domain
       OR NEW.cost_code<>original.cost_code
       OR NEW.record_basis<>original.record_basis
       OR NEW.recognition_basis<>original.recognition_basis
       OR NEW.currency<>original.currency THEN
      RAISE EXCEPTION 'Cost reversal must preserve source classification and currency' USING ERRCODE='23514';
    END IF;

    SELECT COALESCE(sum(amount_minor),0)::bigint INTO already_reversed
      FROM public.nodaltra_agro_cost_entries
     WHERE tenant_id=NEW.tenant_id
       AND location_id=NEW.location_id
       AND reversal_of_entry_id=original.cost_entry_id
       AND entry_type='reversal';

    IF NEW.amount_minor > original.amount_minor-already_reversed THEN
      RAISE EXCEPTION 'Cost reversals exceed original amount' USING ERRCODE='23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.nodaltra_agro_cost_guard_allocation_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  entry_row public.nodaltra_agro_cost_entries%ROWTYPE;
  original_allocation public.nodaltra_agro_cost_allocations%ROWTYPE;
  net_cost bigint;
  net_allocated bigint;
  reversed_allocations bigint;
  reversal_allocated bigint;
BEGIN
  IF NEW.tenant_id IS DISTINCT FROM current_setting('app.tenant_id',true)
     OR NEW.location_id IS DISTINCT FROM current_setting('app.location_id',true)
     OR NEW.actor_id::text IS DISTINCT FROM current_setting('app.user_id',true) THEN
    RAISE EXCEPTION 'Agro cost allocation scope/actor mismatch' USING ERRCODE='42501';
  END IF;

  SELECT * INTO entry_row
    FROM public.nodaltra_agro_cost_entries
   WHERE tenant_id=NEW.tenant_id
     AND location_id=NEW.location_id
     AND cost_entry_id=NEW.cost_entry_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Cost entry does not exist in this scope' USING ERRCODE='23503';
  END IF;

  IF NEW.allocation_type='allocation' THEN
    IF entry_row.entry_type<>'cost' THEN
      RAISE EXCEPTION 'An allocation must reference a source cost entry' USING ERRCODE='23514';
    END IF;

    SELECT entry_row.amount_minor-COALESCE(sum(r.amount_minor),0)::bigint
      INTO net_cost
      FROM public.nodaltra_agro_cost_entries r
     WHERE r.tenant_id=NEW.tenant_id
       AND r.location_id=NEW.location_id
       AND r.reversal_of_entry_id=entry_row.cost_entry_id
       AND r.entry_type='reversal';

    SELECT COALESCE(sum(a.allocated_amount_minor-COALESCE(rev.amount_minor,0)),0)::bigint
      INTO net_allocated
      FROM public.nodaltra_agro_cost_allocations a
      LEFT JOIN LATERAL (
        SELECT sum(x.allocated_amount_minor)::bigint AS amount_minor
          FROM public.nodaltra_agro_cost_allocations x
         WHERE x.tenant_id=a.tenant_id
           AND x.location_id=a.location_id
           AND x.reversal_of_allocation_id=a.allocation_id
           AND x.allocation_type='reversal'
      ) rev ON true
     WHERE a.tenant_id=NEW.tenant_id
       AND a.location_id=NEW.location_id
       AND a.cost_entry_id=entry_row.cost_entry_id
       AND a.allocation_type='allocation';

    IF NEW.allocated_amount_minor > net_cost-net_allocated THEN
      RAISE EXCEPTION 'Cost allocations exceed unallocated source amount' USING ERRCODE='23514';
    END IF;
  ELSE
    IF entry_row.entry_type<>'reversal' OR entry_row.reversal_of_entry_id IS NULL THEN
      RAISE EXCEPTION 'Allocation reversal must reference a cost reversal entry' USING ERRCODE='23514';
    END IF;

    SELECT * INTO original_allocation
      FROM public.nodaltra_agro_cost_allocations
     WHERE tenant_id=NEW.tenant_id
       AND location_id=NEW.location_id
       AND allocation_id=NEW.reversal_of_allocation_id
       AND allocation_type='allocation'
     FOR UPDATE;

    IF NOT FOUND OR original_allocation.cost_entry_id<>entry_row.reversal_of_entry_id THEN
      RAISE EXCEPTION 'Original allocation is not part of the reversed cost entry' USING ERRCODE='23514';
    END IF;

    IF NEW.target_type<>original_allocation.target_type
       OR NEW.production_unit_id IS DISTINCT FROM original_allocation.production_unit_id
       OR NEW.production_cycle_id IS DISTINCT FROM original_allocation.production_cycle_id
       OR NEW.production_lot_id IS DISTINCT FROM original_allocation.production_lot_id
       OR NEW.herd_batch_id IS DISTINCT FROM original_allocation.herd_batch_id
       OR NEW.animal_id IS DISTINCT FROM original_allocation.animal_id
       OR NEW.allocation_method<>original_allocation.allocation_method THEN
      RAISE EXCEPTION 'Allocation reversal must preserve original target and method' USING ERRCODE='23514';
    END IF;

    SELECT COALESCE(sum(x.allocated_amount_minor),0)::bigint
      INTO reversed_allocations
      FROM public.nodaltra_agro_cost_allocations x
     WHERE x.tenant_id=NEW.tenant_id
       AND x.location_id=NEW.location_id
       AND x.reversal_of_allocation_id=original_allocation.allocation_id
       AND x.allocation_type='reversal';

    IF NEW.allocated_amount_minor > original_allocation.allocated_amount_minor-reversed_allocations THEN
      RAISE EXCEPTION 'Allocation reversals exceed original allocation' USING ERRCODE='23514';
    END IF;

    SELECT COALESCE(sum(a.allocated_amount_minor),0)::bigint
      INTO reversal_allocated
      FROM public.nodaltra_agro_cost_allocations a
     WHERE a.tenant_id=NEW.tenant_id
       AND a.location_id=NEW.location_id
       AND a.cost_entry_id=entry_row.cost_entry_id
       AND a.allocation_type='reversal';

    IF NEW.allocated_amount_minor > entry_row.amount_minor-reversal_allocated THEN
      RAISE EXCEPTION 'Reversal allocations exceed reversal cost amount' USING ERRCODE='23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.nodaltra_agro_cost_reject_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
  RAISE EXCEPTION 'Agro cost ledger is append-only; record a reversal instead'
    USING ERRCODE='55000';
END;
$function$;

CREATE TRIGGER nodaltra_agro_cost_entries_guard_insert
  BEFORE INSERT ON public.nodaltra_agro_cost_entries
  FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_cost_guard_entry_insert();

CREATE TRIGGER nodaltra_agro_cost_entries_immutable
  BEFORE UPDATE OR DELETE ON public.nodaltra_agro_cost_entries
  FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_cost_reject_mutation();

CREATE TRIGGER nodaltra_agro_cost_allocations_guard_insert
  BEFORE INSERT ON public.nodaltra_agro_cost_allocations
  FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_cost_guard_allocation_insert();

CREATE TRIGGER nodaltra_agro_cost_allocations_immutable
  BEFORE UPDATE OR DELETE ON public.nodaltra_agro_cost_allocations
  FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_cost_reject_mutation();

ALTER TABLE public.nodaltra_agro_cost_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nodaltra_agro_cost_entries FORCE ROW LEVEL SECURITY;
CREATE POLICY nodaltra_agro_cost_entries_scope
  ON public.nodaltra_agro_cost_entries
  USING (
    tenant_id=current_setting('app.tenant_id',true)
    AND location_id=current_setting('app.location_id',true)
  )
  WITH CHECK (
    tenant_id=current_setting('app.tenant_id',true)
    AND location_id=current_setting('app.location_id',true)
  );

ALTER TABLE public.nodaltra_agro_cost_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nodaltra_agro_cost_allocations FORCE ROW LEVEL SECURITY;
CREATE POLICY nodaltra_agro_cost_allocations_scope
  ON public.nodaltra_agro_cost_allocations
  USING (
    tenant_id=current_setting('app.tenant_id',true)
    AND location_id=current_setting('app.location_id',true)
  )
  WITH CHECK (
    tenant_id=current_setting('app.tenant_id',true)
    AND location_id=current_setting('app.location_id',true)
  );

REVOKE ALL PRIVILEGES ON TABLE public.nodaltra_agro_cost_entries,public.nodaltra_agro_cost_allocations
  FROM PUBLIC,anon,authenticated,nodaltra_app;
GRANT SELECT,INSERT ON TABLE public.nodaltra_agro_cost_entries,public.nodaltra_agro_cost_allocations
  TO nodaltra_app;

COMMENT ON TABLE public.nodaltra_agro_cost_entries IS
  'Append-only cost source facts; purchase commitments, stock receipts, payments and loss valuations are not production cost entries by themselves.';
COMMENT ON TABLE public.nodaltra_agro_cost_allocations IS
  'Append-only allocations of cost source facts to a single typed Agro production target; shared cost remains visibly unallocated until a measured driver is provided.';

-- Version 5: give cost visibility/capture only to explicit owner/manager and cost-recorder roles.
UPDATE public.nodaltra_roles
   SET template_version=5
 WHERE is_system=true
   AND template_version<5;

INSERT INTO public.nodaltra_roles(tenant_id,role_id,code,name,is_system,template_version)
SELECT t.tenant_id,gen_random_uuid(),'agro_cost_recorder','Capturista de costos',true,5
  FROM public.nodaltra_tenants t
ON CONFLICT (tenant_id,code) DO NOTHING;

INSERT INTO public.nodaltra_role_permissions(tenant_id,role_id,permission_code)
SELECT r.tenant_id,r.role_id,p.permission_code
  FROM public.nodaltra_roles r
  CROSS JOIN (VALUES
    ('agro.cost.read'),
    ('agro.cost.capture'),
    ('agro.cost.allocate'),
    ('agro.cost.reverse')
  ) AS p(permission_code)
 WHERE r.is_system=true
   AND r.code IN ('owner','manager')
ON CONFLICT DO NOTHING;

INSERT INTO public.nodaltra_role_permissions(tenant_id,role_id,permission_code)
SELECT r.tenant_id,r.role_id,p.permission_code
  FROM public.nodaltra_roles r
  CROSS JOIN (VALUES
    ('agro.cost.read'),
    ('agro.cost.capture')
  ) AS p(permission_code)
 WHERE r.is_system=true
   AND r.code='agro_cost_recorder'
ON CONFLICT DO NOTHING;
