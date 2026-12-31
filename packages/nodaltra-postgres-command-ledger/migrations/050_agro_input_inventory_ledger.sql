-- NODALTRA Agro input inventory v1.
-- Dedicated stock lots for agricultural/livestock inputs; never uses the legacy
-- recipe/ingredient inventory or the commercial output lots in nodaltra_agro_lots.

CREATE TABLE public.nodaltra_agro_input_items (
  tenant_id text NOT NULL,
  location_id text NOT NULL,
  input_item_id uuid NOT NULL,
  item_code text NOT NULL CHECK (length(trim(item_code)) BETWEEN 1 AND 80),
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 180),
  description text NOT NULL DEFAULT '' CHECK (length(description)<=1200),
  input_category text NOT NULL CHECK (input_category IN (
    'seed','fertilizer','crop_protection','feed','veterinary_medicine',
    'veterinary_supply','packaging','substrate','fuel','other'
  )),
  domain text NOT NULL CHECK (domain IN ('crop','livestock','shared')),
  base_unit text NOT NULL CHECK (base_unit IN ('g','kg','ml','l','unit')),
  issue_policy text NOT NULL DEFAULT 'fifo' CHECK (issue_policy IN ('fifo','fefo')),
  requires_supplier_batch boolean NOT NULL DEFAULT false,
  expiry_required boolean NOT NULL DEFAULT false,
  storage_class text NOT NULL DEFAULT 'ambient'
    CHECK (storage_class IN ('ambient','dry','cool','cold','frozen','hazardous','segregated','other')),
  active_ingredient text CHECK (active_ingredient IS NULL OR length(active_ingredient)<=180),
  formulation text CHECK (formulation IS NULL OR length(formulation)<=120),
  concentration text CHECK (concentration IS NULL OR length(concentration)<=120),
  product_registration_reference text CHECK (product_registration_reference IS NULL OR length(product_registration_reference)<=120),
  variety_or_hybrid text CHECK (variety_or_hybrid IS NULL OR length(variety_or_hybrid)<=160),
  nutrient_grade text CHECK (nutrient_grade IS NULL OR length(nutrient_grade)<=120),
  species_target text CHECK (species_target IS NULL OR length(species_target)<=120),
  production_stage text CHECK (production_stage IS NULL OR length(production_stage)<=120),
  withdrawal_days integer CHECK (withdrawal_days IS NULL OR withdrawal_days BETWEEN 0 AND 3650),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,location_id,input_item_id),
  UNIQUE (tenant_id,location_id,item_code),
  FOREIGN KEY (tenant_id,location_id)
    REFERENCES public.nodaltra_locations(tenant_id,location_id) ON DELETE RESTRICT,
  CHECK (
    (input_category IN ('seed','fertilizer','crop_protection','substrate') AND domain IN ('crop','shared'))
    OR
    (input_category IN ('feed','veterinary_medicine','veterinary_supply') AND domain IN ('livestock','shared'))
    OR
    (input_category IN ('packaging','fuel','other') AND domain IN ('crop','livestock','shared'))
  ),
  CHECK (expiry_required=false OR requires_supplier_batch=true)
);

CREATE INDEX nodaltra_agro_input_items_catalog
  ON public.nodaltra_agro_input_items(tenant_id,location_id,domain,input_category,status,name);

ALTER TABLE public.nodaltra_supplier_items
  ADD COLUMN IF NOT EXISTS agro_input_item_id uuid;

ALTER TABLE public.nodaltra_purchase_orders
  ADD COLUMN IF NOT EXISTS request_sha256 char(64);
ALTER TABLE public.nodaltra_purchase_orders
  ADD CONSTRAINT nodaltra_purchase_orders_request_sha256_check
  CHECK (request_sha256 IS NULL OR request_sha256 ~ '^[a-f0-9]{64}ALTER TABLE public.nodaltra_supplier_items
  ADD CONSTRAINT nodaltra_supplier_items_agro_input_fk
  FOREIGN KEY (tenant_id,location_id,agro_input_item_id)
  REFERENCES public.nodaltra_agro_input_items(tenant_id,location_id,input_item_id)
  ON DELETE RESTRICT;

ALTER TABLE public.nodaltra_purchase_order_lines
  ADD COLUMN IF NOT EXISTS agro_input_item_id uuid,
  ADD COLUMN IF NOT EXISTS agro_input_quantity_per_purchase_unit numeric(18,6),
  ADD COLUMN IF NOT EXISTS agro_input_base_unit_snapshot text;

ALTER TABLE public.nodaltra_purchase_order_lines
  ADD CONSTRAINT nodaltra_po_lines_agro_input_fk
  FOREIGN KEY (tenant_id,location_id,agro_input_item_id)
  REFERENCES public.nodaltra_agro_input_items(tenant_id,location_id,input_item_id)
  ON DELETE RESTRICT;

ALTER TABLE public.nodaltra_purchase_order_lines
  ADD CONSTRAINT nodaltra_po_lines_agro_input_snapshot_check
  CHECK (
    (agro_input_item_id IS NULL AND agro_input_quantity_per_purchase_unit IS NULL AND agro_input_base_unit_snapshot IS NULL)
    OR
    (agro_input_item_id IS NOT NULL
      AND agro_input_quantity_per_purchase_unit IS NOT NULL
      AND agro_input_quantity_per_purchase_unit > 0
      AND agro_input_base_unit_snapshot IN ('g','kg','ml','l','unit')
      AND inventory_ingredient_id IS NULL)
  );

CREATE OR REPLACE FUNCTION public.nodaltra_agro_purchase_line_input_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  item public.nodaltra_agro_input_items%ROWTYPE;
  supplier_item public.nodaltra_supplier_items%ROWTYPE;
BEGIN
  IF NEW.agro_input_item_id IS NULL THEN
    IF NEW.agro_input_quantity_per_purchase_unit IS NOT NULL
       OR NEW.agro_input_base_unit_snapshot IS NOT NULL THEN
      RAISE EXCEPTION 'Agro purchase line snapshot requires an Agro input item' USING ERRCODE='23514';
    END IF;
    IF NEW.supplier_item_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.nodaltra_supplier_items
       WHERE tenant_id=NEW.tenant_id
         AND location_id=NEW.location_id
         AND supplier_item_id=NEW.supplier_item_id
         AND agro_input_item_id IS NOT NULL
    ) THEN
      RAISE EXCEPTION 'An Agro-linked supplier SKU cannot enter the generic ingredient inventory path' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.inventory_ingredient_id IS NOT NULL OR NEW.supplier_item_id IS NULL THEN
    RAISE EXCEPTION 'Agro purchase lines require one linked supplier SKU and cannot also use generic inventory' USING ERRCODE='23514';
  END IF;

  SELECT * INTO item
    FROM public.nodaltra_agro_input_items
   WHERE tenant_id=NEW.tenant_id
     AND location_id=NEW.location_id
     AND input_item_id=NEW.agro_input_item_id
     AND status='active';
  IF NOT FOUND OR item.base_unit<>NEW.agro_input_base_unit_snapshot THEN
    RAISE EXCEPTION 'Agro purchase line requires an active input item with matching base unit' USING ERRCODE='23514';
  END IF;

  SELECT * INTO supplier_item
    FROM public.nodaltra_supplier_items
   WHERE tenant_id=NEW.tenant_id
     AND location_id=NEW.location_id
     AND supplier_item_id=NEW.supplier_item_id
     AND status='active';
  IF NOT FOUND
     OR supplier_item.agro_input_item_id IS DISTINCT FROM NEW.agro_input_item_id
     OR supplier_item.base_unit<>NEW.agro_input_base_unit_snapshot
     OR supplier_item.inventory_quantity_per_purchase_unit<>NEW.agro_input_quantity_per_purchase_unit
     OR NEW.inventory_quantity_per_purchase_unit<>NEW.agro_input_quantity_per_purchase_unit THEN
    RAISE EXCEPTION 'Agro purchase line must freeze the linked supplier SKU, base unit and conversion factor' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE TRIGGER nodaltra_agro_purchase_line_input_guard
BEFORE INSERT OR UPDATE ON public.nodaltra_purchase_order_lines
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_purchase_line_input_guard();

ALTER TABLE public.nodaltra_goods_receipt_lines
  ADD COLUMN IF NOT EXISTS supplier_lot_code text,
  ADD COLUMN IF NOT EXISTS manufactured_on date,
  ADD COLUMN IF NOT EXISTS expires_on date,
  ADD COLUMN IF NOT EXISTS storage_area text,
  ADD COLUMN IF NOT EXISTS inspection_status text NOT NULL DEFAULT 'quarantined',
  ADD COLUMN IF NOT EXISTS certificate_reference text;

ALTER TABLE public.nodaltra_goods_receipt_lines
  ADD CONSTRAINT nodaltra_goods_receipt_lines_agro_inspection_check
  CHECK (inspection_status IN ('accepted','quarantined','rejected'));

ALTER TABLE public.nodaltra_goods_receipt_lines
  ADD CONSTRAINT nodaltra_goods_receipt_lines_agro_dates_check
    CHECK (expires_on IS NULL OR manufactured_on IS NULL OR expires_on>=manufactured_on),
  ADD CONSTRAINT nodaltra_goods_receipt_lines_agro_rejected_quantity_check
    CHECK (inspection_status<>'rejected' OR accepted_quantity=0),
  ADD CONSTRAINT nodaltra_goods_receipt_lines_agro_accepted_quantity_check
    CHECK (inspection_status='rejected' OR accepted_quantity>0);

ALTER TABLE public.nodaltra_goods_receipt_lines
  ADD CONSTRAINT nodaltra_goods_receipt_lines_agro_lot_ref_check
  CHECK (
    supplier_lot_code IS NULL OR length(trim(supplier_lot_code)) BETWEEN 1 AND 120
  );

ALTER TABLE public.nodaltra_goods_receipt_lines
  ADD CONSTRAINT nodaltra_goods_receipt_lines_agro_storage_check
  CHECK (storage_area IS NULL OR length(trim(storage_area)) BETWEEN 1 AND 120);

ALTER TABLE public.nodaltra_goods_receipt_lines
  ADD CONSTRAINT nodaltra_goods_receipt_lines_agro_certificate_check
  CHECK (certificate_reference IS NULL OR length(trim(certificate_reference)) BETWEEN 1 AND 180);

CREATE OR REPLACE FUNCTION public.nodaltra_agro_receipt_line_inspection_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  agro_input_item uuid;
BEGIN
  IF NEW.accepted_quantity>0 AND NEW.rejected_quantity>0 THEN
    SELECT agro_input_item_id INTO agro_input_item
      FROM public.nodaltra_purchase_order_lines
     WHERE tenant_id=NEW.tenant_id
       AND location_id=NEW.location_id
       AND purchase_order_id=NEW.purchase_order_id
       AND line_id=NEW.purchase_order_line_id;
    IF agro_input_item IS NOT NULL AND NEW.inspection_status<>'quarantined' THEN
      RAISE EXCEPTION 'Partially rejected Agro input receipts must be quarantined'
        USING ERRCODE='23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

CREATE TRIGGER nodaltra_agro_receipt_line_inspection_guard
BEFORE INSERT OR UPDATE ON public.nodaltra_goods_receipt_lines
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_receipt_line_inspection_guard();

CREATE TABLE public.nodaltra_agro_input_lots (
  tenant_id text NOT NULL,
  location_id text NOT NULL,
  input_lot_id uuid NOT NULL,
  lot_code text NOT NULL CHECK (length(trim(lot_code)) BETWEEN 1 AND 100),
  input_item_id uuid NOT NULL,
  supplier_id uuid NOT NULL,
  receipt_id uuid NOT NULL,
  receipt_line_id uuid NOT NULL,
  purchase_order_id uuid NOT NULL,
  purchase_order_line_id uuid NOT NULL,
  supplier_lot_code text CHECK (supplier_lot_code IS NULL OR length(trim(supplier_lot_code))<=120),
  manufactured_on date,
  expires_on date,
  received_at timestamptz NOT NULL DEFAULT now(),
  storage_area text CHECK (storage_area IS NULL OR length(trim(storage_area))<=120),
  purchase_quantity numeric(18,6) NOT NULL CHECK (purchase_quantity>0),
  purchase_unit text NOT NULL CHECK (length(trim(purchase_unit)) BETWEEN 1 AND 40),
  quantity_per_purchase_unit numeric(18,6) NOT NULL CHECK (quantity_per_purchase_unit>0),
  quantity_received numeric(20,6) NOT NULL CHECK (quantity_received>0),
  base_unit text NOT NULL CHECK (base_unit IN ('g','kg','ml','l','unit')),
  acquisition_value_minor bigint NOT NULL CHECK (acquisition_value_minor>=0),
  currency char(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  initial_status text NOT NULL CHECK (initial_status IN ('available','quarantined')),
  certificate_reference text CHECK (certificate_reference IS NULL OR length(certificate_reference)<=180),
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,location_id,input_lot_id),
  UNIQUE (tenant_id,location_id,lot_code),
  UNIQUE (tenant_id,location_id,receipt_id,receipt_line_id),
  FOREIGN KEY (tenant_id,location_id,input_item_id)
    REFERENCES public.nodaltra_agro_input_items(tenant_id,location_id,input_item_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,location_id,supplier_id)
    REFERENCES public.nodaltra_supplier_accounts(tenant_id,location_id,supplier_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,location_id,receipt_id,receipt_line_id)
    REFERENCES public.nodaltra_goods_receipt_lines(tenant_id,location_id,receipt_id,receipt_line_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,location_id,purchase_order_id,purchase_order_line_id)
    REFERENCES public.nodaltra_purchase_order_lines(tenant_id,location_id,purchase_order_id,line_id) ON DELETE RESTRICT,
  CHECK (expires_on IS NULL OR manufactured_on IS NULL OR expires_on>=manufactured_on)
);

CREATE INDEX nodaltra_agro_input_lots_item_received
  ON public.nodaltra_agro_input_lots(tenant_id,location_id,input_item_id,received_at,input_lot_id);

CREATE INDEX nodaltra_agro_input_lots_expiry
  ON public.nodaltra_agro_input_lots(tenant_id,location_id,input_item_id,expires_on,received_at)
  WHERE expires_on IS NOT NULL;

CREATE TABLE public.nodaltra_agro_input_movements (
  tenant_id text NOT NULL,
  location_id text NOT NULL,
  movement_id uuid NOT NULL,
  input_lot_id uuid NOT NULL,
  movement_type text NOT NULL CHECK (movement_type IN (
    'receipt','consumption','waste','adjustment_in','adjustment_out','reversal'
  )),
  quantity_delta numeric(20,6) NOT NULL CHECK (quantity_delta<>0),
  value_delta_minor bigint NOT NULL,
  currency char(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  cost_entry_id uuid,
  target_type text CHECK (target_type IN ('production_unit','production_cycle','production_lot','herd_batch','animal')),
  production_unit_id uuid,
  production_cycle_id uuid,
  production_lot_id uuid,
  herd_batch_id uuid,
  animal_id uuid,
  reversal_of_movement_id uuid,
  source_type text NOT NULL CHECK (source_type IN (
    'goods_receipt_line','consumption_request','manual_adjustment','movement_reversal'
  )),
  source_id text NOT NULL CHECK (length(trim(source_id)) BETWEEN 1 AND 180),
  source_component text NOT NULL DEFAULT 'primary' CHECK (length(trim(source_component)) BETWEEN 1 AND 80),
  reference_note text CHECK (reference_note IS NULL OR length(reference_note)<=500),
  idempotency_key text NOT NULL CHECK (length(trim(idempotency_key)) BETWEEN 12 AND 180),
  request_sha256 char(64) NOT NULL CHECK (request_sha256 ~ '^[a-f0-9]{64}$'),
  actor_id uuid NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,location_id,movement_id),
  UNIQUE (tenant_id,location_id,idempotency_key),
  UNIQUE (tenant_id,location_id,cost_entry_id),
  FOREIGN KEY (tenant_id,location_id,input_lot_id)
    REFERENCES public.nodaltra_agro_input_lots(tenant_id,location_id,input_lot_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,location_id,cost_entry_id)
    REFERENCES public.nodaltra_agro_cost_entries(tenant_id,location_id,cost_entry_id)
    ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED,
  FOREIGN KEY (tenant_id,location_id,reversal_of_movement_id)
    REFERENCES public.nodaltra_agro_input_movements(tenant_id,location_id,movement_id) ON DELETE RESTRICT,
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
    (movement_type IN ('receipt','adjustment_in','reversal') AND quantity_delta>0 AND value_delta_minor>=0)
    OR
    (movement_type IN ('consumption','waste','adjustment_out') AND quantity_delta<0 AND value_delta_minor<=0)
  ),
  CHECK (
    (movement_type IN ('consumption','reversal') AND target_type IS NOT NULL
      AND num_nonnulls(production_unit_id,production_cycle_id,production_lot_id,herd_batch_id,animal_id)=1)
    OR
    (movement_type NOT IN ('consumption','reversal') AND target_type IS NULL
      AND num_nonnulls(production_unit_id,production_cycle_id,production_lot_id,herd_batch_id,animal_id)=0)
  ),
  CHECK (
    (target_type='production_unit' AND production_unit_id IS NOT NULL AND num_nonnulls(production_cycle_id,production_lot_id,herd_batch_id,animal_id)=0)
    OR (target_type='production_cycle' AND production_cycle_id IS NOT NULL AND num_nonnulls(production_unit_id,production_lot_id,herd_batch_id,animal_id)=0)
    OR (target_type='production_lot' AND production_lot_id IS NOT NULL AND num_nonnulls(production_unit_id,production_cycle_id,herd_batch_id,animal_id)=0)
    OR (target_type='herd_batch' AND herd_batch_id IS NOT NULL AND num_nonnulls(production_unit_id,production_cycle_id,production_lot_id,animal_id)=0)
    OR (target_type='animal' AND animal_id IS NOT NULL AND num_nonnulls(production_unit_id,production_cycle_id,production_lot_id,herd_batch_id)=0)
    OR (target_type IS NULL AND num_nonnulls(production_unit_id,production_cycle_id,production_lot_id,herd_batch_id,animal_id)=0)
  ),
  CHECK ((movement_type IN ('consumption','reversal') AND reversal_of_movement_id IS NULL)
    OR (movement_type<>'reversal' AND reversal_of_movement_id IS NULL)
    OR (movement_type='reversal' AND reversal_of_movement_id IS NOT NULL)),
  CHECK ((movement_type='consumption' AND (cost_entry_id IS NOT NULL OR value_delta_minor=0))
    OR (movement_type='reversal' AND (cost_entry_id IS NOT NULL OR value_delta_minor=0))
    OR (movement_type NOT IN ('consumption','reversal') AND cost_entry_id IS NULL))
);

CREATE UNIQUE INDEX nodaltra_agro_input_movement_source_once
  ON public.nodaltra_agro_input_movements(tenant_id,location_id,source_type,source_id,source_component)
  WHERE movement_type='receipt';

CREATE UNIQUE INDEX nodaltra_agro_input_movement_reversal_once
  ON public.nodaltra_agro_input_movements(tenant_id,location_id,reversal_of_movement_id)
  WHERE reversal_of_movement_id IS NOT NULL;

CREATE UNIQUE INDEX nodaltra_agro_input_consumption_source_once
  ON public.nodaltra_agro_input_movements(tenant_id,location_id,source_type,source_id,source_component)
  WHERE movement_type='consumption' AND source_type='consumption_request';

CREATE INDEX nodaltra_agro_input_movements_lot_time
  ON public.nodaltra_agro_input_movements(tenant_id,location_id,input_lot_id,occurred_at,movement_id);

CREATE TABLE public.nodaltra_agro_input_lot_status_events (
  tenant_id text NOT NULL,
  location_id text NOT NULL,
  status_event_id uuid NOT NULL,
  input_lot_id uuid NOT NULL,
  status text NOT NULL CHECK (status IN ('available','quarantined','blocked','recalled','disposed')),
  reason text NOT NULL CHECK (length(trim(reason)) BETWEEN 1 AND 500),
  evidence_type text CHECK (evidence_type IS NULL OR evidence_type IN (
    'invoice','receipt','work_log','measurement','photo_reference','laboratory_report','certificate','other'
  )),
  evidence_reference text CHECK (evidence_reference IS NULL OR length(trim(evidence_reference))<=240),
  idempotency_key text NOT NULL CHECK (length(trim(idempotency_key)) BETWEEN 12 AND 180),
  request_sha256 char(64) NOT NULL CHECK (request_sha256 ~ '^[a-f0-9]{64}$'),
  actor_id uuid NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,location_id,status_event_id),
  UNIQUE (tenant_id,location_id,idempotency_key),
  FOREIGN KEY (tenant_id,location_id,input_lot_id)
    REFERENCES public.nodaltra_agro_input_lots(tenant_id,location_id,input_lot_id) ON DELETE RESTRICT
);

CREATE INDEX nodaltra_agro_input_lot_status_latest
  ON public.nodaltra_agro_input_lot_status_events(tenant_id,location_id,input_lot_id,occurred_at DESC,status_event_id DESC);

CREATE OR REPLACE FUNCTION public.nodaltra_agro_input_lot_guard_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  line_row public.nodaltra_purchase_order_lines%ROWTYPE;
  receipt_row public.nodaltra_goods_receipt_lines%ROWTYPE;
  receipt_doc public.nodaltra_goods_receipts%ROWTYPE;
  po_supplier uuid;
  po_currency char(3);
  item_row public.nodaltra_agro_input_items%ROWTYPE;
BEGIN
  IF NEW.tenant_id IS DISTINCT FROM current_setting('app.tenant_id',true)
     OR NEW.location_id IS DISTINCT FROM current_setting('app.location_id',true)
     OR NEW.created_by::text IS DISTINCT FROM current_setting('app.user_id',true) THEN
    RAISE EXCEPTION 'Agro input lot scope/actor mismatch' USING ERRCODE='42501';
  END IF;

  SELECT * INTO line_row
    FROM public.nodaltra_purchase_order_lines
   WHERE tenant_id=NEW.tenant_id
     AND location_id=NEW.location_id
     AND purchase_order_id=NEW.purchase_order_id
     AND line_id=NEW.purchase_order_line_id;
  IF NOT FOUND OR line_row.agro_input_item_id<>NEW.input_item_id
     OR line_row.agro_input_base_unit_snapshot<>NEW.base_unit
     OR line_row.agro_input_quantity_per_purchase_unit<>NEW.quantity_per_purchase_unit THEN
    RAISE EXCEPTION 'Agro input lot must match its purchase order line and frozen unit conversion' USING ERRCODE='23514';
  END IF;

  SELECT p.supplier_id,p.currency INTO po_supplier,po_currency
    FROM public.nodaltra_purchase_orders p
   WHERE p.tenant_id=NEW.tenant_id
     AND p.location_id=NEW.location_id
     AND p.purchase_order_id=NEW.purchase_order_id;
  IF po_supplier IS DISTINCT FROM NEW.supplier_id THEN
    RAISE EXCEPTION 'Agro input lot supplier must match the purchase order supplier' USING ERRCODE='23514';
  END IF;

  SELECT * INTO receipt_row
    FROM public.nodaltra_goods_receipt_lines
   WHERE tenant_id=NEW.tenant_id
     AND location_id=NEW.location_id
     AND receipt_id=NEW.receipt_id
     AND receipt_line_id=NEW.receipt_line_id;
  IF NOT FOUND OR receipt_row.purchase_order_id<>NEW.purchase_order_id
     OR receipt_row.purchase_order_line_id<>NEW.purchase_order_line_id
     OR receipt_row.accepted_quantity<=0
     OR NEW.purchase_quantity<>receipt_row.accepted_quantity
     OR NEW.quantity_received<>round(receipt_row.accepted_quantity*NEW.quantity_per_purchase_unit,6)
     OR NEW.acquisition_value_minor<>round(receipt_row.accepted_quantity*receipt_row.unit_cost_minor)::bigint
     OR NEW.supplier_lot_code IS DISTINCT FROM receipt_row.supplier_lot_code
     OR NEW.expires_on IS DISTINCT FROM receipt_row.expires_on
     OR NEW.manufactured_on IS DISTINCT FROM receipt_row.manufactured_on
     OR NEW.storage_area IS DISTINCT FROM receipt_row.storage_area
     OR NEW.certificate_reference IS DISTINCT FROM receipt_row.certificate_reference
     OR receipt_row.inspection_status='rejected'
     OR po_currency IS DISTINCT FROM NEW.currency
     OR (receipt_row.inspection_status='quarantined' AND NEW.initial_status<>'quarantined')
     OR (receipt_row.inspection_status='accepted' AND NEW.initial_status<>'available') THEN
    RAISE EXCEPTION 'Agro input lot quantity, value and supplier lot must match accepted receipt line' USING ERRCODE='23514';
  END IF;

  SELECT * INTO receipt_doc
    FROM public.nodaltra_goods_receipts
   WHERE tenant_id=NEW.tenant_id
     AND location_id=NEW.location_id
     AND receipt_id=NEW.receipt_id;
  IF NOT FOUND OR receipt_doc.purchase_order_id<>NEW.purchase_order_id
     OR receipt_doc.received_by<>NEW.created_by THEN
    RAISE EXCEPTION 'Agro input lot receipt document and receiving actor must match' USING ERRCODE='23503';
  END IF;

  SELECT * INTO item_row
    FROM public.nodaltra_agro_input_items
   WHERE tenant_id=NEW.tenant_id
     AND location_id=NEW.location_id
     AND input_item_id=NEW.input_item_id;
  IF NOT FOUND OR item_row.status<>'active' OR item_row.base_unit<>NEW.base_unit THEN
    RAISE EXCEPTION 'Agro input lot item is inactive or base unit mismatched' USING ERRCODE='23514';
  END IF;
  IF receipt_row.inspection_status NOT IN ('accepted','quarantined') THEN
    RAISE EXCEPTION 'Only accepted or quarantined receipts can create an Agro input lot' USING ERRCODE='23514';
  END IF;
  IF item_row.requires_supplier_batch AND NEW.supplier_lot_code IS NULL THEN
    RAISE EXCEPTION 'Supplier batch code is required for this input item' USING ERRCODE='23514';
  END IF;
  IF item_row.expiry_required AND NEW.expires_on IS NULL THEN
    RAISE EXCEPTION 'Expiry date is required for this input item' USING ERRCODE='23514';
  END IF;
  IF NEW.expires_on IS NOT NULL AND NEW.expires_on<current_date THEN
    RAISE EXCEPTION 'Expired input lot cannot be received into usable stock' USING ERRCODE='23514';
  END IF;

  RETURN NEW;
END;
$function$;

CREATE TRIGGER nodaltra_agro_input_lot_guard
BEFORE INSERT ON public.nodaltra_agro_input_lots
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_input_lot_guard_insert();

CREATE OR REPLACE FUNCTION public.nodaltra_agro_input_reject_receipt_source_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  source_receipt uuid;
  source_line uuid;
  source_tenant text;
  source_location text;
BEGIN
  IF TG_OP='DELETE' THEN
    source_receipt:=OLD.receipt_id;
    source_tenant:=OLD.tenant_id;
    source_location:=OLD.location_id;
    IF TG_TABLE_NAME='nodaltra_goods_receipt_lines' THEN
      source_line:=OLD.receipt_line_id;
    END IF;
  ELSE
    source_receipt:=NEW.receipt_id;
    source_tenant:=NEW.tenant_id;
    source_location:=NEW.location_id;
    IF TG_TABLE_NAME='nodaltra_goods_receipt_lines' THEN
      source_line:=NEW.receipt_line_id;
    END IF;
  END IF;

  IF TG_TABLE_NAME='nodaltra_goods_receipt_lines' THEN
    IF EXISTS (
      SELECT 1 FROM public.nodaltra_agro_input_lots
       WHERE tenant_id=source_tenant
         AND location_id=source_location
         AND receipt_id=source_receipt
         AND receipt_line_id=source_line
    ) THEN
      RAISE EXCEPTION 'Agro input receipt line is immutable after lot creation'
        USING ERRCODE='55000';
    END IF;
  ELSIF TG_TABLE_NAME='nodaltra_goods_receipts' THEN
    IF EXISTS (
      SELECT 1 FROM public.nodaltra_agro_input_lots
       WHERE tenant_id=source_tenant
         AND location_id=source_location
         AND receipt_id=source_receipt
    ) THEN
      RAISE EXCEPTION 'Agro input receipt document is immutable after lot creation'
        USING ERRCODE='55000';
    END IF;
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$function$;

CREATE TRIGGER nodaltra_agro_input_receipt_line_source_immutable
BEFORE UPDATE OR DELETE ON public.nodaltra_goods_receipt_lines
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_input_reject_receipt_source_mutation();

CREATE TRIGGER nodaltra_agro_input_receipt_source_immutable
BEFORE UPDATE OR DELETE ON public.nodaltra_goods_receipts
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_input_reject_receipt_source_mutation();

CREATE OR REPLACE FUNCTION public.nodaltra_agro_input_purchase_line_snapshot_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$
BEGIN
  IF TG_OP='DELETE' THEN
    IF EXISTS (
      SELECT 1 FROM public.nodaltra_agro_input_lots
       WHERE tenant_id=OLD.tenant_id
         AND location_id=OLD.location_id
         AND purchase_order_id=OLD.purchase_order_id
         AND purchase_order_line_id=OLD.line_id
    ) THEN
      RAISE EXCEPTION 'Agro purchase line is immutable after receipt lot creation'
        USING ERRCODE='55000';
    END IF;
    RETURN OLD;
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.nodaltra_agro_input_lots
     WHERE tenant_id=OLD.tenant_id
       AND location_id=OLD.location_id
       AND purchase_order_id=OLD.purchase_order_id
       AND purchase_order_line_id=OLD.line_id
  ) AND (
       NEW.purchase_order_id IS DISTINCT FROM OLD.purchase_order_id
       OR NEW.line_id IS DISTINCT FROM OLD.line_id
       OR NEW.supplier_item_id IS DISTINCT FROM OLD.supplier_item_id
       OR NEW.sku_snapshot IS DISTINCT FROM OLD.sku_snapshot
       OR NEW.name_snapshot IS DISTINCT FROM OLD.name_snapshot
       OR NEW.quantity_ordered IS DISTINCT FROM OLD.quantity_ordered
       OR NEW.purchase_unit IS DISTINCT FROM OLD.purchase_unit
       OR NEW.inventory_ingredient_id IS DISTINCT FROM OLD.inventory_ingredient_id
       OR NEW.inventory_quantity_per_purchase_unit IS DISTINCT FROM OLD.inventory_quantity_per_purchase_unit
       OR NEW.unit_price_minor IS DISTINCT FROM OLD.unit_price_minor
       OR NEW.line_total_minor IS DISTINCT FROM OLD.line_total_minor
       OR NEW.agro_input_item_id IS DISTINCT FROM OLD.agro_input_item_id
       OR NEW.agro_input_quantity_per_purchase_unit IS DISTINCT FROM OLD.agro_input_quantity_per_purchase_unit
       OR NEW.agro_input_base_unit_snapshot IS DISTINCT FROM OLD.agro_input_base_unit_snapshot
  ) THEN
    RAISE EXCEPTION 'Agro purchase line valuation and unit snapshot are immutable after receipt lot creation'
      USING ERRCODE='55000';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE TRIGGER nodaltra_agro_input_purchase_line_snapshot_immutable
BEFORE UPDATE OR DELETE ON public.nodaltra_purchase_order_lines
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_input_purchase_line_snapshot_guard();

CREATE OR REPLACE FUNCTION public.nodaltra_agro_input_purchase_header_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$
BEGIN
  IF TG_OP='DELETE' THEN
    IF EXISTS (
      SELECT 1 FROM public.nodaltra_agro_input_lots
       WHERE tenant_id=OLD.tenant_id
         AND location_id=OLD.location_id
         AND purchase_order_id=OLD.purchase_order_id
    ) THEN
      RAISE EXCEPTION 'Agro purchase order is immutable after input lot receipt'
        USING ERRCODE='55000';
    END IF;
    RETURN OLD;
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.nodaltra_agro_input_lots
     WHERE tenant_id=OLD.tenant_id
       AND location_id=OLD.location_id
       AND purchase_order_id=OLD.purchase_order_id
  ) AND (
    NEW.purchase_order_id IS DISTINCT FROM OLD.purchase_order_id
    OR NEW.supplier_id IS DISTINCT FROM OLD.supplier_id
    OR NEW.currency IS DISTINCT FROM OLD.currency
    OR NEW.request_sha256 IS DISTINCT FROM OLD.request_sha256
  ) THEN
    RAISE EXCEPTION 'Agro purchase supplier and currency are immutable after input lot receipt'
      USING ERRCODE='55000';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE TRIGGER nodaltra_agro_input_purchase_header_immutable
BEFORE UPDATE OR DELETE ON public.nodaltra_purchase_orders
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_input_purchase_header_guard();

CREATE OR REPLACE FUNCTION public.nodaltra_agro_input_item_semantic_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$
BEGIN
  IF (
    NEW.input_category IS DISTINCT FROM OLD.input_category
    OR NEW.domain IS DISTINCT FROM OLD.domain
    OR NEW.base_unit IS DISTINCT FROM OLD.base_unit
  ) AND EXISTS (
    SELECT 1
      FROM public.nodaltra_agro_input_lots
     WHERE tenant_id=OLD.tenant_id
       AND location_id=OLD.location_id
       AND input_item_id=OLD.input_item_id
  ) THEN
    RAISE EXCEPTION 'Agro input category, domain and base unit are immutable after first receipt'
      USING ERRCODE='55000';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE TRIGGER nodaltra_agro_input_item_semantic_immutable
BEFORE UPDATE OF input_category,domain,base_unit
ON public.nodaltra_agro_input_items
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_input_item_semantic_guard();

CREATE OR REPLACE FUNCTION public.nodaltra_agro_input_reject_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$
BEGIN
  RAISE EXCEPTION 'NODALTRA Agro input inventory events are append-only; record a compensating event'
    USING ERRCODE='55000';
END;
$function$;

CREATE TRIGGER nodaltra_agro_input_lots_no_update
BEFORE UPDATE OR DELETE ON public.nodaltra_agro_input_lots
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_input_reject_mutation();

CREATE OR REPLACE FUNCTION public.nodaltra_agro_input_status_guard_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  lot_row public.nodaltra_agro_input_lots%ROWTYPE;
  previous_status text;
  previous_occurred_at timestamptz;
  allowed boolean:=false;
BEGIN
  IF NEW.tenant_id IS DISTINCT FROM current_setting('app.tenant_id',true)
     OR NEW.location_id IS DISTINCT FROM current_setting('app.location_id',true)
     OR NEW.actor_id::text IS DISTINCT FROM current_setting('app.user_id',true) THEN
    RAISE EXCEPTION 'Agro input lot status scope/actor mismatch' USING ERRCODE='42501';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(
    'nodaltra_agro_input_lot:' || NEW.tenant_id || ':' || NEW.location_id || ':' || NEW.input_lot_id::text,
    0
  ));

  SELECT * INTO lot_row
    FROM public.nodaltra_agro_input_lots
   WHERE tenant_id=NEW.tenant_id
     AND location_id=NEW.location_id
     AND input_lot_id=NEW.input_lot_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Agro input lot does not exist in this location' USING ERRCODE='23503';
  END IF;

  SELECT status,occurred_at INTO previous_status,previous_occurred_at
    FROM public.nodaltra_agro_input_lot_status_events
   WHERE tenant_id=NEW.tenant_id
     AND location_id=NEW.location_id
     AND input_lot_id=NEW.input_lot_id
   ORDER BY occurred_at DESC,status_event_id DESC
   LIMIT 1;
  previous_status:=COALESCE(previous_status,lot_row.initial_status);
  IF NEW.occurred_at>now()+interval '5 minutes' THEN
    RAISE EXCEPTION 'Agro input status event cannot be future dated' USING ERRCODE='23514';
  END IF;
  IF previous_occurred_at IS NOT NULL AND NEW.occurred_at<previous_occurred_at THEN
    RAISE EXCEPTION 'Agro input status events must be chronological' USING ERRCODE='23514';
  END IF;

  allowed:=CASE previous_status
    WHEN 'available' THEN NEW.status IN ('quarantined','blocked','recalled','disposed')
    WHEN 'quarantined' THEN NEW.status IN ('available','blocked','recalled','disposed')
    WHEN 'blocked' THEN NEW.status IN ('available','quarantined','recalled','disposed')
    WHEN 'recalled' THEN NEW.status='disposed'
    WHEN 'disposed' THEN false
    ELSE false
  END;
  IF NOT allowed THEN
    RAISE EXCEPTION 'Agro input lot status transition is not permitted' USING ERRCODE='23514';
  END IF;
  IF NEW.status='disposed' AND EXISTS (
    SELECT 1 FROM public.nodaltra_agro_input_movements
     WHERE tenant_id=NEW.tenant_id AND location_id=NEW.location_id AND input_lot_id=NEW.input_lot_id
     GROUP BY input_lot_id
    HAVING sum(quantity_delta)>0
  ) THEN
    RAISE EXCEPTION 'Input lot must be fully written off before marking it disposed' USING ERRCODE='23514';
  END IF;
  IF NEW.status='available' AND lot_row.expires_on IS NOT NULL AND lot_row.expires_on<current_date THEN
    RAISE EXCEPTION 'Expired input lot cannot be released as available' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE TRIGGER nodaltra_agro_input_status_guard
BEFORE INSERT ON public.nodaltra_agro_input_lot_status_events
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_input_status_guard_insert();

CREATE OR REPLACE FUNCTION public.nodaltra_agro_input_guard_movement_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  lot_row public.nodaltra_agro_input_lots%ROWTYPE;
  item_row public.nodaltra_agro_input_items%ROWTYPE;
  balance_quantity numeric(20,6);
  balance_value numeric(24,0);
  latest_status text;
  original public.nodaltra_agro_input_movements%ROWTYPE;
BEGIN
  IF NEW.tenant_id IS DISTINCT FROM current_setting('app.tenant_id',true)
     OR NEW.location_id IS DISTINCT FROM current_setting('app.location_id',true)
     OR NEW.actor_id::text IS DISTINCT FROM current_setting('app.user_id',true) THEN
    RAISE EXCEPTION 'Agro input movement scope/actor mismatch' USING ERRCODE='42501';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(
    'nodaltra_agro_input_lot:' || NEW.tenant_id || ':' || NEW.location_id || ':' || NEW.input_lot_id::text,
    0
  ));

  SELECT * INTO lot_row
    FROM public.nodaltra_agro_input_lots
   WHERE tenant_id=NEW.tenant_id
     AND location_id=NEW.location_id
     AND input_lot_id=NEW.input_lot_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Agro input lot does not exist in this location' USING ERRCODE='23503';
  END IF;

  SELECT * INTO item_row
    FROM public.nodaltra_agro_input_items
   WHERE tenant_id=NEW.tenant_id
     AND location_id=NEW.location_id
     AND input_item_id=lot_row.input_item_id;
  IF NOT FOUND OR (item_row.status<>'active' AND NEW.movement_type NOT IN ('reversal','waste')) THEN
    RAISE EXCEPTION 'Agro input item is inactive or missing' USING ERRCODE='23514';
  END IF;

  IF NEW.currency<>lot_row.currency THEN
    RAISE EXCEPTION 'Agro input movement currency mismatch' USING ERRCODE='23514';
  END IF;

  IF NEW.movement_type='receipt' THEN
    IF NEW.source_type<>'goods_receipt_line'
       OR NEW.source_id<>lot_row.receipt_line_id::text
       OR NEW.quantity_delta<>lot_row.quantity_received
       OR NEW.value_delta_minor<>lot_row.acquisition_value_minor THEN
      RAISE EXCEPTION 'Agro input receipt movement must match its received lot' USING ERRCODE='23514';
    END IF;
  ELSE
    SELECT COALESCE(sum(quantity_delta),0)::numeric(20,6),
           COALESCE(sum(value_delta_minor),0)::numeric(24,0)
      INTO balance_quantity,balance_value
      FROM public.nodaltra_agro_input_movements
     WHERE tenant_id=NEW.tenant_id
       AND location_id=NEW.location_id
       AND input_lot_id=NEW.input_lot_id;

    IF -NEW.quantity_delta>balance_quantity OR -NEW.value_delta_minor>balance_value THEN
      RAISE EXCEPTION 'Agro input lot stock/value would become negative' USING ERRCODE='23514';
    END IF;

    SELECT status INTO latest_status
      FROM public.nodaltra_agro_input_lot_status_events
     WHERE tenant_id=NEW.tenant_id
       AND location_id=NEW.location_id
       AND input_lot_id=NEW.input_lot_id
     ORDER BY occurred_at DESC,status_event_id DESC
     LIMIT 1;
    latest_status:=COALESCE(latest_status,lot_row.initial_status);

    IF NEW.movement_type IN ('consumption','adjustment_out')
       AND (latest_status<>'available' OR (lot_row.expires_on IS NOT NULL AND lot_row.expires_on<current_date)) THEN
      RAISE EXCEPTION 'Agro input lot is quarantined, blocked, recalled, disposed or expired' USING ERRCODE='23514';
    END IF;
    IF NEW.movement_type='waste' AND latest_status='disposed' THEN
      RAISE EXCEPTION 'Disposed input lot cannot receive another waste movement' USING ERRCODE='23514';
    END IF;
    IF NEW.movement_type='adjustment_in' AND latest_status IN ('recalled','disposed') THEN
      RAISE EXCEPTION 'Recalled or disposed Agro input lot cannot be increased' USING ERRCODE='23514';
    END IF;
  END IF;

  IF NEW.movement_type='reversal' THEN
    SELECT * INTO original
      FROM public.nodaltra_agro_input_movements
     WHERE tenant_id=NEW.tenant_id
       AND location_id=NEW.location_id
       AND movement_id=NEW.reversal_of_movement_id;
    IF NOT FOUND OR original.movement_type<>'consumption'
       OR original.input_lot_id<>NEW.input_lot_id
       OR NEW.quantity_delta<>-original.quantity_delta
       OR NEW.value_delta_minor<>-original.value_delta_minor
       OR NEW.target_type<>original.target_type
       OR NEW.production_unit_id IS DISTINCT FROM original.production_unit_id
       OR NEW.production_cycle_id IS DISTINCT FROM original.production_cycle_id
       OR NEW.production_lot_id IS DISTINCT FROM original.production_lot_id
       OR NEW.herd_batch_id IS DISTINCT FROM original.herd_batch_id
       OR NEW.animal_id IS DISTINCT FROM original.animal_id THEN
      RAISE EXCEPTION 'Input movement reversal must exactly compensate its original consumption' USING ERRCODE='23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

CREATE TRIGGER nodaltra_agro_input_movement_guard
BEFORE INSERT ON public.nodaltra_agro_input_movements
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_input_guard_movement_insert();

CREATE TRIGGER nodaltra_agro_input_movements_no_update
BEFORE UPDATE OR DELETE ON public.nodaltra_agro_input_movements
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_input_reject_mutation();

CREATE TRIGGER nodaltra_agro_input_status_no_update
BEFORE UPDATE OR DELETE ON public.nodaltra_agro_input_lot_status_events
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_input_reject_mutation();

CREATE OR REPLACE FUNCTION public.nodaltra_agro_guard_linked_receipt_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$
BEGIN
  IF TG_TABLE_NAME='nodaltra_goods_receipt_lines' THEN
    IF EXISTS (
      SELECT 1 FROM public.nodaltra_agro_input_lots
       WHERE tenant_id=OLD.tenant_id AND location_id=OLD.location_id
         AND receipt_id=OLD.receipt_id AND receipt_line_id=OLD.receipt_line_id
    ) THEN
      RAISE EXCEPTION 'Agro-linked goods receipt line is immutable after input lot creation'
        USING ERRCODE='55000';
    END IF;
  ELSIF TG_TABLE_NAME='nodaltra_goods_receipts' THEN
    IF EXISTS (
      SELECT 1 FROM public.nodaltra_agro_input_lots
       WHERE tenant_id=OLD.tenant_id AND location_id=OLD.location_id
         AND receipt_id=OLD.receipt_id
    ) THEN
      RAISE EXCEPTION 'Agro-linked goods receipt is immutable after input lot creation'
        USING ERRCODE='55000';
    END IF;
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$function$;

CREATE TRIGGER nodaltra_agro_goods_receipt_lines_immutable_after_lot
BEFORE UPDATE OR DELETE ON public.nodaltra_goods_receipt_lines
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_guard_linked_receipt_mutation();

CREATE TRIGGER nodaltra_agro_goods_receipts_immutable_after_lot
BEFORE UPDATE OR DELETE ON public.nodaltra_goods_receipts
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_guard_linked_receipt_mutation();

CREATE OR REPLACE FUNCTION public.nodaltra_agro_purchase_line_guard_after_receipt()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.nodaltra_agro_input_lots
     WHERE tenant_id=OLD.tenant_id AND location_id=OLD.location_id
       AND purchase_order_id=OLD.purchase_order_id
       AND purchase_order_line_id=OLD.line_id
  ) AND (
    NEW.agro_input_item_id IS DISTINCT FROM OLD.agro_input_item_id
    OR NEW.agro_input_quantity_per_purchase_unit IS DISTINCT FROM OLD.agro_input_quantity_per_purchase_unit
    OR NEW.agro_input_base_unit_snapshot IS DISTINCT FROM OLD.agro_input_base_unit_snapshot
    OR NEW.supplier_item_id IS DISTINCT FROM OLD.supplier_item_id
    OR NEW.quantity_ordered IS DISTINCT FROM OLD.quantity_ordered
    OR NEW.purchase_unit IS DISTINCT FROM OLD.purchase_unit
    OR NEW.unit_price_minor IS DISTINCT FROM OLD.unit_price_minor
    OR NEW.line_total_minor IS DISTINCT FROM OLD.line_total_minor
    OR NEW.inventory_ingredient_id IS DISTINCT FROM OLD.inventory_ingredient_id
    OR NEW.inventory_quantity_per_purchase_unit IS DISTINCT FROM OLD.inventory_quantity_per_purchase_unit
  ) THEN
    RAISE EXCEPTION 'Agro purchase order line snapshot is immutable after input lot creation'
      USING ERRCODE='55000';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE TRIGGER nodaltra_agro_purchase_line_guard_after_receipt
BEFORE UPDATE ON public.nodaltra_purchase_order_lines
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_purchase_line_guard_after_receipt();

CREATE OR REPLACE FUNCTION public.nodaltra_agro_supplier_item_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$
DECLARE item_base_unit text;
BEGIN
  IF NEW.agro_input_item_id IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT base_unit INTO item_base_unit
    FROM public.nodaltra_agro_input_items
   WHERE tenant_id=NEW.tenant_id
     AND location_id=NEW.location_id
     AND input_item_id=NEW.agro_input_item_id
     AND status='active';
  IF NOT FOUND OR NEW.base_unit<>item_base_unit THEN
    RAISE EXCEPTION 'Supplier item Agro link requires an active input item with the exact same base unit' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE TRIGGER nodaltra_agro_supplier_item_guard
BEFORE INSERT OR UPDATE OF agro_input_item_id,base_unit
ON public.nodaltra_supplier_items
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_supplier_item_guard();

CREATE OR REPLACE FUNCTION public.nodaltra_agro_cost_guard_input_source()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  source_move public.nodaltra_agro_input_movements%ROWTYPE;
  original public.nodaltra_agro_cost_entries%ROWTYPE;
BEGIN
  IF NEW.entry_type='cost' AND NEW.source_type='agro_input_movement' THEN
    BEGIN
      SELECT * INTO source_move
        FROM public.nodaltra_agro_input_movements
       WHERE tenant_id=NEW.tenant_id
         AND location_id=NEW.location_id
         AND movement_id=NEW.source_id::uuid
         AND cost_entry_id=NEW.cost_entry_id;
    EXCEPTION WHEN invalid_text_representation THEN
      RAISE EXCEPTION 'Agro input cost source id must be a movement UUID' USING ERRCODE='23514';
    END;
    IF NOT FOUND OR source_move.movement_type<>'consumption'
       OR source_move.actor_id<>NEW.actor_id
       OR NEW.amount_minor<>abs(source_move.value_delta_minor)
       OR NEW.currency<>source_move.currency
       OR NEW.quantity<>abs(source_move.quantity_delta)
       OR NEW.recognition_basis<>'consumed_input'
       OR NEW.record_basis<>'actual'
       OR NEW.source_component<>'consumption'
       OR NOT EXISTS (
         SELECT 1
           FROM public.nodaltra_agro_input_lots lot
           JOIN public.nodaltra_agro_input_items item
             ON item.tenant_id=lot.tenant_id
            AND item.location_id=lot.location_id
            AND item.input_item_id=lot.input_item_id
          WHERE lot.tenant_id=source_move.tenant_id
            AND lot.location_id=source_move.location_id
            AND lot.input_lot_id=source_move.input_lot_id
            AND item.base_unit=NEW.quantity_unit
            AND item.domain=NEW.domain
            AND CASE item.input_category
              WHEN 'seed' THEN 'seed'
              WHEN 'fertilizer' THEN 'fertilizer'
              WHEN 'crop_protection' THEN 'crop_protection'
              WHEN 'feed' THEN 'feed'
              WHEN 'veterinary_medicine' THEN 'medicine'
              WHEN 'veterinary_supply' THEN 'veterinary'
              WHEN 'packaging' THEN 'packaging'
              WHEN 'substrate' THEN 'other'
              WHEN 'fuel' THEN 'fuel'
              ELSE 'other'
            END=NEW.cost_code
       ) THEN
      RAISE EXCEPTION 'Agro input cost must match its consumption movement, item category, domain and unit' USING ERRCODE='23514';
    END IF;
  ELSIF NEW.entry_type='reversal' AND NEW.reversal_of_entry_id IS NOT NULL THEN
    SELECT * INTO original
      FROM public.nodaltra_agro_cost_entries
     WHERE tenant_id=NEW.tenant_id
       AND location_id=NEW.location_id
       AND cost_entry_id=NEW.reversal_of_entry_id;
    IF FOUND AND original.source_type='agro_input_movement' THEN
      IF NOT EXISTS (
        SELECT 1
          FROM public.nodaltra_agro_input_movements m
         WHERE m.tenant_id=NEW.tenant_id
           AND m.location_id=NEW.location_id
           AND m.movement_type='reversal'
           AND m.reversal_of_movement_id=original.source_id::uuid
           AND m.cost_entry_id=NEW.cost_entry_id
           AND m.actor_id=NEW.actor_id
           AND NEW.amount_minor=original.amount_minor
           AND NEW.currency=original.currency
      ) THEN
        RAISE EXCEPTION 'Agro input cost reversal requires a matching stock reversal movement' USING ERRCODE='23514';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

CREATE TRIGGER nodaltra_agro_cost_input_source_guard
BEFORE INSERT ON public.nodaltra_agro_cost_entries
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_cost_guard_input_source();

CREATE OR REPLACE FUNCTION public.nodaltra_agro_cost_verify_input_allocation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  source_move public.nodaltra_agro_input_movements%ROWTYPE;
  reversal_move public.nodaltra_agro_input_movements%ROWTYPE;
  original_cost public.nodaltra_agro_cost_entries%ROWTYPE;
  allocated bigint;
  matching_allocated bigint;
BEGIN
  IF NEW.entry_type='cost' AND NEW.source_type='agro_input_movement' THEN
    SELECT * INTO source_move
      FROM public.nodaltra_agro_input_movements
     WHERE tenant_id=NEW.tenant_id
       AND location_id=NEW.location_id
       AND cost_entry_id=NEW.cost_entry_id
       AND movement_type='consumption';
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Agro input cost has no consumption movement' USING ERRCODE='23514';
    END IF;
    SELECT
      COALESCE(sum(allocated_amount_minor),0)::bigint,
      COALESCE(sum(allocated_amount_minor) FILTER (
        WHERE target_type=source_move.target_type
          AND production_unit_id IS NOT DISTINCT FROM source_move.production_unit_id
          AND production_cycle_id IS NOT DISTINCT FROM source_move.production_cycle_id
          AND production_lot_id IS NOT DISTINCT FROM source_move.production_lot_id
          AND herd_batch_id IS NOT DISTINCT FROM source_move.herd_batch_id
          AND animal_id IS NOT DISTINCT FROM source_move.animal_id
      ),0)::bigint
      INTO allocated,matching_allocated
      FROM public.nodaltra_agro_cost_allocations
     WHERE tenant_id=NEW.tenant_id
       AND location_id=NEW.location_id
       AND cost_entry_id=NEW.cost_entry_id
       AND allocation_type='allocation';
    IF allocated<>NEW.amount_minor OR matching_allocated<>NEW.amount_minor THEN
      RAISE EXCEPTION 'Agro input cost must be fully allocated to the production target recorded on its movement' USING ERRCODE='23514';
    END IF;
  ELSIF NEW.entry_type='reversal' AND NEW.reversal_of_entry_id IS NOT NULL THEN
    SELECT * INTO original_cost
      FROM public.nodaltra_agro_cost_entries
     WHERE tenant_id=NEW.tenant_id
       AND location_id=NEW.location_id
       AND cost_entry_id=NEW.reversal_of_entry_id;
    IF FOUND AND original_cost.source_type='agro_input_movement' THEN
      SELECT * INTO reversal_move
        FROM public.nodaltra_agro_input_movements
       WHERE tenant_id=NEW.tenant_id
         AND location_id=NEW.location_id
         AND cost_entry_id=NEW.cost_entry_id
         AND movement_type='reversal';
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Agro input cost reversal has no stock reversal movement' USING ERRCODE='23514';
      END IF;
      SELECT
        COALESCE(sum(allocated_amount_minor),0)::bigint,
        COALESCE(sum(allocated_amount_minor) FILTER (
          WHERE reversal_of_allocation_id IS NOT NULL
            AND target_type=reversal_move.target_type
            AND production_unit_id IS NOT DISTINCT FROM reversal_move.production_unit_id
            AND production_cycle_id IS NOT DISTINCT FROM reversal_move.production_cycle_id
            AND production_lot_id IS NOT DISTINCT FROM reversal_move.production_lot_id
            AND herd_batch_id IS NOT DISTINCT FROM reversal_move.herd_batch_id
            AND animal_id IS NOT DISTINCT FROM reversal_move.animal_id
        ),0)::bigint
        INTO allocated,matching_allocated
        FROM public.nodaltra_agro_cost_allocations
       WHERE tenant_id=NEW.tenant_id
         AND location_id=NEW.location_id
         AND cost_entry_id=NEW.cost_entry_id
         AND allocation_type='reversal';
      IF allocated<>NEW.amount_minor OR matching_allocated<>NEW.amount_minor THEN
        RAISE EXCEPTION 'Agro input cost reversal must fully reverse its production allocation' USING ERRCODE='23514';
      END IF;
    END IF;
  END IF;
  RETURN NULL;
END;
$function$;

CREATE CONSTRAINT TRIGGER nodaltra_agro_cost_input_allocation_check
AFTER INSERT ON public.nodaltra_agro_cost_entries
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_cost_verify_input_allocation();

ALTER TABLE public.nodaltra_agro_cost_entries
  DROP CONSTRAINT IF EXISTS nodaltra_agro_cost_entries_source_type_check;
ALTER TABLE public.nodaltra_agro_cost_entries
  ADD CONSTRAINT nodaltra_agro_cost_entries_source_type_check
  CHECK (source_type IN ('manual','external_document','feed_record','reversal','agro_input_movement'));

ALTER TABLE public.nodaltra_agro_cost_entries
  DROP CONSTRAINT IF EXISTS nodaltra_agro_cost_entries_cost_code_check;
ALTER TABLE public.nodaltra_agro_cost_entries
  ADD CONSTRAINT nodaltra_agro_cost_entries_cost_code_check
  CHECK (cost_code IN (
    'seed','fertilizer','crop_protection','feed','veterinary','medicine',
    'breeding','labor','family_labor','water','energy','fuel','machinery_rental',
    'machinery_depreciation','land_rent','land_opportunity','harvesting',
    'packaging','sorting','storage','cold_storage','transport','commission',
    'insurance','maintenance','financing','administration','other'
  ));

ALTER TABLE public.nodaltra_agro_input_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nodaltra_agro_input_items FORCE ROW LEVEL SECURITY;
ALTER TABLE public.nodaltra_agro_input_lots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nodaltra_agro_input_lots FORCE ROW LEVEL SECURITY;
ALTER TABLE public.nodaltra_agro_input_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nodaltra_agro_input_movements FORCE ROW LEVEL SECURITY;
ALTER TABLE public.nodaltra_agro_input_lot_status_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nodaltra_agro_input_lot_status_events FORCE ROW LEVEL SECURITY;

CREATE POLICY nodaltra_agro_input_items_scope
  ON public.nodaltra_agro_input_items
  USING (tenant_id=current_setting('app.tenant_id',true)
    AND location_id=current_setting('app.location_id',true))
  WITH CHECK (tenant_id=current_setting('app.tenant_id',true)
    AND location_id=current_setting('app.location_id',true));

CREATE POLICY nodaltra_agro_input_lots_scope
  ON public.nodaltra_agro_input_lots
  USING (tenant_id=current_setting('app.tenant_id',true)
    AND location_id=current_setting('app.location_id',true))
  WITH CHECK (tenant_id=current_setting('app.tenant_id',true)
    AND location_id=current_setting('app.location_id',true));

CREATE POLICY nodaltra_agro_input_movements_scope
  ON public.nodaltra_agro_input_movements
  USING (tenant_id=current_setting('app.tenant_id',true)
    AND location_id=current_setting('app.location_id',true))
  WITH CHECK (tenant_id=current_setting('app.tenant_id',true)
    AND location_id=current_setting('app.location_id',true));

CREATE POLICY nodaltra_agro_input_status_scope
  ON public.nodaltra_agro_input_lot_status_events
  USING (tenant_id=current_setting('app.tenant_id',true)
    AND location_id=current_setting('app.location_id',true))
  WITH CHECK (tenant_id=current_setting('app.tenant_id',true)
    AND location_id=current_setting('app.location_id',true));

REVOKE ALL PRIVILEGES ON TABLE
  public.nodaltra_agro_input_items,
  public.nodaltra_agro_input_lots,
  public.nodaltra_agro_input_movements,
  public.nodaltra_agro_input_lot_status_events
FROM PUBLIC,anon,authenticated,nodaltra_app;

GRANT SELECT,INSERT,UPDATE ON TABLE public.nodaltra_agro_input_items TO nodaltra_app;
GRANT SELECT,INSERT ON TABLE
  public.nodaltra_agro_input_lots,
  public.nodaltra_agro_input_movements,
  public.nodaltra_agro_input_lot_status_events
TO nodaltra_app;

DO $roles$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='nodaltra_app') THEN
    GRANT USAGE ON SCHEMA public TO nodaltra_app;
  END IF;
END
$roles$;

REVOKE ALL ON FUNCTION public.nodaltra_agro_input_lot_guard_insert() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.nodaltra_agro_input_status_guard_insert() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.nodaltra_agro_input_reject_mutation() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.nodaltra_agro_input_guard_movement_insert() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.nodaltra_agro_supplier_item_guard() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.nodaltra_agro_purchase_line_input_guard() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.nodaltra_agro_receipt_line_inspection_guard() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.nodaltra_agro_input_reject_receipt_source_mutation() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.nodaltra_agro_input_purchase_line_snapshot_guard() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.nodaltra_agro_input_purchase_header_guard() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.nodaltra_agro_input_item_semantic_guard() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.nodaltra_agro_guard_linked_receipt_mutation() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.nodaltra_agro_purchase_line_guard_after_receipt() FROM PUBLIC,anon,authenticated;

REVOKE ALL ON FUNCTION public.nodaltra_agro_cost_guard_input_source() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.nodaltra_agro_cost_verify_input_allocation() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.nodaltra_agro_supplier_item_guard() FROM PUBLIC,anon,authenticated;

UPDATE public.nodaltra_roles
   SET template_version=6
 WHERE is_system=true
   AND template_version<6;

INSERT INTO public.nodaltra_roles(tenant_id,role_id,code,name,is_system,template_version)
SELECT t.tenant_id,gen_random_uuid(),'agro_input_storekeeper','Almacenista de insumos Agro',true,6
  FROM public.nodaltra_tenants t
ON CONFLICT (tenant_id,code) DO NOTHING;

INSERT INTO public.nodaltra_roles(tenant_id,role_id,code,name,is_system,template_version)
SELECT t.tenant_id,gen_random_uuid(),'agro_input_controller','Controlador de almacén Agro',true,6
  FROM public.nodaltra_tenants t
ON CONFLICT (tenant_id,code) DO NOTHING;

INSERT INTO public.nodaltra_role_permissions(tenant_id,role_id,permission_code)
SELECT r.tenant_id,r.role_id,p.permission_code
  FROM public.nodaltra_roles r
  CROSS JOIN (VALUES
    ('agro.inventory.read'),('agro.inventory.item.manage'),
    ('agro.inventory.receive'),('agro.inventory.issue'),
    ('agro.inventory.adjust'),('agro.inventory.quarantine'),
    ('agro.cost.capture')
  ) AS p(permission_code)
 WHERE r.is_system=true
   AND r.code IN ('owner','manager')
ON CONFLICT DO NOTHING;

DELETE FROM public.nodaltra_role_permissions rp
 USING public.nodaltra_roles r
 WHERE rp.tenant_id=r.tenant_id
   AND rp.role_id=r.role_id
   AND r.is_system=true
   AND r.code='agro_input_storekeeper'
   AND rp.permission_code='agro.cost.capture';

INSERT INTO public.nodaltra_role_permissions(tenant_id,role_id,permission_code)
SELECT r.tenant_id,r.role_id,p.permission_code
  FROM public.nodaltra_roles r
  CROSS JOIN (VALUES
    ('agro.inventory.read'),('agro.inventory.receive'),
    ('agro.inventory.issue')
  ) AS p(permission_code)
 WHERE r.is_system=true
   AND r.code='agro_input_storekeeper'
ON CONFLICT DO NOTHING;

INSERT INTO public.nodaltra_role_permissions(tenant_id,role_id,permission_code)
SELECT r.tenant_id,r.role_id,p.permission_code
  FROM public.nodaltra_roles r
  CROSS JOIN (VALUES
    ('agro.inventory.read'),('agro.inventory.item.manage'),
    ('agro.inventory.adjust'),('agro.inventory.quarantine')
  ) AS p(permission_code)
 WHERE r.is_system=true
   AND r.code='agro_input_controller'
ON CONFLICT DO NOTHING;

COMMENT ON TABLE public.nodaltra_agro_input_items IS
  'Tenant/location scoped catalogue of agricultural and livestock inputs; separate from legacy recipe ingredients and harvested product lots.';
COMMENT ON TABLE public.nodaltra_agro_input_lots IS
  'Immutable supplier-received input lots. On-hand quantity and value are derived from append-only movement events.';
COMMENT ON TABLE public.nodaltra_agro_input_movements IS
  'Append-only receipt, consumption, waste, adjustment and reversal events; consumption events are the sole source of Agro production cost entries.';
COMMENT ON TABLE public.nodaltra_agro_input_lot_status_events IS
  'Append-only quarantine, release, block, recall and disposal state history for Agro input lots.';
);

ALTER TABLE public.nodaltra_goods_receipts
  ADD COLUMN IF NOT EXISTS request_sha256 char(64);
ALTER TABLE public.nodaltra_goods_receipts
  ADD CONSTRAINT nodaltra_goods_receipts_request_sha256_check
  CHECK (request_sha256 IS NULL OR request_sha256 ~ '^[a-f0-9]{64}ALTER TABLE public.nodaltra_supplier_items
  ADD CONSTRAINT nodaltra_supplier_items_agro_input_fk
  FOREIGN KEY (tenant_id,location_id,agro_input_item_id)
  REFERENCES public.nodaltra_agro_input_items(tenant_id,location_id,input_item_id)
  ON DELETE RESTRICT;

ALTER TABLE public.nodaltra_purchase_order_lines
  ADD COLUMN IF NOT EXISTS agro_input_item_id uuid,
  ADD COLUMN IF NOT EXISTS agro_input_quantity_per_purchase_unit numeric(18,6),
  ADD COLUMN IF NOT EXISTS agro_input_base_unit_snapshot text;

ALTER TABLE public.nodaltra_purchase_order_lines
  ADD CONSTRAINT nodaltra_po_lines_agro_input_fk
  FOREIGN KEY (tenant_id,location_id,agro_input_item_id)
  REFERENCES public.nodaltra_agro_input_items(tenant_id,location_id,input_item_id)
  ON DELETE RESTRICT;

ALTER TABLE public.nodaltra_purchase_order_lines
  ADD CONSTRAINT nodaltra_po_lines_agro_input_snapshot_check
  CHECK (
    (agro_input_item_id IS NULL AND agro_input_quantity_per_purchase_unit IS NULL AND agro_input_base_unit_snapshot IS NULL)
    OR
    (agro_input_item_id IS NOT NULL
      AND agro_input_quantity_per_purchase_unit IS NOT NULL
      AND agro_input_quantity_per_purchase_unit > 0
      AND agro_input_base_unit_snapshot IN ('g','kg','ml','l','unit')
      AND inventory_ingredient_id IS NULL)
  );

CREATE OR REPLACE FUNCTION public.nodaltra_agro_purchase_line_input_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  item public.nodaltra_agro_input_items%ROWTYPE;
  supplier_item public.nodaltra_supplier_items%ROWTYPE;
BEGIN
  IF NEW.agro_input_item_id IS NULL THEN
    IF NEW.agro_input_quantity_per_purchase_unit IS NOT NULL
       OR NEW.agro_input_base_unit_snapshot IS NOT NULL THEN
      RAISE EXCEPTION 'Agro purchase line snapshot requires an Agro input item' USING ERRCODE='23514';
    END IF;
    IF NEW.supplier_item_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.nodaltra_supplier_items
       WHERE tenant_id=NEW.tenant_id
         AND location_id=NEW.location_id
         AND supplier_item_id=NEW.supplier_item_id
         AND agro_input_item_id IS NOT NULL
    ) THEN
      RAISE EXCEPTION 'An Agro-linked supplier SKU cannot enter the generic ingredient inventory path' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.inventory_ingredient_id IS NOT NULL OR NEW.supplier_item_id IS NULL THEN
    RAISE EXCEPTION 'Agro purchase lines require one linked supplier SKU and cannot also use generic inventory' USING ERRCODE='23514';
  END IF;

  SELECT * INTO item
    FROM public.nodaltra_agro_input_items
   WHERE tenant_id=NEW.tenant_id
     AND location_id=NEW.location_id
     AND input_item_id=NEW.agro_input_item_id
     AND status='active';
  IF NOT FOUND OR item.base_unit<>NEW.agro_input_base_unit_snapshot THEN
    RAISE EXCEPTION 'Agro purchase line requires an active input item with matching base unit' USING ERRCODE='23514';
  END IF;

  SELECT * INTO supplier_item
    FROM public.nodaltra_supplier_items
   WHERE tenant_id=NEW.tenant_id
     AND location_id=NEW.location_id
     AND supplier_item_id=NEW.supplier_item_id
     AND status='active';
  IF NOT FOUND
     OR supplier_item.agro_input_item_id IS DISTINCT FROM NEW.agro_input_item_id
     OR supplier_item.base_unit<>NEW.agro_input_base_unit_snapshot
     OR supplier_item.inventory_quantity_per_purchase_unit<>NEW.agro_input_quantity_per_purchase_unit
     OR NEW.inventory_quantity_per_purchase_unit<>NEW.agro_input_quantity_per_purchase_unit THEN
    RAISE EXCEPTION 'Agro purchase line must freeze the linked supplier SKU, base unit and conversion factor' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE TRIGGER nodaltra_agro_purchase_line_input_guard
BEFORE INSERT OR UPDATE ON public.nodaltra_purchase_order_lines
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_purchase_line_input_guard();

ALTER TABLE public.nodaltra_goods_receipt_lines
  ADD COLUMN IF NOT EXISTS supplier_lot_code text,
  ADD COLUMN IF NOT EXISTS manufactured_on date,
  ADD COLUMN IF NOT EXISTS expires_on date,
  ADD COLUMN IF NOT EXISTS storage_area text,
  ADD COLUMN IF NOT EXISTS inspection_status text NOT NULL DEFAULT 'quarantined',
  ADD COLUMN IF NOT EXISTS certificate_reference text;

ALTER TABLE public.nodaltra_goods_receipt_lines
  ADD CONSTRAINT nodaltra_goods_receipt_lines_agro_inspection_check
  CHECK (inspection_status IN ('accepted','quarantined','rejected'));

ALTER TABLE public.nodaltra_goods_receipt_lines
  ADD CONSTRAINT nodaltra_goods_receipt_lines_agro_dates_check
    CHECK (expires_on IS NULL OR manufactured_on IS NULL OR expires_on>=manufactured_on),
  ADD CONSTRAINT nodaltra_goods_receipt_lines_agro_rejected_quantity_check
    CHECK (inspection_status<>'rejected' OR accepted_quantity=0),
  ADD CONSTRAINT nodaltra_goods_receipt_lines_agro_accepted_quantity_check
    CHECK (inspection_status='rejected' OR accepted_quantity>0);

ALTER TABLE public.nodaltra_goods_receipt_lines
  ADD CONSTRAINT nodaltra_goods_receipt_lines_agro_lot_ref_check
  CHECK (
    supplier_lot_code IS NULL OR length(trim(supplier_lot_code)) BETWEEN 1 AND 120
  );

ALTER TABLE public.nodaltra_goods_receipt_lines
  ADD CONSTRAINT nodaltra_goods_receipt_lines_agro_storage_check
  CHECK (storage_area IS NULL OR length(trim(storage_area)) BETWEEN 1 AND 120);

ALTER TABLE public.nodaltra_goods_receipt_lines
  ADD CONSTRAINT nodaltra_goods_receipt_lines_agro_certificate_check
  CHECK (certificate_reference IS NULL OR length(trim(certificate_reference)) BETWEEN 1 AND 180);

CREATE OR REPLACE FUNCTION public.nodaltra_agro_receipt_line_inspection_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  agro_input_item uuid;
BEGIN
  IF NEW.accepted_quantity>0 AND NEW.rejected_quantity>0 THEN
    SELECT agro_input_item_id INTO agro_input_item
      FROM public.nodaltra_purchase_order_lines
     WHERE tenant_id=NEW.tenant_id
       AND location_id=NEW.location_id
       AND purchase_order_id=NEW.purchase_order_id
       AND line_id=NEW.purchase_order_line_id;
    IF agro_input_item IS NOT NULL AND NEW.inspection_status<>'quarantined' THEN
      RAISE EXCEPTION 'Partially rejected Agro input receipts must be quarantined'
        USING ERRCODE='23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

CREATE TRIGGER nodaltra_agro_receipt_line_inspection_guard
BEFORE INSERT OR UPDATE ON public.nodaltra_goods_receipt_lines
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_receipt_line_inspection_guard();

CREATE TABLE public.nodaltra_agro_input_lots (
  tenant_id text NOT NULL,
  location_id text NOT NULL,
  input_lot_id uuid NOT NULL,
  lot_code text NOT NULL CHECK (length(trim(lot_code)) BETWEEN 1 AND 100),
  input_item_id uuid NOT NULL,
  supplier_id uuid NOT NULL,
  receipt_id uuid NOT NULL,
  receipt_line_id uuid NOT NULL,
  purchase_order_id uuid NOT NULL,
  purchase_order_line_id uuid NOT NULL,
  supplier_lot_code text CHECK (supplier_lot_code IS NULL OR length(trim(supplier_lot_code))<=120),
  manufactured_on date,
  expires_on date,
  received_at timestamptz NOT NULL DEFAULT now(),
  storage_area text CHECK (storage_area IS NULL OR length(trim(storage_area))<=120),
  purchase_quantity numeric(18,6) NOT NULL CHECK (purchase_quantity>0),
  purchase_unit text NOT NULL CHECK (length(trim(purchase_unit)) BETWEEN 1 AND 40),
  quantity_per_purchase_unit numeric(18,6) NOT NULL CHECK (quantity_per_purchase_unit>0),
  quantity_received numeric(20,6) NOT NULL CHECK (quantity_received>0),
  base_unit text NOT NULL CHECK (base_unit IN ('g','kg','ml','l','unit')),
  acquisition_value_minor bigint NOT NULL CHECK (acquisition_value_minor>=0),
  currency char(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  initial_status text NOT NULL CHECK (initial_status IN ('available','quarantined')),
  certificate_reference text CHECK (certificate_reference IS NULL OR length(certificate_reference)<=180),
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,location_id,input_lot_id),
  UNIQUE (tenant_id,location_id,lot_code),
  UNIQUE (tenant_id,location_id,receipt_id,receipt_line_id),
  FOREIGN KEY (tenant_id,location_id,input_item_id)
    REFERENCES public.nodaltra_agro_input_items(tenant_id,location_id,input_item_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,location_id,supplier_id)
    REFERENCES public.nodaltra_supplier_accounts(tenant_id,location_id,supplier_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,location_id,receipt_id,receipt_line_id)
    REFERENCES public.nodaltra_goods_receipt_lines(tenant_id,location_id,receipt_id,receipt_line_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,location_id,purchase_order_id,purchase_order_line_id)
    REFERENCES public.nodaltra_purchase_order_lines(tenant_id,location_id,purchase_order_id,line_id) ON DELETE RESTRICT,
  CHECK (expires_on IS NULL OR manufactured_on IS NULL OR expires_on>=manufactured_on)
);

CREATE INDEX nodaltra_agro_input_lots_item_received
  ON public.nodaltra_agro_input_lots(tenant_id,location_id,input_item_id,received_at,input_lot_id);

CREATE INDEX nodaltra_agro_input_lots_expiry
  ON public.nodaltra_agro_input_lots(tenant_id,location_id,input_item_id,expires_on,received_at)
  WHERE expires_on IS NOT NULL;

CREATE TABLE public.nodaltra_agro_input_movements (
  tenant_id text NOT NULL,
  location_id text NOT NULL,
  movement_id uuid NOT NULL,
  input_lot_id uuid NOT NULL,
  movement_type text NOT NULL CHECK (movement_type IN (
    'receipt','consumption','waste','adjustment_in','adjustment_out','reversal'
  )),
  quantity_delta numeric(20,6) NOT NULL CHECK (quantity_delta<>0),
  value_delta_minor bigint NOT NULL,
  currency char(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  cost_entry_id uuid,
  target_type text CHECK (target_type IN ('production_unit','production_cycle','production_lot','herd_batch','animal')),
  production_unit_id uuid,
  production_cycle_id uuid,
  production_lot_id uuid,
  herd_batch_id uuid,
  animal_id uuid,
  reversal_of_movement_id uuid,
  source_type text NOT NULL CHECK (source_type IN (
    'goods_receipt_line','consumption_request','manual_adjustment','movement_reversal'
  )),
  source_id text NOT NULL CHECK (length(trim(source_id)) BETWEEN 1 AND 180),
  source_component text NOT NULL DEFAULT 'primary' CHECK (length(trim(source_component)) BETWEEN 1 AND 80),
  reference_note text CHECK (reference_note IS NULL OR length(reference_note)<=500),
  idempotency_key text NOT NULL CHECK (length(trim(idempotency_key)) BETWEEN 12 AND 180),
  request_sha256 char(64) NOT NULL CHECK (request_sha256 ~ '^[a-f0-9]{64}$'),
  actor_id uuid NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,location_id,movement_id),
  UNIQUE (tenant_id,location_id,idempotency_key),
  UNIQUE (tenant_id,location_id,cost_entry_id),
  FOREIGN KEY (tenant_id,location_id,input_lot_id)
    REFERENCES public.nodaltra_agro_input_lots(tenant_id,location_id,input_lot_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,location_id,cost_entry_id)
    REFERENCES public.nodaltra_agro_cost_entries(tenant_id,location_id,cost_entry_id)
    ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED,
  FOREIGN KEY (tenant_id,location_id,reversal_of_movement_id)
    REFERENCES public.nodaltra_agro_input_movements(tenant_id,location_id,movement_id) ON DELETE RESTRICT,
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
    (movement_type IN ('receipt','adjustment_in','reversal') AND quantity_delta>0 AND value_delta_minor>=0)
    OR
    (movement_type IN ('consumption','waste','adjustment_out') AND quantity_delta<0 AND value_delta_minor<=0)
  ),
  CHECK (
    (movement_type IN ('consumption','reversal') AND target_type IS NOT NULL
      AND num_nonnulls(production_unit_id,production_cycle_id,production_lot_id,herd_batch_id,animal_id)=1)
    OR
    (movement_type NOT IN ('consumption','reversal') AND target_type IS NULL
      AND num_nonnulls(production_unit_id,production_cycle_id,production_lot_id,herd_batch_id,animal_id)=0)
  ),
  CHECK (
    (target_type='production_unit' AND production_unit_id IS NOT NULL AND num_nonnulls(production_cycle_id,production_lot_id,herd_batch_id,animal_id)=0)
    OR (target_type='production_cycle' AND production_cycle_id IS NOT NULL AND num_nonnulls(production_unit_id,production_lot_id,herd_batch_id,animal_id)=0)
    OR (target_type='production_lot' AND production_lot_id IS NOT NULL AND num_nonnulls(production_unit_id,production_cycle_id,herd_batch_id,animal_id)=0)
    OR (target_type='herd_batch' AND herd_batch_id IS NOT NULL AND num_nonnulls(production_unit_id,production_cycle_id,production_lot_id,animal_id)=0)
    OR (target_type='animal' AND animal_id IS NOT NULL AND num_nonnulls(production_unit_id,production_cycle_id,production_lot_id,herd_batch_id)=0)
    OR (target_type IS NULL AND num_nonnulls(production_unit_id,production_cycle_id,production_lot_id,herd_batch_id,animal_id)=0)
  ),
  CHECK ((movement_type IN ('consumption','reversal') AND reversal_of_movement_id IS NULL)
    OR (movement_type<>'reversal' AND reversal_of_movement_id IS NULL)
    OR (movement_type='reversal' AND reversal_of_movement_id IS NOT NULL)),
  CHECK ((movement_type='consumption' AND (cost_entry_id IS NOT NULL OR value_delta_minor=0))
    OR (movement_type='reversal' AND (cost_entry_id IS NOT NULL OR value_delta_minor=0))
    OR (movement_type NOT IN ('consumption','reversal') AND cost_entry_id IS NULL))
);

CREATE UNIQUE INDEX nodaltra_agro_input_movement_source_once
  ON public.nodaltra_agro_input_movements(tenant_id,location_id,source_type,source_id,source_component)
  WHERE movement_type='receipt';

CREATE UNIQUE INDEX nodaltra_agro_input_movement_reversal_once
  ON public.nodaltra_agro_input_movements(tenant_id,location_id,reversal_of_movement_id)
  WHERE reversal_of_movement_id IS NOT NULL;

CREATE UNIQUE INDEX nodaltra_agro_input_consumption_source_once
  ON public.nodaltra_agro_input_movements(tenant_id,location_id,source_type,source_id,source_component)
  WHERE movement_type='consumption' AND source_type='consumption_request';

CREATE INDEX nodaltra_agro_input_movements_lot_time
  ON public.nodaltra_agro_input_movements(tenant_id,location_id,input_lot_id,occurred_at,movement_id);

CREATE TABLE public.nodaltra_agro_input_lot_status_events (
  tenant_id text NOT NULL,
  location_id text NOT NULL,
  status_event_id uuid NOT NULL,
  input_lot_id uuid NOT NULL,
  status text NOT NULL CHECK (status IN ('available','quarantined','blocked','recalled','disposed')),
  reason text NOT NULL CHECK (length(trim(reason)) BETWEEN 1 AND 500),
  evidence_type text CHECK (evidence_type IS NULL OR evidence_type IN (
    'invoice','receipt','work_log','measurement','photo_reference','laboratory_report','certificate','other'
  )),
  evidence_reference text CHECK (evidence_reference IS NULL OR length(trim(evidence_reference))<=240),
  idempotency_key text NOT NULL CHECK (length(trim(idempotency_key)) BETWEEN 12 AND 180),
  request_sha256 char(64) NOT NULL CHECK (request_sha256 ~ '^[a-f0-9]{64}$'),
  actor_id uuid NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,location_id,status_event_id),
  UNIQUE (tenant_id,location_id,idempotency_key),
  FOREIGN KEY (tenant_id,location_id,input_lot_id)
    REFERENCES public.nodaltra_agro_input_lots(tenant_id,location_id,input_lot_id) ON DELETE RESTRICT
);

CREATE INDEX nodaltra_agro_input_lot_status_latest
  ON public.nodaltra_agro_input_lot_status_events(tenant_id,location_id,input_lot_id,occurred_at DESC,status_event_id DESC);

CREATE OR REPLACE FUNCTION public.nodaltra_agro_input_lot_guard_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  line_row public.nodaltra_purchase_order_lines%ROWTYPE;
  receipt_row public.nodaltra_goods_receipt_lines%ROWTYPE;
  receipt_doc public.nodaltra_goods_receipts%ROWTYPE;
  po_supplier uuid;
  po_currency char(3);
  item_row public.nodaltra_agro_input_items%ROWTYPE;
BEGIN
  IF NEW.tenant_id IS DISTINCT FROM current_setting('app.tenant_id',true)
     OR NEW.location_id IS DISTINCT FROM current_setting('app.location_id',true)
     OR NEW.created_by::text IS DISTINCT FROM current_setting('app.user_id',true) THEN
    RAISE EXCEPTION 'Agro input lot scope/actor mismatch' USING ERRCODE='42501';
  END IF;

  SELECT * INTO line_row
    FROM public.nodaltra_purchase_order_lines
   WHERE tenant_id=NEW.tenant_id
     AND location_id=NEW.location_id
     AND purchase_order_id=NEW.purchase_order_id
     AND line_id=NEW.purchase_order_line_id;
  IF NOT FOUND OR line_row.agro_input_item_id<>NEW.input_item_id
     OR line_row.agro_input_base_unit_snapshot<>NEW.base_unit
     OR line_row.agro_input_quantity_per_purchase_unit<>NEW.quantity_per_purchase_unit THEN
    RAISE EXCEPTION 'Agro input lot must match its purchase order line and frozen unit conversion' USING ERRCODE='23514';
  END IF;

  SELECT p.supplier_id,p.currency INTO po_supplier,po_currency
    FROM public.nodaltra_purchase_orders p
   WHERE p.tenant_id=NEW.tenant_id
     AND p.location_id=NEW.location_id
     AND p.purchase_order_id=NEW.purchase_order_id;
  IF po_supplier IS DISTINCT FROM NEW.supplier_id THEN
    RAISE EXCEPTION 'Agro input lot supplier must match the purchase order supplier' USING ERRCODE='23514';
  END IF;

  SELECT * INTO receipt_row
    FROM public.nodaltra_goods_receipt_lines
   WHERE tenant_id=NEW.tenant_id
     AND location_id=NEW.location_id
     AND receipt_id=NEW.receipt_id
     AND receipt_line_id=NEW.receipt_line_id;
  IF NOT FOUND OR receipt_row.purchase_order_id<>NEW.purchase_order_id
     OR receipt_row.purchase_order_line_id<>NEW.purchase_order_line_id
     OR receipt_row.accepted_quantity<=0
     OR NEW.purchase_quantity<>receipt_row.accepted_quantity
     OR NEW.quantity_received<>round(receipt_row.accepted_quantity*NEW.quantity_per_purchase_unit,6)
     OR NEW.acquisition_value_minor<>round(receipt_row.accepted_quantity*receipt_row.unit_cost_minor)::bigint
     OR NEW.supplier_lot_code IS DISTINCT FROM receipt_row.supplier_lot_code
     OR NEW.expires_on IS DISTINCT FROM receipt_row.expires_on
     OR NEW.manufactured_on IS DISTINCT FROM receipt_row.manufactured_on
     OR NEW.storage_area IS DISTINCT FROM receipt_row.storage_area
     OR NEW.certificate_reference IS DISTINCT FROM receipt_row.certificate_reference
     OR receipt_row.inspection_status='rejected'
     OR po_currency IS DISTINCT FROM NEW.currency
     OR (receipt_row.inspection_status='quarantined' AND NEW.initial_status<>'quarantined')
     OR (receipt_row.inspection_status='accepted' AND NEW.initial_status<>'available') THEN
    RAISE EXCEPTION 'Agro input lot quantity, value and supplier lot must match accepted receipt line' USING ERRCODE='23514';
  END IF;

  SELECT * INTO receipt_doc
    FROM public.nodaltra_goods_receipts
   WHERE tenant_id=NEW.tenant_id
     AND location_id=NEW.location_id
     AND receipt_id=NEW.receipt_id;
  IF NOT FOUND OR receipt_doc.purchase_order_id<>NEW.purchase_order_id
     OR receipt_doc.received_by<>NEW.created_by THEN
    RAISE EXCEPTION 'Agro input lot receipt document and receiving actor must match' USING ERRCODE='23503';
  END IF;

  SELECT * INTO item_row
    FROM public.nodaltra_agro_input_items
   WHERE tenant_id=NEW.tenant_id
     AND location_id=NEW.location_id
     AND input_item_id=NEW.input_item_id;
  IF NOT FOUND OR item_row.status<>'active' OR item_row.base_unit<>NEW.base_unit THEN
    RAISE EXCEPTION 'Agro input lot item is inactive or base unit mismatched' USING ERRCODE='23514';
  END IF;
  IF receipt_row.inspection_status NOT IN ('accepted','quarantined') THEN
    RAISE EXCEPTION 'Only accepted or quarantined receipts can create an Agro input lot' USING ERRCODE='23514';
  END IF;
  IF item_row.requires_supplier_batch AND NEW.supplier_lot_code IS NULL THEN
    RAISE EXCEPTION 'Supplier batch code is required for this input item' USING ERRCODE='23514';
  END IF;
  IF item_row.expiry_required AND NEW.expires_on IS NULL THEN
    RAISE EXCEPTION 'Expiry date is required for this input item' USING ERRCODE='23514';
  END IF;
  IF NEW.expires_on IS NOT NULL AND NEW.expires_on<current_date THEN
    RAISE EXCEPTION 'Expired input lot cannot be received into usable stock' USING ERRCODE='23514';
  END IF;

  RETURN NEW;
END;
$function$;

CREATE TRIGGER nodaltra_agro_input_lot_guard
BEFORE INSERT ON public.nodaltra_agro_input_lots
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_input_lot_guard_insert();

CREATE OR REPLACE FUNCTION public.nodaltra_agro_input_reject_receipt_source_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  source_receipt uuid;
  source_line uuid;
  source_tenant text;
  source_location text;
BEGIN
  IF TG_OP='DELETE' THEN
    source_receipt:=OLD.receipt_id;
    source_tenant:=OLD.tenant_id;
    source_location:=OLD.location_id;
    IF TG_TABLE_NAME='nodaltra_goods_receipt_lines' THEN
      source_line:=OLD.receipt_line_id;
    END IF;
  ELSE
    source_receipt:=NEW.receipt_id;
    source_tenant:=NEW.tenant_id;
    source_location:=NEW.location_id;
    IF TG_TABLE_NAME='nodaltra_goods_receipt_lines' THEN
      source_line:=NEW.receipt_line_id;
    END IF;
  END IF;

  IF TG_TABLE_NAME='nodaltra_goods_receipt_lines' THEN
    IF EXISTS (
      SELECT 1 FROM public.nodaltra_agro_input_lots
       WHERE tenant_id=source_tenant
         AND location_id=source_location
         AND receipt_id=source_receipt
         AND receipt_line_id=source_line
    ) THEN
      RAISE EXCEPTION 'Agro input receipt line is immutable after lot creation'
        USING ERRCODE='55000';
    END IF;
  ELSIF TG_TABLE_NAME='nodaltra_goods_receipts' THEN
    IF EXISTS (
      SELECT 1 FROM public.nodaltra_agro_input_lots
       WHERE tenant_id=source_tenant
         AND location_id=source_location
         AND receipt_id=source_receipt
    ) THEN
      RAISE EXCEPTION 'Agro input receipt document is immutable after lot creation'
        USING ERRCODE='55000';
    END IF;
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$function$;

CREATE TRIGGER nodaltra_agro_input_receipt_line_source_immutable
BEFORE UPDATE OR DELETE ON public.nodaltra_goods_receipt_lines
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_input_reject_receipt_source_mutation();

CREATE TRIGGER nodaltra_agro_input_receipt_source_immutable
BEFORE UPDATE OR DELETE ON public.nodaltra_goods_receipts
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_input_reject_receipt_source_mutation();

CREATE OR REPLACE FUNCTION public.nodaltra_agro_input_purchase_line_snapshot_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$
BEGIN
  IF TG_OP='DELETE' THEN
    IF EXISTS (
      SELECT 1 FROM public.nodaltra_agro_input_lots
       WHERE tenant_id=OLD.tenant_id
         AND location_id=OLD.location_id
         AND purchase_order_id=OLD.purchase_order_id
         AND purchase_order_line_id=OLD.line_id
    ) THEN
      RAISE EXCEPTION 'Agro purchase line is immutable after receipt lot creation'
        USING ERRCODE='55000';
    END IF;
    RETURN OLD;
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.nodaltra_agro_input_lots
     WHERE tenant_id=OLD.tenant_id
       AND location_id=OLD.location_id
       AND purchase_order_id=OLD.purchase_order_id
       AND purchase_order_line_id=OLD.line_id
  ) AND (
       NEW.purchase_order_id IS DISTINCT FROM OLD.purchase_order_id
       OR NEW.line_id IS DISTINCT FROM OLD.line_id
       OR NEW.supplier_item_id IS DISTINCT FROM OLD.supplier_item_id
       OR NEW.sku_snapshot IS DISTINCT FROM OLD.sku_snapshot
       OR NEW.name_snapshot IS DISTINCT FROM OLD.name_snapshot
       OR NEW.quantity_ordered IS DISTINCT FROM OLD.quantity_ordered
       OR NEW.purchase_unit IS DISTINCT FROM OLD.purchase_unit
       OR NEW.inventory_ingredient_id IS DISTINCT FROM OLD.inventory_ingredient_id
       OR NEW.inventory_quantity_per_purchase_unit IS DISTINCT FROM OLD.inventory_quantity_per_purchase_unit
       OR NEW.unit_price_minor IS DISTINCT FROM OLD.unit_price_minor
       OR NEW.line_total_minor IS DISTINCT FROM OLD.line_total_minor
       OR NEW.agro_input_item_id IS DISTINCT FROM OLD.agro_input_item_id
       OR NEW.agro_input_quantity_per_purchase_unit IS DISTINCT FROM OLD.agro_input_quantity_per_purchase_unit
       OR NEW.agro_input_base_unit_snapshot IS DISTINCT FROM OLD.agro_input_base_unit_snapshot
  ) THEN
    RAISE EXCEPTION 'Agro purchase line valuation and unit snapshot are immutable after receipt lot creation'
      USING ERRCODE='55000';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE TRIGGER nodaltra_agro_input_purchase_line_snapshot_immutable
BEFORE UPDATE OR DELETE ON public.nodaltra_purchase_order_lines
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_input_purchase_line_snapshot_guard();

CREATE OR REPLACE FUNCTION public.nodaltra_agro_input_purchase_header_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$
BEGIN
  IF TG_OP='DELETE' THEN
    IF EXISTS (
      SELECT 1 FROM public.nodaltra_agro_input_lots
       WHERE tenant_id=OLD.tenant_id
         AND location_id=OLD.location_id
         AND purchase_order_id=OLD.purchase_order_id
    ) THEN
      RAISE EXCEPTION 'Agro purchase order is immutable after input lot receipt'
        USING ERRCODE='55000';
    END IF;
    RETURN OLD;
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.nodaltra_agro_input_lots
     WHERE tenant_id=OLD.tenant_id
       AND location_id=OLD.location_id
       AND purchase_order_id=OLD.purchase_order_id
  ) AND (
    NEW.purchase_order_id IS DISTINCT FROM OLD.purchase_order_id
    OR NEW.supplier_id IS DISTINCT FROM OLD.supplier_id
    OR NEW.currency IS DISTINCT FROM OLD.currency
  ) THEN
    RAISE EXCEPTION 'Agro purchase supplier and currency are immutable after input lot receipt'
      USING ERRCODE='55000';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE TRIGGER nodaltra_agro_input_purchase_header_immutable
BEFORE UPDATE OR DELETE ON public.nodaltra_purchase_orders
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_input_purchase_header_guard();

CREATE OR REPLACE FUNCTION public.nodaltra_agro_input_item_semantic_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$
BEGIN
  IF (
    NEW.input_category IS DISTINCT FROM OLD.input_category
    OR NEW.domain IS DISTINCT FROM OLD.domain
    OR NEW.base_unit IS DISTINCT FROM OLD.base_unit
  ) AND EXISTS (
    SELECT 1
      FROM public.nodaltra_agro_input_lots
     WHERE tenant_id=OLD.tenant_id
       AND location_id=OLD.location_id
       AND input_item_id=OLD.input_item_id
  ) THEN
    RAISE EXCEPTION 'Agro input category, domain and base unit are immutable after first receipt'
      USING ERRCODE='55000';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE TRIGGER nodaltra_agro_input_item_semantic_immutable
BEFORE UPDATE OF input_category,domain,base_unit
ON public.nodaltra_agro_input_items
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_input_item_semantic_guard();

CREATE OR REPLACE FUNCTION public.nodaltra_agro_input_reject_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$
BEGIN
  RAISE EXCEPTION 'NODALTRA Agro input inventory events are append-only; record a compensating event'
    USING ERRCODE='55000';
END;
$function$;

CREATE TRIGGER nodaltra_agro_input_lots_no_update
BEFORE UPDATE OR DELETE ON public.nodaltra_agro_input_lots
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_input_reject_mutation();

CREATE OR REPLACE FUNCTION public.nodaltra_agro_input_status_guard_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  lot_row public.nodaltra_agro_input_lots%ROWTYPE;
  previous_status text;
  previous_occurred_at timestamptz;
  allowed boolean:=false;
BEGIN
  IF NEW.tenant_id IS DISTINCT FROM current_setting('app.tenant_id',true)
     OR NEW.location_id IS DISTINCT FROM current_setting('app.location_id',true)
     OR NEW.actor_id::text IS DISTINCT FROM current_setting('app.user_id',true) THEN
    RAISE EXCEPTION 'Agro input lot status scope/actor mismatch' USING ERRCODE='42501';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(
    'nodaltra_agro_input_lot:' || NEW.tenant_id || ':' || NEW.location_id || ':' || NEW.input_lot_id::text,
    0
  ));

  SELECT * INTO lot_row
    FROM public.nodaltra_agro_input_lots
   WHERE tenant_id=NEW.tenant_id
     AND location_id=NEW.location_id
     AND input_lot_id=NEW.input_lot_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Agro input lot does not exist in this location' USING ERRCODE='23503';
  END IF;

  SELECT status,occurred_at INTO previous_status,previous_occurred_at
    FROM public.nodaltra_agro_input_lot_status_events
   WHERE tenant_id=NEW.tenant_id
     AND location_id=NEW.location_id
     AND input_lot_id=NEW.input_lot_id
   ORDER BY occurred_at DESC,status_event_id DESC
   LIMIT 1;
  previous_status:=COALESCE(previous_status,lot_row.initial_status);
  IF NEW.occurred_at>now()+interval '5 minutes' THEN
    RAISE EXCEPTION 'Agro input status event cannot be future dated' USING ERRCODE='23514';
  END IF;
  IF previous_occurred_at IS NOT NULL AND NEW.occurred_at<previous_occurred_at THEN
    RAISE EXCEPTION 'Agro input status events must be chronological' USING ERRCODE='23514';
  END IF;

  allowed:=CASE previous_status
    WHEN 'available' THEN NEW.status IN ('quarantined','blocked','recalled','disposed')
    WHEN 'quarantined' THEN NEW.status IN ('available','blocked','recalled','disposed')
    WHEN 'blocked' THEN NEW.status IN ('available','quarantined','recalled','disposed')
    WHEN 'recalled' THEN NEW.status='disposed'
    WHEN 'disposed' THEN false
    ELSE false
  END;
  IF NOT allowed THEN
    RAISE EXCEPTION 'Agro input lot status transition is not permitted' USING ERRCODE='23514';
  END IF;
  IF NEW.status='disposed' AND EXISTS (
    SELECT 1 FROM public.nodaltra_agro_input_movements
     WHERE tenant_id=NEW.tenant_id AND location_id=NEW.location_id AND input_lot_id=NEW.input_lot_id
     GROUP BY input_lot_id
    HAVING sum(quantity_delta)>0
  ) THEN
    RAISE EXCEPTION 'Input lot must be fully written off before marking it disposed' USING ERRCODE='23514';
  END IF;
  IF NEW.status='available' AND lot_row.expires_on IS NOT NULL AND lot_row.expires_on<current_date THEN
    RAISE EXCEPTION 'Expired input lot cannot be released as available' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE TRIGGER nodaltra_agro_input_status_guard
BEFORE INSERT ON public.nodaltra_agro_input_lot_status_events
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_input_status_guard_insert();

CREATE OR REPLACE FUNCTION public.nodaltra_agro_input_guard_movement_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  lot_row public.nodaltra_agro_input_lots%ROWTYPE;
  item_row public.nodaltra_agro_input_items%ROWTYPE;
  balance_quantity numeric(20,6);
  balance_value numeric(24,0);
  latest_status text;
  original public.nodaltra_agro_input_movements%ROWTYPE;
BEGIN
  IF NEW.tenant_id IS DISTINCT FROM current_setting('app.tenant_id',true)
     OR NEW.location_id IS DISTINCT FROM current_setting('app.location_id',true)
     OR NEW.actor_id::text IS DISTINCT FROM current_setting('app.user_id',true) THEN
    RAISE EXCEPTION 'Agro input movement scope/actor mismatch' USING ERRCODE='42501';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(
    'nodaltra_agro_input_lot:' || NEW.tenant_id || ':' || NEW.location_id || ':' || NEW.input_lot_id::text,
    0
  ));

  SELECT * INTO lot_row
    FROM public.nodaltra_agro_input_lots
   WHERE tenant_id=NEW.tenant_id
     AND location_id=NEW.location_id
     AND input_lot_id=NEW.input_lot_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Agro input lot does not exist in this location' USING ERRCODE='23503';
  END IF;

  SELECT * INTO item_row
    FROM public.nodaltra_agro_input_items
   WHERE tenant_id=NEW.tenant_id
     AND location_id=NEW.location_id
     AND input_item_id=lot_row.input_item_id;
  IF NOT FOUND OR (item_row.status<>'active' AND NEW.movement_type NOT IN ('reversal','waste')) THEN
    RAISE EXCEPTION 'Agro input item is inactive or missing' USING ERRCODE='23514';
  END IF;

  IF NEW.currency<>lot_row.currency THEN
    RAISE EXCEPTION 'Agro input movement currency mismatch' USING ERRCODE='23514';
  END IF;

  IF NEW.movement_type='receipt' THEN
    IF NEW.source_type<>'goods_receipt_line'
       OR NEW.source_id<>lot_row.receipt_line_id::text
       OR NEW.quantity_delta<>lot_row.quantity_received
       OR NEW.value_delta_minor<>lot_row.acquisition_value_minor THEN
      RAISE EXCEPTION 'Agro input receipt movement must match its received lot' USING ERRCODE='23514';
    END IF;
  ELSE
    SELECT COALESCE(sum(quantity_delta),0)::numeric(20,6),
           COALESCE(sum(value_delta_minor),0)::numeric(24,0)
      INTO balance_quantity,balance_value
      FROM public.nodaltra_agro_input_movements
     WHERE tenant_id=NEW.tenant_id
       AND location_id=NEW.location_id
       AND input_lot_id=NEW.input_lot_id;

    IF -NEW.quantity_delta>balance_quantity OR -NEW.value_delta_minor>balance_value THEN
      RAISE EXCEPTION 'Agro input lot stock/value would become negative' USING ERRCODE='23514';
    END IF;

    SELECT status INTO latest_status
      FROM public.nodaltra_agro_input_lot_status_events
     WHERE tenant_id=NEW.tenant_id
       AND location_id=NEW.location_id
       AND input_lot_id=NEW.input_lot_id
     ORDER BY occurred_at DESC,status_event_id DESC
     LIMIT 1;
    latest_status:=COALESCE(latest_status,lot_row.initial_status);

    IF NEW.movement_type IN ('consumption','adjustment_out')
       AND (latest_status<>'available' OR (lot_row.expires_on IS NOT NULL AND lot_row.expires_on<current_date)) THEN
      RAISE EXCEPTION 'Agro input lot is quarantined, blocked, recalled, disposed or expired' USING ERRCODE='23514';
    END IF;
    IF NEW.movement_type='waste' AND latest_status='disposed' THEN
      RAISE EXCEPTION 'Disposed input lot cannot receive another waste movement' USING ERRCODE='23514';
    END IF;
    IF NEW.movement_type='adjustment_in' AND latest_status IN ('recalled','disposed') THEN
      RAISE EXCEPTION 'Recalled or disposed Agro input lot cannot be increased' USING ERRCODE='23514';
    END IF;
  END IF;

  IF NEW.movement_type='reversal' THEN
    SELECT * INTO original
      FROM public.nodaltra_agro_input_movements
     WHERE tenant_id=NEW.tenant_id
       AND location_id=NEW.location_id
       AND movement_id=NEW.reversal_of_movement_id;
    IF NOT FOUND OR original.movement_type<>'consumption'
       OR original.input_lot_id<>NEW.input_lot_id
       OR NEW.quantity_delta<>-original.quantity_delta
       OR NEW.value_delta_minor<>-original.value_delta_minor
       OR NEW.target_type<>original.target_type
       OR NEW.production_unit_id IS DISTINCT FROM original.production_unit_id
       OR NEW.production_cycle_id IS DISTINCT FROM original.production_cycle_id
       OR NEW.production_lot_id IS DISTINCT FROM original.production_lot_id
       OR NEW.herd_batch_id IS DISTINCT FROM original.herd_batch_id
       OR NEW.animal_id IS DISTINCT FROM original.animal_id THEN
      RAISE EXCEPTION 'Input movement reversal must exactly compensate its original consumption' USING ERRCODE='23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

CREATE TRIGGER nodaltra_agro_input_movement_guard
BEFORE INSERT ON public.nodaltra_agro_input_movements
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_input_guard_movement_insert();

CREATE TRIGGER nodaltra_agro_input_movements_no_update
BEFORE UPDATE OR DELETE ON public.nodaltra_agro_input_movements
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_input_reject_mutation();

CREATE TRIGGER nodaltra_agro_input_status_no_update
BEFORE UPDATE OR DELETE ON public.nodaltra_agro_input_lot_status_events
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_input_reject_mutation();

CREATE OR REPLACE FUNCTION public.nodaltra_agro_guard_linked_receipt_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$
BEGIN
  IF TG_TABLE_NAME='nodaltra_goods_receipt_lines' THEN
    IF EXISTS (
      SELECT 1 FROM public.nodaltra_agro_input_lots
       WHERE tenant_id=OLD.tenant_id AND location_id=OLD.location_id
         AND receipt_id=OLD.receipt_id AND receipt_line_id=OLD.receipt_line_id
    ) THEN
      RAISE EXCEPTION 'Agro-linked goods receipt line is immutable after input lot creation'
        USING ERRCODE='55000';
    END IF;
  ELSIF TG_TABLE_NAME='nodaltra_goods_receipts' THEN
    IF EXISTS (
      SELECT 1 FROM public.nodaltra_agro_input_lots
       WHERE tenant_id=OLD.tenant_id AND location_id=OLD.location_id
         AND receipt_id=OLD.receipt_id
    ) THEN
      RAISE EXCEPTION 'Agro-linked goods receipt is immutable after input lot creation'
        USING ERRCODE='55000';
    END IF;
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$function$;

CREATE TRIGGER nodaltra_agro_goods_receipt_lines_immutable_after_lot
BEFORE UPDATE OR DELETE ON public.nodaltra_goods_receipt_lines
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_guard_linked_receipt_mutation();

CREATE TRIGGER nodaltra_agro_goods_receipts_immutable_after_lot
BEFORE UPDATE OR DELETE ON public.nodaltra_goods_receipts
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_guard_linked_receipt_mutation();

CREATE OR REPLACE FUNCTION public.nodaltra_agro_purchase_line_guard_after_receipt()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.nodaltra_agro_input_lots
     WHERE tenant_id=OLD.tenant_id AND location_id=OLD.location_id
       AND purchase_order_id=OLD.purchase_order_id
       AND purchase_order_line_id=OLD.line_id
  ) AND (
    NEW.agro_input_item_id IS DISTINCT FROM OLD.agro_input_item_id
    OR NEW.agro_input_quantity_per_purchase_unit IS DISTINCT FROM OLD.agro_input_quantity_per_purchase_unit
    OR NEW.agro_input_base_unit_snapshot IS DISTINCT FROM OLD.agro_input_base_unit_snapshot
    OR NEW.supplier_item_id IS DISTINCT FROM OLD.supplier_item_id
    OR NEW.quantity_ordered IS DISTINCT FROM OLD.quantity_ordered
    OR NEW.purchase_unit IS DISTINCT FROM OLD.purchase_unit
    OR NEW.unit_price_minor IS DISTINCT FROM OLD.unit_price_minor
    OR NEW.line_total_minor IS DISTINCT FROM OLD.line_total_minor
    OR NEW.inventory_ingredient_id IS DISTINCT FROM OLD.inventory_ingredient_id
    OR NEW.inventory_quantity_per_purchase_unit IS DISTINCT FROM OLD.inventory_quantity_per_purchase_unit
  ) THEN
    RAISE EXCEPTION 'Agro purchase order line snapshot is immutable after input lot creation'
      USING ERRCODE='55000';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE TRIGGER nodaltra_agro_purchase_line_guard_after_receipt
BEFORE UPDATE ON public.nodaltra_purchase_order_lines
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_purchase_line_guard_after_receipt();

CREATE OR REPLACE FUNCTION public.nodaltra_agro_supplier_item_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$
DECLARE item_base_unit text;
BEGIN
  IF NEW.agro_input_item_id IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT base_unit INTO item_base_unit
    FROM public.nodaltra_agro_input_items
   WHERE tenant_id=NEW.tenant_id
     AND location_id=NEW.location_id
     AND input_item_id=NEW.agro_input_item_id
     AND status='active';
  IF NOT FOUND OR NEW.base_unit<>item_base_unit THEN
    RAISE EXCEPTION 'Supplier item Agro link requires an active input item with the exact same base unit' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE TRIGGER nodaltra_agro_supplier_item_guard
BEFORE INSERT OR UPDATE OF agro_input_item_id,base_unit
ON public.nodaltra_supplier_items
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_supplier_item_guard();

CREATE OR REPLACE FUNCTION public.nodaltra_agro_cost_guard_input_source()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  source_move public.nodaltra_agro_input_movements%ROWTYPE;
  original public.nodaltra_agro_cost_entries%ROWTYPE;
BEGIN
  IF NEW.entry_type='cost' AND NEW.source_type='agro_input_movement' THEN
    BEGIN
      SELECT * INTO source_move
        FROM public.nodaltra_agro_input_movements
       WHERE tenant_id=NEW.tenant_id
         AND location_id=NEW.location_id
         AND movement_id=NEW.source_id::uuid
         AND cost_entry_id=NEW.cost_entry_id;
    EXCEPTION WHEN invalid_text_representation THEN
      RAISE EXCEPTION 'Agro input cost source id must be a movement UUID' USING ERRCODE='23514';
    END;
    IF NOT FOUND OR source_move.movement_type<>'consumption'
       OR source_move.actor_id<>NEW.actor_id
       OR NEW.amount_minor<>abs(source_move.value_delta_minor)
       OR NEW.currency<>source_move.currency
       OR NEW.quantity<>abs(source_move.quantity_delta)
       OR NEW.recognition_basis<>'consumed_input'
       OR NEW.record_basis<>'actual'
       OR NEW.source_component<>'consumption'
       OR NOT EXISTS (
         SELECT 1
           FROM public.nodaltra_agro_input_lots lot
           JOIN public.nodaltra_agro_input_items item
             ON item.tenant_id=lot.tenant_id
            AND item.location_id=lot.location_id
            AND item.input_item_id=lot.input_item_id
          WHERE lot.tenant_id=source_move.tenant_id
            AND lot.location_id=source_move.location_id
            AND lot.input_lot_id=source_move.input_lot_id
            AND item.base_unit=NEW.quantity_unit
            AND item.domain=NEW.domain
            AND CASE item.input_category
              WHEN 'seed' THEN 'seed'
              WHEN 'fertilizer' THEN 'fertilizer'
              WHEN 'crop_protection' THEN 'crop_protection'
              WHEN 'feed' THEN 'feed'
              WHEN 'veterinary_medicine' THEN 'medicine'
              WHEN 'veterinary_supply' THEN 'veterinary'
              WHEN 'packaging' THEN 'packaging'
              WHEN 'substrate' THEN 'other'
              WHEN 'fuel' THEN 'fuel'
              ELSE 'other'
            END=NEW.cost_code
       ) THEN
      RAISE EXCEPTION 'Agro input cost must match its consumption movement, item category, domain and unit' USING ERRCODE='23514';
    END IF;
  ELSIF NEW.entry_type='reversal' AND NEW.reversal_of_entry_id IS NOT NULL THEN
    SELECT * INTO original
      FROM public.nodaltra_agro_cost_entries
     WHERE tenant_id=NEW.tenant_id
       AND location_id=NEW.location_id
       AND cost_entry_id=NEW.reversal_of_entry_id;
    IF FOUND AND original.source_type='agro_input_movement' THEN
      IF NOT EXISTS (
        SELECT 1
          FROM public.nodaltra_agro_input_movements m
         WHERE m.tenant_id=NEW.tenant_id
           AND m.location_id=NEW.location_id
           AND m.movement_type='reversal'
           AND m.reversal_of_movement_id=original.source_id::uuid
           AND m.cost_entry_id=NEW.cost_entry_id
           AND m.actor_id=NEW.actor_id
           AND NEW.amount_minor=original.amount_minor
           AND NEW.currency=original.currency
      ) THEN
        RAISE EXCEPTION 'Agro input cost reversal requires a matching stock reversal movement' USING ERRCODE='23514';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

CREATE TRIGGER nodaltra_agro_cost_input_source_guard
BEFORE INSERT ON public.nodaltra_agro_cost_entries
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_cost_guard_input_source();

CREATE OR REPLACE FUNCTION public.nodaltra_agro_cost_verify_input_allocation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  source_move public.nodaltra_agro_input_movements%ROWTYPE;
  reversal_move public.nodaltra_agro_input_movements%ROWTYPE;
  original_cost public.nodaltra_agro_cost_entries%ROWTYPE;
  allocated bigint;
  matching_allocated bigint;
BEGIN
  IF NEW.entry_type='cost' AND NEW.source_type='agro_input_movement' THEN
    SELECT * INTO source_move
      FROM public.nodaltra_agro_input_movements
     WHERE tenant_id=NEW.tenant_id
       AND location_id=NEW.location_id
       AND cost_entry_id=NEW.cost_entry_id
       AND movement_type='consumption';
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Agro input cost has no consumption movement' USING ERRCODE='23514';
    END IF;
    SELECT
      COALESCE(sum(allocated_amount_minor),0)::bigint,
      COALESCE(sum(allocated_amount_minor) FILTER (
        WHERE target_type=source_move.target_type
          AND production_unit_id IS NOT DISTINCT FROM source_move.production_unit_id
          AND production_cycle_id IS NOT DISTINCT FROM source_move.production_cycle_id
          AND production_lot_id IS NOT DISTINCT FROM source_move.production_lot_id
          AND herd_batch_id IS NOT DISTINCT FROM source_move.herd_batch_id
          AND animal_id IS NOT DISTINCT FROM source_move.animal_id
      ),0)::bigint
      INTO allocated,matching_allocated
      FROM public.nodaltra_agro_cost_allocations
     WHERE tenant_id=NEW.tenant_id
       AND location_id=NEW.location_id
       AND cost_entry_id=NEW.cost_entry_id
       AND allocation_type='allocation';
    IF allocated<>NEW.amount_minor OR matching_allocated<>NEW.amount_minor THEN
      RAISE EXCEPTION 'Agro input cost must be fully allocated to the production target recorded on its movement' USING ERRCODE='23514';
    END IF;
  ELSIF NEW.entry_type='reversal' AND NEW.reversal_of_entry_id IS NOT NULL THEN
    SELECT * INTO original_cost
      FROM public.nodaltra_agro_cost_entries
     WHERE tenant_id=NEW.tenant_id
       AND location_id=NEW.location_id
       AND cost_entry_id=NEW.reversal_of_entry_id;
    IF FOUND AND original_cost.source_type='agro_input_movement' THEN
      SELECT * INTO reversal_move
        FROM public.nodaltra_agro_input_movements
       WHERE tenant_id=NEW.tenant_id
         AND location_id=NEW.location_id
         AND cost_entry_id=NEW.cost_entry_id
         AND movement_type='reversal';
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Agro input cost reversal has no stock reversal movement' USING ERRCODE='23514';
      END IF;
      SELECT
        COALESCE(sum(allocated_amount_minor),0)::bigint,
        COALESCE(sum(allocated_amount_minor) FILTER (
          WHERE reversal_of_allocation_id IS NOT NULL
            AND target_type=reversal_move.target_type
            AND production_unit_id IS NOT DISTINCT FROM reversal_move.production_unit_id
            AND production_cycle_id IS NOT DISTINCT FROM reversal_move.production_cycle_id
            AND production_lot_id IS NOT DISTINCT FROM reversal_move.production_lot_id
            AND herd_batch_id IS NOT DISTINCT FROM reversal_move.herd_batch_id
            AND animal_id IS NOT DISTINCT FROM reversal_move.animal_id
        ),0)::bigint
        INTO allocated,matching_allocated
        FROM public.nodaltra_agro_cost_allocations
       WHERE tenant_id=NEW.tenant_id
         AND location_id=NEW.location_id
         AND cost_entry_id=NEW.cost_entry_id
         AND allocation_type='reversal';
      IF allocated<>NEW.amount_minor OR matching_allocated<>NEW.amount_minor THEN
        RAISE EXCEPTION 'Agro input cost reversal must fully reverse its production allocation' USING ERRCODE='23514';
      END IF;
    END IF;
  END IF;
  RETURN NULL;
END;
$function$;

CREATE CONSTRAINT TRIGGER nodaltra_agro_cost_input_allocation_check
AFTER INSERT ON public.nodaltra_agro_cost_entries
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_cost_verify_input_allocation();

ALTER TABLE public.nodaltra_agro_cost_entries
  DROP CONSTRAINT IF EXISTS nodaltra_agro_cost_entries_source_type_check;
ALTER TABLE public.nodaltra_agro_cost_entries
  ADD CONSTRAINT nodaltra_agro_cost_entries_source_type_check
  CHECK (source_type IN ('manual','external_document','feed_record','reversal','agro_input_movement'));

ALTER TABLE public.nodaltra_agro_cost_entries
  DROP CONSTRAINT IF EXISTS nodaltra_agro_cost_entries_cost_code_check;
ALTER TABLE public.nodaltra_agro_cost_entries
  ADD CONSTRAINT nodaltra_agro_cost_entries_cost_code_check
  CHECK (cost_code IN (
    'seed','fertilizer','crop_protection','feed','veterinary','medicine',
    'breeding','labor','family_labor','water','energy','fuel','machinery_rental',
    'machinery_depreciation','land_rent','land_opportunity','harvesting',
    'packaging','sorting','storage','cold_storage','transport','commission',
    'insurance','maintenance','financing','administration','other'
  ));

ALTER TABLE public.nodaltra_agro_input_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nodaltra_agro_input_items FORCE ROW LEVEL SECURITY;
ALTER TABLE public.nodaltra_agro_input_lots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nodaltra_agro_input_lots FORCE ROW LEVEL SECURITY;
ALTER TABLE public.nodaltra_agro_input_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nodaltra_agro_input_movements FORCE ROW LEVEL SECURITY;
ALTER TABLE public.nodaltra_agro_input_lot_status_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nodaltra_agro_input_lot_status_events FORCE ROW LEVEL SECURITY;

CREATE POLICY nodaltra_agro_input_items_scope
  ON public.nodaltra_agro_input_items
  USING (tenant_id=current_setting('app.tenant_id',true)
    AND location_id=current_setting('app.location_id',true))
  WITH CHECK (tenant_id=current_setting('app.tenant_id',true)
    AND location_id=current_setting('app.location_id',true));

CREATE POLICY nodaltra_agro_input_lots_scope
  ON public.nodaltra_agro_input_lots
  USING (tenant_id=current_setting('app.tenant_id',true)
    AND location_id=current_setting('app.location_id',true))
  WITH CHECK (tenant_id=current_setting('app.tenant_id',true)
    AND location_id=current_setting('app.location_id',true));

CREATE POLICY nodaltra_agro_input_movements_scope
  ON public.nodaltra_agro_input_movements
  USING (tenant_id=current_setting('app.tenant_id',true)
    AND location_id=current_setting('app.location_id',true))
  WITH CHECK (tenant_id=current_setting('app.tenant_id',true)
    AND location_id=current_setting('app.location_id',true));

CREATE POLICY nodaltra_agro_input_status_scope
  ON public.nodaltra_agro_input_lot_status_events
  USING (tenant_id=current_setting('app.tenant_id',true)
    AND location_id=current_setting('app.location_id',true))
  WITH CHECK (tenant_id=current_setting('app.tenant_id',true)
    AND location_id=current_setting('app.location_id',true));

REVOKE ALL PRIVILEGES ON TABLE
  public.nodaltra_agro_input_items,
  public.nodaltra_agro_input_lots,
  public.nodaltra_agro_input_movements,
  public.nodaltra_agro_input_lot_status_events
FROM PUBLIC,anon,authenticated,nodaltra_app;

GRANT SELECT,INSERT,UPDATE ON TABLE public.nodaltra_agro_input_items TO nodaltra_app;
GRANT SELECT,INSERT ON TABLE
  public.nodaltra_agro_input_lots,
  public.nodaltra_agro_input_movements,
  public.nodaltra_agro_input_lot_status_events
TO nodaltra_app;

DO $roles$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='nodaltra_app') THEN
    GRANT USAGE ON SCHEMA public TO nodaltra_app;
  END IF;
END
$roles$;

REVOKE ALL ON FUNCTION public.nodaltra_agro_input_lot_guard_insert() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.nodaltra_agro_input_status_guard_insert() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.nodaltra_agro_input_reject_mutation() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.nodaltra_agro_input_guard_movement_insert() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.nodaltra_agro_supplier_item_guard() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.nodaltra_agro_purchase_line_input_guard() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.nodaltra_agro_receipt_line_inspection_guard() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.nodaltra_agro_input_reject_receipt_source_mutation() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.nodaltra_agro_input_purchase_line_snapshot_guard() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.nodaltra_agro_input_purchase_header_guard() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.nodaltra_agro_input_item_semantic_guard() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.nodaltra_agro_guard_linked_receipt_mutation() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.nodaltra_agro_purchase_line_guard_after_receipt() FROM PUBLIC,anon,authenticated;

REVOKE ALL ON FUNCTION public.nodaltra_agro_cost_guard_input_source() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.nodaltra_agro_cost_verify_input_allocation() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.nodaltra_agro_supplier_item_guard() FROM PUBLIC,anon,authenticated;

UPDATE public.nodaltra_roles
   SET template_version=6
 WHERE is_system=true
   AND template_version<6;

INSERT INTO public.nodaltra_roles(tenant_id,role_id,code,name,is_system,template_version)
SELECT t.tenant_id,gen_random_uuid(),'agro_input_storekeeper','Almacenista de insumos Agro',true,6
  FROM public.nodaltra_tenants t
ON CONFLICT (tenant_id,code) DO NOTHING;

INSERT INTO public.nodaltra_roles(tenant_id,role_id,code,name,is_system,template_version)
SELECT t.tenant_id,gen_random_uuid(),'agro_input_controller','Controlador de almacén Agro',true,6
  FROM public.nodaltra_tenants t
ON CONFLICT (tenant_id,code) DO NOTHING;

INSERT INTO public.nodaltra_role_permissions(tenant_id,role_id,permission_code)
SELECT r.tenant_id,r.role_id,p.permission_code
  FROM public.nodaltra_roles r
  CROSS JOIN (VALUES
    ('agro.inventory.read'),('agro.inventory.item.manage'),
    ('agro.inventory.receive'),('agro.inventory.issue'),
    ('agro.inventory.adjust'),('agro.inventory.quarantine'),
    ('agro.cost.capture')
  ) AS p(permission_code)
 WHERE r.is_system=true
   AND r.code IN ('owner','manager')
ON CONFLICT DO NOTHING;

DELETE FROM public.nodaltra_role_permissions rp
 USING public.nodaltra_roles r
 WHERE rp.tenant_id=r.tenant_id
   AND rp.role_id=r.role_id
   AND r.is_system=true
   AND r.code='agro_input_storekeeper'
   AND rp.permission_code='agro.cost.capture';

INSERT INTO public.nodaltra_role_permissions(tenant_id,role_id,permission_code)
SELECT r.tenant_id,r.role_id,p.permission_code
  FROM public.nodaltra_roles r
  CROSS JOIN (VALUES
    ('agro.inventory.read'),('agro.inventory.receive'),
    ('agro.inventory.issue')
  ) AS p(permission_code)
 WHERE r.is_system=true
   AND r.code='agro_input_storekeeper'
ON CONFLICT DO NOTHING;

INSERT INTO public.nodaltra_role_permissions(tenant_id,role_id,permission_code)
SELECT r.tenant_id,r.role_id,p.permission_code
  FROM public.nodaltra_roles r
  CROSS JOIN (VALUES
    ('agro.inventory.read'),('agro.inventory.item.manage'),
    ('agro.inventory.adjust'),('agro.inventory.quarantine')
  ) AS p(permission_code)
 WHERE r.is_system=true
   AND r.code='agro_input_controller'
ON CONFLICT DO NOTHING;

COMMENT ON TABLE public.nodaltra_agro_input_items IS
  'Tenant/location scoped catalogue of agricultural and livestock inputs; separate from legacy recipe ingredients and harvested product lots.';
COMMENT ON TABLE public.nodaltra_agro_input_lots IS
  'Immutable supplier-received input lots. On-hand quantity and value are derived from append-only movement events.';
COMMENT ON TABLE public.nodaltra_agro_input_movements IS
  'Append-only receipt, consumption, waste, adjustment and reversal events; consumption events are the sole source of Agro production cost entries.';
COMMENT ON TABLE public.nodaltra_agro_input_lot_status_events IS
  'Append-only quarantine, release, block, recall and disposal state history for Agro input lots.';
);

ALTER TABLE public.nodaltra_supplier_items
  ADD CONSTRAINT nodaltra_supplier_items_agro_input_fk
  FOREIGN KEY (tenant_id,location_id,agro_input_item_id)
  REFERENCES public.nodaltra_agro_input_items(tenant_id,location_id,input_item_id)
  ON DELETE RESTRICT;

ALTER TABLE public.nodaltra_purchase_order_lines
  ADD COLUMN IF NOT EXISTS agro_input_item_id uuid,
  ADD COLUMN IF NOT EXISTS agro_input_quantity_per_purchase_unit numeric(18,6),
  ADD COLUMN IF NOT EXISTS agro_input_base_unit_snapshot text;

ALTER TABLE public.nodaltra_purchase_order_lines
  ADD CONSTRAINT nodaltra_po_lines_agro_input_fk
  FOREIGN KEY (tenant_id,location_id,agro_input_item_id)
  REFERENCES public.nodaltra_agro_input_items(tenant_id,location_id,input_item_id)
  ON DELETE RESTRICT;

ALTER TABLE public.nodaltra_purchase_order_lines
  ADD CONSTRAINT nodaltra_po_lines_agro_input_snapshot_check
  CHECK (
    (agro_input_item_id IS NULL AND agro_input_quantity_per_purchase_unit IS NULL AND agro_input_base_unit_snapshot IS NULL)
    OR
    (agro_input_item_id IS NOT NULL
      AND agro_input_quantity_per_purchase_unit IS NOT NULL
      AND agro_input_quantity_per_purchase_unit > 0
      AND agro_input_base_unit_snapshot IN ('g','kg','ml','l','unit')
      AND inventory_ingredient_id IS NULL)
  );

CREATE OR REPLACE FUNCTION public.nodaltra_agro_purchase_line_input_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  item public.nodaltra_agro_input_items%ROWTYPE;
  supplier_item public.nodaltra_supplier_items%ROWTYPE;
BEGIN
  IF NEW.agro_input_item_id IS NULL THEN
    IF NEW.agro_input_quantity_per_purchase_unit IS NOT NULL
       OR NEW.agro_input_base_unit_snapshot IS NOT NULL THEN
      RAISE EXCEPTION 'Agro purchase line snapshot requires an Agro input item' USING ERRCODE='23514';
    END IF;
    IF NEW.supplier_item_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.nodaltra_supplier_items
       WHERE tenant_id=NEW.tenant_id
         AND location_id=NEW.location_id
         AND supplier_item_id=NEW.supplier_item_id
         AND agro_input_item_id IS NOT NULL
    ) THEN
      RAISE EXCEPTION 'An Agro-linked supplier SKU cannot enter the generic ingredient inventory path' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.inventory_ingredient_id IS NOT NULL OR NEW.supplier_item_id IS NULL THEN
    RAISE EXCEPTION 'Agro purchase lines require one linked supplier SKU and cannot also use generic inventory' USING ERRCODE='23514';
  END IF;

  SELECT * INTO item
    FROM public.nodaltra_agro_input_items
   WHERE tenant_id=NEW.tenant_id
     AND location_id=NEW.location_id
     AND input_item_id=NEW.agro_input_item_id
     AND status='active';
  IF NOT FOUND OR item.base_unit<>NEW.agro_input_base_unit_snapshot THEN
    RAISE EXCEPTION 'Agro purchase line requires an active input item with matching base unit' USING ERRCODE='23514';
  END IF;

  SELECT * INTO supplier_item
    FROM public.nodaltra_supplier_items
   WHERE tenant_id=NEW.tenant_id
     AND location_id=NEW.location_id
     AND supplier_item_id=NEW.supplier_item_id
     AND status='active';
  IF NOT FOUND
     OR supplier_item.agro_input_item_id IS DISTINCT FROM NEW.agro_input_item_id
     OR supplier_item.base_unit<>NEW.agro_input_base_unit_snapshot
     OR supplier_item.inventory_quantity_per_purchase_unit<>NEW.agro_input_quantity_per_purchase_unit
     OR NEW.inventory_quantity_per_purchase_unit<>NEW.agro_input_quantity_per_purchase_unit THEN
    RAISE EXCEPTION 'Agro purchase line must freeze the linked supplier SKU, base unit and conversion factor' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE TRIGGER nodaltra_agro_purchase_line_input_guard
BEFORE INSERT OR UPDATE ON public.nodaltra_purchase_order_lines
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_purchase_line_input_guard();

ALTER TABLE public.nodaltra_goods_receipt_lines
  ADD COLUMN IF NOT EXISTS supplier_lot_code text,
  ADD COLUMN IF NOT EXISTS manufactured_on date,
  ADD COLUMN IF NOT EXISTS expires_on date,
  ADD COLUMN IF NOT EXISTS storage_area text,
  ADD COLUMN IF NOT EXISTS inspection_status text NOT NULL DEFAULT 'quarantined',
  ADD COLUMN IF NOT EXISTS certificate_reference text;

ALTER TABLE public.nodaltra_goods_receipt_lines
  ADD CONSTRAINT nodaltra_goods_receipt_lines_agro_inspection_check
  CHECK (inspection_status IN ('accepted','quarantined','rejected'));

ALTER TABLE public.nodaltra_goods_receipt_lines
  ADD CONSTRAINT nodaltra_goods_receipt_lines_agro_dates_check
    CHECK (expires_on IS NULL OR manufactured_on IS NULL OR expires_on>=manufactured_on),
  ADD CONSTRAINT nodaltra_goods_receipt_lines_agro_rejected_quantity_check
    CHECK (inspection_status<>'rejected' OR accepted_quantity=0),
  ADD CONSTRAINT nodaltra_goods_receipt_lines_agro_accepted_quantity_check
    CHECK (inspection_status='rejected' OR accepted_quantity>0);

ALTER TABLE public.nodaltra_goods_receipt_lines
  ADD CONSTRAINT nodaltra_goods_receipt_lines_agro_lot_ref_check
  CHECK (
    supplier_lot_code IS NULL OR length(trim(supplier_lot_code)) BETWEEN 1 AND 120
  );

ALTER TABLE public.nodaltra_goods_receipt_lines
  ADD CONSTRAINT nodaltra_goods_receipt_lines_agro_storage_check
  CHECK (storage_area IS NULL OR length(trim(storage_area)) BETWEEN 1 AND 120);

ALTER TABLE public.nodaltra_goods_receipt_lines
  ADD CONSTRAINT nodaltra_goods_receipt_lines_agro_certificate_check
  CHECK (certificate_reference IS NULL OR length(trim(certificate_reference)) BETWEEN 1 AND 180);

CREATE OR REPLACE FUNCTION public.nodaltra_agro_receipt_line_inspection_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  agro_input_item uuid;
BEGIN
  IF NEW.accepted_quantity>0 AND NEW.rejected_quantity>0 THEN
    SELECT agro_input_item_id INTO agro_input_item
      FROM public.nodaltra_purchase_order_lines
     WHERE tenant_id=NEW.tenant_id
       AND location_id=NEW.location_id
       AND purchase_order_id=NEW.purchase_order_id
       AND line_id=NEW.purchase_order_line_id;
    IF agro_input_item IS NOT NULL AND NEW.inspection_status<>'quarantined' THEN
      RAISE EXCEPTION 'Partially rejected Agro input receipts must be quarantined'
        USING ERRCODE='23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

CREATE TRIGGER nodaltra_agro_receipt_line_inspection_guard
BEFORE INSERT OR UPDATE ON public.nodaltra_goods_receipt_lines
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_receipt_line_inspection_guard();

CREATE TABLE public.nodaltra_agro_input_lots (
  tenant_id text NOT NULL,
  location_id text NOT NULL,
  input_lot_id uuid NOT NULL,
  lot_code text NOT NULL CHECK (length(trim(lot_code)) BETWEEN 1 AND 100),
  input_item_id uuid NOT NULL,
  supplier_id uuid NOT NULL,
  receipt_id uuid NOT NULL,
  receipt_line_id uuid NOT NULL,
  purchase_order_id uuid NOT NULL,
  purchase_order_line_id uuid NOT NULL,
  supplier_lot_code text CHECK (supplier_lot_code IS NULL OR length(trim(supplier_lot_code))<=120),
  manufactured_on date,
  expires_on date,
  received_at timestamptz NOT NULL DEFAULT now(),
  storage_area text CHECK (storage_area IS NULL OR length(trim(storage_area))<=120),
  purchase_quantity numeric(18,6) NOT NULL CHECK (purchase_quantity>0),
  purchase_unit text NOT NULL CHECK (length(trim(purchase_unit)) BETWEEN 1 AND 40),
  quantity_per_purchase_unit numeric(18,6) NOT NULL CHECK (quantity_per_purchase_unit>0),
  quantity_received numeric(20,6) NOT NULL CHECK (quantity_received>0),
  base_unit text NOT NULL CHECK (base_unit IN ('g','kg','ml','l','unit')),
  acquisition_value_minor bigint NOT NULL CHECK (acquisition_value_minor>=0),
  currency char(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  initial_status text NOT NULL CHECK (initial_status IN ('available','quarantined')),
  certificate_reference text CHECK (certificate_reference IS NULL OR length(certificate_reference)<=180),
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,location_id,input_lot_id),
  UNIQUE (tenant_id,location_id,lot_code),
  UNIQUE (tenant_id,location_id,receipt_id,receipt_line_id),
  FOREIGN KEY (tenant_id,location_id,input_item_id)
    REFERENCES public.nodaltra_agro_input_items(tenant_id,location_id,input_item_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,location_id,supplier_id)
    REFERENCES public.nodaltra_supplier_accounts(tenant_id,location_id,supplier_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,location_id,receipt_id,receipt_line_id)
    REFERENCES public.nodaltra_goods_receipt_lines(tenant_id,location_id,receipt_id,receipt_line_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,location_id,purchase_order_id,purchase_order_line_id)
    REFERENCES public.nodaltra_purchase_order_lines(tenant_id,location_id,purchase_order_id,line_id) ON DELETE RESTRICT,
  CHECK (expires_on IS NULL OR manufactured_on IS NULL OR expires_on>=manufactured_on)
);

CREATE INDEX nodaltra_agro_input_lots_item_received
  ON public.nodaltra_agro_input_lots(tenant_id,location_id,input_item_id,received_at,input_lot_id);

CREATE INDEX nodaltra_agro_input_lots_expiry
  ON public.nodaltra_agro_input_lots(tenant_id,location_id,input_item_id,expires_on,received_at)
  WHERE expires_on IS NOT NULL;

CREATE TABLE public.nodaltra_agro_input_movements (
  tenant_id text NOT NULL,
  location_id text NOT NULL,
  movement_id uuid NOT NULL,
  input_lot_id uuid NOT NULL,
  movement_type text NOT NULL CHECK (movement_type IN (
    'receipt','consumption','waste','adjustment_in','adjustment_out','reversal'
  )),
  quantity_delta numeric(20,6) NOT NULL CHECK (quantity_delta<>0),
  value_delta_minor bigint NOT NULL,
  currency char(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  cost_entry_id uuid,
  target_type text CHECK (target_type IN ('production_unit','production_cycle','production_lot','herd_batch','animal')),
  production_unit_id uuid,
  production_cycle_id uuid,
  production_lot_id uuid,
  herd_batch_id uuid,
  animal_id uuid,
  reversal_of_movement_id uuid,
  source_type text NOT NULL CHECK (source_type IN (
    'goods_receipt_line','consumption_request','manual_adjustment','movement_reversal'
  )),
  source_id text NOT NULL CHECK (length(trim(source_id)) BETWEEN 1 AND 180),
  source_component text NOT NULL DEFAULT 'primary' CHECK (length(trim(source_component)) BETWEEN 1 AND 80),
  reference_note text CHECK (reference_note IS NULL OR length(reference_note)<=500),
  idempotency_key text NOT NULL CHECK (length(trim(idempotency_key)) BETWEEN 12 AND 180),
  request_sha256 char(64) NOT NULL CHECK (request_sha256 ~ '^[a-f0-9]{64}$'),
  actor_id uuid NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,location_id,movement_id),
  UNIQUE (tenant_id,location_id,idempotency_key),
  UNIQUE (tenant_id,location_id,cost_entry_id),
  FOREIGN KEY (tenant_id,location_id,input_lot_id)
    REFERENCES public.nodaltra_agro_input_lots(tenant_id,location_id,input_lot_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,location_id,cost_entry_id)
    REFERENCES public.nodaltra_agro_cost_entries(tenant_id,location_id,cost_entry_id)
    ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED,
  FOREIGN KEY (tenant_id,location_id,reversal_of_movement_id)
    REFERENCES public.nodaltra_agro_input_movements(tenant_id,location_id,movement_id) ON DELETE RESTRICT,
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
    (movement_type IN ('receipt','adjustment_in','reversal') AND quantity_delta>0 AND value_delta_minor>=0)
    OR
    (movement_type IN ('consumption','waste','adjustment_out') AND quantity_delta<0 AND value_delta_minor<=0)
  ),
  CHECK (
    (movement_type IN ('consumption','reversal') AND target_type IS NOT NULL
      AND num_nonnulls(production_unit_id,production_cycle_id,production_lot_id,herd_batch_id,animal_id)=1)
    OR
    (movement_type NOT IN ('consumption','reversal') AND target_type IS NULL
      AND num_nonnulls(production_unit_id,production_cycle_id,production_lot_id,herd_batch_id,animal_id)=0)
  ),
  CHECK (
    (target_type='production_unit' AND production_unit_id IS NOT NULL AND num_nonnulls(production_cycle_id,production_lot_id,herd_batch_id,animal_id)=0)
    OR (target_type='production_cycle' AND production_cycle_id IS NOT NULL AND num_nonnulls(production_unit_id,production_lot_id,herd_batch_id,animal_id)=0)
    OR (target_type='production_lot' AND production_lot_id IS NOT NULL AND num_nonnulls(production_unit_id,production_cycle_id,herd_batch_id,animal_id)=0)
    OR (target_type='herd_batch' AND herd_batch_id IS NOT NULL AND num_nonnulls(production_unit_id,production_cycle_id,production_lot_id,animal_id)=0)
    OR (target_type='animal' AND animal_id IS NOT NULL AND num_nonnulls(production_unit_id,production_cycle_id,production_lot_id,herd_batch_id)=0)
    OR (target_type IS NULL AND num_nonnulls(production_unit_id,production_cycle_id,production_lot_id,herd_batch_id,animal_id)=0)
  ),
  CHECK ((movement_type IN ('consumption','reversal') AND reversal_of_movement_id IS NULL)
    OR (movement_type<>'reversal' AND reversal_of_movement_id IS NULL)
    OR (movement_type='reversal' AND reversal_of_movement_id IS NOT NULL)),
  CHECK ((movement_type='consumption' AND (cost_entry_id IS NOT NULL OR value_delta_minor=0))
    OR (movement_type='reversal' AND (cost_entry_id IS NOT NULL OR value_delta_minor=0))
    OR (movement_type NOT IN ('consumption','reversal') AND cost_entry_id IS NULL))
);

CREATE UNIQUE INDEX nodaltra_agro_input_movement_source_once
  ON public.nodaltra_agro_input_movements(tenant_id,location_id,source_type,source_id,source_component)
  WHERE movement_type='receipt';

CREATE UNIQUE INDEX nodaltra_agro_input_movement_reversal_once
  ON public.nodaltra_agro_input_movements(tenant_id,location_id,reversal_of_movement_id)
  WHERE reversal_of_movement_id IS NOT NULL;

CREATE UNIQUE INDEX nodaltra_agro_input_consumption_source_once
  ON public.nodaltra_agro_input_movements(tenant_id,location_id,source_type,source_id,source_component)
  WHERE movement_type='consumption' AND source_type='consumption_request';

CREATE INDEX nodaltra_agro_input_movements_lot_time
  ON public.nodaltra_agro_input_movements(tenant_id,location_id,input_lot_id,occurred_at,movement_id);

CREATE TABLE public.nodaltra_agro_input_lot_status_events (
  tenant_id text NOT NULL,
  location_id text NOT NULL,
  status_event_id uuid NOT NULL,
  input_lot_id uuid NOT NULL,
  status text NOT NULL CHECK (status IN ('available','quarantined','blocked','recalled','disposed')),
  reason text NOT NULL CHECK (length(trim(reason)) BETWEEN 1 AND 500),
  evidence_type text CHECK (evidence_type IS NULL OR evidence_type IN (
    'invoice','receipt','work_log','measurement','photo_reference','laboratory_report','certificate','other'
  )),
  evidence_reference text CHECK (evidence_reference IS NULL OR length(trim(evidence_reference))<=240),
  idempotency_key text NOT NULL CHECK (length(trim(idempotency_key)) BETWEEN 12 AND 180),
  request_sha256 char(64) NOT NULL CHECK (request_sha256 ~ '^[a-f0-9]{64}$'),
  actor_id uuid NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,location_id,status_event_id),
  UNIQUE (tenant_id,location_id,idempotency_key),
  FOREIGN KEY (tenant_id,location_id,input_lot_id)
    REFERENCES public.nodaltra_agro_input_lots(tenant_id,location_id,input_lot_id) ON DELETE RESTRICT
);

CREATE INDEX nodaltra_agro_input_lot_status_latest
  ON public.nodaltra_agro_input_lot_status_events(tenant_id,location_id,input_lot_id,occurred_at DESC,status_event_id DESC);

CREATE OR REPLACE FUNCTION public.nodaltra_agro_input_lot_guard_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  line_row public.nodaltra_purchase_order_lines%ROWTYPE;
  receipt_row public.nodaltra_goods_receipt_lines%ROWTYPE;
  receipt_doc public.nodaltra_goods_receipts%ROWTYPE;
  po_supplier uuid;
  po_currency char(3);
  item_row public.nodaltra_agro_input_items%ROWTYPE;
BEGIN
  IF NEW.tenant_id IS DISTINCT FROM current_setting('app.tenant_id',true)
     OR NEW.location_id IS DISTINCT FROM current_setting('app.location_id',true)
     OR NEW.created_by::text IS DISTINCT FROM current_setting('app.user_id',true) THEN
    RAISE EXCEPTION 'Agro input lot scope/actor mismatch' USING ERRCODE='42501';
  END IF;

  SELECT * INTO line_row
    FROM public.nodaltra_purchase_order_lines
   WHERE tenant_id=NEW.tenant_id
     AND location_id=NEW.location_id
     AND purchase_order_id=NEW.purchase_order_id
     AND line_id=NEW.purchase_order_line_id;
  IF NOT FOUND OR line_row.agro_input_item_id<>NEW.input_item_id
     OR line_row.agro_input_base_unit_snapshot<>NEW.base_unit
     OR line_row.agro_input_quantity_per_purchase_unit<>NEW.quantity_per_purchase_unit THEN
    RAISE EXCEPTION 'Agro input lot must match its purchase order line and frozen unit conversion' USING ERRCODE='23514';
  END IF;

  SELECT p.supplier_id,p.currency INTO po_supplier,po_currency
    FROM public.nodaltra_purchase_orders p
   WHERE p.tenant_id=NEW.tenant_id
     AND p.location_id=NEW.location_id
     AND p.purchase_order_id=NEW.purchase_order_id;
  IF po_supplier IS DISTINCT FROM NEW.supplier_id THEN
    RAISE EXCEPTION 'Agro input lot supplier must match the purchase order supplier' USING ERRCODE='23514';
  END IF;

  SELECT * INTO receipt_row
    FROM public.nodaltra_goods_receipt_lines
   WHERE tenant_id=NEW.tenant_id
     AND location_id=NEW.location_id
     AND receipt_id=NEW.receipt_id
     AND receipt_line_id=NEW.receipt_line_id;
  IF NOT FOUND OR receipt_row.purchase_order_id<>NEW.purchase_order_id
     OR receipt_row.purchase_order_line_id<>NEW.purchase_order_line_id
     OR receipt_row.accepted_quantity<=0
     OR NEW.purchase_quantity<>receipt_row.accepted_quantity
     OR NEW.quantity_received<>round(receipt_row.accepted_quantity*NEW.quantity_per_purchase_unit,6)
     OR NEW.acquisition_value_minor<>round(receipt_row.accepted_quantity*receipt_row.unit_cost_minor)::bigint
     OR NEW.supplier_lot_code IS DISTINCT FROM receipt_row.supplier_lot_code
     OR NEW.expires_on IS DISTINCT FROM receipt_row.expires_on
     OR NEW.manufactured_on IS DISTINCT FROM receipt_row.manufactured_on
     OR NEW.storage_area IS DISTINCT FROM receipt_row.storage_area
     OR NEW.certificate_reference IS DISTINCT FROM receipt_row.certificate_reference
     OR receipt_row.inspection_status='rejected'
     OR po_currency IS DISTINCT FROM NEW.currency
     OR (receipt_row.inspection_status='quarantined' AND NEW.initial_status<>'quarantined')
     OR (receipt_row.inspection_status='accepted' AND NEW.initial_status<>'available') THEN
    RAISE EXCEPTION 'Agro input lot quantity, value and supplier lot must match accepted receipt line' USING ERRCODE='23514';
  END IF;

  SELECT * INTO receipt_doc
    FROM public.nodaltra_goods_receipts
   WHERE tenant_id=NEW.tenant_id
     AND location_id=NEW.location_id
     AND receipt_id=NEW.receipt_id;
  IF NOT FOUND OR receipt_doc.purchase_order_id<>NEW.purchase_order_id
     OR receipt_doc.received_by<>NEW.created_by THEN
    RAISE EXCEPTION 'Agro input lot receipt document and receiving actor must match' USING ERRCODE='23503';
  END IF;

  SELECT * INTO item_row
    FROM public.nodaltra_agro_input_items
   WHERE tenant_id=NEW.tenant_id
     AND location_id=NEW.location_id
     AND input_item_id=NEW.input_item_id;
  IF NOT FOUND OR item_row.status<>'active' OR item_row.base_unit<>NEW.base_unit THEN
    RAISE EXCEPTION 'Agro input lot item is inactive or base unit mismatched' USING ERRCODE='23514';
  END IF;
  IF receipt_row.inspection_status NOT IN ('accepted','quarantined') THEN
    RAISE EXCEPTION 'Only accepted or quarantined receipts can create an Agro input lot' USING ERRCODE='23514';
  END IF;
  IF item_row.requires_supplier_batch AND NEW.supplier_lot_code IS NULL THEN
    RAISE EXCEPTION 'Supplier batch code is required for this input item' USING ERRCODE='23514';
  END IF;
  IF item_row.expiry_required AND NEW.expires_on IS NULL THEN
    RAISE EXCEPTION 'Expiry date is required for this input item' USING ERRCODE='23514';
  END IF;
  IF NEW.expires_on IS NOT NULL AND NEW.expires_on<current_date THEN
    RAISE EXCEPTION 'Expired input lot cannot be received into usable stock' USING ERRCODE='23514';
  END IF;

  RETURN NEW;
END;
$function$;

CREATE TRIGGER nodaltra_agro_input_lot_guard
BEFORE INSERT ON public.nodaltra_agro_input_lots
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_input_lot_guard_insert();

CREATE OR REPLACE FUNCTION public.nodaltra_agro_input_reject_receipt_source_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  source_receipt uuid;
  source_line uuid;
  source_tenant text;
  source_location text;
BEGIN
  IF TG_OP='DELETE' THEN
    source_receipt:=OLD.receipt_id;
    source_tenant:=OLD.tenant_id;
    source_location:=OLD.location_id;
    IF TG_TABLE_NAME='nodaltra_goods_receipt_lines' THEN
      source_line:=OLD.receipt_line_id;
    END IF;
  ELSE
    source_receipt:=NEW.receipt_id;
    source_tenant:=NEW.tenant_id;
    source_location:=NEW.location_id;
    IF TG_TABLE_NAME='nodaltra_goods_receipt_lines' THEN
      source_line:=NEW.receipt_line_id;
    END IF;
  END IF;

  IF TG_TABLE_NAME='nodaltra_goods_receipt_lines' THEN
    IF EXISTS (
      SELECT 1 FROM public.nodaltra_agro_input_lots
       WHERE tenant_id=source_tenant
         AND location_id=source_location
         AND receipt_id=source_receipt
         AND receipt_line_id=source_line
    ) THEN
      RAISE EXCEPTION 'Agro input receipt line is immutable after lot creation'
        USING ERRCODE='55000';
    END IF;
  ELSIF TG_TABLE_NAME='nodaltra_goods_receipts' THEN
    IF EXISTS (
      SELECT 1 FROM public.nodaltra_agro_input_lots
       WHERE tenant_id=source_tenant
         AND location_id=source_location
         AND receipt_id=source_receipt
    ) THEN
      RAISE EXCEPTION 'Agro input receipt document is immutable after lot creation'
        USING ERRCODE='55000';
    END IF;
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$function$;

CREATE TRIGGER nodaltra_agro_input_receipt_line_source_immutable
BEFORE UPDATE OR DELETE ON public.nodaltra_goods_receipt_lines
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_input_reject_receipt_source_mutation();

CREATE TRIGGER nodaltra_agro_input_receipt_source_immutable
BEFORE UPDATE OR DELETE ON public.nodaltra_goods_receipts
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_input_reject_receipt_source_mutation();

CREATE OR REPLACE FUNCTION public.nodaltra_agro_input_purchase_line_snapshot_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$
BEGIN
  IF TG_OP='DELETE' THEN
    IF EXISTS (
      SELECT 1 FROM public.nodaltra_agro_input_lots
       WHERE tenant_id=OLD.tenant_id
         AND location_id=OLD.location_id
         AND purchase_order_id=OLD.purchase_order_id
         AND purchase_order_line_id=OLD.line_id
    ) THEN
      RAISE EXCEPTION 'Agro purchase line is immutable after receipt lot creation'
        USING ERRCODE='55000';
    END IF;
    RETURN OLD;
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.nodaltra_agro_input_lots
     WHERE tenant_id=OLD.tenant_id
       AND location_id=OLD.location_id
       AND purchase_order_id=OLD.purchase_order_id
       AND purchase_order_line_id=OLD.line_id
  ) AND (
       NEW.purchase_order_id IS DISTINCT FROM OLD.purchase_order_id
       OR NEW.line_id IS DISTINCT FROM OLD.line_id
       OR NEW.supplier_item_id IS DISTINCT FROM OLD.supplier_item_id
       OR NEW.sku_snapshot IS DISTINCT FROM OLD.sku_snapshot
       OR NEW.name_snapshot IS DISTINCT FROM OLD.name_snapshot
       OR NEW.quantity_ordered IS DISTINCT FROM OLD.quantity_ordered
       OR NEW.purchase_unit IS DISTINCT FROM OLD.purchase_unit
       OR NEW.inventory_ingredient_id IS DISTINCT FROM OLD.inventory_ingredient_id
       OR NEW.inventory_quantity_per_purchase_unit IS DISTINCT FROM OLD.inventory_quantity_per_purchase_unit
       OR NEW.unit_price_minor IS DISTINCT FROM OLD.unit_price_minor
       OR NEW.line_total_minor IS DISTINCT FROM OLD.line_total_minor
       OR NEW.agro_input_item_id IS DISTINCT FROM OLD.agro_input_item_id
       OR NEW.agro_input_quantity_per_purchase_unit IS DISTINCT FROM OLD.agro_input_quantity_per_purchase_unit
       OR NEW.agro_input_base_unit_snapshot IS DISTINCT FROM OLD.agro_input_base_unit_snapshot
  ) THEN
    RAISE EXCEPTION 'Agro purchase line valuation and unit snapshot are immutable after receipt lot creation'
      USING ERRCODE='55000';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE TRIGGER nodaltra_agro_input_purchase_line_snapshot_immutable
BEFORE UPDATE OR DELETE ON public.nodaltra_purchase_order_lines
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_input_purchase_line_snapshot_guard();

CREATE OR REPLACE FUNCTION public.nodaltra_agro_input_purchase_header_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$
BEGIN
  IF TG_OP='DELETE' THEN
    IF EXISTS (
      SELECT 1 FROM public.nodaltra_agro_input_lots
       WHERE tenant_id=OLD.tenant_id
         AND location_id=OLD.location_id
         AND purchase_order_id=OLD.purchase_order_id
    ) THEN
      RAISE EXCEPTION 'Agro purchase order is immutable after input lot receipt'
        USING ERRCODE='55000';
    END IF;
    RETURN OLD;
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.nodaltra_agro_input_lots
     WHERE tenant_id=OLD.tenant_id
       AND location_id=OLD.location_id
       AND purchase_order_id=OLD.purchase_order_id
  ) AND (
    NEW.purchase_order_id IS DISTINCT FROM OLD.purchase_order_id
    OR NEW.supplier_id IS DISTINCT FROM OLD.supplier_id
    OR NEW.currency IS DISTINCT FROM OLD.currency
  ) THEN
    RAISE EXCEPTION 'Agro purchase supplier and currency are immutable after input lot receipt'
      USING ERRCODE='55000';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE TRIGGER nodaltra_agro_input_purchase_header_immutable
BEFORE UPDATE OR DELETE ON public.nodaltra_purchase_orders
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_input_purchase_header_guard();

CREATE OR REPLACE FUNCTION public.nodaltra_agro_input_item_semantic_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$
BEGIN
  IF (
    NEW.input_category IS DISTINCT FROM OLD.input_category
    OR NEW.domain IS DISTINCT FROM OLD.domain
    OR NEW.base_unit IS DISTINCT FROM OLD.base_unit
  ) AND EXISTS (
    SELECT 1
      FROM public.nodaltra_agro_input_lots
     WHERE tenant_id=OLD.tenant_id
       AND location_id=OLD.location_id
       AND input_item_id=OLD.input_item_id
  ) THEN
    RAISE EXCEPTION 'Agro input category, domain and base unit are immutable after first receipt'
      USING ERRCODE='55000';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE TRIGGER nodaltra_agro_input_item_semantic_immutable
BEFORE UPDATE OF input_category,domain,base_unit
ON public.nodaltra_agro_input_items
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_input_item_semantic_guard();

CREATE OR REPLACE FUNCTION public.nodaltra_agro_input_reject_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$
BEGIN
  RAISE EXCEPTION 'NODALTRA Agro input inventory events are append-only; record a compensating event'
    USING ERRCODE='55000';
END;
$function$;

CREATE TRIGGER nodaltra_agro_input_lots_no_update
BEFORE UPDATE OR DELETE ON public.nodaltra_agro_input_lots
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_input_reject_mutation();

CREATE OR REPLACE FUNCTION public.nodaltra_agro_input_status_guard_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  lot_row public.nodaltra_agro_input_lots%ROWTYPE;
  previous_status text;
  previous_occurred_at timestamptz;
  allowed boolean:=false;
BEGIN
  IF NEW.tenant_id IS DISTINCT FROM current_setting('app.tenant_id',true)
     OR NEW.location_id IS DISTINCT FROM current_setting('app.location_id',true)
     OR NEW.actor_id::text IS DISTINCT FROM current_setting('app.user_id',true) THEN
    RAISE EXCEPTION 'Agro input lot status scope/actor mismatch' USING ERRCODE='42501';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(
    'nodaltra_agro_input_lot:' || NEW.tenant_id || ':' || NEW.location_id || ':' || NEW.input_lot_id::text,
    0
  ));

  SELECT * INTO lot_row
    FROM public.nodaltra_agro_input_lots
   WHERE tenant_id=NEW.tenant_id
     AND location_id=NEW.location_id
     AND input_lot_id=NEW.input_lot_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Agro input lot does not exist in this location' USING ERRCODE='23503';
  END IF;

  SELECT status,occurred_at INTO previous_status,previous_occurred_at
    FROM public.nodaltra_agro_input_lot_status_events
   WHERE tenant_id=NEW.tenant_id
     AND location_id=NEW.location_id
     AND input_lot_id=NEW.input_lot_id
   ORDER BY occurred_at DESC,status_event_id DESC
   LIMIT 1;
  previous_status:=COALESCE(previous_status,lot_row.initial_status);
  IF NEW.occurred_at>now()+interval '5 minutes' THEN
    RAISE EXCEPTION 'Agro input status event cannot be future dated' USING ERRCODE='23514';
  END IF;
  IF previous_occurred_at IS NOT NULL AND NEW.occurred_at<previous_occurred_at THEN
    RAISE EXCEPTION 'Agro input status events must be chronological' USING ERRCODE='23514';
  END IF;

  allowed:=CASE previous_status
    WHEN 'available' THEN NEW.status IN ('quarantined','blocked','recalled','disposed')
    WHEN 'quarantined' THEN NEW.status IN ('available','blocked','recalled','disposed')
    WHEN 'blocked' THEN NEW.status IN ('available','quarantined','recalled','disposed')
    WHEN 'recalled' THEN NEW.status='disposed'
    WHEN 'disposed' THEN false
    ELSE false
  END;
  IF NOT allowed THEN
    RAISE EXCEPTION 'Agro input lot status transition is not permitted' USING ERRCODE='23514';
  END IF;
  IF NEW.status='disposed' AND EXISTS (
    SELECT 1 FROM public.nodaltra_agro_input_movements
     WHERE tenant_id=NEW.tenant_id AND location_id=NEW.location_id AND input_lot_id=NEW.input_lot_id
     GROUP BY input_lot_id
    HAVING sum(quantity_delta)>0
  ) THEN
    RAISE EXCEPTION 'Input lot must be fully written off before marking it disposed' USING ERRCODE='23514';
  END IF;
  IF NEW.status='available' AND lot_row.expires_on IS NOT NULL AND lot_row.expires_on<current_date THEN
    RAISE EXCEPTION 'Expired input lot cannot be released as available' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE TRIGGER nodaltra_agro_input_status_guard
BEFORE INSERT ON public.nodaltra_agro_input_lot_status_events
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_input_status_guard_insert();

CREATE OR REPLACE FUNCTION public.nodaltra_agro_input_guard_movement_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  lot_row public.nodaltra_agro_input_lots%ROWTYPE;
  item_row public.nodaltra_agro_input_items%ROWTYPE;
  balance_quantity numeric(20,6);
  balance_value numeric(24,0);
  latest_status text;
  original public.nodaltra_agro_input_movements%ROWTYPE;
BEGIN
  IF NEW.tenant_id IS DISTINCT FROM current_setting('app.tenant_id',true)
     OR NEW.location_id IS DISTINCT FROM current_setting('app.location_id',true)
     OR NEW.actor_id::text IS DISTINCT FROM current_setting('app.user_id',true) THEN
    RAISE EXCEPTION 'Agro input movement scope/actor mismatch' USING ERRCODE='42501';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(
    'nodaltra_agro_input_lot:' || NEW.tenant_id || ':' || NEW.location_id || ':' || NEW.input_lot_id::text,
    0
  ));

  SELECT * INTO lot_row
    FROM public.nodaltra_agro_input_lots
   WHERE tenant_id=NEW.tenant_id
     AND location_id=NEW.location_id
     AND input_lot_id=NEW.input_lot_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Agro input lot does not exist in this location' USING ERRCODE='23503';
  END IF;

  SELECT * INTO item_row
    FROM public.nodaltra_agro_input_items
   WHERE tenant_id=NEW.tenant_id
     AND location_id=NEW.location_id
     AND input_item_id=lot_row.input_item_id;
  IF NOT FOUND OR (item_row.status<>'active' AND NEW.movement_type NOT IN ('reversal','waste')) THEN
    RAISE EXCEPTION 'Agro input item is inactive or missing' USING ERRCODE='23514';
  END IF;

  IF NEW.currency<>lot_row.currency THEN
    RAISE EXCEPTION 'Agro input movement currency mismatch' USING ERRCODE='23514';
  END IF;

  IF NEW.movement_type='receipt' THEN
    IF NEW.source_type<>'goods_receipt_line'
       OR NEW.source_id<>lot_row.receipt_line_id::text
       OR NEW.quantity_delta<>lot_row.quantity_received
       OR NEW.value_delta_minor<>lot_row.acquisition_value_minor THEN
      RAISE EXCEPTION 'Agro input receipt movement must match its received lot' USING ERRCODE='23514';
    END IF;
  ELSE
    SELECT COALESCE(sum(quantity_delta),0)::numeric(20,6),
           COALESCE(sum(value_delta_minor),0)::numeric(24,0)
      INTO balance_quantity,balance_value
      FROM public.nodaltra_agro_input_movements
     WHERE tenant_id=NEW.tenant_id
       AND location_id=NEW.location_id
       AND input_lot_id=NEW.input_lot_id;

    IF -NEW.quantity_delta>balance_quantity OR -NEW.value_delta_minor>balance_value THEN
      RAISE EXCEPTION 'Agro input lot stock/value would become negative' USING ERRCODE='23514';
    END IF;

    SELECT status INTO latest_status
      FROM public.nodaltra_agro_input_lot_status_events
     WHERE tenant_id=NEW.tenant_id
       AND location_id=NEW.location_id
       AND input_lot_id=NEW.input_lot_id
     ORDER BY occurred_at DESC,status_event_id DESC
     LIMIT 1;
    latest_status:=COALESCE(latest_status,lot_row.initial_status);

    IF NEW.movement_type IN ('consumption','adjustment_out')
       AND (latest_status<>'available' OR (lot_row.expires_on IS NOT NULL AND lot_row.expires_on<current_date)) THEN
      RAISE EXCEPTION 'Agro input lot is quarantined, blocked, recalled, disposed or expired' USING ERRCODE='23514';
    END IF;
    IF NEW.movement_type='waste' AND latest_status='disposed' THEN
      RAISE EXCEPTION 'Disposed input lot cannot receive another waste movement' USING ERRCODE='23514';
    END IF;
    IF NEW.movement_type='adjustment_in' AND latest_status IN ('recalled','disposed') THEN
      RAISE EXCEPTION 'Recalled or disposed Agro input lot cannot be increased' USING ERRCODE='23514';
    END IF;
  END IF;

  IF NEW.movement_type='reversal' THEN
    SELECT * INTO original
      FROM public.nodaltra_agro_input_movements
     WHERE tenant_id=NEW.tenant_id
       AND location_id=NEW.location_id
       AND movement_id=NEW.reversal_of_movement_id;
    IF NOT FOUND OR original.movement_type<>'consumption'
       OR original.input_lot_id<>NEW.input_lot_id
       OR NEW.quantity_delta<>-original.quantity_delta
       OR NEW.value_delta_minor<>-original.value_delta_minor
       OR NEW.target_type<>original.target_type
       OR NEW.production_unit_id IS DISTINCT FROM original.production_unit_id
       OR NEW.production_cycle_id IS DISTINCT FROM original.production_cycle_id
       OR NEW.production_lot_id IS DISTINCT FROM original.production_lot_id
       OR NEW.herd_batch_id IS DISTINCT FROM original.herd_batch_id
       OR NEW.animal_id IS DISTINCT FROM original.animal_id THEN
      RAISE EXCEPTION 'Input movement reversal must exactly compensate its original consumption' USING ERRCODE='23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

CREATE TRIGGER nodaltra_agro_input_movement_guard
BEFORE INSERT ON public.nodaltra_agro_input_movements
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_input_guard_movement_insert();

CREATE TRIGGER nodaltra_agro_input_movements_no_update
BEFORE UPDATE OR DELETE ON public.nodaltra_agro_input_movements
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_input_reject_mutation();

CREATE TRIGGER nodaltra_agro_input_status_no_update
BEFORE UPDATE OR DELETE ON public.nodaltra_agro_input_lot_status_events
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_input_reject_mutation();

CREATE OR REPLACE FUNCTION public.nodaltra_agro_guard_linked_receipt_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$
BEGIN
  IF TG_TABLE_NAME='nodaltra_goods_receipt_lines' THEN
    IF EXISTS (
      SELECT 1 FROM public.nodaltra_agro_input_lots
       WHERE tenant_id=OLD.tenant_id AND location_id=OLD.location_id
         AND receipt_id=OLD.receipt_id AND receipt_line_id=OLD.receipt_line_id
    ) THEN
      RAISE EXCEPTION 'Agro-linked goods receipt line is immutable after input lot creation'
        USING ERRCODE='55000';
    END IF;
  ELSIF TG_TABLE_NAME='nodaltra_goods_receipts' THEN
    IF EXISTS (
      SELECT 1 FROM public.nodaltra_agro_input_lots
       WHERE tenant_id=OLD.tenant_id AND location_id=OLD.location_id
         AND receipt_id=OLD.receipt_id
    ) THEN
      RAISE EXCEPTION 'Agro-linked goods receipt is immutable after input lot creation'
        USING ERRCODE='55000';
    END IF;
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$function$;

CREATE TRIGGER nodaltra_agro_goods_receipt_lines_immutable_after_lot
BEFORE UPDATE OR DELETE ON public.nodaltra_goods_receipt_lines
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_guard_linked_receipt_mutation();

CREATE TRIGGER nodaltra_agro_goods_receipts_immutable_after_lot
BEFORE UPDATE OR DELETE ON public.nodaltra_goods_receipts
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_guard_linked_receipt_mutation();

CREATE OR REPLACE FUNCTION public.nodaltra_agro_purchase_line_guard_after_receipt()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.nodaltra_agro_input_lots
     WHERE tenant_id=OLD.tenant_id AND location_id=OLD.location_id
       AND purchase_order_id=OLD.purchase_order_id
       AND purchase_order_line_id=OLD.line_id
  ) AND (
    NEW.agro_input_item_id IS DISTINCT FROM OLD.agro_input_item_id
    OR NEW.agro_input_quantity_per_purchase_unit IS DISTINCT FROM OLD.agro_input_quantity_per_purchase_unit
    OR NEW.agro_input_base_unit_snapshot IS DISTINCT FROM OLD.agro_input_base_unit_snapshot
    OR NEW.supplier_item_id IS DISTINCT FROM OLD.supplier_item_id
    OR NEW.quantity_ordered IS DISTINCT FROM OLD.quantity_ordered
    OR NEW.purchase_unit IS DISTINCT FROM OLD.purchase_unit
    OR NEW.unit_price_minor IS DISTINCT FROM OLD.unit_price_minor
    OR NEW.line_total_minor IS DISTINCT FROM OLD.line_total_minor
    OR NEW.inventory_ingredient_id IS DISTINCT FROM OLD.inventory_ingredient_id
    OR NEW.inventory_quantity_per_purchase_unit IS DISTINCT FROM OLD.inventory_quantity_per_purchase_unit
  ) THEN
    RAISE EXCEPTION 'Agro purchase order line snapshot is immutable after input lot creation'
      USING ERRCODE='55000';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE TRIGGER nodaltra_agro_purchase_line_guard_after_receipt
BEFORE UPDATE ON public.nodaltra_purchase_order_lines
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_purchase_line_guard_after_receipt();

CREATE OR REPLACE FUNCTION public.nodaltra_agro_supplier_item_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$
DECLARE item_base_unit text;
BEGIN
  IF NEW.agro_input_item_id IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT base_unit INTO item_base_unit
    FROM public.nodaltra_agro_input_items
   WHERE tenant_id=NEW.tenant_id
     AND location_id=NEW.location_id
     AND input_item_id=NEW.agro_input_item_id
     AND status='active';
  IF NOT FOUND OR NEW.base_unit<>item_base_unit THEN
    RAISE EXCEPTION 'Supplier item Agro link requires an active input item with the exact same base unit' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE TRIGGER nodaltra_agro_supplier_item_guard
BEFORE INSERT OR UPDATE OF agro_input_item_id,base_unit
ON public.nodaltra_supplier_items
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_supplier_item_guard();

CREATE OR REPLACE FUNCTION public.nodaltra_agro_cost_guard_input_source()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  source_move public.nodaltra_agro_input_movements%ROWTYPE;
  original public.nodaltra_agro_cost_entries%ROWTYPE;
BEGIN
  IF NEW.entry_type='cost' AND NEW.source_type='agro_input_movement' THEN
    BEGIN
      SELECT * INTO source_move
        FROM public.nodaltra_agro_input_movements
       WHERE tenant_id=NEW.tenant_id
         AND location_id=NEW.location_id
         AND movement_id=NEW.source_id::uuid
         AND cost_entry_id=NEW.cost_entry_id;
    EXCEPTION WHEN invalid_text_representation THEN
      RAISE EXCEPTION 'Agro input cost source id must be a movement UUID' USING ERRCODE='23514';
    END;
    IF NOT FOUND OR source_move.movement_type<>'consumption'
       OR source_move.actor_id<>NEW.actor_id
       OR NEW.amount_minor<>abs(source_move.value_delta_minor)
       OR NEW.currency<>source_move.currency
       OR NEW.quantity<>abs(source_move.quantity_delta)
       OR NEW.recognition_basis<>'consumed_input'
       OR NEW.record_basis<>'actual'
       OR NEW.source_component<>'consumption'
       OR NOT EXISTS (
         SELECT 1
           FROM public.nodaltra_agro_input_lots lot
           JOIN public.nodaltra_agro_input_items item
             ON item.tenant_id=lot.tenant_id
            AND item.location_id=lot.location_id
            AND item.input_item_id=lot.input_item_id
          WHERE lot.tenant_id=source_move.tenant_id
            AND lot.location_id=source_move.location_id
            AND lot.input_lot_id=source_move.input_lot_id
            AND item.base_unit=NEW.quantity_unit
            AND item.domain=NEW.domain
            AND CASE item.input_category
              WHEN 'seed' THEN 'seed'
              WHEN 'fertilizer' THEN 'fertilizer'
              WHEN 'crop_protection' THEN 'crop_protection'
              WHEN 'feed' THEN 'feed'
              WHEN 'veterinary_medicine' THEN 'medicine'
              WHEN 'veterinary_supply' THEN 'veterinary'
              WHEN 'packaging' THEN 'packaging'
              WHEN 'substrate' THEN 'other'
              WHEN 'fuel' THEN 'fuel'
              ELSE 'other'
            END=NEW.cost_code
       ) THEN
      RAISE EXCEPTION 'Agro input cost must match its consumption movement, item category, domain and unit' USING ERRCODE='23514';
    END IF;
  ELSIF NEW.entry_type='reversal' AND NEW.reversal_of_entry_id IS NOT NULL THEN
    SELECT * INTO original
      FROM public.nodaltra_agro_cost_entries
     WHERE tenant_id=NEW.tenant_id
       AND location_id=NEW.location_id
       AND cost_entry_id=NEW.reversal_of_entry_id;
    IF FOUND AND original.source_type='agro_input_movement' THEN
      IF NOT EXISTS (
        SELECT 1
          FROM public.nodaltra_agro_input_movements m
         WHERE m.tenant_id=NEW.tenant_id
           AND m.location_id=NEW.location_id
           AND m.movement_type='reversal'
           AND m.reversal_of_movement_id=original.source_id::uuid
           AND m.cost_entry_id=NEW.cost_entry_id
           AND m.actor_id=NEW.actor_id
           AND NEW.amount_minor=original.amount_minor
           AND NEW.currency=original.currency
      ) THEN
        RAISE EXCEPTION 'Agro input cost reversal requires a matching stock reversal movement' USING ERRCODE='23514';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

CREATE TRIGGER nodaltra_agro_cost_input_source_guard
BEFORE INSERT ON public.nodaltra_agro_cost_entries
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_cost_guard_input_source();

CREATE OR REPLACE FUNCTION public.nodaltra_agro_cost_verify_input_allocation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  source_move public.nodaltra_agro_input_movements%ROWTYPE;
  reversal_move public.nodaltra_agro_input_movements%ROWTYPE;
  original_cost public.nodaltra_agro_cost_entries%ROWTYPE;
  allocated bigint;
  matching_allocated bigint;
BEGIN
  IF NEW.entry_type='cost' AND NEW.source_type='agro_input_movement' THEN
    SELECT * INTO source_move
      FROM public.nodaltra_agro_input_movements
     WHERE tenant_id=NEW.tenant_id
       AND location_id=NEW.location_id
       AND cost_entry_id=NEW.cost_entry_id
       AND movement_type='consumption';
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Agro input cost has no consumption movement' USING ERRCODE='23514';
    END IF;
    SELECT
      COALESCE(sum(allocated_amount_minor),0)::bigint,
      COALESCE(sum(allocated_amount_minor) FILTER (
        WHERE target_type=source_move.target_type
          AND production_unit_id IS NOT DISTINCT FROM source_move.production_unit_id
          AND production_cycle_id IS NOT DISTINCT FROM source_move.production_cycle_id
          AND production_lot_id IS NOT DISTINCT FROM source_move.production_lot_id
          AND herd_batch_id IS NOT DISTINCT FROM source_move.herd_batch_id
          AND animal_id IS NOT DISTINCT FROM source_move.animal_id
      ),0)::bigint
      INTO allocated,matching_allocated
      FROM public.nodaltra_agro_cost_allocations
     WHERE tenant_id=NEW.tenant_id
       AND location_id=NEW.location_id
       AND cost_entry_id=NEW.cost_entry_id
       AND allocation_type='allocation';
    IF allocated<>NEW.amount_minor OR matching_allocated<>NEW.amount_minor THEN
      RAISE EXCEPTION 'Agro input cost must be fully allocated to the production target recorded on its movement' USING ERRCODE='23514';
    END IF;
  ELSIF NEW.entry_type='reversal' AND NEW.reversal_of_entry_id IS NOT NULL THEN
    SELECT * INTO original_cost
      FROM public.nodaltra_agro_cost_entries
     WHERE tenant_id=NEW.tenant_id
       AND location_id=NEW.location_id
       AND cost_entry_id=NEW.reversal_of_entry_id;
    IF FOUND AND original_cost.source_type='agro_input_movement' THEN
      SELECT * INTO reversal_move
        FROM public.nodaltra_agro_input_movements
       WHERE tenant_id=NEW.tenant_id
         AND location_id=NEW.location_id
         AND cost_entry_id=NEW.cost_entry_id
         AND movement_type='reversal';
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Agro input cost reversal has no stock reversal movement' USING ERRCODE='23514';
      END IF;
      SELECT
        COALESCE(sum(allocated_amount_minor),0)::bigint,
        COALESCE(sum(allocated_amount_minor) FILTER (
          WHERE reversal_of_allocation_id IS NOT NULL
            AND target_type=reversal_move.target_type
            AND production_unit_id IS NOT DISTINCT FROM reversal_move.production_unit_id
            AND production_cycle_id IS NOT DISTINCT FROM reversal_move.production_cycle_id
            AND production_lot_id IS NOT DISTINCT FROM reversal_move.production_lot_id
            AND herd_batch_id IS NOT DISTINCT FROM reversal_move.herd_batch_id
            AND animal_id IS NOT DISTINCT FROM reversal_move.animal_id
        ),0)::bigint
        INTO allocated,matching_allocated
        FROM public.nodaltra_agro_cost_allocations
       WHERE tenant_id=NEW.tenant_id
         AND location_id=NEW.location_id
         AND cost_entry_id=NEW.cost_entry_id
         AND allocation_type='reversal';
      IF allocated<>NEW.amount_minor OR matching_allocated<>NEW.amount_minor THEN
        RAISE EXCEPTION 'Agro input cost reversal must fully reverse its production allocation' USING ERRCODE='23514';
      END IF;
    END IF;
  END IF;
  RETURN NULL;
END;
$function$;

CREATE CONSTRAINT TRIGGER nodaltra_agro_cost_input_allocation_check
AFTER INSERT ON public.nodaltra_agro_cost_entries
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_cost_verify_input_allocation();

ALTER TABLE public.nodaltra_agro_cost_entries
  DROP CONSTRAINT IF EXISTS nodaltra_agro_cost_entries_source_type_check;
ALTER TABLE public.nodaltra_agro_cost_entries
  ADD CONSTRAINT nodaltra_agro_cost_entries_source_type_check
  CHECK (source_type IN ('manual','external_document','feed_record','reversal','agro_input_movement'));

ALTER TABLE public.nodaltra_agro_cost_entries
  DROP CONSTRAINT IF EXISTS nodaltra_agro_cost_entries_cost_code_check;
ALTER TABLE public.nodaltra_agro_cost_entries
  ADD CONSTRAINT nodaltra_agro_cost_entries_cost_code_check
  CHECK (cost_code IN (
    'seed','fertilizer','crop_protection','feed','veterinary','medicine',
    'breeding','labor','family_labor','water','energy','fuel','machinery_rental',
    'machinery_depreciation','land_rent','land_opportunity','harvesting',
    'packaging','sorting','storage','cold_storage','transport','commission',
    'insurance','maintenance','financing','administration','other'
  ));

ALTER TABLE public.nodaltra_agro_input_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nodaltra_agro_input_items FORCE ROW LEVEL SECURITY;
ALTER TABLE public.nodaltra_agro_input_lots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nodaltra_agro_input_lots FORCE ROW LEVEL SECURITY;
ALTER TABLE public.nodaltra_agro_input_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nodaltra_agro_input_movements FORCE ROW LEVEL SECURITY;
ALTER TABLE public.nodaltra_agro_input_lot_status_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nodaltra_agro_input_lot_status_events FORCE ROW LEVEL SECURITY;

CREATE POLICY nodaltra_agro_input_items_scope
  ON public.nodaltra_agro_input_items
  USING (tenant_id=current_setting('app.tenant_id',true)
    AND location_id=current_setting('app.location_id',true))
  WITH CHECK (tenant_id=current_setting('app.tenant_id',true)
    AND location_id=current_setting('app.location_id',true));

CREATE POLICY nodaltra_agro_input_lots_scope
  ON public.nodaltra_agro_input_lots
  USING (tenant_id=current_setting('app.tenant_id',true)
    AND location_id=current_setting('app.location_id',true))
  WITH CHECK (tenant_id=current_setting('app.tenant_id',true)
    AND location_id=current_setting('app.location_id',true));

CREATE POLICY nodaltra_agro_input_movements_scope
  ON public.nodaltra_agro_input_movements
  USING (tenant_id=current_setting('app.tenant_id',true)
    AND location_id=current_setting('app.location_id',true))
  WITH CHECK (tenant_id=current_setting('app.tenant_id',true)
    AND location_id=current_setting('app.location_id',true));

CREATE POLICY nodaltra_agro_input_status_scope
  ON public.nodaltra_agro_input_lot_status_events
  USING (tenant_id=current_setting('app.tenant_id',true)
    AND location_id=current_setting('app.location_id',true))
  WITH CHECK (tenant_id=current_setting('app.tenant_id',true)
    AND location_id=current_setting('app.location_id',true));

REVOKE ALL PRIVILEGES ON TABLE
  public.nodaltra_agro_input_items,
  public.nodaltra_agro_input_lots,
  public.nodaltra_agro_input_movements,
  public.nodaltra_agro_input_lot_status_events
FROM PUBLIC,anon,authenticated,nodaltra_app;

GRANT SELECT,INSERT,UPDATE ON TABLE public.nodaltra_agro_input_items TO nodaltra_app;
GRANT SELECT,INSERT ON TABLE
  public.nodaltra_agro_input_lots,
  public.nodaltra_agro_input_movements,
  public.nodaltra_agro_input_lot_status_events
TO nodaltra_app;

DO $roles$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='nodaltra_app') THEN
    GRANT USAGE ON SCHEMA public TO nodaltra_app;
  END IF;
END
$roles$;

REVOKE ALL ON FUNCTION public.nodaltra_agro_input_lot_guard_insert() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.nodaltra_agro_input_status_guard_insert() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.nodaltra_agro_input_reject_mutation() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.nodaltra_agro_input_guard_movement_insert() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.nodaltra_agro_supplier_item_guard() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.nodaltra_agro_purchase_line_input_guard() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.nodaltra_agro_receipt_line_inspection_guard() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.nodaltra_agro_input_reject_receipt_source_mutation() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.nodaltra_agro_input_purchase_line_snapshot_guard() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.nodaltra_agro_input_purchase_header_guard() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.nodaltra_agro_input_item_semantic_guard() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.nodaltra_agro_guard_linked_receipt_mutation() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.nodaltra_agro_purchase_line_guard_after_receipt() FROM PUBLIC,anon,authenticated;

REVOKE ALL ON FUNCTION public.nodaltra_agro_cost_guard_input_source() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.nodaltra_agro_cost_verify_input_allocation() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.nodaltra_agro_supplier_item_guard() FROM PUBLIC,anon,authenticated;

UPDATE public.nodaltra_roles
   SET template_version=6
 WHERE is_system=true
   AND template_version<6;

INSERT INTO public.nodaltra_roles(tenant_id,role_id,code,name,is_system,template_version)
SELECT t.tenant_id,gen_random_uuid(),'agro_input_storekeeper','Almacenista de insumos Agro',true,6
  FROM public.nodaltra_tenants t
ON CONFLICT (tenant_id,code) DO NOTHING;

INSERT INTO public.nodaltra_roles(tenant_id,role_id,code,name,is_system,template_version)
SELECT t.tenant_id,gen_random_uuid(),'agro_input_controller','Controlador de almacén Agro',true,6
  FROM public.nodaltra_tenants t
ON CONFLICT (tenant_id,code) DO NOTHING;

INSERT INTO public.nodaltra_role_permissions(tenant_id,role_id,permission_code)
SELECT r.tenant_id,r.role_id,p.permission_code
  FROM public.nodaltra_roles r
  CROSS JOIN (VALUES
    ('agro.inventory.read'),('agro.inventory.item.manage'),
    ('agro.inventory.receive'),('agro.inventory.issue'),
    ('agro.inventory.adjust'),('agro.inventory.quarantine'),
    ('agro.cost.capture')
  ) AS p(permission_code)
 WHERE r.is_system=true
   AND r.code IN ('owner','manager')
ON CONFLICT DO NOTHING;

DELETE FROM public.nodaltra_role_permissions rp
 USING public.nodaltra_roles r
 WHERE rp.tenant_id=r.tenant_id
   AND rp.role_id=r.role_id
   AND r.is_system=true
   AND r.code='agro_input_storekeeper'
   AND rp.permission_code='agro.cost.capture';

INSERT INTO public.nodaltra_role_permissions(tenant_id,role_id,permission_code)
SELECT r.tenant_id,r.role_id,p.permission_code
  FROM public.nodaltra_roles r
  CROSS JOIN (VALUES
    ('agro.inventory.read'),('agro.inventory.receive'),
    ('agro.inventory.issue')
  ) AS p(permission_code)
 WHERE r.is_system=true
   AND r.code='agro_input_storekeeper'
ON CONFLICT DO NOTHING;

INSERT INTO public.nodaltra_role_permissions(tenant_id,role_id,permission_code)
SELECT r.tenant_id,r.role_id,p.permission_code
  FROM public.nodaltra_roles r
  CROSS JOIN (VALUES
    ('agro.inventory.read'),('agro.inventory.item.manage'),
    ('agro.inventory.adjust'),('agro.inventory.quarantine')
  ) AS p(permission_code)
 WHERE r.is_system=true
   AND r.code='agro_input_controller'
ON CONFLICT DO NOTHING;

COMMENT ON TABLE public.nodaltra_agro_input_items IS
  'Tenant/location scoped catalogue of agricultural and livestock inputs; separate from legacy recipe ingredients and harvested product lots.';
COMMENT ON TABLE public.nodaltra_agro_input_lots IS
  'Immutable supplier-received input lots. On-hand quantity and value are derived from append-only movement events.';
COMMENT ON TABLE public.nodaltra_agro_input_movements IS
  'Append-only receipt, consumption, waste, adjustment and reversal events; consumption events are the sole source of Agro production cost entries.';
COMMENT ON TABLE public.nodaltra_agro_input_lot_status_events IS
  'Append-only quarantine, release, block, recall and disposal state history for Agro input lots.';
