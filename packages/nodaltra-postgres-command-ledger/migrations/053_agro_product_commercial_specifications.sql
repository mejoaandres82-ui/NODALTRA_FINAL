-- NODALTRA Agro product-specific commercial specification taxonomy v1.
-- Classification is product-code/version scoped. No free-text alias or fuzzy match
-- is accepted as equivalence; source-market mappings require independent review.

CREATE TABLE public.nodaltra_agro_ref_product_spec_schemas (
  schema_code text NOT NULL CHECK(schema_code ~ '^[a-z][a-z0-9_.-]{2,119}$'),
  schema_version smallint NOT NULL CHECK(schema_version > 0),
  product_category text NOT NULL CHECK(length(trim(product_category)) BETWEEN 1 AND 40),
  product_code text NOT NULL CHECK(length(trim(product_code)) BETWEEN 1 AND 80),
  schema_name text NOT NULL CHECK(length(trim(schema_name)) BETWEEN 1 AND 160),
  schema_status text NOT NULL DEFAULT 'draft' CHECK(schema_status IN ('draft','active','retired')),
  effective_from date,
  effective_until date,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(schema_code,schema_version),
  UNIQUE(product_category,product_code,schema_version),
  CHECK(effective_until IS NULL OR effective_from IS NULL OR effective_until>=effective_from)
);
CREATE UNIQUE INDEX nodaltra_agro_ref_product_spec_one_active
  ON public.nodaltra_agro_ref_product_spec_schemas(product_category,product_code)
  WHERE schema_status='active';

CREATE TABLE public.nodaltra_agro_ref_product_spec_dimensions (
  schema_code text NOT NULL,
  schema_version smallint NOT NULL,
  dimension_code text NOT NULL CHECK(dimension_code ~ '^[a-z][a-z0-9_]{1,63}$'),
  display_name text NOT NULL CHECK(length(trim(display_name)) BETWEEN 1 AND 100),
  value_mode text NOT NULL CHECK(value_mode IN ('controlled','schemed','numeric')),
  unit_code text,
  comparison_rule text NOT NULL CHECK(comparison_rule IN ('exact','numeric_tolerance')),
  required_for_comparability boolean NOT NULL DEFAULT true,
  tolerance numeric(20,8) NOT NULL DEFAULT 0 CHECK(tolerance>=0),
  minimum_value numeric(20,8),
  maximum_value numeric(20,8),
  display_order smallint NOT NULL DEFAULT 0,
  PRIMARY KEY(schema_code,schema_version,dimension_code),
  FOREIGN KEY(schema_code,schema_version)
    REFERENCES public.nodaltra_agro_ref_product_spec_schemas(schema_code,schema_version) ON DELETE RESTRICT,
  CHECK((value_mode='numeric' AND unit_code IS NOT NULL AND comparison_rule IN ('exact','numeric_tolerance'))
     OR (value_mode<>'numeric' AND unit_code IS NULL AND comparison_rule='exact')),
  CHECK(minimum_value IS NULL OR maximum_value IS NULL OR maximum_value>=minimum_value),
  CHECK(value_mode='numeric' OR (minimum_value IS NULL AND maximum_value IS NULL AND tolerance=0))
);

CREATE TABLE public.nodaltra_agro_ref_product_spec_values (
  schema_code text NOT NULL,
  schema_version smallint NOT NULL,
  dimension_code text NOT NULL,
  value_code text NOT NULL CHECK(value_code ~ '^[A-Z0-9][A-Z0-9_.-]{0,79}$'),
  value_namespace text NOT NULL DEFAULT 'NODALTRA' CHECK(value_namespace ~ '^[A-Z0-9][A-Z0-9_.:-]{1,79}$'),
  display_label text NOT NULL CHECK(length(trim(display_label)) BETWEEN 1 AND 120),
  display_order smallint NOT NULL DEFAULT 0,
  PRIMARY KEY(schema_code,schema_version,dimension_code,value_namespace,value_code),
  FOREIGN KEY(schema_code,schema_version,dimension_code)
    REFERENCES public.nodaltra_agro_ref_product_spec_dimensions(schema_code,schema_version,dimension_code) ON DELETE RESTRICT
);

-- The seeded product profiles cover the existing SNIIM product codes only.
-- Values such as quality grade, cultivar and calibre are namespaced by their
-- issuing scheme; the taxonomy intentionally does not translate "Primera"
-- into a universal grade.
INSERT INTO public.nodaltra_agro_ref_product_spec_schemas
(schema_code,schema_version,product_category,product_code,schema_name,schema_status,effective_from)
VALUES
('agro.crop.tomate_saladette',1,'crop','tomate_saladette','Tomate saladette — especificación comercial v1','active',DATE '2026-12-30'),
('agro.crop.calabacita_italiana',1,'crop','calabacita_italiana','Calabacita italiana — especificación comercial v1','active',DATE '2026-12-30'),
('agro.crop.fresa_importada',1,'crop','fresa_importada','Fresa — especificación comercial v1','active',DATE '2026-12-30'),
('agro.crop.papa_alpha',1,'crop','papa_alpha','Papa Alpha — especificación comercial v1','active',DATE '2026-12-30'),
('agro.crop.cebolla_bola',1,'crop','cebolla_bola','Cebolla bola — especificación comercial v1','active',DATE '2026-12-30'),
('agro.crop.tomate_verde',1,'crop','tomate_verde','Tomate verde — especificación comercial v1','active',DATE '2026-12-30'),
('agro.crop.aguacate_hass',1,'crop','aguacate_hass','Aguacate Hass — especificación comercial v1','active',DATE '2026-12-30'),
('agro.crop.nopal',1,'crop','nopal','Nopal — especificación comercial v1','active',DATE '2026-12-30'),
('agro.crop.chile_poblano',1,'crop','chile_poblano','Chile poblano — especificación comercial v1','active',DATE '2026-12-30'),
('agro.crop.chile_morron',1,'crop','chile_morron','Chile morrón — especificación comercial v1','active',DATE '2026-12-30'),
('agro.crop.champinon',1,'crop','champiñon','Champiñón — especificación comercial v1','active',DATE '2026-12-30')
ON CONFLICT(schema_code,schema_version) DO NOTHING;

INSERT INTO public.nodaltra_agro_ref_product_spec_dimensions
(schema_code,schema_version,dimension_code,display_name,value_mode,unit_code,comparison_rule,required_for_comparability,tolerance,minimum_value,maximum_value,display_order)
SELECT s.schema_code,s.schema_version,d.dimension_code,d.display_name,d.value_mode,d.unit_code,d.comparison_rule,d.required_for_comparability,d.tolerance,d.minimum_value,d.maximum_value,d.display_order
FROM public.nodaltra_agro_ref_product_spec_schemas s
CROSS JOIN (VALUES
 ('variety_code','Variedad / cultivar','schemed',NULL,'exact',true,0::numeric,NULL::numeric,NULL::numeric,10),
 ('quality_grade_code','Grado comercial y esquema emisor','schemed',NULL,'exact',true,0::numeric,NULL::numeric,NULL::numeric,20),
 ('calibre_code','Calibre / clase de tamaño y esquema emisor','schemed',NULL,'exact',true,0::numeric,NULL::numeric,NULL::numeric,30),
 ('presentation_code','Presentación comercial','controlled',NULL,'exact',true,0::numeric,NULL::numeric,NULL::numeric,40),
 ('net_content','Contenido neto por presentación','numeric','kg','numeric_tolerance',true,0::numeric,0.000001::numeric,100000::numeric,50),
 ('condition_code','Condición de conservación','controlled',NULL,'exact',true,0::numeric,NULL::numeric,NULL::numeric,60),
 ('delivery_basis_code','Base comercial','controlled',NULL,'exact',true,0::numeric,NULL::numeric,NULL::numeric,70),
 ('delivery_point_code','Punto de entrega / mercado','schemed',NULL,'exact',true,0::numeric,NULL::numeric,NULL::numeric,80)
) AS d(dimension_code,display_name,value_mode,unit_code,comparison_rule,required_for_comparability,tolerance,minimum_value,maximum_value,display_order)
WHERE s.schema_status='active'
ON CONFLICT(schema_code,schema_version,dimension_code) DO NOTHING;

INSERT INTO public.nodaltra_agro_ref_product_spec_values
(schema_code,schema_version,dimension_code,value_code,value_namespace,display_label,display_order)
SELECT s.schema_code,s.schema_version,v.dimension_code,v.value_code,'NODALTRA',v.display_label,v.display_order
FROM public.nodaltra_agro_ref_product_spec_schemas s
CROSS JOIN (VALUES
 ('presentation_code','BOX','Caja',10),
 ('presentation_code','SACK','Saco',20),
 ('presentation_code','MESH_SACK','Malla',30),
 ('presentation_code','PUNNET','Clamshell / charola',40),
 ('presentation_code','BULK','Granel',50),
 ('presentation_code','LOOSE','Pieza / suelto',60),
 ('condition_code','AMBIENT','Ambiente',10),
 ('condition_code','CHILLED','Refrigerado',20),
 ('condition_code','FROZEN','Congelado',30),
 ('delivery_basis_code','FARM_GATE','En origen / unidad productiva',10),
 ('delivery_basis_code','WHOLESALE_MARKET','Mercado mayorista',20),
 ('delivery_basis_code','DELIVERED_TO_BUYER','Entregado al comprador',30),
 ('delivery_basis_code','EX_WAREHOUSE','Salida de almacén',40)
) AS v(dimension_code,value_code,display_label,display_order)
WHERE s.schema_status='active'
ON CONFLICT(schema_code,schema_version,dimension_code,value_namespace,value_code) DO NOTHING;

CREATE INDEX nodaltra_agro_ref_product_spec_lookup
  ON public.nodaltra_agro_ref_product_spec_schemas(product_category,product_code,schema_status);

-- Immutable per-lot commercial specification declarations.
CREATE TABLE public.nodaltra_agro_lot_spec_snapshots (
  tenant_id text NOT NULL,
  location_id text NOT NULL,
  snapshot_id uuid NOT NULL,
  production_lot_id uuid NOT NULL,
  schema_code text NOT NULL,
  schema_version smallint NOT NULL,
  revision integer NOT NULL CHECK(revision>0),
  specification jsonb NOT NULL CHECK(jsonb_typeof(specification)='object'),
  evidence_type text NOT NULL CHECK(evidence_type IN ('producer_declared','operator_measured','instrument_measured','laboratory_test','certificate')),
  method text NOT NULL CHECK(length(trim(method)) BETWEEN 1 AND 180),
  evidence_reference text NOT NULL CHECK(length(trim(evidence_reference)) BETWEEN 1 AND 240),
  observed_at timestamptz NOT NULL,
  note text NOT NULL CHECK(length(trim(note)) BETWEEN 12 AND 1200),
  idempotency_key text NOT NULL CHECK(length(trim(idempotency_key)) BETWEEN 12 AND 180),
  request_sha256 char(64) NOT NULL CHECK(request_sha256 ~ '^[a-f0-9]{64}$'),
  actor_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(tenant_id,location_id,snapshot_id),
  UNIQUE(tenant_id,location_id,production_lot_id,revision),
  UNIQUE(tenant_id,location_id,idempotency_key),
  FOREIGN KEY(tenant_id,location_id,production_lot_id)
    REFERENCES public.nodaltra_agro_lots(tenant_id,location_id,production_lot_id) ON DELETE RESTRICT,
  FOREIGN KEY(schema_code,schema_version)
    REFERENCES public.nodaltra_agro_ref_product_spec_schemas(schema_code,schema_version) ON DELETE RESTRICT
);
CREATE INDEX nodaltra_agro_lot_spec_snapshots_latest
  ON public.nodaltra_agro_lot_spec_snapshots(tenant_id,location_id,production_lot_id,revision DESC);

CREATE TABLE public.nodaltra_agro_lot_spec_reviews (
  tenant_id text NOT NULL,
  location_id text NOT NULL,
  review_id uuid NOT NULL,
  snapshot_id uuid NOT NULL,
  decision text NOT NULL CHECK(decision IN ('verified','rejected')),
  evidence_reference text NOT NULL CHECK(length(trim(evidence_reference)) BETWEEN 1 AND 240),
  method text NOT NULL CHECK(length(trim(method)) BETWEEN 1 AND 180),
  note text NOT NULL CHECK(length(trim(note)) BETWEEN 12 AND 1200),
  reviewed_by uuid NOT NULL,
  reviewed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(tenant_id,location_id,review_id),
  UNIQUE(tenant_id,location_id,snapshot_id),
  FOREIGN KEY(tenant_id,location_id,snapshot_id)
    REFERENCES public.nodaltra_agro_lot_spec_snapshots(tenant_id,location_id,snapshot_id) ON DELETE RESTRICT
);

-- Source quotes have free-text grade/presentation values. A data steward must
-- map each quote to a product schema and a reviewer must approve the mapping.
CREATE TABLE public.nodaltra_agro_ref_market_quote_spec_mappings (
  quote_id uuid NOT NULL REFERENCES public.nodaltra_agro_ref_market_quotes(quote_id) ON DELETE RESTRICT,
  revision integer NOT NULL CHECK(revision>0),
  schema_code text NOT NULL,
  schema_version smallint NOT NULL,
  normalized_specification jsonb NOT NULL CHECK(jsonb_typeof(normalized_specification)='object'),
  mapping_status text NOT NULL CHECK(mapping_status IN ('pending_review','verified','rejected')),
  mapping_method text NOT NULL CHECK(mapping_method IN ('source_document','manual_review','ingestion_rule')),
  mapping_evidence_reference text NOT NULL CHECK(length(trim(mapping_evidence_reference)) BETWEEN 1 AND 240),
  mapped_by uuid NOT NULL,
  mapped_at timestamptz NOT NULL DEFAULT now(),
  reviewed_by uuid,
  reviewed_at timestamptz,
  review_note text,
  PRIMARY KEY(quote_id,schema_code,schema_version,revision),
  FOREIGN KEY(schema_code,schema_version)
    REFERENCES public.nodaltra_agro_ref_product_spec_schemas(schema_code,schema_version) ON DELETE RESTRICT,
  CHECK((mapping_status IN ('verified','rejected') AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL
           AND reviewed_by<>mapped_by AND length(trim(COALESCE(review_note,'')))>=12)
      OR (mapping_status='pending_review' AND reviewed_by IS NULL AND reviewed_at IS NULL))
);
CREATE INDEX nodaltra_agro_ref_quote_mapping_latest
  ON public.nodaltra_agro_ref_market_quote_spec_mappings(quote_id,schema_code,schema_version,revision DESC);

ALTER TABLE public.nodaltra_agro_demand_requests
  ADD COLUMN IF NOT EXISTS commercial_requirements jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK(jsonb_typeof(commercial_requirements)='object');

CREATE OR REPLACE FUNCTION public.nodaltra_agro_validate_product_specification(
  p_schema_code text,p_schema_version smallint,p_specification jsonb
) RETURNS void
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=pg_catalog,public AS $function$
DECLARE
  v_dimension record;
  v_value jsonb;
  v_unknown text;
BEGIN
  IF jsonb_typeof(p_specification)<>'object'
     OR p_specification->>'schemaCode' IS DISTINCT FROM p_schema_code
     OR p_specification->>'schemaVersion' IS DISTINCT FROM p_schema_version::text
     OR jsonb_typeof(p_specification->'dimensions')<>'object' THEN
    RAISE EXCEPTION 'Invalid product commercial specification envelope' USING ERRCODE='23514';
  END IF;

  SELECT k.key INTO v_unknown
    FROM jsonb_object_keys(p_specification->'dimensions') AS k(key)
   WHERE NOT EXISTS (
     SELECT 1 FROM public.nodaltra_agro_ref_product_spec_dimensions d
      WHERE d.schema_code=p_schema_code AND d.schema_version=p_schema_version
        AND d.dimension_code=k.key
   )
   LIMIT 1;
  IF v_unknown IS NOT NULL THEN
    RAISE EXCEPTION 'Unknown commercial specification dimension: %',v_unknown USING ERRCODE='23514';
  END IF;

  FOR v_dimension IN
    SELECT * FROM public.nodaltra_agro_ref_product_spec_dimensions
     WHERE schema_code=p_schema_code AND schema_version=p_schema_version
     ORDER BY display_order,dimension_code
  LOOP
    v_value:=p_specification->'dimensions'->v_dimension.dimension_code;
    IF v_value IS NULL THEN
      IF v_dimension.required_for_comparability THEN
        RAISE EXCEPTION 'Missing required commercial specification dimension: %',v_dimension.dimension_code USING ERRCODE='23514';
      END IF;
      CONTINUE;
    END IF;
    IF jsonb_typeof(v_value)<>'object' THEN
      RAISE EXCEPTION 'Commercial specification dimension % must be an object',v_dimension.dimension_code USING ERRCODE='23514';
    END IF;

    IF v_dimension.value_mode='numeric' THEN
      IF jsonb_typeof(v_value->'value') NOT IN ('number','string')
         OR (v_value->>'value') !~ '^-?(0|[1-9][0-9]*)(\.[0-9]{1,8})?$'
         OR v_value->>'unit' IS DISTINCT FROM v_dimension.unit_code THEN
        RAISE EXCEPTION 'Numeric dimension % requires an exact decimal value and unit %',v_dimension.dimension_code,v_dimension.unit_code USING ERRCODE='23514';
      END IF;
      IF (v_dimension.minimum_value IS NOT NULL AND (v_value->>'value')::numeric<v_dimension.minimum_value)
         OR (v_dimension.maximum_value IS NOT NULL AND (v_value->>'value')::numeric>v_dimension.maximum_value) THEN
        RAISE EXCEPTION 'Numeric dimension % is outside the schema domain',v_dimension.dimension_code USING ERRCODE='23514';
      END IF;
    ELSIF v_dimension.value_mode='controlled' THEN
      IF jsonb_typeof(v_value->'code')<>'string'
         OR NOT EXISTS (
           SELECT 1 FROM public.nodaltra_agro_ref_product_spec_values x
            WHERE x.schema_code=p_schema_code AND x.schema_version=p_schema_version
              AND x.dimension_code=v_dimension.dimension_code
              AND x.value_namespace='NODALTRA' AND x.value_code=v_value->>'code'
         ) THEN
        RAISE EXCEPTION 'Dimension % must use a registered controlled value',v_dimension.dimension_code USING ERRCODE='23514';
      END IF;
    ELSE
      IF jsonb_typeof(v_value->'schemeCode')<>'string'
         OR jsonb_typeof(v_value->'code')<>'string'
         OR (v_value->>'schemeCode') !~ '^[A-Z0-9][A-Z0-9_.:-]{1,79}$'
         OR (v_value->>'code') !~ '^[A-Z0-9][A-Z0-9_.-]{0,79}$' THEN
        RAISE EXCEPTION 'Dimension % requires exact schemeCode and code identifiers',v_dimension.dimension_code USING ERRCODE='23514';
      END IF;
    END IF;
  END LOOP;
END;
$function$;

CREATE OR REPLACE FUNCTION public.nodaltra_agro_lot_spec_snapshot_guard()
RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $function$
DECLARE v_lot record; v_schema record;
BEGIN
  IF NEW.tenant_id IS DISTINCT FROM current_setting('app.tenant_id',true)
     OR NEW.location_id IS DISTINCT FROM current_setting('app.location_id',true)
     OR NEW.actor_id::text IS DISTINCT FROM current_setting('app.user_id',true) THEN
    RAISE EXCEPTION 'Lot specification scope/actor mismatch' USING ERRCODE='42501';
  END IF;
  SELECT product_category,product_code INTO v_lot
    FROM public.nodaltra_agro_lots
   WHERE tenant_id=NEW.tenant_id AND location_id=NEW.location_id
     AND production_lot_id=NEW.production_lot_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Production lot not found' USING ERRCODE='23503'; END IF;
  SELECT product_category,product_code,schema_status INTO v_schema
    FROM public.nodaltra_agro_ref_product_spec_schemas
   WHERE schema_code=NEW.schema_code AND schema_version=NEW.schema_version;
  IF NOT FOUND OR v_schema.schema_status<>'active'
     OR v_schema.product_category<>v_lot.product_category
     OR v_schema.product_code IS DISTINCT FROM v_lot.product_code THEN
    RAISE EXCEPTION 'Active product specification schema does not match lot category/product' USING ERRCODE='23514';
  END IF;
  PERFORM public.nodaltra_agro_validate_product_specification(NEW.schema_code,NEW.schema_version,NEW.specification);
  RETURN NEW;
END;
$function$;
CREATE TRIGGER nodaltra_agro_lot_spec_snapshot_guard
BEFORE INSERT ON public.nodaltra_agro_lot_spec_snapshots
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_lot_spec_snapshot_guard();

CREATE OR REPLACE FUNCTION public.nodaltra_agro_lot_spec_review_guard()
RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $function$
DECLARE v_actor uuid;
BEGIN
  IF NEW.tenant_id IS DISTINCT FROM current_setting('app.tenant_id',true)
     OR NEW.location_id IS DISTINCT FROM current_setting('app.location_id',true)
     OR NEW.reviewed_by::text IS DISTINCT FROM current_setting('app.user_id',true) THEN
    RAISE EXCEPTION 'Lot specification review scope/actor mismatch' USING ERRCODE='42501';
  END IF;
  SELECT actor_id INTO v_actor FROM public.nodaltra_agro_lot_spec_snapshots
   WHERE tenant_id=NEW.tenant_id AND location_id=NEW.location_id AND snapshot_id=NEW.snapshot_id;
  IF NOT FOUND OR v_actor=NEW.reviewed_by THEN
    RAISE EXCEPTION 'Commercial specification declaration requires an independent reviewer' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$function$;
CREATE TRIGGER nodaltra_agro_lot_spec_review_guard
BEFORE INSERT ON public.nodaltra_agro_lot_spec_reviews
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_lot_spec_review_guard();

CREATE OR REPLACE FUNCTION public.nodaltra_agro_ref_quote_spec_mapping_guard()
RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $function$
DECLARE v_quote record;v_schema record;
BEGIN
  SELECT product_code INTO v_quote FROM public.nodaltra_agro_ref_market_quotes WHERE quote_id=NEW.quote_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Market quote does not exist' USING ERRCODE='23503'; END IF;
  SELECT product_code,schema_status INTO v_schema FROM public.nodaltra_agro_ref_product_spec_schemas
   WHERE schema_code=NEW.schema_code AND schema_version=NEW.schema_version;
  IF NOT FOUND OR v_schema.schema_status<>'active' OR v_quote.product_code<>v_schema.product_code THEN
    RAISE EXCEPTION 'Market quote mapping schema does not match active quote product schema' USING ERRCODE='23514';
  END IF;
  PERFORM public.nodaltra_agro_validate_product_specification(NEW.schema_code,NEW.schema_version,NEW.normalized_specification);
  IF current_user='nodaltra_app' AND NEW.mapping_status='pending_review'
     AND NEW.mapped_by::text IS DISTINCT FROM current_setting('app.user_id',true) THEN
    RAISE EXCEPTION 'Pending quote mapping must be declared by the authenticated data steward' USING ERRCODE='42501';
  END IF;
  IF NEW.mapping_status IN ('verified','rejected') THEN
    IF NEW.reviewed_by::text IS DISTINCT FROM current_setting('app.user_id',true)
       OR NEW.reviewed_by=NEW.mapped_by THEN
      RAISE EXCEPTION 'Market quote mapping review must be performed by a different authenticated actor' USING ERRCODE='42501';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.nodaltra_agro_ref_market_quote_spec_mappings pending
       WHERE pending.quote_id=NEW.quote_id
         AND pending.schema_code=NEW.schema_code
         AND pending.schema_version=NEW.schema_version
         AND pending.mapping_status='pending_review'
         AND pending.mapped_by=NEW.mapped_by
         AND pending.mapping_method=NEW.mapping_method
         AND pending.mapping_evidence_reference=NEW.mapping_evidence_reference
         AND pending.normalized_specification=NEW.normalized_specification
         AND pending.revision<NEW.revision
    ) THEN
      RAISE EXCEPTION 'A reviewed mapping must reference an earlier unchanged pending declaration' USING ERRCODE='23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;
CREATE TRIGGER nodaltra_agro_ref_quote_spec_mapping_guard
BEFORE INSERT ON public.nodaltra_agro_ref_market_quote_spec_mappings
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_ref_quote_spec_mapping_guard();

CREATE OR REPLACE FUNCTION public.nodaltra_agro_reject_spec_mutation()
RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $function$
BEGIN
  RAISE EXCEPTION 'Agro commercial specifications and reviews are append-only' USING ERRCODE='55000';
END;
$function$;
CREATE TRIGGER nodaltra_agro_lot_spec_snapshots_no_update
BEFORE UPDATE OR DELETE ON public.nodaltra_agro_lot_spec_snapshots
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_reject_spec_mutation();
CREATE TRIGGER nodaltra_agro_lot_spec_reviews_no_update
BEFORE UPDATE OR DELETE ON public.nodaltra_agro_lot_spec_reviews
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_reject_spec_mutation();
CREATE TRIGGER nodaltra_agro_ref_market_quote_spec_mappings_no_update
BEFORE UPDATE OR DELETE ON public.nodaltra_agro_ref_market_quote_spec_mappings
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_reject_spec_mutation();

-- The latest lot specification is visible to buyers only through active published offers,
-- and only after an independent verification. No tenant/location/lot identifiers or
-- evidence references are projected.
CREATE OR REPLACE FUNCTION public.nodaltra_agro_public_lot_spec_evidence_read()
RETURNS TABLE(
  public_ref text,
  product_category text,
  product_code text,
  schema_code text,
  schema_version smallint,
  specification jsonb,
  schema_definition jsonb,
  specification_reviewed_at timestamptz
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $function$
  SELECT md5('nodaltra-agro-public-lot-spec-v1:'||o.supply_offer_id::text),
         o.product_category,o.product_code,s.schema_code,s.schema_version,s.specification,
         jsonb_build_object(
           'schemaCode',s.schema_code,
           'schemaVersion',s.schema_version,
           'productCategory',s.product_category,
           'productCode',s.product_code,
           'schemaName',s.schema_name,
           'dimensions',(
             SELECT COALESCE(jsonb_agg(jsonb_build_object(
               'dimensionCode',d.dimension_code,
               'displayName',d.display_name,
               'valueMode',d.value_mode,
               'unitCode',d.unit_code,
               'comparisonRule',d.comparison_rule,
               'requiredForComparability',d.required_for_comparability,
               'tolerance',d.tolerance::text,
               'minimumValue',d.minimum_value::text,
               'maximumValue',d.maximum_value::text,
               'values',COALESCE((
                 SELECT jsonb_agg(jsonb_build_object(
                   'valueCode',v.value_code,
                   'valueNamespace',v.value_namespace,
                   'displayLabel',v.display_label
                 ) ORDER BY v.display_order,v.value_code)
                 FROM public.nodaltra_agro_ref_product_spec_values v
                 WHERE v.schema_code=d.schema_code AND v.schema_version=d.schema_version
                   AND v.dimension_code=d.dimension_code
               ),'[]'::jsonb)
             ) ORDER BY d.display_order,d.dimension_code),'[]'::jsonb)
             FROM public.nodaltra_agro_ref_product_spec_dimensions d
             WHERE d.schema_code=s.schema_code AND d.schema_version=s.schema_version
           )
         ) AS schema_definition,
         r.reviewed_at
    FROM public.nodaltra_agro_supply_offers o
    JOIN public.nodaltra_b2b_listings listing
      ON listing.tenant_id=o.seller_tenant_id AND listing.location_id=o.seller_location_id AND listing.listing_id=o.listing_id
    JOIN public.nodaltra_agro_lots l
      ON l.tenant_id=o.seller_tenant_id AND l.location_id=o.seller_location_id AND l.production_lot_id=o.production_lot_id
    JOIN LATERAL (
      SELECT x.snapshot_id,x.schema_code,x.schema_version,x.specification
        FROM public.nodaltra_agro_lot_spec_snapshots x
       WHERE x.tenant_id=o.seller_tenant_id AND x.location_id=o.seller_location_id
         AND x.production_lot_id=o.production_lot_id
       ORDER BY x.revision DESC,x.created_at DESC LIMIT 1
    ) s ON true
    JOIN public.nodaltra_agro_lot_spec_reviews r
      ON r.tenant_id=o.seller_tenant_id AND r.location_id=o.seller_location_id AND r.snapshot_id=s.snapshot_id
     AND r.decision='verified'
   WHERE o.status='published' AND o.quantity_available>0 AND listing.published=true AND listing.status='active';
$function$;
REVOKE ALL ON FUNCTION public.nodaltra_agro_public_lot_spec_evidence_read() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.nodaltra_agro_public_lot_spec_evidence_read() TO anon,authenticated,nodaltra_app;
CREATE OR REPLACE VIEW public.nodaltra_agro_public_lot_spec_evidence
WITH(security_barrier=true,security_invoker=true)
AS SELECT * FROM public.nodaltra_agro_public_lot_spec_evidence_read();
REVOKE ALL ON TABLE public.nodaltra_agro_public_lot_spec_evidence FROM PUBLIC,anon,authenticated;
GRANT SELECT ON TABLE public.nodaltra_agro_public_lot_spec_evidence TO anon,authenticated,nodaltra_app;

-- RLS on public reference metadata: product schemas/dimensions/values are readable
-- by the API and the non-login ingestion identity, not directly by anonymous clients.
DO $rls$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY[
  'nodaltra_agro_ref_product_spec_schemas',
  'nodaltra_agro_ref_product_spec_dimensions',
  'nodaltra_agro_ref_product_spec_values',
  'nodaltra_agro_ref_market_quote_spec_mappings'
 ] LOOP
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT TO nodaltra_app,nodaltra_agro_ingest USING (true)',t||'_runtime_read',t);
 END LOOP;
END;
$rls$;
CREATE POLICY nodaltra_agro_ref_market_quote_spec_mapping_ingest_insert
 ON public.nodaltra_agro_ref_market_quote_spec_mappings
 FOR INSERT TO nodaltra_agro_ingest WITH CHECK(mapping_status='pending_review');
CREATE POLICY nodaltra_agro_ref_market_quote_spec_mapping_declare_insert
 ON public.nodaltra_agro_ref_market_quote_spec_mappings
 FOR INSERT TO nodaltra_app
 WITH CHECK(mapping_status='pending_review' AND mapped_by::text=current_setting('app.user_id',true));
CREATE POLICY nodaltra_agro_ref_market_quote_spec_mapping_review_insert
 ON public.nodaltra_agro_ref_market_quote_spec_mappings
 FOR INSERT TO nodaltra_app
 WITH CHECK(mapping_status IN ('verified','rejected') AND reviewed_by::text=current_setting('app.user_id',true));

ALTER TABLE public.nodaltra_agro_lot_spec_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nodaltra_agro_lot_spec_snapshots FORCE ROW LEVEL SECURITY;
CREATE POLICY nodaltra_agro_lot_spec_snapshots_scope
 ON public.nodaltra_agro_lot_spec_snapshots FOR SELECT TO nodaltra_app
 USING(tenant_id=current_setting('app.tenant_id',true) AND location_id=current_setting('app.location_id',true));
CREATE POLICY nodaltra_agro_lot_spec_snapshots_insert
 ON public.nodaltra_agro_lot_spec_snapshots FOR INSERT TO nodaltra_app
 WITH CHECK(tenant_id=current_setting('app.tenant_id',true) AND location_id=current_setting('app.location_id',true));

ALTER TABLE public.nodaltra_agro_lot_spec_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nodaltra_agro_lot_spec_reviews FORCE ROW LEVEL SECURITY;
CREATE POLICY nodaltra_agro_lot_spec_reviews_scope
 ON public.nodaltra_agro_lot_spec_reviews FOR SELECT TO nodaltra_app
 USING(tenant_id=current_setting('app.tenant_id',true) AND location_id=current_setting('app.location_id',true));
CREATE POLICY nodaltra_agro_lot_spec_reviews_insert
 ON public.nodaltra_agro_lot_spec_reviews FOR INSERT TO nodaltra_app
 WITH CHECK(tenant_id=current_setting('app.tenant_id',true) AND location_id=current_setting('app.location_id',true));

GRANT SELECT ON TABLE public.nodaltra_agro_ref_product_spec_schemas,public.nodaltra_agro_ref_product_spec_dimensions,public.nodaltra_agro_ref_product_spec_values,public.nodaltra_agro_ref_market_quote_spec_mappings TO nodaltra_app,nodaltra_agro_ingest;
GRANT SELECT,INSERT ON TABLE public.nodaltra_agro_lot_spec_snapshots,public.nodaltra_agro_lot_spec_reviews TO nodaltra_app;
GRANT SELECT,INSERT ON TABLE public.nodaltra_agro_ref_market_quote_spec_mappings TO nodaltra_agro_ingest,nodaltra_app;
REVOKE INSERT,UPDATE,DELETE,TRUNCATE ON TABLE public.nodaltra_agro_ref_product_spec_schemas,public.nodaltra_agro_ref_product_spec_dimensions,public.nodaltra_agro_ref_product_spec_values FROM PUBLIC,anon,authenticated,nodaltra_app;
REVOKE UPDATE,DELETE,TRUNCATE ON TABLE public.nodaltra_agro_ref_market_quote_spec_mappings FROM PUBLIC,anon,authenticated,nodaltra_app,nodaltra_agro_ingest;
REVOKE UPDATE,DELETE,TRUNCATE ON TABLE public.nodaltra_agro_lot_spec_snapshots,public.nodaltra_agro_lot_spec_reviews FROM PUBLIC,anon,authenticated,nodaltra_app;
REVOKE ALL ON FUNCTION public.nodaltra_agro_validate_product_specification(text,smallint,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.nodaltra_agro_validate_product_specification(text,smallint,jsonb) TO nodaltra_app,nodaltra_agro_ingest;
REVOKE ALL ON FUNCTION public.nodaltra_agro_lot_spec_snapshot_guard() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.nodaltra_agro_lot_spec_review_guard() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.nodaltra_agro_ref_quote_spec_mapping_guard() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.nodaltra_agro_reject_spec_mutation() FROM PUBLIC,anon,authenticated;

UPDATE public.nodaltra_roles SET template_version=9 WHERE is_system=true AND template_version<9;
INSERT INTO public.nodaltra_role_permissions(tenant_id,role_id,permission_code)
SELECT r.tenant_id,r.role_id,p.permission_code
  FROM public.nodaltra_roles r
 CROSS JOIN (VALUES
  ('owner','agro.product-spec.read'),('owner','agro.product-spec.declare'),('owner','agro.product-spec.verify'),
  ('manager','agro.product-spec.read'),('manager','agro.product-spec.declare'),('manager','agro.product-spec.verify'),
  ('quality_inspector','agro.product-spec.read'),('quality_inspector','agro.product-spec.verify')
 ) p(role_code,permission_code)
 WHERE r.is_system=true AND r.code=p.role_code
ON CONFLICT DO NOTHING;

COMMENT ON TABLE public.nodaltra_agro_ref_product_spec_schemas IS
 'Versioned product_code-specific taxonomy; it is not an official grade standard unless a source namespace is explicitly identified.';
COMMENT ON TABLE public.nodaltra_agro_lot_spec_snapshots IS
 'Immutable seller declarations for variety, quality grade, calibre, packaging, net content, condition and delivery basis.';
COMMENT ON TABLE public.nodaltra_agro_lot_spec_reviews IS
 'Independent append-only review of a lot commercial specification snapshot.';
COMMENT ON TABLE public.nodaltra_agro_ref_market_quote_spec_mappings IS
 'Source-specific reviewed mapping from raw market quote grade/presentation into a product taxonomy; no fuzzy or inferred mapping.';

         OR v_value->>'unit' IS DISTINCT FROM v_dimension.unit_code THEN
        RAISE EXCEPTION 'Numeric dimension % requires an exact decimal value and unit %',v_dimension.dimension_code,v_dimension.unit_code USING ERRCODE='23514';
      END IF;
      IF (v_dimension.minimum_value IS NOT NULL AND (v_value->>'value')::numeric<v_dimension.minimum_value)
         OR (v_dimension.maximum_value IS NOT NULL AND (v_value->>'value')::numeric>v_dimension.maximum_value) THEN
        RAISE EXCEPTION 'Numeric dimension % is outside the schema domain',v_dimension.dimension_code USING ERRCODE='23514';
      END IF;
    ELSIF v_dimension.value_mode='controlled' THEN
      IF jsonb_typeof(v_value->'code')<>'string'
         OR NOT EXISTS (
           SELECT 1 FROM public.nodaltra_agro_ref_product_spec_values x
            WHERE x.schema_code=p_schema_code AND x.schema_version=p_schema_version
              AND x.dimension_code=v_dimension.dimension_code
              AND x.value_namespace='NODALTRA' AND x.value_code=v_value->>'code'
         ) THEN
        RAISE EXCEPTION 'Dimension % must use a registered controlled value',v_dimension.dimension_code USING ERRCODE='23514';
      END IF;
    ELSE
      IF jsonb_typeof(v_value->'schemeCode')<>'string'
         OR jsonb_typeof(v_value->'code')<>'string'
         OR (v_value->>'schemeCode') !~ '^[A-Z0-9][A-Z0-9_.:-]{1,79}$'
         OR (v_value->>'code') !~ '^[A-Z0-9][A-Z0-9_.-]{0,79}$' THEN
        RAISE EXCEPTION 'Dimension % requires exact schemeCode and code identifiers',v_dimension.dimension_code USING ERRCODE='23514';
      END IF;
    END IF;
  END LOOP;
END;
$function$;

CREATE OR REPLACE FUNCTION public.nodaltra_agro_lot_spec_snapshot_guard()
RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $function$
DECLARE v_lot record; v_schema record;
BEGIN
  IF NEW.tenant_id IS DISTINCT FROM current_setting('app.tenant_id',true)
     OR NEW.location_id IS DISTINCT FROM current_setting('app.location_id',true)
     OR NEW.actor_id::text IS DISTINCT FROM current_setting('app.user_id',true) THEN
    RAISE EXCEPTION 'Lot specification scope/actor mismatch' USING ERRCODE='42501';
  END IF;
  SELECT product_category,product_code INTO v_lot
    FROM public.nodaltra_agro_lots
   WHERE tenant_id=NEW.tenant_id AND location_id=NEW.location_id
     AND production_lot_id=NEW.production_lot_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Production lot not found' USING ERRCODE='23503'; END IF;
  SELECT product_category,product_code,schema_status INTO v_schema
    FROM public.nodaltra_agro_ref_product_spec_schemas
   WHERE schema_code=NEW.schema_code AND schema_version=NEW.schema_version;
  IF NOT FOUND OR v_schema.schema_status<>'active'
     OR v_schema.product_category<>v_lot.product_category
     OR v_schema.product_code IS DISTINCT FROM v_lot.product_code THEN
    RAISE EXCEPTION 'Active product specification schema does not match lot category/product' USING ERRCODE='23514';
  END IF;
  PERFORM public.nodaltra_agro_validate_product_specification(NEW.schema_code,NEW.schema_version,NEW.specification);
  RETURN NEW;
END;
$function$;
CREATE TRIGGER nodaltra_agro_lot_spec_snapshot_guard
BEFORE INSERT ON public.nodaltra_agro_lot_spec_snapshots
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_lot_spec_snapshot_guard();

CREATE OR REPLACE FUNCTION public.nodaltra_agro_lot_spec_review_guard()
RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $function$
DECLARE v_actor uuid;
BEGIN
  IF NEW.tenant_id IS DISTINCT FROM current_setting('app.tenant_id',true)
     OR NEW.location_id IS DISTINCT FROM current_setting('app.location_id',true)
     OR NEW.reviewed_by::text IS DISTINCT FROM current_setting('app.user_id',true) THEN
    RAISE EXCEPTION 'Lot specification review scope/actor mismatch' USING ERRCODE='42501';
  END IF;
  SELECT actor_id INTO v_actor FROM public.nodaltra_agro_lot_spec_snapshots
   WHERE tenant_id=NEW.tenant_id AND location_id=NEW.location_id AND snapshot_id=NEW.snapshot_id;
  IF NOT FOUND OR v_actor=NEW.reviewed_by THEN
    RAISE EXCEPTION 'Commercial specification declaration requires an independent reviewer' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$function$;
CREATE TRIGGER nodaltra_agro_lot_spec_review_guard
BEFORE INSERT ON public.nodaltra_agro_lot_spec_reviews
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_lot_spec_review_guard();

CREATE OR REPLACE FUNCTION public.nodaltra_agro_ref_quote_spec_mapping_guard()
RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $function$
DECLARE v_quote record;v_schema record;
BEGIN
  SELECT product_code INTO v_quote FROM public.nodaltra_agro_ref_market_quotes WHERE quote_id=NEW.quote_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Market quote does not exist' USING ERRCODE='23503'; END IF;
  SELECT product_code,schema_status INTO v_schema FROM public.nodaltra_agro_ref_product_spec_schemas
   WHERE schema_code=NEW.schema_code AND schema_version=NEW.schema_version;
  IF NOT FOUND OR v_schema.schema_status<>'active' OR v_quote.product_code<>v_schema.product_code THEN
    RAISE EXCEPTION 'Market quote mapping schema does not match active quote product schema' USING ERRCODE='23514';
  END IF;
  PERFORM public.nodaltra_agro_validate_product_specification(NEW.schema_code,NEW.schema_version,NEW.normalized_specification);
  IF current_user='nodaltra_app' AND NEW.mapping_status='pending_review'
     AND NEW.mapped_by::text IS DISTINCT FROM current_setting('app.user_id',true) THEN
    RAISE EXCEPTION 'Pending quote mapping must be declared by the authenticated data steward' USING ERRCODE='42501';
  END IF;
  IF NEW.mapping_status IN ('verified','rejected') THEN
    IF NEW.reviewed_by::text IS DISTINCT FROM current_setting('app.user_id',true)
       OR NEW.reviewed_by=NEW.mapped_by THEN
      RAISE EXCEPTION 'Market quote mapping review must be performed by a different authenticated actor' USING ERRCODE='42501';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.nodaltra_agro_ref_market_quote_spec_mappings pending
       WHERE pending.quote_id=NEW.quote_id
         AND pending.schema_code=NEW.schema_code
         AND pending.schema_version=NEW.schema_version
         AND pending.mapping_status='pending_review'
         AND pending.mapped_by=NEW.mapped_by
         AND pending.mapping_method=NEW.mapping_method
         AND pending.mapping_evidence_reference=NEW.mapping_evidence_reference
         AND pending.normalized_specification=NEW.normalized_specification
         AND pending.revision<NEW.revision
    ) THEN
      RAISE EXCEPTION 'A reviewed mapping must reference an earlier unchanged pending declaration' USING ERRCODE='23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;
CREATE TRIGGER nodaltra_agro_ref_quote_spec_mapping_guard
BEFORE INSERT ON public.nodaltra_agro_ref_market_quote_spec_mappings
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_ref_quote_spec_mapping_guard();

CREATE OR REPLACE FUNCTION public.nodaltra_agro_reject_spec_mutation()
RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $function$
BEGIN
  RAISE EXCEPTION 'Agro commercial specifications and reviews are append-only' USING ERRCODE='55000';
END;
$function$;
CREATE TRIGGER nodaltra_agro_lot_spec_snapshots_no_update
BEFORE UPDATE OR DELETE ON public.nodaltra_agro_lot_spec_snapshots
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_reject_spec_mutation();
CREATE TRIGGER nodaltra_agro_lot_spec_reviews_no_update
BEFORE UPDATE OR DELETE ON public.nodaltra_agro_lot_spec_reviews
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_reject_spec_mutation();
CREATE TRIGGER nodaltra_agro_ref_market_quote_spec_mappings_no_update
BEFORE UPDATE OR DELETE ON public.nodaltra_agro_ref_market_quote_spec_mappings
FOR EACH ROW EXECUTE FUNCTION public.nodaltra_agro_reject_spec_mutation();

-- The latest lot specification is visible to buyers only through active published offers,
-- and only after an independent verification. No tenant/location/lot identifiers or
-- evidence references are projected.
CREATE OR REPLACE FUNCTION public.nodaltra_agro_public_lot_spec_evidence_read()
RETURNS TABLE(
  public_ref text,
  product_category text,
  product_code text,
  schema_code text,
  schema_version smallint,
  specification jsonb,
  schema_definition jsonb,
  specification_reviewed_at timestamptz
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $function$
  SELECT md5('nodaltra-agro-public-lot-spec-v1:'||o.supply_offer_id::text),
         o.product_category,o.product_code,s.schema_code,s.schema_version,s.specification,
         jsonb_build_object(
           'schemaCode',s.schema_code,
           'schemaVersion',s.schema_version,
           'productCategory',s.product_category,
           'productCode',s.product_code,
           'schemaName',s.schema_name,
           'dimensions',(
             SELECT COALESCE(jsonb_agg(jsonb_build_object(
               'dimensionCode',d.dimension_code,
               'displayName',d.display_name,
               'valueMode',d.value_mode,
               'unitCode',d.unit_code,
               'comparisonRule',d.comparison_rule,
               'requiredForComparability',d.required_for_comparability,
               'tolerance',d.tolerance::text,
               'minimumValue',d.minimum_value::text,
               'maximumValue',d.maximum_value::text,
               'values',COALESCE((
                 SELECT jsonb_agg(jsonb_build_object(
                   'valueCode',v.value_code,
                   'valueNamespace',v.value_namespace,
                   'displayLabel',v.display_label
                 ) ORDER BY v.display_order,v.value_code)
                 FROM public.nodaltra_agro_ref_product_spec_values v
                 WHERE v.schema_code=d.schema_code AND v.schema_version=d.schema_version
                   AND v.dimension_code=d.dimension_code
               ),'[]'::jsonb)
             ) ORDER BY d.display_order,d.dimension_code),'[]'::jsonb)
             FROM public.nodaltra_agro_ref_product_spec_dimensions d
             WHERE d.schema_code=s.schema_code AND d.schema_version=s.schema_version
           )
         ) AS schema_definition,
         r.reviewed_at
    FROM public.nodaltra_agro_supply_offers o
    JOIN public.nodaltra_b2b_listings listing
      ON listing.tenant_id=o.seller_tenant_id AND listing.location_id=o.seller_location_id AND listing.listing_id=o.listing_id
    JOIN public.nodaltra_agro_lots l
      ON l.tenant_id=o.seller_tenant_id AND l.location_id=o.seller_location_id AND l.production_lot_id=o.production_lot_id
    JOIN LATERAL (
      SELECT x.snapshot_id,x.schema_code,x.schema_version,x.specification
        FROM public.nodaltra_agro_lot_spec_snapshots x
       WHERE x.tenant_id=o.seller_tenant_id AND x.location_id=o.seller_location_id
         AND x.production_lot_id=o.production_lot_id
       ORDER BY x.revision DESC,x.created_at DESC LIMIT 1
    ) s ON true
    JOIN public.nodaltra_agro_lot_spec_reviews r
      ON r.tenant_id=o.seller_tenant_id AND r.location_id=o.seller_location_id AND r.snapshot_id=s.snapshot_id
     AND r.decision='verified'
   WHERE o.status='published' AND o.quantity_available>0 AND listing.published=true AND listing.status='active';
$function$;
REVOKE ALL ON FUNCTION public.nodaltra_agro_public_lot_spec_evidence_read() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.nodaltra_agro_public_lot_spec_evidence_read() TO anon,authenticated,nodaltra_app;
CREATE OR REPLACE VIEW public.nodaltra_agro_public_lot_spec_evidence
WITH(security_barrier=true,security_invoker=true)
AS SELECT * FROM public.nodaltra_agro_public_lot_spec_evidence_read();
REVOKE ALL ON TABLE public.nodaltra_agro_public_lot_spec_evidence FROM PUBLIC,anon,authenticated;
GRANT SELECT ON TABLE public.nodaltra_agro_public_lot_spec_evidence TO anon,authenticated,nodaltra_app;

-- RLS on public reference metadata: product schemas/dimensions/values are readable
-- by the API and the non-login ingestion identity, not directly by anonymous clients.
DO $rls$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY[
  'nodaltra_agro_ref_product_spec_schemas',
  'nodaltra_agro_ref_product_spec_dimensions',
  'nodaltra_agro_ref_product_spec_values',
  'nodaltra_agro_ref_market_quote_spec_mappings'
 ] LOOP
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT TO nodaltra_app,nodaltra_agro_ingest USING (true)',t||'_runtime_read',t);
 END LOOP;
END;
$rls$;
CREATE POLICY nodaltra_agro_ref_market_quote_spec_mapping_ingest_insert
 ON public.nodaltra_agro_ref_market_quote_spec_mappings
 FOR INSERT TO nodaltra_agro_ingest WITH CHECK(mapping_status='pending_review');
CREATE POLICY nodaltra_agro_ref_market_quote_spec_mapping_declare_insert
 ON public.nodaltra_agro_ref_market_quote_spec_mappings
 FOR INSERT TO nodaltra_app
 WITH CHECK(mapping_status='pending_review' AND mapped_by::text=current_setting('app.user_id',true));
CREATE POLICY nodaltra_agro_ref_market_quote_spec_mapping_review_insert
 ON public.nodaltra_agro_ref_market_quote_spec_mappings
 FOR INSERT TO nodaltra_app
 WITH CHECK(mapping_status IN ('verified','rejected') AND reviewed_by::text=current_setting('app.user_id',true));

ALTER TABLE public.nodaltra_agro_lot_spec_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nodaltra_agro_lot_spec_snapshots FORCE ROW LEVEL SECURITY;
CREATE POLICY nodaltra_agro_lot_spec_snapshots_scope
 ON public.nodaltra_agro_lot_spec_snapshots FOR SELECT TO nodaltra_app
 USING(tenant_id=current_setting('app.tenant_id',true) AND location_id=current_setting('app.location_id',true));
CREATE POLICY nodaltra_agro_lot_spec_snapshots_insert
 ON public.nodaltra_agro_lot_spec_snapshots FOR INSERT TO nodaltra_app
 WITH CHECK(tenant_id=current_setting('app.tenant_id',true) AND location_id=current_setting('app.location_id',true));

ALTER TABLE public.nodaltra_agro_lot_spec_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nodaltra_agro_lot_spec_reviews FORCE ROW LEVEL SECURITY;
CREATE POLICY nodaltra_agro_lot_spec_reviews_scope
 ON public.nodaltra_agro_lot_spec_reviews FOR SELECT TO nodaltra_app
 USING(tenant_id=current_setting('app.tenant_id',true) AND location_id=current_setting('app.location_id',true));
CREATE POLICY nodaltra_agro_lot_spec_reviews_insert
 ON public.nodaltra_agro_lot_spec_reviews FOR INSERT TO nodaltra_app
 WITH CHECK(tenant_id=current_setting('app.tenant_id',true) AND location_id=current_setting('app.location_id',true));

GRANT SELECT ON TABLE public.nodaltra_agro_ref_product_spec_schemas,public.nodaltra_agro_ref_product_spec_dimensions,public.nodaltra_agro_ref_product_spec_values,public.nodaltra_agro_ref_market_quote_spec_mappings TO nodaltra_app,nodaltra_agro_ingest;
GRANT SELECT,INSERT ON TABLE public.nodaltra_agro_lot_spec_snapshots,public.nodaltra_agro_lot_spec_reviews TO nodaltra_app;
GRANT SELECT,INSERT ON TABLE public.nodaltra_agro_ref_market_quote_spec_mappings TO nodaltra_agro_ingest,nodaltra_app;
REVOKE INSERT,UPDATE,DELETE,TRUNCATE ON TABLE public.nodaltra_agro_ref_product_spec_schemas,public.nodaltra_agro_ref_product_spec_dimensions,public.nodaltra_agro_ref_product_spec_values FROM PUBLIC,anon,authenticated,nodaltra_app;
REVOKE UPDATE,DELETE,TRUNCATE ON TABLE public.nodaltra_agro_ref_market_quote_spec_mappings FROM PUBLIC,anon,authenticated,nodaltra_app,nodaltra_agro_ingest;
REVOKE UPDATE,DELETE,TRUNCATE ON TABLE public.nodaltra_agro_lot_spec_snapshots,public.nodaltra_agro_lot_spec_reviews FROM PUBLIC,anon,authenticated,nodaltra_app;
REVOKE ALL ON FUNCTION public.nodaltra_agro_validate_product_specification(text,smallint,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.nodaltra_agro_validate_product_specification(text,smallint,jsonb) TO nodaltra_app,nodaltra_agro_ingest;
REVOKE ALL ON FUNCTION public.nodaltra_agro_lot_spec_snapshot_guard() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.nodaltra_agro_lot_spec_review_guard() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.nodaltra_agro_ref_quote_spec_mapping_guard() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.nodaltra_agro_reject_spec_mutation() FROM PUBLIC,anon,authenticated;

UPDATE public.nodaltra_roles SET template_version=9 WHERE is_system=true AND template_version<9;
INSERT INTO public.nodaltra_role_permissions(tenant_id,role_id,permission_code)
SELECT r.tenant_id,r.role_id,p.permission_code
  FROM public.nodaltra_roles r
 CROSS JOIN (VALUES
  ('owner','agro.product-spec.read'),('owner','agro.product-spec.declare'),('owner','agro.product-spec.verify'),
  ('manager','agro.product-spec.read'),('manager','agro.product-spec.declare'),('manager','agro.product-spec.verify'),
  ('quality_inspector','agro.product-spec.read'),('quality_inspector','agro.product-spec.verify')
 ) p(role_code,permission_code)
 WHERE r.is_system=true AND r.code=p.role_code
ON CONFLICT DO NOTHING;

COMMENT ON TABLE public.nodaltra_agro_ref_product_spec_schemas IS
 'Versioned product_code-specific taxonomy; it is not an official grade standard unless a source namespace is explicitly identified.';
COMMENT ON TABLE public.nodaltra_agro_lot_spec_snapshots IS
 'Immutable seller declarations for variety, quality grade, calibre, packaging, net content, condition and delivery basis.';
COMMENT ON TABLE public.nodaltra_agro_lot_spec_reviews IS
 'Independent append-only review of a lot commercial specification snapshot.';
COMMENT ON TABLE public.nodaltra_agro_ref_market_quote_spec_mappings IS
 'Source-specific reviewed mapping from raw market quote grade/presentation into a product taxonomy; no fuzzy or inferred mapping.';
