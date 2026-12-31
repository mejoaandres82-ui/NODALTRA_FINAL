-- Immutable B2B Agro seller settlement statements and per-delivery deductions.
CREATE TABLE public.nodaltra_agro_b2b_settlements (
 tenant_id text NOT NULL,location_id text NOT NULL,settlement_id uuid NOT NULL,buyer_tenant_id text NOT NULL,buyer_location_id text NOT NULL,order_id uuid NOT NULL,
 production_lot_id uuid NOT NULL,statement_reference text NOT NULL CHECK(length(trim(statement_reference)) BETWEEN 1 AND 180),issued_on date NOT NULL,
 currency char(3) NOT NULL CHECK(currency ~ '^[A-Z]{3}$'),expected_fulfillment_count integer NOT NULL CHECK(expected_fulfillment_count>0),
 expected_quantity numeric(20,6) NOT NULL CHECK(expected_quantity>0),expected_gross_minor bigint NOT NULL CHECK(expected_gross_minor>=0),
 evidence_reference text CHECK(evidence_reference IS NULL OR length(evidence_reference)<=240),note text NOT NULL CHECK(length(trim(note)) BETWEEN 12 AND 1200),
 idempotency_key text NOT NULL CHECK(length(trim(idempotency_key)) BETWEEN 12 AND 180),request_sha256 char(64) NOT NULL CHECK(request_sha256 ~ '^[a-f0-9]{64}$'),
 actor_id uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(tenant_id,location_id,settlement_id),
 UNIQUE(tenant_id,location_id,order_id),UNIQUE(tenant_id,location_id,idempotency_key),
 FOREIGN KEY(tenant_id,location_id) REFERENCES public.nodaltra_locations(tenant_id,location_id) ON DELETE RESTRICT,
 FOREIGN KEY(buyer_tenant_id,buyer_location_id) REFERENCES public.nodaltra_locations(tenant_id,location_id) ON DELETE RESTRICT,
 FOREIGN KEY(buyer_tenant_id,buyer_location_id,order_id) REFERENCES public.nodaltra_b2b_orders(buyer_tenant_id,buyer_location_id,order_id) ON DELETE RESTRICT,
 FOREIGN KEY(tenant_id,location_id,production_lot_id) REFERENCES public.nodaltra_agro_lots(tenant_id,location_id,production_lot_id) ON DELETE RESTRICT
);
CREATE TABLE public.nodaltra_agro_b2b_settlement_lines (
 tenant_id text NOT NULL,location_id text NOT NULL,settlement_id uuid NOT NULL,line_id uuid NOT NULL,buyer_tenant_id text NOT NULL,buyer_location_id text NOT NULL,
 order_id uuid NOT NULL,order_line_id uuid NOT NULL,fulfillment_id uuid NOT NULL,production_lot_id uuid NOT NULL,
 quantity_settled numeric(20,6) NOT NULL CHECK(quantity_settled>0),quantity_unit text NOT NULL CHECK(length(trim(quantity_unit)) BETWEEN 1 AND 40),
 currency char(3) NOT NULL CHECK(currency ~ '^[A-Z]{3}$'),gross_amount_minor bigint NOT NULL CHECK(gross_amount_minor>=0),
 discount_minor bigint NOT NULL DEFAULT 0 CHECK(discount_minor>=0),returns_minor bigint NOT NULL DEFAULT 0 CHECK(returns_minor>=0),
 rebate_minor bigint NOT NULL DEFAULT 0 CHECK(rebate_minor>=0),withholding_minor bigint NOT NULL DEFAULT 0 CHECK(withholding_minor>=0),
 tax_withheld_minor bigint NOT NULL DEFAULT 0 CHECK(tax_withheld_minor>=0),penalty_minor bigint NOT NULL DEFAULT 0 CHECK(penalty_minor>=0),
 commission_minor bigint NOT NULL DEFAULT 0 CHECK(commission_minor>=0),freight_minor bigint NOT NULL DEFAULT 0 CHECK(freight_minor>=0),
 other_deduction_minor bigint NOT NULL DEFAULT 0 CHECK(other_deduction_minor>=0),
 net_payable_minor bigint GENERATED ALWAYS AS (gross_amount_minor-discount_minor-returns_minor-rebate_minor-withholding_minor-tax_withheld_minor-penalty_minor-commission_minor-freight_minor-other_deduction_minor) STORED,
 evidence_reference text CHECK(evidence_reference IS NULL OR length(evidence_reference)<=240),note text CHECK(note IS NULL OR length(note)<=500),
 actor_id uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(tenant_id,location_id,settlement_id,line_id),
 UNIQUE(tenant_id,location_id,fulfillment_id),
 FOREIGN KEY(tenant_id,location_id,settlement_id) REFERENCES public.nodaltra_agro_b2b_settlements(tenant_id,location_id,settlement_id) ON DELETE RESTRICT,
 FOREIGN KEY(buyer_tenant_id,buyer_location_id,order_id,order_line_id) REFERENCES public.nodaltra_b2b_order_lines(buyer_tenant_id,buyer_location_id,order_id,line_id) ON DELETE RESTRICT,
 FOREIGN KEY(tenant_id,location_id,fulfillment_id) REFERENCES public.nodaltra_agro_fulfillments(seller_tenant_id,seller_location_id,fulfillment_id) ON DELETE RESTRICT,
 FOREIGN KEY(tenant_id,location_id,production_lot_id) REFERENCES public.nodaltra_agro_lots(tenant_id,location_id,production_lot_id) ON DELETE RESTRICT,CHECK(net_payable_minor>=0)
);
CREATE INDEX nodaltra_agro_b2b_settlements_order ON public.nodaltra_agro_b2b_settlements(tenant_id,location_id,order_id,issued_on DESC);
CREATE INDEX nodaltra_agro_b2b_settlement_lines_lot ON public.nodaltra_agro_b2b_settlement_lines(tenant_id,location_id,production_lot_id,settlement_id);

CREATE OR REPLACE FUNCTION public.nodaltra_agro_b2b_settlement_header_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
DECLARE v_order record;v_line record;v_lines integer;v_fc integer;v_dc integer;v_qty numeric(20,6);v_units integer;v_lots_count integer;v_lots uuid[];
BEGIN
 IF NEW.tenant_id IS DISTINCT FROM current_setting('app.tenant_id',true) OR NEW.location_id IS DISTINCT FROM current_setting('app.location_id',true) OR NEW.actor_id::text IS DISTINCT FROM current_setting('app.user_id',true) THEN RAISE EXCEPTION 'Agro settlement seller scope/actor mismatch' USING ERRCODE='42501'; END IF;
 SELECT o.* INTO v_order FROM public.nodaltra_b2b_orders o WHERE o.buyer_tenant_id=NEW.buyer_tenant_id AND o.buyer_location_id=NEW.buyer_location_id AND o.order_id=NEW.order_id AND o.seller_tenant_id=NEW.tenant_id AND o.seller_location_id=NEW.location_id FOR UPDATE;
 IF NOT FOUND OR v_order.status NOT IN ('delivered','completed') THEN RAISE EXCEPTION 'A fully delivered B2B order is required' USING ERRCODE='23514'; END IF;
 SELECT count(*)::integer INTO v_lines FROM public.nodaltra_b2b_order_lines l WHERE l.buyer_tenant_id=NEW.buyer_tenant_id AND l.buyer_location_id=NEW.buyer_location_id AND l.order_id=NEW.order_id AND l.seller_tenant_id=NEW.tenant_id AND l.seller_location_id=NEW.location_id;
 IF v_lines<>1 THEN RAISE EXCEPTION 'Settlement v1 requires exactly one B2B order line' USING ERRCODE='23514'; END IF;
 SELECT l.* INTO v_line FROM public.nodaltra_b2b_order_lines l WHERE l.buyer_tenant_id=NEW.buyer_tenant_id AND l.buyer_location_id=NEW.buyer_location_id AND l.order_id=NEW.order_id AND l.seller_tenant_id=NEW.tenant_id AND l.seller_location_id=NEW.location_id LIMIT 1;
 IF v_line.currency<>v_order.currency OR v_line.line_total_minor<>v_order.total_minor OR v_line.quantity<>v_order.quantity THEN RAISE EXCEPTION 'B2B order and line snapshot do not reconcile' USING ERRCODE='23514'; END IF;
 SELECT count(*)::integer,count(*) FILTER(WHERE f.status='delivered')::integer,COALESCE(sum(f.quantity) FILTER(WHERE f.status='delivered'),0)::numeric(20,6),count(DISTINCT f.quantity_unit)::integer,count(DISTINCT f.production_lot_id)::integer,array_agg(DISTINCT f.production_lot_id)
 INTO v_fc,v_dc,v_qty,v_units,v_lots_count,v_lots FROM public.nodaltra_agro_fulfillments f
 WHERE f.seller_tenant_id=NEW.tenant_id AND f.seller_location_id=NEW.location_id AND f.buyer_tenant_id=NEW.buyer_tenant_id AND f.buyer_location_id=NEW.buyer_location_id AND f.order_id=NEW.order_id;
 IF v_fc<1 OR v_dc<>v_fc OR v_units<>1 OR v_lots_count<>1 OR v_qty<>v_line.quantity
 OR (SELECT min(f.quantity_unit) FROM public.nodaltra_agro_fulfillments f WHERE f.seller_tenant_id=NEW.tenant_id AND f.seller_location_id=NEW.location_id AND f.buyer_tenant_id=NEW.buyer_tenant_id AND f.buyer_location_id=NEW.buyer_location_id AND f.order_id=NEW.order_id)<>v_line.unit THEN
  RAISE EXCEPTION 'Delivered fulfilments must reconcile to one order line and one production lot' USING ERRCODE='23514';
 END IF;
 NEW.production_lot_id:=v_lots[1];NEW.currency:=v_line.currency;NEW.expected_fulfillment_count:=v_fc;NEW.expected_quantity:=v_line.quantity;NEW.expected_gross_minor:=v_line.line_total_minor;RETURN NEW;
END;$$;
CREATE TRIGGER nodaltra_agro_b2b_settlement_header_guard BEFORE INSERT ON public.nodaltra_agro_b2b_settlements FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_b2b_settlement_header_guard();

CREATE OR REPLACE FUNCTION public.nodaltra_agro_b2b_settlement_line_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
DECLARE v_h record;v_f record;v_line record;v_count integer;v_qty numeric(20,6);v_gross bigint;
BEGIN
 IF NEW.tenant_id IS DISTINCT FROM current_setting('app.tenant_id',true) OR NEW.location_id IS DISTINCT FROM current_setting('app.location_id',true) OR NEW.actor_id::text IS DISTINCT FROM current_setting('app.user_id',true) THEN RAISE EXCEPTION 'Agro settlement line seller scope/actor mismatch' USING ERRCODE='42501'; END IF;
 SELECT h.* INTO v_h FROM public.nodaltra_agro_b2b_settlements h WHERE h.tenant_id=NEW.tenant_id AND h.location_id=NEW.location_id AND h.settlement_id=NEW.settlement_id FOR UPDATE;
 IF NOT FOUND OR v_h.buyer_tenant_id<>NEW.buyer_tenant_id OR v_h.buyer_location_id<>NEW.buyer_location_id OR v_h.order_id<>NEW.order_id OR v_h.production_lot_id<>NEW.production_lot_id OR v_h.currency<>NEW.currency THEN RAISE EXCEPTION 'Settlement line does not match statement header' USING ERRCODE='23514'; END IF;
 SELECT f.* INTO v_f FROM public.nodaltra_agro_fulfillments f WHERE f.seller_tenant_id=NEW.tenant_id AND f.seller_location_id=NEW.location_id AND f.fulfillment_id=NEW.fulfillment_id AND f.buyer_tenant_id=NEW.buyer_tenant_id AND f.buyer_location_id=NEW.buyer_location_id AND f.order_id=NEW.order_id AND f.production_lot_id=NEW.production_lot_id AND f.status='delivered' FOR UPDATE;
 IF NOT FOUND OR v_f.quantity<>NEW.quantity_settled OR v_f.quantity_unit<>NEW.quantity_unit THEN RAISE EXCEPTION 'Settlement quantity must equal delivered fulfilment snapshot' USING ERRCODE='23514'; END IF;
 SELECT l.* INTO v_line FROM public.nodaltra_b2b_order_lines l WHERE l.buyer_tenant_id=NEW.buyer_tenant_id AND l.buyer_location_id=NEW.buyer_location_id AND l.order_id=NEW.order_id AND l.line_id=NEW.order_line_id AND l.seller_tenant_id=NEW.tenant_id AND l.seller_location_id=NEW.location_id;
 IF NOT FOUND OR v_line.currency<>NEW.currency OR v_line.unit<>NEW.quantity_unit THEN RAISE EXCEPTION 'Settlement line must match order-line currency and unit' USING ERRCODE='23514'; END IF;
 SELECT count(*)::integer,COALESCE(sum(l.quantity_settled),0)::numeric(20,6),COALESCE(sum(l.gross_amount_minor),0)::bigint INTO v_count,v_qty,v_gross FROM public.nodaltra_agro_b2b_settlement_lines l WHERE l.tenant_id=NEW.tenant_id AND l.location_id=NEW.location_id AND l.settlement_id=NEW.settlement_id;
 IF v_count+1>v_h.expected_fulfillment_count OR v_qty+NEW.quantity_settled>v_h.expected_quantity OR v_gross+NEW.gross_amount_minor>v_h.expected_gross_minor THEN RAISE EXCEPTION 'Settlement lines exceed delivered quantity or contractual gross' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END;$$;
CREATE TRIGGER nodaltra_agro_b2b_settlement_line_guard BEFORE INSERT ON public.nodaltra_agro_b2b_settlement_lines FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_b2b_settlement_line_guard();

CREATE OR REPLACE FUNCTION public.nodaltra_agro_b2b_settlement_complete_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
DECLARE v_count integer;v_qty numeric(20,6);v_gross bigint;
BEGIN
 SELECT count(*)::integer,COALESCE(sum(l.quantity_settled),0)::numeric(20,6),COALESCE(sum(l.gross_amount_minor),0)::bigint INTO v_count,v_qty,v_gross FROM public.nodaltra_agro_b2b_settlement_lines l WHERE l.tenant_id=NEW.tenant_id AND l.location_id=NEW.location_id AND l.settlement_id=NEW.settlement_id;
 IF v_count<>NEW.expected_fulfillment_count OR v_qty<>NEW.expected_quantity OR v_gross<>NEW.expected_gross_minor THEN RAISE EXCEPTION 'Settlement must reconcile every delivery and full contractual gross' USING ERRCODE='23514'; END IF;RETURN NULL;
END;$$;
CREATE CONSTRAINT TRIGGER nodaltra_agro_b2b_settlement_complete AFTER INSERT ON public.nodaltra_agro_b2b_settlements DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_b2b_settlement_complete_guard();

CREATE OR REPLACE FUNCTION public.nodaltra_agro_b2b_settlement_reject_mutation()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
BEGIN RAISE EXCEPTION 'Agro B2B settlement statements are append-only; corrections require a credit/debit-note workflow' USING ERRCODE='55000';END;$$;
CREATE TRIGGER nodaltra_agro_b2b_settlements_no_update BEFORE UPDATE OR DELETE ON public.nodaltra_agro_b2b_settlements FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_b2b_settlement_reject_mutation();
CREATE TRIGGER nodaltra_agro_b2b_settlement_lines_no_update BEFORE UPDATE OR DELETE ON public.nodaltra_agro_b2b_settlement_lines FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_b2b_settlement_reject_mutation();

ALTER TABLE public.nodaltra_agro_b2b_settlements ENABLE ROW LEVEL SECURITY;ALTER TABLE public.nodaltra_agro_b2b_settlements FORCE ROW LEVEL SECURITY;
CREATE POLICY nodaltra_agro_b2b_settlements_participant_read ON public.nodaltra_agro_b2b_settlements FOR SELECT USING ((tenant_id=current_setting('app.tenant_id',true) AND location_id=current_setting('app.location_id',true)) OR (buyer_tenant_id=current_setting('app.tenant_id',true) AND buyer_location_id=current_setting('app.location_id',true)));
CREATE POLICY nodaltra_agro_b2b_settlements_seller_insert ON public.nodaltra_agro_b2b_settlements FOR INSERT WITH CHECK (tenant_id=current_setting('app.tenant_id',true) AND location_id=current_setting('app.location_id',true));
ALTER TABLE public.nodaltra_agro_b2b_settlement_lines ENABLE ROW LEVEL SECURITY;ALTER TABLE public.nodaltra_agro_b2b_settlement_lines FORCE ROW LEVEL SECURITY;
CREATE POLICY nodaltra_agro_b2b_settlement_lines_participant_read ON public.nodaltra_agro_b2b_settlement_lines FOR SELECT USING ((tenant_id=current_setting('app.tenant_id',true) AND location_id=current_setting('app.location_id',true)) OR (buyer_tenant_id=current_setting('app.tenant_id',true) AND buyer_location_id=current_setting('app.location_id',true)));
CREATE POLICY nodaltra_agro_b2b_settlement_lines_seller_insert ON public.nodaltra_agro_b2b_settlement_lines FOR INSERT WITH CHECK (tenant_id=current_setting('app.tenant_id',true) AND location_id=current_setting('app.location_id',true));
REVOKE ALL PRIVILEGES ON TABLE public.nodaltra_agro_b2b_settlements,public.nodaltra_agro_b2b_settlement_lines FROM PUBLIC,anon,authenticated,nodaltra_app;
GRANT SELECT,INSERT ON TABLE public.nodaltra_agro_b2b_settlements,public.nodaltra_agro_b2b_settlement_lines TO nodaltra_app;
REVOKE ALL ON FUNCTION public.nodaltra_agro_b2b_settlement_header_guard() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.nodaltra_agro_b2b_settlement_line_guard() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.nodaltra_agro_b2b_settlement_complete_guard() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.nodaltra_agro_b2b_settlement_reject_mutation() FROM PUBLIC,anon,authenticated;
UPDATE public.nodaltra_roles SET template_version=8 WHERE is_system=true AND template_version<8;
INSERT INTO public.nodaltra_role_permissions(tenant_id,role_id,permission_code) SELECT r.tenant_id,r.role_id,'agro.settlement.manage' FROM public.nodaltra_roles r WHERE r.is_system=true AND r.code IN ('owner','manager') ON CONFLICT DO NOTHING;
COMMENT ON TABLE public.nodaltra_agro_b2b_settlements IS 'Append-only seller settlement statement for fully delivered single-line B2B Agro orders.';
COMMENT ON TABLE public.nodaltra_agro_b2b_settlement_lines IS 'Append-only per-delivery deduction breakdown and generated net payable.';
