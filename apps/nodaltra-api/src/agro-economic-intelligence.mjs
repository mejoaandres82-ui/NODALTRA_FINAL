import { assessAgroEvidence, getInegiStateCode } from "./agro-evidence-reconciliation.mjs";

function emptySummary(schemaAvailable = true) {
  return {
    total: 0, cropClasses: 0, priceRows: 0, latestYear: null,
    latestImportedAt: null, allRowsHaveSourceHash: false, schemaAvailable
  };
}
async function queryOptional(client, sql, params) {
  try {
    const result = await client.query(sql, params);
    return { rows: result.rows || [], schemaAvailable: true };
  } catch (error) {
    if (error?.code === "42P01") return { rows: [], schemaAvailable: false };
    throw error;
  }
}
async function queryMarketQuotes(client, stateCode) {
  const currentSql = `SELECT q.source_code, s.source_name, s.authority, q.observed_on,
              q.market_code, q.market_name, q.state_code, q.product_code,
              q.product_name, q.origin, q.quality_grade, q.presentation,
              q.presentation_quantity, q.presentation_unit,
              q.price_min, q.price_max, q.price_mode, q.currency_code,
              q.normalized_min_per_kg, q.normalized_max_per_kg,
              q.normalized_mode_per_kg, q.normalization_method,
              q.source_url, q.notes, q.source_sha256, q.source_record_id,
              q.reviewed_at, q.reviewed_by_hash, q.review_status
         FROM nodaltra_agro_ref_market_quotes q
         JOIN nodaltra_agro_ref_sources s USING (source_code)
        WHERE q.state_code = $1
          AND q.observed_on = (
            SELECT max(q2.observed_on)
              FROM nodaltra_agro_ref_market_quotes q2
             WHERE q2.state_code = $1
               AND q2.source_code = q.source_code
               AND q2.market_code = q.market_code
               AND q2.product_code = q.product_code
               AND q2.origin = q.origin
               AND q2.quality_grade = q.quality_grade
               AND q2.presentation = q.presentation
          )
        ORDER BY q.product_name`;
  try {
    const result = await client.query(currentSql, [stateCode]);
    return { rows: result.rows || [], schemaAvailable: true, reviewColumnsAvailable: true };
  } catch (error) {
    if (error?.code !== "42703") throw error;
    // Backward-compatible read until migration 048 adds human-review provenance columns.
    const fallback = await client.query(
      `SELECT q.source_code, s.source_name, s.authority, q.observed_on,
              q.market_code, q.market_name, q.state_code, q.product_code,
              q.product_name, q.origin, q.quality_grade, q.presentation,
              q.presentation_quantity, q.presentation_unit,
              q.price_min, q.price_max, q.price_mode, q.currency_code,
              q.normalized_min_per_kg, q.normalized_max_per_kg,
              q.normalized_mode_per_kg, q.normalization_method,
              q.source_url, q.notes,
              NULL::text AS source_sha256, NULL::text AS source_record_id,
              NULL::timestamptz AS reviewed_at, NULL::text AS reviewed_by_hash,
              'legacy_seed'::text AS review_status
         FROM nodaltra_agro_ref_market_quotes q
         JOIN nodaltra_agro_ref_sources s USING (source_code)
        WHERE q.state_code = $1
          AND q.observed_on = (
            SELECT max(q2.observed_on)
              FROM nodaltra_agro_ref_market_quotes q2
             WHERE q2.state_code = $1
               AND q2.source_code = q.source_code
               AND q2.market_code = q.market_code
               AND q2.product_code = q.product_code
               AND q2.origin = q.origin
               AND q2.quality_grade = q.quality_grade
               AND q2.presentation = q.presentation
          )
        ORDER BY q.product_name`,
      [stateCode]
    );
    return { rows: fallback.rows || [], schemaAvailable: true, reviewColumnsAvailable: false };
  }
}

/**
 * Read-only economic and agri-food reference intelligence.
 * The caller must establish an authenticated tenant/location transaction first.
 */
export async function readAgroEconomicIntelligence(client, { stateCode = "MX-QRO", now = new Date() } = {}) {
  if (!client || typeof client.query !== "function") {
    throw new TypeError("Se requiere un cliente PostgreSQL.");
  }
  if (typeof stateCode !== "string" || !/^MX-[A-Z]{3}$/.test(stateCode)) {
    throw new TypeError("stateCode debe usar el formato MX-XXX.");
  }

  const bieQuery = client.query(
    `SELECT source_code, source_name, authority, official_url,
            indicator_code, indicator_name, period_start, period_end,
            published_at, geography_code, geography_label, value, unit,
            variation_basis, reference_base, observation_status,
            source_url, notes, metadata
       FROM (
         SELECT i.*, s.source_name, s.authority, s.official_url,
                row_number() OVER (
                  PARTITION BY i.source_code, i.indicator_code,
                               i.geography_code, i.variation_basis
                  ORDER BY i.period_end DESC, i.published_at DESC NULLS LAST,
                           i.imported_at DESC
                ) AS row_number
           FROM nodaltra_agro_ref_indicators i
           JOIN nodaltra_agro_ref_sources s USING (source_code)
          WHERE i.geography_code = $1
             OR i.geography_code LIKE $1 || '-%'
             OR i.geography_code IN ('MX', 'MX-URBAN', 'MX-RURAL')
       ) latest
      WHERE row_number = 1
      ORDER BY geography_code, indicator_code, variation_basis`,
    [stateCode]
  );
  const marketPromise = queryMarketQuotes(client, stateCode);
  const cropPromise = queryOptional(
    client,
    `SELECT count(*)::integer AS total,
            count(DISTINCT crop_code)::integer AS crop_classes,
            count(*) FILTER (WHERE average_rural_price_mxn IS NOT NULL)::integer AS price_rows,
            max(agricultural_year)::integer AS latest_year,
            max(imported_at) AS latest_imported_at,
            coalesce(bool_and(source_sha256 ~ '^[0-9a-f]{64}$'),false) AS all_rows_have_source_hash
       FROM nodaltra_agro_ref_crop_production
      WHERE source_code='SIAP_AGRICOLA_MUNI' AND state_code=$1`,
    [stateCode]
  );
  const denueStateCode = getInegiStateCode(stateCode);
  const denuePromise = denueStateCode
    ? queryOptional(
        client,
        `SELECT count(*)::integer AS total,
                count(DISTINCT municipality_code)::integer AS municipalities,
                count(DISTINCT activity_code)::integer AS activity_classes,
                max(retrieved_at) AS latest_retrieved_at,
                coalesce(bool_and(record_sha256 ~ '^[0-9a-f]{64}$'),false) AS all_rows_have_record_hash
           FROM nodaltra_agro_ref_establishments
          WHERE source_code='INEGI_DENUE_API' AND state_code=$1`,
        [denueStateCode]
      )
    : Promise.resolve({ rows: [], schemaAvailable: true });

  const [indicatorsResult, marketResult, cropResult, denueResult] = await Promise.all([
    bieQuery, marketPromise, cropPromise, denuePromise
  ]);
  const observations = indicatorsResult.rows ?? [];
  const quotes = marketResult.rows ?? [];
  const cropRow = cropResult.rows?.[0] || {};
  const denueRow = denueResult.rows?.[0] || {};
  const cropSummary = {
    total: Number(cropRow.total || 0),
    cropClasses: Number(cropRow.crop_classes || 0),
    priceRows: Number(cropRow.price_rows || 0),
    latestYear: cropRow.latest_year ?? null,
    latestImportedAt: cropRow.latest_imported_at ?? null,
    allRowsHaveSourceHash: cropRow.all_rows_have_source_hash === true,
    schemaAvailable: cropResult.schemaAvailable
  };
  const denueSummary = {
    total: Number(denueRow.total || 0),
    municipalities: Number(denueRow.municipalities || 0),
    activityClasses: Number(denueRow.activity_classes || 0),
    latestRetrievedAt: denueRow.latest_retrieved_at ?? null,
    allRowsHaveRecordHash: denueRow.all_rows_have_record_hash === true,
    schemaAvailable: denueResult.schemaAvailable,
    geographySupported: Boolean(denueStateCode)
  };
  const evidenceAssessment = assessAgroEvidence({
    stateCode, indicators: observations, marketQuotes: quotes,
    cropSummary, denueSummary, now
  });
  const publicIndicators = observations.map(({ metadata, ...row }) => row);
  const publicQuotes = quotes.map(({ source_sha256, source_record_id, reviewed_by_hash, ...row }) => row);
  for (const source of evidenceAssessment.sources) {
    if (source.sourceCode === "SIAP_AGRICOLA_MUNI" && !cropSummary.schemaAvailable) {
      source.status = "schema_migration_pending";
      source.notes.push("La tabla de referencia requiere la migración 047; no se infiere que no existan registros.");
    }
    if (source.sourceCode === "INEGI_DENUE_API" && !denueSummary.schemaAvailable) {
      source.status = "schema_migration_pending";
      source.notes.push("La tabla DENUE requiere la migración 050; no se infiere que no existan establecimientos.");
    }
    if (source.sourceCode === "INEGI_DENUE_API" && !denueSummary.geographySupported) {
      source.status = "geography_not_mapped";
      source.notes.push("No existe una equivalencia INEGI de estado para la clave geográfica solicitada.");
    }
  }

  return {
    ok: true,
    geographyCode: stateCode,
    generatedAt: new Date().toISOString(),
    asOf: {
      latestOfficialIndicatorPeriod: observations.reduce(
        (latest, row) => !latest || row.period_end > latest ? row.period_end : latest,
        null
      ),
      latestWholesaleQuoteDate: quotes.reduce(
        (latest, row) => !latest || row.observed_on > latest ? row.observed_on : latest,
        null
      ),
      latestAgriculturalClosureYear: cropSummary.latestYear,
      latestDenueRetrievedAt: denueSummary.latestRetrievedAt
    },
    indicators: publicIndicators,
    marketQuotes: publicQuotes,
    referenceCoverage: { cropProduction: cropSummary, denueDirectory: denueSummary },
    evidenceAssessment,
    interpretationRules: [
      "INPC mide precios al consumidor; no es precio recibido por el productor.",
      "INPP mide precios al productor por agregados sectoriales; no sustituye cotizaciones por cultivo.",
      "SNIIM publica precios de mercado y presentaciones comerciales; normalización por kg es una conversión aritmética, no un precio en origen.",
      "SIAP municipal es cierre anual histórico; no equivale a inventario o cosecha disponible hoy.",
      "DENUE es directorio de establecimientos; no demuestra demanda, compras, solvencia ni consentimiento de contacto.",
      "No comparar periodos, coberturas geográficas, etapa comercial, calidad u unidades distintas sin transformaciones y cruces explícitos.",
      "La puntuación de calidad describe integridad y aptitud técnica de evidencia; no es probabilidad de venta ni confianza estadística."
    ]
  };
}
