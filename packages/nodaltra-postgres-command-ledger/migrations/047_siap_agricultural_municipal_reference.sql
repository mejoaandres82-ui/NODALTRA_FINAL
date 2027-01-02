-- NODALTRA: SIAP municipal annual crop-production reference dataset.
-- Preserve crop, variety, cycle, irrigation modality, unit and geography dimensions.
-- Public observations only; application role is read-only and the dedicated ingestion
-- identity is the only writer.

ALTER TABLE public.nodaltra_agro_ref_ingestion_runs
  DROP CONSTRAINT IF EXISTS nodaltra_agro_ref_ingestion_runs_reference_year_check;
ALTER TABLE public.nodaltra_agro_ref_ingestion_runs
  ADD CONSTRAINT nodaltra_agro_ref_ingestion_runs_reference_year_check
  CHECK (reference_year BETWEEN 1980 AND 2100);

INSERT INTO public.nodaltra_agro_ref_sources
(source_code,source_name,authority,dataset_name,official_url,cadence,geographic_coverage,data_notes)
VALUES
('SIAP_AGRICOLA_MUNI',
 'Cierre municipal de la producción agrícola',
 'Servicio de Información Agroalimentaria y Pesquera (SIAP), Secretaría de Agricultura',
 'Cierre municipal anual de producción agrícola 2003–2025',
 'https://nube.agricultura.gob.mx/datosAbiertos/Agricola.php',
 'annual',
 'Municipal, estatal, distrital y nacional',
 'CSV municipal de cifras definitivas. Conserva año agrícola, municipio, cultivo, variedad, unidad, ciclo, modalidad hídrica, superficies, producción, rendimiento, PMR y valor. El valor de producción fuente está expresado en miles de MXN y se almacena también convertido a MXN.')
ON CONFLICT (source_code) DO UPDATE SET
 source_name=EXCLUDED.source_name,authority=EXCLUDED.authority,
 dataset_name=EXCLUDED.dataset_name,official_url=EXCLUDED.official_url,
 cadence=EXCLUDED.cadence,geographic_coverage=EXCLUDED.geographic_coverage,
 data_notes=EXCLUDED.data_notes,updated_at=now();

CREATE TABLE IF NOT EXISTS public.nodaltra_agro_ref_crop_production (
  production_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_code text NOT NULL REFERENCES public.nodaltra_agro_ref_sources(source_code) ON DELETE RESTRICT,
  agricultural_year smallint NOT NULL CHECK (agricultural_year BETWEEN 2003 AND 2100),
  geography_code text NOT NULL,
  geography_label text NOT NULL,
  state_code text NOT NULL,
  municipality_code text NOT NULL,
  municipality_label text NOT NULL,
  ddr_code text,
  ddr_label text,
  cader_code text,
  cader_label text,
  crop_code text NOT NULL,
  crop_name text NOT NULL,
  variety_code text NOT NULL DEFAULT '',
  variety_name text NOT NULL DEFAULT '',
  measurement_unit_code text NOT NULL DEFAULT '',
  production_unit text NOT NULL,
  cycle_code text NOT NULL,
  cycle_name text NOT NULL,
  modality_code text NOT NULL,
  modality_name text NOT NULL,
  sown_area_ha numeric(20,6) CHECK (sown_area_ha IS NULL OR sown_area_ha >= 0),
  harvested_area_ha numeric(20,6) CHECK (harvested_area_ha IS NULL OR harvested_area_ha >= 0),
  damaged_area_ha numeric(20,6) CHECK (damaged_area_ha IS NULL OR damaged_area_ha >= 0),
  production_volume numeric(24,6) NOT NULL CHECK (production_volume >= 0),
  yield_per_ha numeric(24,8) CHECK (yield_per_ha IS NULL OR yield_per_ha >= 0),
  average_rural_price_mxn numeric(24,8) CHECK (average_rural_price_mxn IS NULL OR average_rural_price_mxn >= 0),
  price_unit text,
  production_value_source_thousand_mxn numeric(24,6) CHECK (production_value_source_thousand_mxn IS NULL OR production_value_source_thousand_mxn >= 0),
  production_value_mxn numeric(28,2) CHECK (production_value_mxn IS NULL OR production_value_mxn >= 0),
  record_key char(64) NOT NULL CHECK (record_key ~ '^[0-9a-f]{64}$'),
  source_sha256 char(64) NOT NULL CHECK (source_sha256 ~ '^[0-9a-f]{64}$'),
  observation_status text NOT NULL DEFAULT 'official' CHECK (observation_status IN ('official','preliminary','estimate')),
  source_url text NOT NULL,
  notes text NOT NULL DEFAULT '',
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata)='object'),
  imported_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(source_code,agricultural_year,geography_code,municipality_code,record_key)
);

CREATE INDEX IF NOT EXISTS nodaltra_agro_ref_crop_production_municipality
  ON public.nodaltra_agro_ref_crop_production(geography_code,municipality_code,agricultural_year DESC,crop_code);
CREATE INDEX IF NOT EXISTS nodaltra_agro_ref_crop_production_product
  ON public.nodaltra_agro_ref_crop_production(crop_code,variety_code,agricultural_year DESC,modality_code,cycle_code);
CREATE INDEX IF NOT EXISTS nodaltra_agro_ref_crop_production_year
  ON public.nodaltra_agro_ref_crop_production(agricultural_year DESC,geography_code,crop_code);

ALTER TABLE public.nodaltra_agro_ref_crop_production ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nodaltra_agro_ref_crop_production FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS nodaltra_agro_crop_reference_read ON public.nodaltra_agro_ref_crop_production;
CREATE POLICY nodaltra_agro_crop_reference_read
  ON public.nodaltra_agro_ref_crop_production FOR SELECT USING (true);
DROP POLICY IF EXISTS nodaltra_agro_crop_reference_ingest ON public.nodaltra_agro_ref_crop_production;
CREATE POLICY nodaltra_agro_crop_reference_ingest
  ON public.nodaltra_agro_ref_crop_production FOR ALL
  USING (current_user='nodaltra_agro_ingest')
  WITH CHECK (current_user='nodaltra_agro_ingest');

REVOKE ALL ON TABLE public.nodaltra_agro_ref_crop_production
  FROM PUBLIC,anon,authenticated,service_role,nodaltra_app;
GRANT SELECT ON TABLE public.nodaltra_agro_ref_crop_production
  TO nodaltra_app,nodaltra_agro_ingest;
GRANT INSERT,UPDATE ON TABLE public.nodaltra_agro_ref_crop_production
  TO nodaltra_agro_ingest;
