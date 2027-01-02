-- NODALTRA: controlled persistence for explicitly allowlisted INEGI BIE public series.
-- The web runtime remains read-only. Only the dedicated no-login ingest role may write
-- rows tagged INEGI_BIE_API; tenant-private datasets are never mixed into this table.

INSERT INTO public.nodaltra_agro_ref_sources
(source_code,source_name,authority,dataset_name,official_url,cadence,geographic_coverage,data_notes)
VALUES
('INEGI_BIE_API',
 'Series públicas del Banco de Indicadores',
 'Instituto Nacional de Estadística y Geografía (INEGI)',
 'Series históricas del Banco de Indicadores consultadas por allowlist versionada',
 'https://www.inegi.org.mx/servicios/api-indicadores/',
 'irregular',
 'Nacional, estatal o municipal según la serie y el nivel geográfico aprobado',
 'Solo indicadores, geografías, unidades y semánticas configurados expresamente por NODALTRA. Se conserva periodo, frecuencia, estado, excepción y metadata de origen. No se habilitan indicadores arbitrarios.')
ON CONFLICT (source_code) DO UPDATE SET
 source_name=EXCLUDED.source_name,
 authority=EXCLUDED.authority,
 dataset_name=EXCLUDED.dataset_name,
 official_url=EXCLUDED.official_url,
 cadence=EXCLUDED.cadence,
 geographic_coverage=EXCLUDED.geographic_coverage,
 data_notes=EXCLUDED.data_notes,
 updated_at=now();

DO $bie_acl$
DECLARE
  grantee text;
BEGIN
  FOREACH grantee IN ARRAY ARRAY['anon','authenticated','service_role','nodaltra_app'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname=grantee) THEN
      EXECUTE format(
        'REVOKE INSERT,UPDATE,DELETE,TRUNCATE ON TABLE public.nodaltra_agro_ref_indicators FROM %I',
        grantee
      );
    END IF;
  END LOOP;
END
$bie_acl$;

REVOKE INSERT,UPDATE,DELETE,TRUNCATE
  ON TABLE public.nodaltra_agro_ref_indicators FROM PUBLIC;

GRANT SELECT ON TABLE public.nodaltra_agro_ref_indicators
  TO nodaltra_agro_ingest;
GRANT INSERT,UPDATE ON TABLE public.nodaltra_agro_ref_indicators
  TO nodaltra_agro_ingest;

DROP POLICY IF EXISTS nodaltra_agro_bie_ingest_insert
  ON public.nodaltra_agro_ref_indicators;
DROP POLICY IF EXISTS nodaltra_agro_bie_ingest_update
  ON public.nodaltra_agro_ref_indicators;

CREATE POLICY nodaltra_agro_bie_ingest_insert
  ON public.nodaltra_agro_ref_indicators
  FOR INSERT
  WITH CHECK (
    current_user='nodaltra_agro_ingest'
    AND source_code='INEGI_BIE_API'
  );

CREATE POLICY nodaltra_agro_bie_ingest_update
  ON public.nodaltra_agro_ref_indicators
  FOR UPDATE
  USING (
    current_user='nodaltra_agro_ingest'
    AND source_code='INEGI_BIE_API'
  )
  WITH CHECK (
    current_user='nodaltra_agro_ingest'
    AND source_code='INEGI_BIE_API'
  );
