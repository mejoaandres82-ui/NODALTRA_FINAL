#!/usr/bin/env node
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import path from "node:path";

export const INEGI_BIE_SOURCE_CODE = "INEGI_BIE_API";
export const INEGI_BIE_DOCUMENTATION_URL = "https://www.inegi.org.mx/servicios/api-indicadores/";
const API_BASE = "https://www.inegi.org.mx/app/api/indicadores/desarrolladores/jsonxml";
const SOURCE_URL = INEGI_BIE_DOCUMENTATION_URL;
const VARIATION_BASES = new Set([
  "level", "monthly_pct", "annual_pct", "cumulative_pct", "share_pct",
  "index_points", "thousand_mxn"
]);
const OBSERVATION_STATUSES = new Set(["official", "preliminary", "estimate"]);
const SOURCE_COLUMNS = [
  "source_code", "indicator_code", "indicator_name", "period_start", "period_end",
  "published_at", "geography_code", "geography_label", "value", "unit",
  "variation_basis", "reference_base", "observation_status", "source_url", "notes", "metadata"
];

function failure(code, message, status = 400) {
  return Object.assign(new Error(message), { code, status });
}
function requiredString(value, label, maxLength = 180) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > maxLength) {
    throw failure("INVALID_BIE_CONFIG", label + " es obligatorio y debe tener máximo " + maxLength + " caracteres.");
  }
  return value.trim();
}

/**
 * Explicit allowlist only. No arbitrary indicator IDs, geographies, units or
 * semantics are inferred from a public API response.
 */
export function validateInegiBieSeriesConfig(input) {
  let entries = input;
  if (typeof input === "string") {
    try { entries = JSON.parse(input); }
    catch { throw failure("INVALID_BIE_CONFIG_JSON", "INEGI_BIE_SERIES_CONFIG_JSON no contiene JSON válido.", 503); }
  }
  if (!Array.isArray(entries) || entries.length < 1 || entries.length > 50) {
    throw failure("INVALID_BIE_CONFIG", "La configuración BIE debe ser una lista de 1 a 50 series explícitas.", 503);
  }
  const allowedKeys = new Set([
    "indicatorId", "indicatorCode", "indicatorName", "geographyCode",
    "geographyLabel", "unit", "periodFrequency", "sourceFrequencyCode",
    "sourceUnitCode", "sourceUnitMultiplier", "variationBasis", "referenceBase", "observationStatus", "observationStatusMap"
  ]);
  const seenByIndicatorId = new Set();
  const seenByTargetCode = new Set();
  return entries.map((entry, index) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      throw failure("INVALID_BIE_CONFIG", "La serie " + index + " debe ser un objeto.");
    }
    const unknown = Object.keys(entry).filter(key => !allowedKeys.has(key));
    if (unknown.length) throw failure("UNKNOWN_BIE_CONFIG_FIELD", "La serie " + index + " contiene campos no permitidos.");
    const indicatorId = requiredString(entry.indicatorId, "indicatorId", 16);
    if (!/^\d{6,16}$/.test(indicatorId)) throw failure("INVALID_BIE_INDICATOR_ID", "indicatorId debe contener entre 6 y 16 dígitos.");
    const indicatorCode = requiredString(entry.indicatorCode, "indicatorCode", 64);
    if (!/^[a-z][a-z0-9_.-]{1,63}$/.test(indicatorCode)) throw failure("INVALID_BIE_INDICATOR_CODE", "indicatorCode debe ser un código estable en minúsculas.");
    const geographyCode = requiredString(entry.geographyCode, "geographyCode", 5);
    if (!/^(00|99|0[1-9]|[12]\d|3[0-2]|\d{5})$/.test(geographyCode)) {
      throw failure("INVALID_BIE_GEOGRAPHY", "geographyCode debe ser una clave INEGI nacional, estatal o municipal.");
    }
    if (!["annual", "monthly", "quarterly"].includes(entry.periodFrequency)) throw failure("INVALID_BIE_PERIOD_FREQUENCY", "periodFrequency debe ser annual, monthly o quarterly.");
    if (!/^[A-Za-z0-9_.-]{1,12}$/.test(String(entry.sourceFrequencyCode || ""))) throw failure("INVALID_BIE_SOURCE_FREQUENCY", "sourceFrequencyCode debe coincidir con FREQ publicado por INEGI.");
    if (!/^[A-Za-z0-9_.-]{1,32}$/.test(String(entry.sourceUnitCode || ""))) throw failure("INVALID_BIE_SOURCE_UNIT", "sourceUnitCode debe coincidir con UNIT publicado por INEGI.");
    const unitMultiplier = String(entry.sourceUnitMultiplier ?? "");
    if (!unitMultiplier || unitMultiplier.length > 4 || !Number.isInteger(Number(unitMultiplier))) throw failure("INVALID_BIE_SOURCE_UNIT_MULTIPLIER", "sourceUnitMultiplier debe coincidir con UNIT_MULT publicado por INEGI.");
    if (!VARIATION_BASES.has(entry.variationBasis)) throw failure("INVALID_BIE_VARIATION_BASIS", "variationBasis no corresponde al dominio SQL.");
    if (!OBSERVATION_STATUSES.has(entry.observationStatus)) throw failure("INVALID_BIE_OBSERVATION_STATUS", "observationStatus debe ser official, preliminary o estimate.");
    const rawStatusMap = entry.observationStatusMap ?? {};
    if (!rawStatusMap || typeof rawStatusMap !== "object" || Array.isArray(rawStatusMap) || Object.keys(rawStatusMap).length > 20) {
      throw failure("INVALID_BIE_OBSERVATION_STATUS_MAP", "observationStatusMap debe ser un objeto de hasta 20 códigos fuente.");
    }
    const observationStatusMap = {};
    for (const [sourceCode, targetStatus] of Object.entries(rawStatusMap)) {
      if (!/^[A-Za-z0-9_.-]{1,12}$/.test(sourceCode) || !OBSERVATION_STATUSES.has(targetStatus)) {
        throw failure("INVALID_BIE_OBSERVATION_STATUS_MAP", "Cada código OBS_STATUS debe mapearse explícitamente a official, preliminary o estimate.");
      }
      observationStatusMap[sourceCode] = targetStatus;
    }
    const normalized = {
      indicatorId,
      indicatorCode,
      indicatorName: requiredString(entry.indicatorName, "indicatorName"),
      geographyCode,
      geographyLabel: requiredString(entry.geographyLabel, "geographyLabel", 120),
      unit: requiredString(entry.unit, "unit", 40),
      periodFrequency: entry.periodFrequency,
      sourceFrequencyCode: requiredString(entry.sourceFrequencyCode, "sourceFrequencyCode", 12),
      sourceUnitCode: requiredString(entry.sourceUnitCode, "sourceUnitCode", 32),
      sourceUnitMultiplier: requiredString(entry.sourceUnitMultiplier, "sourceUnitMultiplier", 4),
      variationBasis: entry.variationBasis,
      referenceBase: requiredString(entry.referenceBase, "referenceBase", 100),
      observationStatus: entry.observationStatus,
      observationStatusMap
    };
    const idKey = [normalized.indicatorId, normalized.geographyCode, normalized.variationBasis].join(":");
    const targetKey = [normalized.indicatorCode, normalized.geographyCode, normalized.variationBasis].join(":");
    if (seenByIndicatorId.has(idKey) || seenByTargetCode.has(targetKey)) throw failure("DUPLICATE_BIE_SERIES", "La configuración repite indicador, geografía y base de variación o colisiona con el código de destino.");
    seenByIndicatorId.add(idKey);
    seenByTargetCode.add(targetKey);
    return normalized;
  });
}

/** BIE periods are kept in their original frequency and converted to exact calendar bounds. */
export function parseInegiBiePeriod(value, frequency = null) {
  if (typeof value !== "string") throw failure("INVALID_BIE_PERIOD", "TIME_PERIOD debe ser texto.");
  const raw = value.trim();
  let match = /^(\d{4})$/.exec(raw);
  if (match && frequency === "annual") return { periodStart: match[1] + "-01-01", periodEnd: match[1] + "-12-31", periodKind: "annual", timePeriod: raw };
  match = /^(\d{4})[/-](0?[1-9]|1[0-2])$/.exec(raw);
  if (match && frequency === "monthly") {
    const year = Number(match[1]), month = Number(match[2]);
    const start = new Date(Date.UTC(year, month - 1, 1));
    const end = new Date(Date.UTC(year, month, 0));
    return { periodStart: start.toISOString().slice(0, 10), periodEnd: end.toISOString().slice(0, 10), periodKind: "monthly", timePeriod: raw };
  }
  match = /^(\d{4})[/-](?:(?:T|Q)([1-4])|([1-4]))$/i.exec(raw);
  if (match && frequency === "quarterly") {
    const year = Number(match[1]), quarter = Number(match[2] || match[3]);
    const firstMonth = (quarter - 1) * 3;
    const start = new Date(Date.UTC(year, firstMonth, 1));
    const end = new Date(Date.UTC(year, firstMonth + 3, 0));
    return { periodStart: start.toISOString().slice(0, 10), periodEnd: end.toISOString().slice(0, 10), periodKind: "quarterly", timePeriod: raw };
  }
  throw failure("UNSUPPORTED_BIE_PERIOD", "INEGI devolvió un TIME_PERIOD no soportado: " + raw.slice(0, 40) + ".");
}

const STATE_CODES = Object.freeze({
  "01":"AGS","02":"BCN","03":"BCS","04":"CAM","05":"COA","06":"COL","07":"CHP","08":"CHH",
  "09":"CMX","10":"DUR","11":"GUA","12":"GRO","13":"HID","14":"JAL","15":"MEX","16":"MIC",
  "17":"MOR","18":"NAY","19":"NLE","20":"OAX","21":"PUE","22":"QRO","23":"ROO","24":"SLP",
  "25":"SIN","26":"SON","27":"TAB","28":"TAM","29":"TLA","30":"VER","31":"YUC","32":"ZAC"
});
export function normalizeInegiGeographyCode(code) {
  if (code === "00") return "MX";
  if (code.length === 2) return "MX-" + (STATE_CODES[code] || code);
  if (code.length === 5) {
    const state = code.slice(0, 2);
    return "MX-" + (STATE_CODES[state] || state) + "-" + code;
  }
  return code.startsWith("MX-") ? code : "MX-" + code;
}
function parseLastUpdate(value) {
  if (typeof value !== "string" || !value.trim()) return null;
  const raw = value.trim();
  const dayFirst = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(raw);
  if (dayFirst) {
    const [, day, month, year] = dayFirst;
    const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
    if (date.toISOString().slice(0, 10) === year + "-" + month.padStart(2, "0") + "-" + day.padStart(2, "0")) {
      return date.toISOString();
    }
  }
  const timestamp = Date.parse(raw);
  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : null;
}

function numericValue(value) {
  if (value === null || value === undefined || String(value).trim() === "") return null;
  const numeric = Number(String(value).trim().replace(/,/g, ""));
  return Number.isFinite(numeric) ? numeric : null;
}

export function mapInegiBieObservation(config, observation, seriesMetadata = {}, { sourceResponseSha256 = null } = {}) {
  if (!observation || typeof observation !== "object" || Array.isArray(observation)) {
    throw failure("INVALID_BIE_OBSERVATION", "La observación BIE debe ser un objeto.");
  }
  const value = numericValue(observation.OBS_VALUE);
  if (value === null) return null;
  const period = parseInegiBiePeriod(String(observation.TIME_PERIOD || ""), config.periodFrequency);
  const sourceObservationStatus = observation.OBS_STATUS == null ? null : String(observation.OBS_STATUS).slice(0, 80);
  const mappedObservationStatus = sourceObservationStatus ? config.observationStatusMap?.[sourceObservationStatus] : config.observationStatus;
  if (!OBSERVATION_STATUSES.has(mappedObservationStatus)) throw failure("UNMAPPED_BIE_OBSERVATION_STATUS", "OBS_STATUS de INEGI no tiene una traducción explícita aprobada.");
  const sourceObservationException = observation.OBS_EXCEPTION == null ? null : String(observation.OBS_EXCEPTION).slice(0, 120);
  const sourceObservationNote = observation.OBS_NOTE == null ? null : String(observation.OBS_NOTE).slice(0, 240);
  const metadata = {
    source: "INEGI_BIE_API",
    indicatorId: config.indicatorId,
    indicatorFrequency: seriesMetadata.FREQ == null ? null : String(seriesMetadata.FREQ).slice(0, 40),
    topicCode: seriesMetadata.TOPIC == null ? null : String(seriesMetadata.TOPIC).slice(0, 80),
    sourceUnitCode: seriesMetadata.UNIT == null ? null : String(seriesMetadata.UNIT).slice(0, 80),
    sourceUnitMultiplier: seriesMetadata.UNIT_MULT == null ? null : String(seriesMetadata.UNIT_MULT).slice(0, 40),
    sourceLastUpdated: seriesMetadata.LASTUPDATE == null ? null : String(seriesMetadata.LASTUPDATE).slice(0, 80),
    sourceObservationStatus,
    sourceObservationException,
    sourceObservationNote,
    sourceObservationSource: observation.OBS_SOURCE == null ? null : String(observation.OBS_SOURCE).slice(0, 120),
    sourceGeographyCode: observation.COBER_GEO == null ? null : String(observation.COBER_GEO).slice(0, 40),
    timePeriod: period.timePeriod,
    periodKind: period.periodKind,
    sourceResponseSha256
  };
  const notes = [
    sourceObservationStatus ? "OBS_STATUS=" + sourceObservationStatus : null,
    sourceObservationException ? "OBS_EXCEPTION=" + sourceObservationException : null
  ].filter(Boolean).join("; ");
  return {
    source_code: INEGI_BIE_SOURCE_CODE,
    indicator_code: config.indicatorCode,
    indicator_name: config.indicatorName,
    period_start: period.periodStart,
    period_end: period.periodEnd,
    published_at: parseLastUpdate(seriesMetadata.LASTUPDATE),
    geography_code: normalizeInegiGeographyCode(config.geographyCode),
    geography_label: config.geographyLabel,
    value,
    unit: config.unit,
    variation_basis: config.variationBasis,
    reference_base: config.referenceBase,
    observation_status: mappedObservationStatus,
    source_url: SOURCE_URL,
    notes,
    metadata
  };
}

async function readBieJson(response) {
  if (!response?.ok) {
    if ([401, 403].includes(response?.status)) throw failure("INEGI_BIE_AUTH_FAILED", "INEGI BIE rechazó la credencial configurada.", 502);
    if (response?.status === 429) throw failure("INEGI_BIE_RATE_LIMITED", "INEGI BIE limitó temporalmente las consultas.", 503);
    throw failure("INEGI_BIE_UNAVAILABLE", "INEGI BIE no respondió correctamente.", 502);
  }
  const body = await response.text();
  if (Buffer.byteLength(body, "utf8") > 2_000_000) throw failure("INEGI_BIE_RESPONSE_TOO_LARGE", "La respuesta BIE supera el límite de 2 MB.", 502);
  try { return JSON.parse(body); }
  catch { throw failure("INEGI_BIE_INVALID_JSON", "INEGI BIE devolvió JSON no válido.", 502); }
}

export async function fetchInegiBieSeries(config, { token, fetchImpl = fetch } = {}) {
  if (typeof token !== "string" || token.trim().length < 8 || token.trim().length > 256) {
    throw failure("INEGI_BIE_TOKEN_REQUIRED", "Falta el token privado de INEGI BIE.", 503);
  }
  const geographyCode = config.geographyCode;
  const url = API_BASE + "/INDICATOR/" + encodeURIComponent(config.indicatorId) + "/es/" +
    encodeURIComponent(geographyCode) + "/false/BISE/2.0/" + encodeURIComponent(token.trim()) + "?type=json";
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  let payload;
  try {
    const response = await fetchImpl(url, { method: "GET", redirect: "error", signal: controller.signal, headers: { accept: "application/json" } });
    payload = await readBieJson(response);
  } catch (error) {
    if (error?.code) throw error;
    throw failure("INEGI_BIE_TIMEOUT", "La consulta a INEGI BIE falló o agotó el tiempo límite.", 504);
  } finally {
    clearTimeout(timer);
  }
  const series = Array.isArray(payload?.Series) ? payload.Series : [];
  const selected = series.find(item => String(item?.INDICADOR) === config.indicatorId);
  if (!selected) throw failure("INEGI_BIE_INDICATOR_NOT_RETURNED", "INEGI BIE no devolvió la serie autorizada solicitada.", 502);
  if (String(selected.FREQ ?? "") !== config.sourceFrequencyCode) throw failure("INEGI_BIE_FREQUENCY_MISMATCH", "FREQ de la serie no coincide con la allowlist.");
  if (String(selected.UNIT ?? "") !== config.sourceUnitCode) throw failure("INEGI_BIE_UNIT_MISMATCH", "UNIT de la serie no coincide con la allowlist.");
  if (String(selected.UNIT_MULT ?? "") !== config.sourceUnitMultiplier) throw failure("INEGI_BIE_UNIT_MULTIPLIER_MISMATCH", "UNIT_MULT de la serie no coincide con la allowlist.");
  const observations = Array.isArray(selected.OBSERVATIONS) ? selected.OBSERVATIONS : [];
  if (observations.length > 500) throw failure("INEGI_BIE_SERIES_TOO_LARGE", "La serie supera 500 observaciones.", 502);
  return {
    config,
    metadata: selected,
    observations,
    fetchedAt: new Date().toISOString()
  };
}

function mapFetchedSeries(fetched, sourceResponseSha256) {
  const rows = fetched.observations.map(observation =>
    mapInegiBieObservation(fetched.config, observation, fetched.metadata, { sourceResponseSha256 })
  ).filter(Boolean);
  const keys = new Set();
  for (const row of rows) {
    const key = [row.indicator_code, row.period_end, row.geography_code, row.variation_basis].join(":");
    if (keys.has(key)) throw failure("DUPLICATE_BIE_OBSERVATION", "INEGI BIE devolvió periodos duplicados dentro de una serie.");
    keys.add(key);
  }
  return rows;
}

async function insertIndicatorRows(client, rows) {
  for (let offset = 0; offset < rows.length; offset += 250) {
    const batch = rows.slice(offset, offset + 250);
    const values = [], tuples = [];
    for (const row of batch) {
      const fields = SOURCE_COLUMNS.map(column => row[column]);
      fields[15] = JSON.stringify(row.metadata);
      const start = values.length;
      values.push(...fields);
      tuples.push("(" + fields.map((_, index) => "$" + (start + index + 1) + (index === 15 ? "::jsonb" : "")).join(",") + ")");
    }
    await client.query(
      "INSERT INTO public.nodaltra_agro_ref_indicators (" + SOURCE_COLUMNS.join(",") + ") VALUES " + tuples.join(",") +
      " ON CONFLICT (source_code,indicator_code,period_end,geography_code,variation_basis) DO UPDATE SET " +
      "indicator_name=EXCLUDED.indicator_name,period_start=EXCLUDED.period_start,published_at=EXCLUDED.published_at," +
      "value=EXCLUDED.value,unit=EXCLUDED.unit,reference_base=EXCLUDED.reference_base," +
      "observation_status=EXCLUDED.observation_status,source_url=EXCLUDED.source_url," +
      "notes=EXCLUDED.notes,metadata=EXCLUDED.metadata,imported_at=now()",
      values
    );
  }
}

/**
 * Pulls only explicitly configured public macro series and writes them to the
 * platform reference ledger using the dedicated no-login ingestion role.
 */
export async function importInegiBieSeries({
  token = process.env.INEGI_BIE_API_TOKEN,
  seriesConfig = process.env.INEGI_BIE_SERIES_CONFIG_JSON,
  databaseUrl = process.env.NODALTRA_AGRO_INGEST_DATABASE_URL,
  dryRun = false,
  fetchImpl = fetch
} = {}) {
  const config = validateInegiBieSeriesConfig(seriesConfig);
  if (typeof token !== "string" || token.trim().length < 8 || token.trim().length > 256) {
    throw failure("INEGI_BIE_TOKEN_REQUIRED", "Falta INEGI_BIE_API_TOKEN.", 503);
  }
  const fetched = [];
  for (const item of config) fetched.push(await fetchInegiBieSeries(item, { token, fetchImpl }));
  const digestInput = JSON.stringify(fetched.map(item => ({ config: item.config, metadata: item.metadata, observations: item.observations })));
  const sourceSha256 = createHash("sha256").update(digestInput).digest("hex");
  const sourceBytes = Buffer.byteLength(digestInput, "utf8");
  const rows = fetched.flatMap(item => mapFetchedSeries(item, sourceSha256));
  if (!rows.length) throw failure("INEGI_BIE_NO_NUMERIC_OBSERVATIONS", "Ninguna serie autorizada devolvió observaciones numéricas; no se escribió nada.");
  const years = [...new Set(rows.map(row => row.period_end.slice(0, 4)))].sort();
  const observationsReceived = fetched.reduce((sum, item) => sum + item.observations.length, 0);
  const rowsSkipped = observationsReceived - rows.length;
  const preview = {
    sourceCode: INEGI_BIE_SOURCE_CODE, sourceSha256, sourceBytes,
    seriesRequested: config.length, seriesReturned: fetched.length,
    observationsReceived,
    rowsToWrite: rows.length, rowsSkipped, periods: years,
    credentialsExposed: false, rawResponsesStored: false
  };
  if (dryRun) return { dryRun: true, ...preview };
  if (!databaseUrl) throw failure("NODALTRA_AGRO_INGEST_DATABASE_URL_REQUIRED", "Falta NODALTRA_AGRO_INGEST_DATABASE_URL.", 503);
  const { Pool } = await import("pg");
  const pool = new Pool({ connectionString: databaseUrl, max: 2, connectionTimeoutMillis: 10_000, application_name: "nodaltra-inegi-bie-ingest" });
  const client = await pool.connect();
  let runId = null;
  try {
    await client.query("SET ROLE nodaltra_agro_ingest");
    const previous = await client.query(
      "SELECT run_id,status FROM public.nodaltra_agro_ref_ingestion_runs WHERE source_code=$1 AND source_sha256=$2 LIMIT 1",
      [INEGI_BIE_SOURCE_CODE, sourceSha256]
    );
    if (previous.rows[0]?.status === "succeeded") {
      return { skipped: true, reason: "El mismo SHA-256 ya se importó correctamente.", ...preview, runId: previous.rows[0].run_id };
    }
    const referenceYear = Math.max(...years.map(Number));
    const created = await client.query(
      "INSERT INTO public.nodaltra_agro_ref_ingestion_runs " +
      "(source_code,reference_year,source_sha256,source_bytes,rows_seen,rows_loaded,rows_rejected,status,metadata) " +
      "VALUES ($1,$2,$3,$4,$5,0,0,'running',$6::jsonb) " +
      "ON CONFLICT (source_code,source_sha256) DO UPDATE SET status='running',rows_seen=EXCLUDED.rows_seen," +
      "rows_loaded=0,rows_rejected=0,started_at=now(),completed_at=NULL,error_summary='',metadata=EXCLUDED.metadata " +
      "RETURNING run_id",
      [INEGI_BIE_SOURCE_CODE, referenceYear, sourceSha256, sourceBytes, observationsReceived, JSON.stringify({
        seriesCodes: config.map(item => item.indicatorCode),
        indicatorIds: config.map(item => item.indicatorId),
        periods: years,
        ingestionSchema: "inegi-bie-series-v1"
      })]
    );
    runId = created.rows[0].run_id;
    await client.query("BEGIN");
    try {
      await insertIndicatorRows(client, rows);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    }
    await client.query(
      "UPDATE public.nodaltra_agro_ref_ingestion_runs SET status='succeeded',rows_loaded=$2,rows_rejected=$3,completed_at=now(),error_summary='' WHERE run_id=$1",
      [runId, rows.length, rowsSkipped]
    );
    return { ...preview, runId };
  } catch (error) {
    if (runId) {
      try {
        await client.query(
          "UPDATE public.nodaltra_agro_ref_ingestion_runs SET status='failed',completed_at=now(),error_summary=$2 WHERE run_id=$1",
          [runId, String(error?.message || "Import failed").slice(0, 2000)]
        );
      } catch {}
    }
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

function parseArgs(argv) {
  const result = { dryRun: false };
  for (const argument of argv) {
    if (argument === "--dry-run") result.dryRun = true;
    else throw failure("UNKNOWN_ARGUMENT", "Argumento no reconocido: " + argument);
  }
  return result;
}
async function main() {
  const result = await importInegiBieSeries(parseArgs(process.argv.slice(2)));
  process.stdout.write(JSON.stringify(result, null, 2) + "\n");
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch(error => {
    process.stderr.write("[INEGI BIE import] " + (error?.code || "IMPORT_FAILED") + ": " + (error?.message || "Falló la carga.") + "\n");
    process.exitCode = 1;
  });
}
