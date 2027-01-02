#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import path from "node:path";
import { SCIAN_AGRO_CATALOG_VERSION, getScianAgroActivity } from "../src/inegi-scian-agro-catalog.mjs";
import { DENUE_DEFAULT_CAPTURE_SCOPES } from "../src/inegi-denue-capture-scopes.mjs";
import { sanitizeInegiDenueEstablishment } from "../../../apps/nodaltra-api/src/data-acquisition-integrations.mjs";

export const INEGI_DENUE_SOURCE_CODE = "INEGI_DENUE_API";
export const INEGI_DENUE_SOURCE_URL = "https://www.inegi.org.mx/servicios/api_denue.html";
export const INEGI_DENUE_API_BASE = "https://www.inegi.org.mx/app/api/denue/v1/consulta";
export const DENUE_PAGE_SIZE = 25;
export const DENUE_MAX_PAGES_PER_SCOPE = 40;
export const DENUE_MAX_SCOPES = 250;
export const DENUE_MAX_RECORDS_PER_RUN = 50_000;

function fail(code, message, status = 400) {
  return Object.assign(new Error(message), { code, status });
}
function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}
function requiredToken(value) {
  if (typeof value !== "string" || value.trim().length < 8 || value.trim().length > 256) {
    throw fail("INEGI_DENUE_TOKEN_REQUIRED", "Falta INEGI_DENUE_TOKEN.", 503);
  }
  return value.trim();
}
const scopeKey = scope => [
  scope.stateCode, scope.municipalityCode, scope.activityCode
].join(":");

/**
 * Capture scopes are explicit and bounded. Only the versioned SCIAN Mexico 2023
 * agro-food/input classes shipped by NODALTRA can be queried by this importer.
 */
export function validateDenueCaptureScopes(input = process.env.INEGI_DENUE_CAPTURE_SCOPE_JSON) {
  let scopes = input;
  if (scopes == null || scopes === "") scopes = DENUE_DEFAULT_CAPTURE_SCOPES;
  if (typeof scopes === "string") {
    try { scopes = JSON.parse(scopes); }
    catch { throw fail("INVALID_DENUE_SCOPE_JSON", "INEGI_DENUE_CAPTURE_SCOPE_JSON no contiene JSON válido.", 503); }
  }
  if (!Array.isArray(scopes) || scopes.length < 1 || scopes.length > DENUE_MAX_SCOPES) {
    throw fail("INVALID_DENUE_CAPTURE_SCOPES", "La configuración DENUE debe contener entre 1 y " + DENUE_MAX_SCOPES + " ámbitos autorizados.", 503);
  }
  const allowedKeys = new Set([
    "stateCode", "municipalityCode", "municipalityGeoCode",
    "municipalityName", "activityCode"
  ]);
  const seen = new Set();
  return scopes.map((item, index) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      throw fail("INVALID_DENUE_CAPTURE_SCOPE", "El ámbito " + index + " debe ser un objeto.");
    }
    if (Object.keys(item).some(key => !allowedKeys.has(key))) {
      throw fail("UNKNOWN_DENUE_SCOPE_FIELD", "El ámbito " + index + " contiene campos no permitidos.");
    }
    const stateCode = String(item.stateCode ?? "");
    const municipalityCode = String(item.municipalityCode ?? "");
    const activityCode = String(item.activityCode ?? "");
    if (!/^(0[1-9]|[12]\d|3[0-2])$/.test(stateCode)) {
      throw fail("INVALID_DENUE_STATE", "stateCode debe ser una clave estatal mexicana de dos dígitos.");
    }
    if (!/^(?!000)\d{3}$/.test(municipalityCode)) {
      throw fail("INVALID_DENUE_MUNICIPALITY", "municipalityCode debe ser una clave municipal específica de tres dígitos.");
    }
    const municipalityGeoCode = stateCode + municipalityCode;
    if (item.municipalityGeoCode != null && String(item.municipalityGeoCode) !== municipalityGeoCode) {
      throw fail("DENUE_GEOGRAPHY_MISMATCH", "municipalityGeoCode debe coincidir exactamente con stateCode + municipalityCode.");
    }
    const activity = getScianAgroActivity(activityCode);
    if (!activity) throw fail("DENUE_ACTIVITY_NOT_CURATED", "La clase SCIAN no pertenece al catálogo agroalimentario aprobado por NODALTRA.");
    const normalized = {
      stateCode,
      municipalityCode,
      municipalityGeoCode,
      municipalityName: typeof item.municipalityName === "string" ? item.municipalityName.trim().slice(0, 100) : "",
      activityCode,
      activityName: activity.name,
      activityCategory: activity.category,
      networkRole: activity.networkRole
    };
    const key = scopeKey(normalized);
    if (seen.has(key)) throw fail("DUPLICATE_DENUE_CAPTURE_SCOPE", "La configuración repite un mismo municipio y clase SCIAN.");
    seen.add(key);
    return normalized;
  });
}

async function requestDenuePage(scope, start, token, fetchImpl) {
  const end = start + DENUE_PAGE_SIZE - 1;
  // Official BuscarAreaAct argument order:
  // entity, municipality, locality, AGEB, block, sector, subsector, branch,
  // class, establishment name, start, end, establishment ID, token.
  const parts = [
    "BuscarAreaAct",
    scope.stateCode,
    scope.municipalityCode,
    "0", "0", "0", "0", "0", "0",
    scope.activityCode,
    "0",
    String(start),
    String(end),
    "0",
    token
  ];
  const url = INEGI_DENUE_API_BASE + "/" + parts.map(encodeURIComponent).join("/");
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  let response, body;
  try {
    response = await fetchImpl(url, {
      method: "GET",
      redirect: "error",
      signal: controller.signal,
      headers: { accept: "application/json" }
    });
    if (!response?.ok) {
      if ([401, 403].includes(response?.status)) throw fail("INEGI_DENUE_AUTH_FAILED", "INEGI DENUE rechazó la credencial configurada.", 502);
      if (response?.status === 429) throw fail("INEGI_DENUE_RATE_LIMITED", "INEGI DENUE limitó temporalmente las consultas; no se escribió ninguna página.", 503);
      throw fail("INEGI_DENUE_UNAVAILABLE", "INEGI DENUE no respondió correctamente.", 502);
    }
    body = await response.text();
  } catch (error) {
    if (error?.code) throw error;
    throw fail("INEGI_DENUE_TIMEOUT", "La consulta a INEGI DENUE falló o agotó el tiempo límite.", 504);
  } finally {
    clearTimeout(timeout);
  }
  if (Buffer.byteLength(body, "utf8") > 1_000_000) {
    throw fail("INEGI_DENUE_RESPONSE_TOO_LARGE", "La respuesta DENUE supera el límite de 1 MB.", 502);
  }
  let payload;
  try { payload = JSON.parse(body); }
  catch { throw fail("INEGI_DENUE_INVALID_JSON", "INEGI DENUE devolvió JSON no válido.", 502); }
  if (!Array.isArray(payload)) throw fail("INEGI_DENUE_INVALID_RESPONSE", "INEGI DENUE devolvió un esquema inesperado.", 502);
  if (payload.length > DENUE_PAGE_SIZE) throw fail("INEGI_DENUE_PAGE_TOO_LARGE", "INEGI DENUE devolvió más registros que los solicitados.", 502);
  return {
    records: payload,
    sourceResponseSha256: sha256(body),
    sourceBytes: Buffer.byteLength(body, "utf8"),
    start,
    end
  };
}

function mapRecord(record, scope, sourceResponseSha256, pageStart) {
  const safe = sanitizeInegiDenueEstablishment(record, {
    stateCode: scope.stateCode,
    municipalityCode: scope.municipalityCode
  });
  if (!safe || !safe.name || !safe.economicActivity) {
    throw fail("DENUE_INVALID_ESTABLISHMENT", "DENUE devolvió un establecimiento sin identificador, nombre o actividad válidos.", 502);
  }
  if ((safe.longitudeApprox !== null && (safe.longitudeApprox < -180 || safe.longitudeApprox > 180)) ||
      (safe.latitudeApprox !== null && (safe.latitudeApprox < -90 || safe.latitudeApprox > 90))) {
    throw fail("DENUE_INVALID_COORDINATES", "DENUE devolvió coordenadas fuera de WGS84.", 502);
  }
  const mapped = {
    source_code: INEGI_DENUE_SOURCE_CODE,
    establishment_id: safe.establishmentId,
    clee: safe.clee,
    establishment_name: safe.name,
    activity_code: scope.activityCode,
    activity_name: scope.activityName,
    activity_category: scope.activityCategory,
    network_role: scope.networkRole,
    employment_size_band: safe.employmentSizeBand || null,
    state_code: scope.stateCode,
    municipality_code: scope.municipalityCode,
    municipality_name: scope.municipalityName,
    longitude_approx: safe.longitudeApprox,
    latitude_approx: safe.latitudeApprox,
    source_response_sha256: sourceResponseSha256,
    source_url: INEGI_DENUE_SOURCE_URL,
    metadata: {
      scianVersion: SCIAN_AGRO_CATALOG_VERSION,
      apiMethod: "BuscarAreaAct",
      municipalityGeoCode: scope.municipalityGeoCode,
      pageStart,
      pageSize: DENUE_PAGE_SIZE,
      locationPrecision: "rounded_to_0.01_degree",
      exactAddressStored: false,
      contactDetailsStored: false,
      purchasingIntentVerified: false,
      consentToContact: false
    }
  };
  const fingerprint = { ...mapped, metadata: { ...mapped.metadata } };
  delete fingerprint.source_response_sha256;
  delete fingerprint.metadata.pageStart;
  mapped.record_sha256 = sha256(JSON.stringify(fingerprint));
  return mapped;
}

export async function collectDenueEstablishments({
  token = process.env.INEGI_DENUE_TOKEN,
  scopes = process.env.INEGI_DENUE_CAPTURE_SCOPE_JSON,
  fetchImpl = fetch
} = {}) {
  const accessToken = requiredToken(token);
  const normalizedScopes = validateDenueCaptureScopes(scopes);
  const records = new Map();
  const pageDigests = [];
  const scopeResults = [];
  let rowsSeen = 0;
  let sourceBytes = 0;
  let duplicateRows = 0;
  let rowsRejected = 0;

  for (const scope of normalizedScopes) {
    let scopeComplete = false;
    let pagesFetched = 0;
    let scopeRowsSeen = 0;
    let scopeRowsValidated = 0;
    for (let page = 0; page < DENUE_MAX_PAGES_PER_SCOPE; page++) {
      const start = page * DENUE_PAGE_SIZE + 1;
      const fetched = await requestDenuePage(scope, start, accessToken, fetchImpl);
      pagesFetched++;
      rowsSeen += fetched.records.length;
      scopeRowsSeen += fetched.records.length;
      sourceBytes += fetched.sourceBytes;
      pageDigests.push({
        scope: scopeKey(scope),
        start: fetched.start,
        end: fetched.end,
        sourceResponseSha256: fetched.sourceResponseSha256,
        rows: fetched.records.length
      });

      for (const raw of fetched.records) {
        let mapped;
        try {
          mapped = mapRecord(raw, scope, fetched.sourceResponseSha256, start);
        } catch (error) {
          rowsRejected++;
          throw error;
        }
        const identity = [mapped.state_code, mapped.municipality_code, mapped.establishment_id].join(":");
        const prior = records.get(identity);
        if (prior) {
          if (prior.activity_code !== mapped.activity_code || prior.record_sha256 !== mapped.record_sha256) {
            rowsRejected++;
            throw fail("DENUE_CONFLICTING_DUPLICATE", "El mismo establecimiento apareció con una clase o contenido incompatible; se cancela la captura.");
          }
          duplicateRows++;
          continue;
        }
        records.set(identity, mapped);
        scopeRowsValidated++;
        if (records.size > DENUE_MAX_RECORDS_PER_RUN) {
          throw fail("DENUE_RUN_LIMIT_EXCEEDED", "La captura superó el máximo seguro de " + DENUE_MAX_RECORDS_PER_RUN + " registros.");
        }
      }

      if (fetched.records.length < DENUE_PAGE_SIZE) {
        scopeComplete = true;
        break;
      }
    }
    scopeResults.push({
      stateCode: scope.stateCode,
      municipalityCode: scope.municipalityCode,
      municipalityGeoCode: scope.municipalityGeoCode,
      activityCode: scope.activityCode,
      pagesFetched,
      rowsSeen: scopeRowsSeen,
      rowsValidated: scopeRowsValidated,
      status: scopeComplete ? "complete" : "capped_at_maximum_pages"
    });
  }

  if (rowsRejected > 0) throw fail("DENUE_BATCH_REJECTED", "La captura contiene registros rechazados; no se persistió ningún dato.");
  const rows = [...records.values()];
  const digestInput = JSON.stringify({
    sourceCode: INEGI_DENUE_SOURCE_CODE,
    catalogVersion: SCIAN_AGRO_CATALOG_VERSION,
    scopes: normalizedScopes,
    pageDigests
  });
  return {
    scopes: normalizedScopes,
    scopeResults,
    rows,
    rowsSeen,
    rowsLoaded: rows.length,
    rowsRejected,
    duplicateRows,
    pagesFetched: pageDigests.length,
    sourceBytes,
    sourceSha256: sha256(digestInput),
    complete: scopeResults.every(scope => scope.status === "complete"),
    cappedScopes: scopeResults.filter(scope => scope.status !== "complete").map(scope => ({
      municipalityGeoCode: scope.municipalityGeoCode,
      activityCode: scope.activityCode
    }))
  };
}

async function insertDenueRows(client, rows) {
  const columns = [
    "source_code", "establishment_id", "clee", "establishment_name",
    "activity_code", "activity_name", "activity_category", "network_role",
    "employment_size_band", "state_code", "municipality_code", "municipality_name",
    "longitude_approx", "latitude_approx", "source_response_sha256",
    "record_sha256", "source_url", "metadata"
  ];
  for (let offset = 0; offset < rows.length; offset += 250) {
    const batch = rows.slice(offset, offset + 250);
    const values = [], tuples = [];
    for (const row of batch) {
      const fields = columns.map(column => row[column]);
      fields[17] = JSON.stringify(row.metadata);
      const start = values.length;
      values.push(...fields);
      tuples.push("(" + fields.map((_, index) =>
        "$" + (start + index + 1) + (index === 17 ? "::jsonb" : "")
      ).join(",") + ")");
    }
    await client.query(
      "INSERT INTO public.nodaltra_agro_ref_establishments (" + columns.join(",") + ") VALUES " + tuples.join(",") +
      " ON CONFLICT (source_code,establishment_id,activity_code,state_code,municipality_code) DO UPDATE SET " +
      "clee=EXCLUDED.clee,establishment_name=EXCLUDED.establishment_name,activity_name=EXCLUDED.activity_name," +
      "activity_category=EXCLUDED.activity_category,network_role=EXCLUDED.network_role," +
      "employment_size_band=EXCLUDED.employment_size_band,municipality_name=EXCLUDED.municipality_name," +
      "longitude_approx=EXCLUDED.longitude_approx,latitude_approx=EXCLUDED.latitude_approx," +
      "source_response_sha256=EXCLUDED.source_response_sha256,record_sha256=EXCLUDED.record_sha256," +
      "source_url=EXCLUDED.source_url,metadata=EXCLUDED.metadata,last_seen_at=now(),retrieved_at=now()",
      values
    );
  }
}

export async function importDenueReference({
  token = process.env.INEGI_DENUE_TOKEN,
  scopes = process.env.INEGI_DENUE_CAPTURE_SCOPE_JSON,
  databaseUrl = process.env.NODALTRA_AGRO_INGEST_DATABASE_URL,
  dryRun = false,
  fetchImpl = fetch
} = {}) {
  const collected = await collectDenueEstablishments({ token, scopes, fetchImpl });
  const referenceYear = new Date().getUTCFullYear();
  const metadata = {
    classificationVersion: SCIAN_AGRO_CATALOG_VERSION,
    captureScopes: collected.scopes.map(scope => ({
      municipalityGeoCode: scope.municipalityGeoCode,
      activityCode: scope.activityCode
    })),
    scopeResults: collected.scopeResults,
    pagesFetched: collected.pagesFetched,
    duplicateRows: collected.duplicateRows,
    complete: collected.complete,
    cappedScopes: collected.cappedScopes,
    locationPrecision: "rounded_to_0.01_degree",
    exactAddressStored: false,
    contactDetailsStored: false,
    rawPayloadPersisted: false,
    purchasingIntentVerified: false,
    consentToContact: false
  };
  const preview = {
    sourceCode: INEGI_DENUE_SOURCE_CODE,
    sourceSha256: collected.sourceSha256,
    sourceBytes: collected.sourceBytes,
    scopesRequested: collected.scopes.length,
    pagesFetched: collected.pagesFetched,
    rowsSeen: collected.rowsSeen,
    rowsValidated: collected.rowsLoaded,
    rowsRejected: collected.rowsRejected,
    duplicateRows: collected.duplicateRows,
    scopeComplete: collected.complete,
    cappedScopes: collected.cappedScopes
  };
  if (dryRun) return { dryRun: true, ...preview };
  if (!databaseUrl) throw fail("NODALTRA_AGRO_INGEST_DATABASE_URL_REQUIRED", "Falta NODALTRA_AGRO_INGEST_DATABASE_URL.", 503);
  const { Pool } = await import("pg");
  const pool = new Pool({
    connectionString: databaseUrl,
    max: 2,
    connectionTimeoutMillis: 10_000,
    application_name: "nodaltra-inegi-denue-ingest"
  });
  const client = await pool.connect();
  let runId = null;
  try {
    await client.query("SET ROLE nodaltra_agro_ingest");
    const previous = await client.query(
      "SELECT run_id,status FROM public.nodaltra_agro_ref_ingestion_runs WHERE source_code=$1 AND source_sha256=$2 LIMIT 1",
      [INEGI_DENUE_SOURCE_CODE, collected.sourceSha256]
    );
    if (previous.rows[0]?.status === "succeeded") {
      return { skipped: true, reason: "El mismo SHA-256 de captura ya se importó correctamente.", ...preview, runId: previous.rows[0].run_id };
    }
    const created = await client.query(
      "INSERT INTO public.nodaltra_agro_ref_ingestion_runs " +
      "(source_code,reference_year,source_sha256,source_bytes,rows_seen,rows_loaded,rows_rejected,status,metadata) " +
      "VALUES ($1,$2,$3,$4,$5,0,0,'running',$6::jsonb) " +
      "ON CONFLICT (source_code,source_sha256) DO UPDATE SET status='running',rows_seen=EXCLUDED.rows_seen," +
      "rows_loaded=0,rows_rejected=0,started_at=now(),completed_at=NULL,error_summary='',metadata=EXCLUDED.metadata " +
      "RETURNING run_id",
      [INEGI_DENUE_SOURCE_CODE, referenceYear, collected.sourceSha256, collected.sourceBytes, collected.rowsSeen, JSON.stringify(metadata)]
    );
    runId = created.rows[0].run_id;
    await client.query("BEGIN");
    try {
      await insertDenueRows(client, collected.rows);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    }
    await client.query(
      "UPDATE public.nodaltra_agro_ref_ingestion_runs " +
      "SET status='succeeded',rows_loaded=$2,rows_rejected=0,completed_at=now(),error_summary='',metadata=$3::jsonb WHERE run_id=$1",
      [runId, collected.rowsLoaded, JSON.stringify(metadata)]
    );
    return { ...preview, runId, rowsLoaded: collected.rowsLoaded };
  } catch (error) {
    if (runId) {
      try {
        await client.query(
          "UPDATE public.nodaltra_agro_ref_ingestion_runs SET status='failed',completed_at=now(),error_summary=$2 WHERE run_id=$1",
          [runId, String(error?.message || "DENUE import failed").slice(0, 2000)]
        );
      } catch {}
    }
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

async function main() {
  const dryRun = process.argv.slice(2).includes("--dry-run");
  const unknown = process.argv.slice(2).filter(arg => arg !== "--dry-run");
  if (unknown.length) throw fail("UNKNOWN_ARGUMENT", "Argumento no reconocido: " + unknown[0]);
  const result = await importDenueReference({ dryRun });
  process.stdout.write(JSON.stringify(result, null, 2) + "\n");
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch(error => {
    process.stderr.write("[INEGI DENUE import] " + (error?.code || "IMPORT_FAILED") + ": " + (error?.message || "Falló la carga.") + "\n");
    process.exitCode = 1;
  });
}
