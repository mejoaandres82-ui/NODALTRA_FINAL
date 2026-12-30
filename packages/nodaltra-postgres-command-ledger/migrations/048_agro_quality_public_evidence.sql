-- Public, minimal quality evidence for offers already published on the Agro marketplace.
-- A narrowly scoped SECURITY DEFINER function projects only normalized measurements.
-- The client-facing VIEW remains security_invoker=true, matching the repository standard.
-- No tenant/location IDs, lot IDs, notes or arbitrary evidence JSON are exposed.

CREATE OR REPLACE FUNCTION public.nodaltra_agro_public_quality_evidence_read()
RETURNS TABLE (
  public_ref text,
  product_category text,
  product_code text,
  product_name text,
  quality_check_status text,
  lot_quality_status text,
  quality_checked_at timestamptz,
  quality_attributes jsonb
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
  SELECT
    md5('nodaltra-agro-public-quality-v1:' || o.supply_offer_id::text) AS public_ref,
    o.product_category,
    o.product_code,
    o.product_name,
    latest.status AS quality_check_status,
    l.quality_status AS lot_quality_status,
    latest.checked_at AS quality_checked_at,
    CASE
      WHEN latest.status = 'passed'
       AND l.quality_status = 'verified'
       AND jsonb_typeof(latest.results) = 'object'
       AND latest.results ->> 'schemaVersion' = '1'
       AND jsonb_typeof(latest.results -> 'attributes') = 'array'
       AND jsonb_array_length(latest.results -> 'attributes') > 0
      THEN latest.results -> 'attributes'
      ELSE NULL
    END AS quality_attributes
  FROM public.nodaltra_agro_supply_offers o
  JOIN public.nodaltra_b2b_listings listing
    ON listing.tenant_id = o.seller_tenant_id
   AND listing.location_id = o.seller_location_id
   AND listing.listing_id = o.listing_id
  JOIN public.nodaltra_agro_lots l
    ON l.tenant_id = o.seller_tenant_id
   AND l.location_id = o.seller_location_id
   AND l.production_lot_id = o.production_lot_id
  LEFT JOIN LATERAL (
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
    AND listing.published = true
    AND listing.status = 'active';
$function$;

REVOKE ALL ON FUNCTION public.nodaltra_agro_public_quality_evidence_read()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nodaltra_agro_public_quality_evidence_read()
  TO anon, authenticated, nodaltra_app;

CREATE OR REPLACE VIEW public.nodaltra_agro_public_quality_evidence
WITH (security_barrier = true, security_invoker = true)
AS
SELECT *
FROM public.nodaltra_agro_public_quality_evidence_read();

REVOKE ALL ON TABLE public.nodaltra_agro_public_quality_evidence
  FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.nodaltra_agro_public_quality_evidence
  TO anon, authenticated, nodaltra_app;

COMMENT ON FUNCTION public.nodaltra_agro_public_quality_evidence_read() IS
  'Returns quality status for currently published Agro offers and structured measurements only when the latest v1 control passed; no private identifiers or free-text evidence.';
COMMENT ON VIEW public.nodaltra_agro_public_quality_evidence IS
  'Security-invoker projection of minimal measurement evidence for currently published Agro offers.';
