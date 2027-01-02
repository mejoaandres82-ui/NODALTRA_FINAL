-- NODALTRA: public DENUE establishment reference layer, sanitized and provenance-aware.
-- Business directory entries are not buyers, demand, inventory or outreach permissions.
-- The app role can read this platform reference; only the isolated ingest role can write.

INSERT INTO public.nodaltra_agro_ref_sources
(source_code,source_name,authority,dataset_name,official_url,cadence,geographic_coverage,data_notes)
VALUES
('INEGI_DENUE_API',
 'Directorio Estadístico Nacional de Unidades Económicas (DENUE)',
 'Instituto Nacional de Estadística y Geografía (INEGI)',
 'Consulta municipal por clases agroalimentarias y de insumos SCIAN México 2023',
 'https://www.inegi.org.mx/servicios/api_denue.html',
 'monthly',
 'Municipal y estatal según los ámbitos de captura aprobados',
 'Referencia pública de establecimientos económicos. Se conserva identificador DENUE, CLEE, nombre comercial, clase SCIAN, estrato de personal ocupado y coordenadas aproximadas. Se excluyen razón social, teléfono, correo, dirección exacta y datos personales. No acredita demanda, inventario, solvencia ni consentimiento de contacto.')
ON CONFLICT (source_code) DO UPDATE SET
 source_name=EXCLUDED.source_name,
 authority=EXCLUDED.authority,
 dataset_name=EXCLUDED.dataset_name,
 official_url=EXCLUDED.official_url,
 cadence=EXCLUDED.cadence,
 geographic_coverage=EXCLUDED.geographic_coverage,
 data_notes=EXCLUDED.data_notes,
 updated_at=now();

CREATE TABLE IF NOT EXISTS public.nodaltra_agro_ref_establishments (
  establishment_ref_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_code text NOT NULL REFERENCES public.nodaltra_agro_ref_sources(source_code) ON DELETE RESTRICT
    CHECK (source_code='INEGI_DENUE_API'),
  establishment_id varchar(18) NOT NULL CHECK (establishment_id ~ '^[0-9]{1,18}$'),
  clee varchar(24),
  establishment_name varchar(160) NOT NULL CHECK (length(establishment_name) BETWEEN 1 AND 160),
  activity_code varchar(6) NOT NULL CHECK (activity_code ~ '^[0-9]{6}$'),
  activity_name varchar(180) NOT NULL CHECK (length(activity_name) BETWEEN 1 AND 180),
  activity_category varchar(40) NOT NULL,
  network_role varchar(60) NOT NULL CHECK (network_role IN (
    'livestock_distribution_channel','aquaculture_distribution_channel',
    'crop_distribution_channel','dairy_distribution_channel',
    'agricultural_input_supplier','livestock_input_supplier'
  )),
  employment_size_band varchar(80),
  state_code char(2) NOT NULL CHECK (state_code ~ '^(0[1-9]|[12][0-9]|3[0-2])$'),
  municipality_code char(3) NOT NULL CHECK (municipality_code ~ '^[0-9]{3}$'),
  municipality_name varchar(100) NOT NULL DEFAULT '',
  longitude_approx numeric(7,2) CHECK (longitude_approx IS NULL OR longitude_approx BETWEEN -180 AND 180),
  latitude_approx numeric(6,2) CHECK (latitude_approx IS NULL OR latitude_approx BETWEEN -90 AND 90),
  source_response_sha256 char(64) NOT NULL CHECK (source_response_sha256 ~ '^[0-9a-f]{64}$'),
  record_sha256 char(64) NOT NULL CHECK (record_sha256 ~ '^[0-9a-f]{64}$'),
  source_url text NOT NULL CHECK (source_url LIKE 'https://www.inegi.org.mx/%'),
  retrieved_at timestamptz NOT NULL DEFAULT now(),
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata)='object'),
  UNIQUE(source_code,establishment_id,activity_code,state_code,municipality_code)
);

CREATE INDEX IF NOT EXISTS nodaltra_agro_ref_establishments_municipal_activity
  ON public.nodaltra_agro_ref_establishments(state_code,municipality_code,activity_code,employment_size_band);
CREATE INDEX IF NOT EXISTS nodaltra_agro_ref_establishments_latest
  ON public.nodaltra_agro_ref_establishments(state_code,municipality_code,last_seen_at DESC);

ALTER TABLE public.nodaltra_agro_ref_establishments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nodaltra_agro_ref_establishments FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS nodaltra_agro_denue_reference_read
  ON public.nodaltra_agro_ref_establishments;
CREATE POLICY nodaltra_agro_denue_reference_read
  ON public.nodaltra_agro_ref_establishments
  FOR SELECT
  USING (current_user IN ('nodaltra_app','nodaltra_agro_ingest'));

DROP POLICY IF EXISTS nodaltra_agro_denue_ingest_insert
  ON public.nodaltra_agro_ref_establishments;
CREATE POLICY nodaltra_agro_denue_ingest_insert
  ON public.nodaltra_agro_ref_establishments
  FOR INSERT
  WITH CHECK (
    current_user='nodaltra_agro_ingest'
    AND source_code='INEGI_DENUE_API'
  );

DROP POLICY IF EXISTS nodaltra_agro_denue_ingest_update
  ON public.nodaltra_agro_ref_establishments;
CREATE POLICY nodaltra_agro_denue_ingest_update
  ON public.nodaltra_agro_ref_establishments
  FOR UPDATE
  USING (
    current_user='nodaltra_agro_ingest'
    AND source_code='INEGI_DENUE_API'
  )
  WITH CHECK (
    current_user='nodaltra_agro_ingest'
    AND source_code='INEGI_DENUE_API'
  );

REVOKE ALL ON TABLE public.nodaltra_agro_ref_establishments
  FROM PUBLIC,anon,authenticated,service_role;
DO $denue_acl$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='nodaltra_app') THEN
    REVOKE ALL ON TABLE public.nodaltra_agro_ref_establishments FROM nodaltra_app;
    GRANT SELECT ON TABLE public.nodaltra_agro_ref_establishments TO nodaltra_app;
  END IF;
END
$denue_acl$;
GRANT SELECT,INSERT,UPDATE ON TABLE public.nodaltra_agro_ref_establishments
  TO nodaltra_agro_ingest;
REVOKE DELETE,TRUNCATE ON TABLE public.nodaltra_agro_ref_establishments
  FROM nodaltra_agro_ingest;
