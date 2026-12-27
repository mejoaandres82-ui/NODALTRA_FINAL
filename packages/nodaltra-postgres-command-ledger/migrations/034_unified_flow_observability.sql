-- Unified flow observability projection for NODALTRA Core, Agro and Economic Network.
-- The source ledgers remain authoritative. This table contains safe stage metadata only.
BEGIN;

CREATE TABLE IF NOT EXISTS nodaltra_flow_events (
  tenant_id text NOT NULL,
  location_id text NOT NULL,
  event_id uuid NOT NULL,
  flow_run_id uuid NOT NULL,
  source_system text NOT NULL CHECK (source_system IN ('nodaltra-core','nodaltra-agro','nodaltra-economic-network')),
  flow_key text NOT NULL CHECK (flow_key ~ '^[a-z][a-z0-9_.-]{1,79}$'),
  stage_key text NOT NULL CHECK (stage_key ~ '^[a-z][a-z0-9_.-]{1,119}$'),
  outcome text NOT NULL CHECK (outcome IN ('succeeded','waiting','review_required','rejected','failed','blocked','skipped')),
  sequence bigint NOT NULL CHECK (sequence > 0),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  actor_id text,
  source_event_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,location_id,event_id),
  FOREIGN KEY (tenant_id,location_id) REFERENCES nodaltra_locations(tenant_id,location_id)
);

CREATE INDEX IF NOT EXISTS nodaltra_flow_events_scope_recent
  ON nodaltra_flow_events(tenant_id,location_id,occurred_at DESC,event_id);
CREATE INDEX IF NOT EXISTS nodaltra_flow_events_run_order
  ON nodaltra_flow_events(tenant_id,location_id,flow_run_id,sequence,occurred_at);
CREATE INDEX IF NOT EXISTS nodaltra_flow_events_actor_recent
  ON nodaltra_flow_events(tenant_id,location_id,actor_id,occurred_at DESC)
  WHERE actor_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS nodaltra_flow_events_source_recent
  ON nodaltra_flow_events(tenant_id,location_id,source_system,flow_key,occurred_at DESC);

CREATE TABLE IF NOT EXISTS nodaltra_flow_run_refs (
  tenant_id text NOT NULL,
  location_id text NOT NULL,
  source_system text NOT NULL CHECK (source_system IN ('nodaltra-core','nodaltra-agro','nodaltra-economic-network')),
  flow_key text NOT NULL,
  source_ref text NOT NULL CHECK (length(source_ref) BETWEEN 1 AND 512),
  flow_run_id uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,location_id,source_system,flow_key,source_ref),
  UNIQUE (tenant_id,location_id,flow_run_id),
  FOREIGN KEY (tenant_id,location_id) REFERENCES nodaltra_locations(tenant_id,location_id)
);
ALTER TABLE nodaltra_flow_run_refs ENABLE ROW LEVEL SECURITY;
ALTER TABLE nodaltra_flow_run_refs FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS nodaltra_flow_run_refs_scope ON nodaltra_flow_run_refs;
CREATE POLICY nodaltra_flow_run_refs_scope ON nodaltra_flow_run_refs
  USING (tenant_id=current_setting('app.tenant_id',true) AND location_id=current_setting('app.location_id',true))
  WITH CHECK (tenant_id=current_setting('app.tenant_id',true) AND location_id=current_setting('app.location_id',true));
CREATE OR REPLACE FUNCTION nodaltra_reject_flow_run_ref_mutation() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,public
AS $flow_ref$
BEGIN
  RAISE EXCEPTION 'nodaltra_flow_run_refs is append-only' USING ERRCODE='55000';
END
$flow_ref$;
DROP TRIGGER IF EXISTS nodaltra_flow_run_refs_immutable ON nodaltra_flow_run_refs;
CREATE TRIGGER nodaltra_flow_run_refs_immutable BEFORE UPDATE OR DELETE ON nodaltra_flow_run_refs
  FOR EACH ROW EXECUTE FUNCTION nodaltra_reject_flow_run_ref_mutation();

CREATE OR REPLACE FUNCTION nodaltra_resolve_flow_run_ref(
  p_tenant_id text,p_location_id text,p_source_system text,p_flow_key text,p_source_ref text
) RETURNS uuid LANGUAGE plpgsql
SET search_path=pg_catalog,public
AS $flow_run_ref$
DECLARE resolved uuid;
BEGIN
  INSERT INTO nodaltra_flow_run_refs(tenant_id,location_id,source_system,flow_key,source_ref)
  VALUES(p_tenant_id,p_location_id,p_source_system,p_flow_key,p_source_ref)
  ON CONFLICT(tenant_id,location_id,source_system,flow_key,source_ref) DO NOTHING;
  SELECT flow_run_id INTO resolved FROM nodaltra_flow_run_refs
    WHERE tenant_id=p_tenant_id AND location_id=p_location_id
      AND source_system=p_source_system AND flow_key=p_flow_key AND source_ref=p_source_ref;
  RETURN resolved;
END
$flow_run_ref$;


ALTER TABLE nodaltra_flow_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE nodaltra_flow_events FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS nodaltra_flow_events_scope ON nodaltra_flow_events;
CREATE POLICY nodaltra_flow_events_scope ON nodaltra_flow_events
  USING (tenant_id=current_setting('app.tenant_id',true) AND location_id=current_setting('app.location_id',true))
  WITH CHECK (tenant_id=current_setting('app.tenant_id',true) AND location_id=current_setting('app.location_id',true));

CREATE OR REPLACE FUNCTION nodaltra_reject_flow_event_mutation() RETURNS trigger
LANGUAGE plpgsql
SET search_path=pg_catalog,public
AS $$
BEGIN
  RAISE EXCEPTION 'nodaltra_flow_events is append-only' USING ERRCODE='55000';
END $$;
DROP TRIGGER IF EXISTS nodaltra_flow_events_immutable ON nodaltra_flow_events;
CREATE TRIGGER nodaltra_flow_events_immutable
  BEFORE UPDATE OR DELETE ON nodaltra_flow_events
  FOR EACH ROW EXECUTE FUNCTION nodaltra_reject_flow_event_mutation();

CREATE OR REPLACE FUNCTION nodaltra_capture_domain_flow_event() RETURNS trigger
LANGUAGE plpgsql
SET search_path=pg_catalog,public
AS $$
BEGIN
  INSERT INTO nodaltra_flow_events(
    tenant_id,location_id,event_id,flow_run_id,source_system,flow_key,stage_key,
    outcome,sequence,occurred_at,actor_id,source_event_id
  ) VALUES (
    NEW.tenant_id,NEW.location_id,gen_random_uuid(),
    nodaltra_resolve_flow_run_ref(NEW.tenant_id,NEW.location_id,'nodaltra-core',lower(regexp_replace(NEW.aggregate_type,'[^a-zA-Z0-9_.-]','','g')),NEW.aggregate_type||':'||NEW.aggregate_id),
    'nodaltra-core',lower(regexp_replace(NEW.aggregate_type,'[^a-zA-Z0-9_.-]','','g')),
    lower(regexp_replace(NEW.event_type,'[^a-zA-Z0-9_.-]','','g')),
    'succeeded',NEW.aggregate_version,NEW.occurred_at,NEW.actor_id::text,NEW.event_id
  );
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS nodaltra_domain_event_flow_projection ON nodaltra_domain_events;
CREATE TRIGGER nodaltra_domain_event_flow_projection
  AFTER INSERT ON nodaltra_domain_events
  FOR EACH ROW EXECUTE FUNCTION nodaltra_capture_domain_flow_event();

CREATE OR REPLACE FUNCTION nodaltra_capture_agro_flow_event() RETURNS trigger
LANGUAGE plpgsql
SET search_path=pg_catalog,public
AS $$
DECLARE v_outcome text;
BEGIN
  v_outcome := CASE WHEN NEW.event_type IN ('loss_recorded','recalled','quality_checked') THEN 'review_required' ELSE 'succeeded' END;
  INSERT INTO nodaltra_flow_events(
    tenant_id,location_id,event_id,flow_run_id,source_system,flow_key,stage_key,
    outcome,sequence,occurred_at,actor_id,source_event_id
  ) VALUES (
    NEW.tenant_id,NEW.location_id,gen_random_uuid(),
    nodaltra_resolve_flow_run_ref(NEW.tenant_id,NEW.location_id,'nodaltra-agro','production_lot',NEW.production_lot_id::text),
    'nodaltra-agro','production_lot',
    lower(regexp_replace(NEW.event_type,'[^a-zA-Z0-9_.-]','','g')),
    v_outcome,NEW.sequence,NEW.occurred_at,NEW.actor_id::text,NEW.traceability_event_id
  );
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS nodaltra_agro_trace_flow_projection ON nodaltra_agro_traceability_events;
CREATE TRIGGER nodaltra_agro_trace_flow_projection
  AFTER INSERT ON nodaltra_agro_traceability_events
  FOR EACH ROW EXECUTE FUNCTION nodaltra_capture_agro_flow_event();

CREATE OR REPLACE FUNCTION nodaltra_capture_shipment_flow_event() RETURNS trigger
LANGUAGE plpgsql
SET search_path=pg_catalog,public
AS $$
DECLARE v_run uuid; v_sequence bigint; v_outcome text; v_event uuid;
BEGIN
  v_event := gen_random_uuid();
  v_run := nodaltra_resolve_flow_run_ref(NEW.tenant_id,NEW.location_id,'nodaltra-economic-network','shipment',NEW.shipment_id::text);
  SELECT COALESCE(MAX(sequence),0)+1 INTO v_sequence
    FROM nodaltra_flow_events
    WHERE tenant_id=NEW.tenant_id AND location_id=NEW.location_id AND flow_run_id=v_run;
  v_outcome := CASE WHEN NEW.event_type='failed' THEN 'failed'
                    WHEN NEW.event_type IN ('returned','cancelled') THEN 'blocked'
                    WHEN NEW.event_type='note' THEN 'review_required'
                    WHEN NEW.event_type IN ('created','assigned','dispatched','in_transit') THEN 'waiting'
                    ELSE 'succeeded' END;
  INSERT INTO nodaltra_flow_events(
    tenant_id,location_id,event_id,flow_run_id,source_system,flow_key,stage_key,
    outcome,sequence,occurred_at,actor_id,source_event_id
  ) VALUES (
    NEW.tenant_id,NEW.location_id,v_event,v_run,'nodaltra-economic-network',
    'shipment',NEW.event_type,v_outcome,v_sequence,NEW.occurred_at,NEW.actor_id::text,NEW.event_id
  );
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS nodaltra_shipment_flow_projection ON nodaltra_shipment_events;
CREATE TRIGGER nodaltra_shipment_flow_projection
  AFTER INSERT ON nodaltra_shipment_events
  FOR EACH ROW EXECUTE FUNCTION nodaltra_capture_shipment_flow_event();

CREATE OR REPLACE FUNCTION nodaltra_capture_payment_flow_event() RETURNS trigger
LANGUAGE plpgsql
SET search_path=pg_catalog,public
AS $$
DECLARE v_run uuid; v_sequence bigint; v_outcome text; v_event uuid;
BEGIN
  v_event := gen_random_uuid();
  v_run := nodaltra_resolve_flow_run_ref(NEW.tenant_id,NEW.location_id,'nodaltra-economic-network','payment',NEW.payment_id::text);
  SELECT COALESCE(MAX(sequence),0)+1 INTO v_sequence
    FROM nodaltra_flow_events
    WHERE tenant_id=NEW.tenant_id AND location_id=NEW.location_id AND flow_run_id=v_run;
  v_outcome := CASE WHEN NEW.event_type='failed' THEN 'failed'
                    WHEN NEW.event_type IN ('voided','reversed') THEN 'rejected'
                    WHEN NEW.event_type='created' THEN 'waiting'
                    ELSE 'succeeded' END;
  INSERT INTO nodaltra_flow_events(
    tenant_id,location_id,event_id,flow_run_id,source_system,flow_key,stage_key,
    outcome,sequence,occurred_at,actor_id,source_event_id
  ) VALUES (
    NEW.tenant_id,NEW.location_id,v_event,v_run,'nodaltra-economic-network',
    'payment',NEW.event_type,v_outcome,v_sequence,NEW.occurred_at,NEW.actor_id::text,NEW.event_id
  );
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS nodaltra_payment_flow_projection ON nodaltra_payment_events;
CREATE TRIGGER nodaltra_payment_flow_projection
  AFTER INSERT ON nodaltra_payment_events
  FOR EACH ROW EXECUTE FUNCTION nodaltra_capture_payment_flow_event();

CREATE OR REPLACE FUNCTION nodaltra_capture_b2b_order_flow_event() RETURNS trigger
LANGUAGE plpgsql
SET search_path=pg_catalog,public
AS $$
DECLARE v_run uuid; v_sequence bigint; v_outcome text; v_event uuid;
BEGIN
  v_event := gen_random_uuid();
  v_run := nodaltra_resolve_flow_run_ref(NEW.actor_tenant_id,NEW.actor_location_id,'nodaltra-economic-network','b2b_order',NEW.order_id::text);
  SELECT COALESCE(MAX(sequence),0)+1 INTO v_sequence
    FROM nodaltra_flow_events
    WHERE tenant_id=NEW.actor_tenant_id AND location_id=NEW.actor_location_id AND flow_run_id=v_run;
  v_outcome := CASE WHEN NEW.event_type='rejected' THEN 'rejected'
                    WHEN NEW.event_type='cancelled' THEN 'blocked'
                    WHEN NEW.event_type='note' THEN 'review_required'
                    WHEN NEW.event_type IN ('submitted','processing','ready','dispatched') THEN 'waiting'
                    ELSE 'succeeded' END;
  INSERT INTO nodaltra_flow_events(
    tenant_id,location_id,event_id,flow_run_id,source_system,flow_key,stage_key,
    outcome,sequence,occurred_at,actor_id,source_event_id
  ) VALUES (
    NEW.actor_tenant_id,NEW.actor_location_id,v_event,v_run,'nodaltra-economic-network',
    'b2b_order',NEW.event_type,v_outcome,v_sequence,NEW.occurred_at,NEW.actor_id::text,NEW.event_id
  );
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS nodaltra_b2b_order_flow_projection ON nodaltra_b2b_order_events;
CREATE TRIGGER nodaltra_b2b_order_flow_projection
  AFTER INSERT ON nodaltra_b2b_order_events
  FOR EACH ROW EXECUTE FUNCTION nodaltra_capture_b2b_order_flow_event();

CREATE OR REPLACE FUNCTION nodaltra_capture_purchase_order_flow_event() RETURNS trigger
LANGUAGE plpgsql
SET search_path=pg_catalog,public
AS $$
DECLARE v_event uuid; v_run uuid; v_sequence bigint; v_stage text; v_actor text;
BEGIN
  IF TG_OP='UPDATE' AND NEW.status IS NOT DISTINCT FROM OLD.status THEN RETURN NEW; END IF;
  v_event := gen_random_uuid();
  v_run := nodaltra_resolve_flow_run_ref(NEW.tenant_id,NEW.location_id,'nodaltra-economic-network','purchase_order',NEW.purchase_order_id::text);
  SELECT COALESCE(MAX(sequence),0)+1 INTO v_sequence
    FROM nodaltra_flow_events
    WHERE tenant_id=NEW.tenant_id AND location_id=NEW.location_id AND flow_run_id=v_run;
  v_stage := CASE WHEN TG_OP='INSERT' THEN 'created' ELSE 'status_'||NEW.status END;
  v_actor := COALESCE(NULLIF(current_setting('app.user_id',true),''),NEW.created_by::text);
  INSERT INTO nodaltra_flow_events(
    tenant_id,location_id,event_id,flow_run_id,source_system,flow_key,stage_key,
    outcome,sequence,occurred_at,actor_id,source_event_id
  ) VALUES (
    NEW.tenant_id,NEW.location_id,v_event,v_run,'nodaltra-economic-network',
    'purchase_order',v_stage,
    CASE WHEN NEW.status='cancelled' THEN 'blocked'
         WHEN NEW.status='received' THEN 'succeeded'
         WHEN NEW.status IN ('draft','submitted','approved','ordered','partially_received') THEN 'waiting'
         ELSE 'review_required' END,
    v_sequence,COALESCE(NEW.updated_at,NEW.created_at,now()),v_actor,v_event
  );
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS nodaltra_purchase_order_flow_insert ON nodaltra_purchase_orders;
CREATE TRIGGER nodaltra_purchase_order_flow_insert
  AFTER INSERT ON nodaltra_purchase_orders
  FOR EACH ROW EXECUTE FUNCTION nodaltra_capture_purchase_order_flow_event();
DROP TRIGGER IF EXISTS nodaltra_purchase_order_flow_status ON nodaltra_purchase_orders;
CREATE TRIGGER nodaltra_purchase_order_flow_status
  AFTER UPDATE OF status ON nodaltra_purchase_orders
  FOR EACH ROW EXECUTE FUNCTION nodaltra_capture_purchase_order_flow_event();

CREATE OR REPLACE FUNCTION nodaltra_capture_business_flow_event()
RETURNS trigger
LANGUAGE plpgsql
SET search_path=pg_catalog,public
AS $$
DECLARE
  v_row jsonb;
  v_old jsonb;
  v_tenant text;
  v_location text;
  v_source_system text;
  v_flow_key text;
  v_source_ref text;
  v_stage text;
  v_status text;
  v_quality text;
  v_actor text;
  v_outcome text;
  v_occurred_at timestamptz;
  v_run uuid;
  v_event uuid;
  v_sequence bigint;
BEGIN
  v_row := to_jsonb(NEW);
  IF TG_OP='UPDATE' THEN v_old := to_jsonb(OLD); END IF;

  IF TG_TABLE_NAME='nodaltra_agro_supply_offers' THEN
    v_tenant:=v_row->>'seller_tenant_id';
    v_location:=v_row->>'seller_location_id';
    v_source_system:='nodaltra-agro';
    v_flow_key:='supply_offer';
    v_source_ref:=v_row->>'supply_offer_id';
    v_status:=v_row->>'status';
    v_quality:=v_row->>'quality_status';
    IF TG_OP='UPDATE' AND v_status IS NOT DISTINCT FROM v_old->>'status'
       AND v_quality IS NOT DISTINCT FROM v_old->>'quality_status' THEN RETURN NEW; END IF;
    IF TG_OP='INSERT' THEN
      v_stage:='offer_created';
      v_outcome:=CASE v_quality WHEN 'verified' THEN 'succeeded' WHEN 'rejected' THEN 'rejected' ELSE 'review_required' END;
    ELSIF v_quality IS DISTINCT FROM v_old->>'quality_status' THEN
      v_stage:='quality_'||v_quality;
      v_outcome:=CASE v_quality WHEN 'verified' THEN 'succeeded' WHEN 'rejected' THEN 'rejected' ELSE 'review_required' END;
    ELSE
      v_stage:='offer_'||v_status;
      v_outcome:=CASE v_status WHEN 'published' THEN 'succeeded' WHEN 'closed' THEN 'skipped' WHEN 'paused' THEN 'waiting' ELSE 'waiting' END;
    END IF;
    v_actor:=NULLIF(current_setting('app.user_id',true),'');

  ELSIF TG_TABLE_NAME='nodaltra_agro_demand_requests' THEN
    v_tenant:=v_row->>'buyer_tenant_id';
    v_location:=v_row->>'buyer_location_id';
    v_source_system:='nodaltra-agro';
    v_flow_key:='demand_request';
    v_source_ref:=v_row->>'demand_id';
    v_status:=v_row->>'status';
    IF TG_OP='UPDATE' AND v_status IS NOT DISTINCT FROM v_old->>'status' THEN RETURN NEW; END IF;
    v_stage:=CASE WHEN TG_OP='INSERT' THEN 'demand_created' ELSE 'demand_'||v_status END;
    v_outcome:=CASE v_status WHEN 'open' THEN 'waiting' WHEN 'partially_fulfilled' THEN 'waiting'
      WHEN 'fulfilled' THEN 'succeeded' WHEN 'cancelled' THEN 'blocked' WHEN 'expired' THEN 'skipped'
      ELSE 'review_required' END;
    v_actor:=COALESCE(v_row->>'created_by',NULLIF(current_setting('app.user_id',true),''));

  ELSIF TG_TABLE_NAME='nodaltra_agro_matches' THEN
    v_tenant:=v_row->>'buyer_tenant_id';
    v_location:=v_row->>'buyer_location_id';
    v_source_system:='nodaltra-agro';
    v_flow_key:='demand_request';
    v_source_ref:=v_row->>'demand_id';
    v_status:=v_row->>'status';
    IF TG_OP='UPDATE' AND v_status IS NOT DISTINCT FROM v_old->>'status' THEN RETURN NEW; END IF;
    v_stage:='match_'||v_status;
    v_outcome:=CASE v_status WHEN 'suggested' THEN 'review_required' WHEN 'ordered' THEN 'succeeded'
      WHEN 'rejected' THEN 'rejected' WHEN 'expired' THEN 'skipped' ELSE 'review_required' END;
    v_actor:=NULLIF(current_setting('app.user_id',true),'');

  ELSIF TG_TABLE_NAME='nodaltra_agro_order_reservations' THEN
    v_tenant:=v_row->>'buyer_tenant_id';
    v_location:=v_row->>'buyer_location_id';
    v_source_system:='nodaltra-agro';
    v_flow_key:='b2b_order';
    v_source_ref:=v_row->>'order_id';
    v_status:=v_row->>'status';
    IF TG_OP='UPDATE' AND v_status IS NOT DISTINCT FROM v_old->>'status' THEN RETURN NEW; END IF;
    v_stage:='reservation_'||v_status;
    v_outcome:=CASE v_status WHEN 'reserved' THEN 'waiting' WHEN 'released' THEN 'blocked'
      WHEN 'fulfilled' THEN 'succeeded' ELSE 'review_required' END;
    v_actor:=NULLIF(current_setting('app.user_id',true),'');

  ELSIF TG_TABLE_NAME='nodaltra_goods_receipts' THEN
    v_tenant:=v_row->>'tenant_id';
    v_location:=v_row->>'location_id';
    v_source_system:='nodaltra-economic-network';
    v_flow_key:='purchase_order';
    v_source_ref:=v_row->>'purchase_order_id';
    v_stage:='goods_receipt_posted';
    v_outcome:='succeeded';
    v_actor:=COALESCE(v_row->>'received_by',NULLIF(current_setting('app.user_id',true),''));
    v_occurred_at:=COALESCE((v_row->>'received_at')::timestamptz,now());

  ELSIF TG_TABLE_NAME='nodaltra_logistics_routes' THEN
    v_tenant:=v_row->>'tenant_id';
    v_location:=v_row->>'location_id';
    v_source_system:='nodaltra-economic-network';
    v_flow_key:='logistics_route';
    v_source_ref:=v_row->>'route_id';
    v_status:=v_row->>'status';
    IF TG_OP='UPDATE' AND v_status IS NOT DISTINCT FROM v_old->>'status' THEN RETURN NEW; END IF;
    v_stage:=CASE WHEN TG_OP='INSERT' THEN 'route_created' ELSE 'route_'||v_status END;
    v_outcome:=CASE v_status WHEN 'completed' THEN 'succeeded' WHEN 'cancelled' THEN 'blocked'
      WHEN 'draft' THEN 'waiting' WHEN 'planned' THEN 'waiting' WHEN 'dispatched' THEN 'waiting'
      WHEN 'in_progress' THEN 'waiting' ELSE 'review_required' END;
    v_actor:=COALESCE(v_row->>'created_by',NULLIF(current_setting('app.user_id',true),''));

  ELSIF TG_TABLE_NAME='nodaltra_reconciliation_batches' THEN
    v_tenant:=v_row->>'tenant_id';
    v_location:=v_row->>'location_id';
    v_source_system:='nodaltra-economic-network';
    v_flow_key:='payment_reconciliation';
    v_source_ref:=v_row->>'batch_id';
    v_status:=v_row->>'status';
    IF TG_OP='UPDATE' AND v_status IS NOT DISTINCT FROM v_old->>'status' THEN RETURN NEW; END IF;
    v_stage:=CASE WHEN TG_OP='INSERT' THEN 'reconciliation_created' ELSE 'reconciliation_'||v_status END;
    v_outcome:=CASE v_status WHEN 'draft' THEN 'waiting' WHEN 'partial' THEN 'review_required'
      WHEN 'reconciled' THEN 'succeeded' ELSE 'review_required' END;
    v_actor:=COALESCE(v_row->>'created_by',NULLIF(current_setting('app.user_id',true),''));

  ELSIF TG_TABLE_NAME='nodaltra_b2b_listings' THEN
    v_tenant:=v_row->>'tenant_id';
    v_location:=v_row->>'location_id';
    v_source_system:='nodaltra-economic-network';
    v_flow_key:='b2b_listing';
    v_source_ref:=v_row->>'listing_id';
    v_status:=v_row->>'status';
    v_quality:=v_row->>'information_status';
    IF TG_OP='UPDATE' AND v_status IS NOT DISTINCT FROM v_old->>'status'
       AND v_quality IS NOT DISTINCT FROM v_old->>'information_status' THEN RETURN NEW; END IF;
    IF v_quality IS DISTINCT FROM v_old->>'information_status' THEN
      v_stage:='listing_information_'||v_quality;
      v_outcome:=CASE v_quality WHEN 'verified' THEN 'succeeded' WHEN 'conflict' THEN 'review_required' ELSE 'review_required' END;
    ELSE
      v_stage:=CASE WHEN TG_OP='INSERT' THEN 'listing_created' ELSE 'listing_'||v_status END;
      v_outcome:=CASE v_status WHEN 'active' THEN 'succeeded' WHEN 'archived' THEN 'skipped'
        ELSE 'waiting' END;
    END IF;
    v_actor:=COALESCE(v_row->>'created_by',NULLIF(current_setting('app.user_id',true),''));

  ELSE
    RETURN NEW;
  END IF;

  IF v_tenant IS NULL OR v_location IS NULL OR v_source_ref IS NULL THEN
    RAISE EXCEPTION 'Flow source scope/reference missing for table %',TG_TABLE_NAME;
  END IF;

  v_run:=nodaltra_resolve_flow_run_ref(v_tenant,v_location,v_source_system,v_flow_key,v_source_ref);
  SELECT COALESCE(MAX(sequence),0)+1 INTO v_sequence
    FROM nodaltra_flow_events
   WHERE tenant_id=v_tenant AND location_id=v_location AND flow_run_id=v_run;
  v_event:=gen_random_uuid();
  v_occurred_at:=COALESCE(v_occurred_at,(v_row->>'updated_at')::timestamptz,(v_row->>'created_at')::timestamptz,now());

  INSERT INTO nodaltra_flow_events(
    tenant_id,location_id,event_id,flow_run_id,source_system,flow_key,stage_key,
    outcome,sequence,occurred_at,actor_id,source_event_id
  ) VALUES(
    v_tenant,v_location,v_event,v_run,v_source_system,v_flow_key,v_stage,
    v_outcome,v_sequence,v_occurred_at,v_actor,v_event
  );
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS nodaltra_agro_supply_offer_flow ON nodaltra_agro_supply_offers;
CREATE TRIGGER nodaltra_agro_supply_offer_flow
  AFTER INSERT OR UPDATE OF status,quality_status ON nodaltra_agro_supply_offers
  FOR EACH ROW EXECUTE FUNCTION nodaltra_capture_business_flow_event();

DROP TRIGGER IF EXISTS nodaltra_agro_demand_flow ON nodaltra_agro_demand_requests;
CREATE TRIGGER nodaltra_agro_demand_flow
  AFTER INSERT OR UPDATE OF status ON nodaltra_agro_demand_requests
  FOR EACH ROW EXECUTE FUNCTION nodaltra_capture_business_flow_event();

DROP TRIGGER IF EXISTS nodaltra_agro_match_flow ON nodaltra_agro_matches;
CREATE TRIGGER nodaltra_agro_match_flow
  AFTER INSERT OR UPDATE OF status ON nodaltra_agro_matches
  FOR EACH ROW EXECUTE FUNCTION nodaltra_capture_business_flow_event();

DROP TRIGGER IF EXISTS nodaltra_agro_reservation_flow ON nodaltra_agro_order_reservations;
CREATE TRIGGER nodaltra_agro_reservation_flow
  AFTER INSERT OR UPDATE OF status ON nodaltra_agro_order_reservations
  FOR EACH ROW EXECUTE FUNCTION nodaltra_capture_business_flow_event();

DROP TRIGGER IF EXISTS nodaltra_goods_receipt_flow ON nodaltra_goods_receipts;
CREATE TRIGGER nodaltra_goods_receipt_flow
  AFTER INSERT ON nodaltra_goods_receipts
  FOR EACH ROW EXECUTE FUNCTION nodaltra_capture_business_flow_event();

DROP TRIGGER IF EXISTS nodaltra_logistics_route_flow ON nodaltra_logistics_routes;
CREATE TRIGGER nodaltra_logistics_route_flow
  AFTER INSERT OR UPDATE OF status ON nodaltra_logistics_routes
  FOR EACH ROW EXECUTE FUNCTION nodaltra_capture_business_flow_event();

DROP TRIGGER IF EXISTS nodaltra_reconciliation_batch_flow ON nodaltra_reconciliation_batches;
CREATE TRIGGER nodaltra_reconciliation_batch_flow
  AFTER INSERT OR UPDATE OF status ON nodaltra_reconciliation_batches
  FOR EACH ROW EXECUTE FUNCTION nodaltra_capture_business_flow_event();

DROP TRIGGER IF EXISTS nodaltra_b2b_listing_flow ON nodaltra_b2b_listings;
CREATE TRIGGER nodaltra_b2b_listing_flow
  AFTER INSERT OR UPDATE OF status,information_status ON nodaltra_b2b_listings
  FOR EACH ROW EXECUTE FUNCTION nodaltra_capture_business_flow_event();

COMMIT;
