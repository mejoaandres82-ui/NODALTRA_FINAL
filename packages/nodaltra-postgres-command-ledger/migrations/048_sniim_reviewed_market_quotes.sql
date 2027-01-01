-- NODALTRA: reviewed SNIIM price capture with auditable provenance and an isolated writer role.
-- This migration does not scrape SNIIM or convert an indicative market observation into an offer.

ALTER TABLE public.nodaltra_agro_ref_market_quotes
  ADD COLUMN IF NOT EXISTS source_sha256 char(64),
  ADD COLUMN IF NOT EXISTS source_record_id text,
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS reviewed_by_hash char(64),
  ADD COLUMN IF NOT EXISTS review_status text NOT NULL DEFAULT 'legacy_seed';

ALTER TABLE public.nodaltra_agro_ref_market_quotes
  DROP CONSTRAINT IF EXISTS nodaltra_agro_ref_market_quotes_review_status_check;
ALTER TABLE public.nodaltra_agro_ref_market_quotes
  ADD CONSTRAINT nodaltra_agro_ref_market_quotes_review_status_check
  CHECK (review_status IN ('legacy_seed','human_reviewed'));

ALTER TABLE public.nodaltra_agro_ref_market_quotes
  DROP CONSTRAINT IF EXISTS nodaltra_agro_ref_market_quotes_review_evidence_check;
ALTER TABLE public.nodaltra_agro_ref_market_quotes
  ADD CONSTRAINT nodaltra_agro_ref_market_quotes_review_evidence_check
  CHECK (
    review_status='legacy_seed'
    OR (
      source_sha256 IS NOT NULL AND source_sha256 ~ '^[0-9a-f]{64}$'
      AND source_record_id IS NOT NULL AND length(source_record_id) BETWEEN 1 AND 140
      AND reviewed_at IS NOT NULL
      AND reviewed_by_hash IS NOT NULL AND reviewed_by_hash ~ '^[0-9a-f]{64}$'
    )
  );

INSERT INTO public.nodaltra_agro_ref_sources
(source_code,source_name,authority,dataset_name,official_url,cadence,geographic_coverage,data_notes)
VALUES
('SNIIM_REVIEWED_CAPTURE',
 'Capturas revisadas de precios de mercado SNIIM',
 'Sistema Nacional de Información e Integración de Mercados, Secretaría de Economía',
 'Observaciones revisadas por persona de precios mayoristas por mercado, fecha, origen, calidad y presentación',
 'https://www.economia-sniim.gob.mx/Nuevo/',
 'source_defined',
 'Mercado y estado especificados en cada observación',
 'Solo CSV revisados por actor autorizado. Se conserva rango, precio frecuente, unidad comercial, presentación y origen. No implica precio pagado al productor, inventario disponible, demanda ni oferta vinculante.')
ON CONFLICT (source_code) DO UPDATE SET
 source_name=EXCLUDED.source_name,authority=EXCLUDED.authority,
 dataset_name=EXCLUDED.dataset_name,official_url=EXCLUDED.official_url,
 cadence=EXCLUDED.cadence,geographic_coverage=EXCLUDED.geographic_coverage,
 data_notes=EXCLUDED.data_notes,updated_at=now();

REVOKE INSERT,UPDATE,DELETE,TRUNCATE ON TABLE public.nodaltra_agro_ref_market_quotes FROM nodaltra_app;
GRANT SELECT,INSERT,UPDATE ON TABLE public.nodaltra_agro_ref_market_quotes TO nodaltra_agro_ingest;

DROP POLICY IF EXISTS nodaltra_agro_market_quote_ingest_insert ON public.nodaltra_agro_ref_market_quotes;
DROP POLICY IF EXISTS nodaltra_agro_market_quote_ingest_update ON public.nodaltra_agro_ref_market_quotes;
CREATE POLICY nodaltra_agro_market_quote_ingest_insert
  ON public.nodaltra_agro_ref_market_quotes FOR INSERT
  WITH CHECK (
    current_user='nodaltra_agro_ingest'
    AND source_code='SNIIM_REVIEWED_CAPTURE'
    AND review_status='human_reviewed'
  );
CREATE POLICY nodaltra_agro_market_quote_ingest_update
  ON public.nodaltra_agro_ref_market_quotes FOR UPDATE
  USING (
    current_user='nodaltra_agro_ingest'
    AND source_code='SNIIM_REVIEWED_CAPTURE'
    AND review_status='human_reviewed'
  )
  WITH CHECK (
    current_user='nodaltra_agro_ingest'
    AND source_code='SNIIM_REVIEWED_CAPTURE'
    AND review_status='human_reviewed'
  );
