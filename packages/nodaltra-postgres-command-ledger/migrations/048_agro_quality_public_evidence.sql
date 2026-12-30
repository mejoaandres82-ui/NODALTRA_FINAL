-- Public, minimal quality evidence for offers already published on the Agro marketplace.
-- The view is owner-executed (the default) and deliberately projects only normalized
-- measurements for a currently published offer. It does not expose tenant/location
-- IDs, private lot IDs, notes, arbitrary evidence JSON or unpublished controls.

CREATE OR REPLACE VIEW public.nodaltra_agro_public_quality_evidence
WITH (security_barrier = true)
AS
SELECT
  md5('nodaltra-agro-public-quality-v1:' || o.supply_offer_id::text) AS public_ref,
  o.product_category,
  o.product_code,
  o.product_name,
  latest.status AS quality_check_status,
  l.quality_status AS lot_quality_status,
  latest.checked_at AS quality_checked_at,
  latest.results -> 'attributes' AS quality_attributes
FROM public.nodaltra_agro_supply_offers o
JOIN public.nodaltra_agro_lots l
  ON l.tenant_id = o.seller_tenant_id
 AND l.location_id = o.seller_location_id
 AND l.production_lot_id = o.production_lot_id
JOIN LATERAL (
  SELECT q.status, q.checked_at, q.results
  FROM public.nodaltra_agro_quality_checks q
  WHERE q.tenant_id = o.seller_tenant_id
    AND q.location_id = o.seller_location_id
    AND q.production_lot_id = o.production_lot_id
  ORDER BY q.checked_at DESC, q.quality_check_id DESC
  LIMIT 1
) latest ON true
WHERE o.status = 'published'
  AND o.quantity_available > 0
  AND l.quality_status = 'verified'
  AND latest.status = 'passed'
  AND jsonb_typeof(latest.results) = 'object'
  AND latest.results ->> 'schemaVersion' = '1'
  AND jsonb_typeof(latest.results -> 'attributes') = 'array'
  AND jsonb_array_length(latest.results -> 'attributes') > 0;

REVOKE ALL ON TABLE public.nodaltra_agro_public_quality_evidence
  FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.nodaltra_agro_public_quality_evidence
  TO anon, authenticated, nodaltra_app;

COMMENT ON VIEW public.nodaltra_agro_public_quality_evidence IS
  'Minimal measurements from the latest approved v1 quality control for currently published Agro offers; excludes private tenant/location/lot identifiers and free-text notes.';
