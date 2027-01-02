import {
  SCIAN_AGRO_ACTIVITY_CODES,
  getScianAgroActivity
} from "../../../packages/nodaltra-postgres-command-ledger/src/inegi-scian-agro-catalog.mjs";

function invalid(message, code = "INVALID_DENUE_REFERENCE_QUERY") {
  return Object.assign(new TypeError(message), { code, status: 400 });
}

export function validateDenueReferenceQuery({
  municipality,
  activityCode = null,
  limit = 25,
  offset = 0
} = {}) {
  if (typeof municipality !== "string" || !/^\d{5}$/.test(municipality)) {
    throw invalid("municipality requiere la clave geoestadística de cinco dígitos.");
  }
  const stateCode = municipality.slice(0, 2);
  const municipalityCode = municipality.slice(2);
  if (!/^(0[1-9]|[12]\d|3[0-2])$/.test(stateCode) || municipalityCode === "000") {
    throw invalid("municipality debe identificar un municipio mexicano específico.");
  }
  if (activityCode !== null && activityCode !== "" &&
      (typeof activityCode !== "string" || !SCIAN_AGRO_ACTIVITY_CODES.has(activityCode))) {
    throw invalid("activity debe ser una clase agroalimentaria SCIAN México 2023 aprobada.", "DENUE_ACTIVITY_NOT_CURATED");
  }
  const pageSize = Number(limit);
  const pageOffset = Number(offset);
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 50) {
    throw invalid("limit debe estar entre 1 y 50.");
  }
  if (!Number.isInteger(pageOffset) || pageOffset < 0 || pageOffset > 10_000) {
    throw invalid("offset debe estar entre 0 y 10000.");
  }
  const activity = activityCode ? getScianAgroActivity(activityCode) : null;
  return {
    municipality,
    stateCode,
    municipalityCode,
    activityCode: activityCode || null,
    activityName: activity?.name || null,
    limit: pageSize,
    offset: pageOffset
  };
}

/** Read-only reference lookup; a DENUE establishment is not a verified buyer. */
export async function readDenueEstablishmentReference(client, query = {}) {
  if (!client || typeof client.query !== "function") {
    throw new TypeError("Se requiere un cliente PostgreSQL.");
  }
  const normalized = validateDenueReferenceQuery(query);
  const [rows, summary] = await Promise.all([
    client.query(
      `SELECT establishment_id AS "establishmentId",
              clee,
              establishment_name AS "establishmentName",
              activity_code AS "activityCode",
              activity_name AS "activityName",
              activity_category AS "activityCategory",
              network_role AS "networkRole",
              employment_size_band AS "employmentSizeBand",
              state_code AS "stateCode",
              municipality_code AS "municipalityCode",
              municipality_name AS "municipalityName",
              longitude_approx AS "longitudeApprox",
              latitude_approx AS "latitudeApprox",
              retrieved_at AS "retrievedAt",
              source_url AS "sourceUrl"
         FROM public.nodaltra_agro_ref_establishments
        WHERE source_code='INEGI_DENUE_API'
          AND state_code=$1 AND municipality_code=$2
          AND ($3::text IS NULL OR activity_code=$3)
        ORDER BY activity_code,establishment_name,establishment_id
        LIMIT $4 OFFSET $5`,
      [normalized.stateCode, normalized.municipalityCode, normalized.activityCode,
       normalized.limit, normalized.offset]
    ),
    client.query(
      `SELECT count(*)::integer AS total,
              max(retrieved_at) AS latest_retrieved_at,
              count(DISTINCT activity_code)::integer AS activity_classes
         FROM public.nodaltra_agro_ref_establishments
        WHERE source_code='INEGI_DENUE_API'
          AND state_code=$1 AND municipality_code=$2
          AND ($3::text IS NULL OR activity_code=$3)`,
      [normalized.stateCode, normalized.municipalityCode, normalized.activityCode]
    )
  ]);
  const meta = summary.rows?.[0] || {};
  return {
    sourceCode: "INEGI_DENUE_API",
    municipality: normalized.municipality,
    stateCode: normalized.stateCode,
    municipalityCode: normalized.municipalityCode,
    activityCode: normalized.activityCode,
    activityName: normalized.activityName,
    total: Number(meta.total || 0),
    activityClasses: Number(meta.activity_classes || 0),
    latestRetrievedAt: meta.latest_retrieved_at || null,
    limit: normalized.limit,
    offset: normalized.offset,
    establishments: rows.rows || [],
    interpretation: {
      directoryEntryOnly: true,
      purchasingIntentVerified: false,
      currentInventoryVerified: false,
      solvencyVerified: false,
      consentToContact: false,
      contactDetailsReturned: false,
      exactAddressReturned: false,
      locationPrecision: "rounded_to_0.01_degree"
    }
  };
}
