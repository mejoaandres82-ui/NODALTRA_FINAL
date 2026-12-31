import { Hono } from "hono";
import { randomUUID } from "node:crypto";
import { createPgPool, withTransaction } from "./db.mjs";
import { requireOrigin, requireUser } from "./auth.mjs";
import { AuthorizationError, authorizeScope } from "./authorization.mjs";
import { HttpInputError, readJson, scopeHeaders } from "./http.mjs";
import {
  validateOperatingSystemBaseline,
  validateOperationalMonitoringObservation,
  evaluateOperatingTrustReadiness
} from "../../../packages/nodaltra-intelligence-contracts/src/index.mjs";

const api = new Hono();
const CODE = /^[a-z][a-z0-9_.-]{1,63}$/;
const BASELINE_TABLE = "public.nodaltra_operating_system_baselines";
const OBSERVATION_TABLE = "public.nodaltra_operational_monitoring_observations";
const ASSESSMENT_TABLE = "public.nodaltra_operating_outcome_assessments";

function fail(code, message, status = 400) {
  throw new HttpInputError(code, message, status);
}
function ensureObject(value, field) {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail("INVALID_BODY", field + " debe ser un objeto JSON.");
  return value;
}
function exactKeys(value, allowed, field) {
  const unknown = Object.keys(value).filter(key => !allowed.includes(key));
  if (unknown.length) fail("UNKNOWN_BODY_FIELD", field + " contiene campos no permitidos: " + unknown.join(", "));
}
function parseContract(validate) {
  try { return validate(); }
  catch (error) {
    if (error instanceof HttpInputError) throw error;
    throw new HttpInputError(error?.code || "INVALID_GOVERNANCE_CONTRACT", error?.message || "El registro no cumple el contrato de gobernanza.", 400);
  }
}
function routeId(value) {
  if (typeof value !== "string" || !CODE.test(value)) fail("INVALID_BASELINE_ID", "El identificador del baseline no es válido.");
  return value;
}
function nowIso() { return new Date().toISOString(); }
async function sha256Hex(value) {
  const bytes = new TextEncoder().encode(String(value));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2,"0")).join("");
}

const CSV_MAX_BYTES = 32 * 1024;
const CSV_MAX_ROWS = 100;
const CSV_MAX_COLUMNS = 50;

export function parseOperatingCsv(input, delimiterName = "comma") {
  if (typeof input !== "string" || !input.length) {
    throw new HttpInputError("CSV_CONTENT_REQUIRED", "Selecciona un CSV con encabezados y al menos un registro.", 400);
  }
  if (new TextEncoder().encode(input).byteLength > CSV_MAX_BYTES) {
    throw new HttpInputError("CSV_TOO_LARGE", "El CSV supera el límite de 32 KiB.", 413);
  }
  const delimiter = ({ comma: ",", semicolon: ";", tab: "\t" })[delimiterName];
  if (!delimiter) throw new HttpInputError("CSV_DELIMITER_INVALID", "El separador del CSV no es válido.", 400);
  const source = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  let closedQuote = false;

  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];
    if (quoted) {
      if (character === '"') {
        if (source[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          quoted = false;
          closedQuote = true;
        }
      } else {
        field += character;
      }
      continue;
    }
    if (closedQuote && character !== delimiter && character !== "\r" && character !== "\n" && character !== " " && character !== "\t") {
      throw new HttpInputError("CSV_QUOTE_INVALID", "El CSV contiene texto después de cerrar un campo entre comillas.", 400);
    }
    if (character === delimiter) {
      row.push(field.trim());
      field = "";
      closedQuote = false;
      continue;
    }
    if (character === "\r" || character === "\n") {
      if (character === "\r" && source[index + 1] === "\n") index += 1;
      row.push(field.trim());
      if (row.some(cell => cell !== "")) rows.push(row);
      row = [];
      field = "";
      closedQuote = false;
      if (rows.length > CSV_MAX_ROWS + 1) {
        throw new HttpInputError("CSV_ROW_LIMIT", "El CSV admite hasta 100 registros más el encabezado.", 413);
      }
      continue;
    }
    if (character === '"') {
      if (field.length || closedQuote) {
        throw new HttpInputError("CSV_QUOTE_INVALID", "Las comillas deben delimitar el campo completo.", 400);
      }
      quoted = true;
      continue;
    }
    if (closedQuote && character === " ") continue;
    field += character;
  }
  if (quoted) throw new HttpInputError("CSV_QUOTE_UNCLOSED", "El CSV contiene un campo con comillas sin cerrar.", 400);
  row.push(field.trim());
  if (row.some(cell => cell !== "")) rows.push(row);
  if (rows.length < 2) throw new HttpInputError("CSV_ROWS_REQUIRED", "El CSV necesita encabezados y al menos un registro.", 400);

  const headers = rows.shift().map(value => value.trim());
  if (!headers.length || headers.length > CSV_MAX_COLUMNS || headers.some(value => !value)) {
    throw new HttpInputError("CSV_HEADERS_INVALID", "El CSV necesita entre 1 y 50 encabezados no vacíos.", 400);
  }
  if (new Set(headers.map(value => value.toLocaleLowerCase("es-MX"))).size !== headers.length) {
    throw new HttpInputError("CSV_HEADERS_DUPLICATE", "El CSV tiene encabezados repetidos. Renómbralos antes de importar.", 400);
  }
  const records = rows.filter(record => record.some(value => value !== ""));
  if (!records.length || records.length > CSV_MAX_ROWS) {
    throw new HttpInputError("CSV_ROW_LIMIT", "El CSV necesita entre 1 y 100 registros no vacíos.", 413);
  }
  for (let index = 0; index < records.length; index += 1) {
    if (records[index].length !== headers.length) {
      throw new HttpInputError("CSV_COLUMN_COUNT_MISMATCH", "La fila " + (index + 2) + " no tiene el mismo número de columnas que el encabezado.", 400);
    }
  }
  return { headers, records };
}

export function parseOperatingCsvDate(value, rowNumber = 1) {
  const raw = String(value || "").trim();
  const dateOnly = /^\\d{4}-\\d{2}-\\d{2}$/.test(raw);
  const normalized = dateOnly ? raw + "T00:00:00.000Z" : raw;
  const datePart = normalized.slice(0,10);
  const match = /^(\\d{4})-(\\d{2})-(\\d{2})$/.exec(datePart);
  if (!match || !/(?:Z|[+-]\\d{2}:\\d{2})$/i.test(normalized) || !Number.isFinite(Date.parse(normalized))) {
    throw new HttpInputError("CSV_TIMESTAMP_INVALID", "La fecha de la fila " + rowNumber + " debe ser ISO 8601 con zona horaria o YYYY-MM-DD.", 400);
  }
  const [year,month,day] = match.slice(1).map(Number);
  const candidate = new Date(Date.UTC(year,month-1,day));
  if (year < 100 || candidate.getUTCFullYear()!==year || candidate.getUTCMonth()!==month-1 || candidate.getUTCDate()!==day) {
    throw new HttpInputError("CSV_TIMESTAMP_INVALID", "La fecha de la fila " + rowNumber + " no existe en el calendario.", 400);
  }
  return new Date(normalized).toISOString();
}

function parseCsvMetric(value, decimalSeparator, metricId, rowNumber) {
  let normalized = String(value ?? "").trim().replace(/\u00a0/g, "");
  if (!normalized) throw new HttpInputError("CSV_METRIC_EMPTY", "Falta el valor de " + metricId + " en la fila " + rowNumber + ".", 400);
  if (decimalSeparator === "comma") {
    if (normalized.includes(".")) throw new HttpInputError("CSV_DECIMAL_AMBIGUOUS", "El valor " + metricId + " mezcla separadores decimales y de miles en la fila " + rowNumber + ".", 400);
    normalized = normalized.replace(",", ".");
  } else if (decimalSeparator !== "dot") {
    throw new HttpInputError("CSV_DECIMAL_INVALID", "El separador decimal no es válido.", 400);
  }
  if (!/^-?(?:\d+|\d*\.\d+)$/.test(normalized)) {
    throw new HttpInputError("CSV_METRIC_NOT_NUMERIC", "El valor de " + metricId + " en la fila " + rowNumber + " no es numérico. No uses separadores de miles.", 400);
  }
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed)) throw new HttpInputError("CSV_METRIC_NOT_FINITE", "El valor de " + metricId + " no es finito.", 400);
  return parsed;
}

async function withScope(context, permission, handler) {
  const env = context.env || {};
  const user = await requireUser(context, env);
  const scope = scopeHeaders(context);
  if (!scope.tenantId || !scope.locationId) {
    throw new AuthorizationError("SCOPE_REQUIRED", "Selecciona una organización y sucursal antes de continuar.", 400);
  }
  return withTransaction(createPgPool(env), async client => {
    const authorization = await authorizeScope(client, {
      userId: user.userId,
      tenantId: scope.tenantId,
      locationId: scope.locationId
    }, permission);
    return handler(client, authorization, user);
  });
}

async function acquireBaselineLock(client, tenantId, locationId, baselineId) {
  await client.query(
    "SELECT pg_advisory_xact_lock(hashtextextended($1,0))",
    [tenantId + ":" + locationId + ":" + baselineId]
  );
}
async function latestBaseline(client, tenantId, locationId, baselineId, forUpdate = false) {
  const result = await client.query(
    "SELECT version,baseline_json AS \"baselineJson\" FROM " + BASELINE_TABLE +
    " WHERE tenant_id=$1 AND location_id=$2 AND baseline_id=$3 ORDER BY version DESC LIMIT 1" +
    (forUpdate ? " FOR UPDATE" : ""),
    [tenantId, locationId, baselineId]
  );
  return result.rows[0] || null;
}
async function observationsFor(client, tenantId, locationId, baselineId, baselineVersion) {
  const result = await client.query(
    "SELECT observation_json AS observation FROM " + OBSERVATION_TABLE +
    " WHERE tenant_id=$1 AND location_id=$2 AND baseline_id=$3 AND baseline_version=$4" +
    " ORDER BY observed_at ASC,recorded_at ASC,observation_id ASC",
    [tenantId, locationId, baselineId, baselineVersion]
  );
  return result.rows.map(row => row.observation);
}
async function insertBaseline(client, authorization, user, baseline) {
  const saved = await client.query(
    "INSERT INTO " + BASELINE_TABLE +
    " (tenant_id,location_id,baseline_id,version,owner_actor_id,status,baseline_json,created_by)" +
    " VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8) RETURNING baseline_json AS \"baseline\"",
    [authorization.tenantId, authorization.locationId, baseline.baselineId, baseline.version,
      baseline.ownerActorId, baseline.status, JSON.stringify(baseline), user.userId]
  );
  return saved.rows[0].baseline;
}

api.get("/baselines", context => withScope(context, "operating_system.monitoring.read", async (client, authorization) => {
  const result = await client.query(
    "SELECT DISTINCT ON (baseline_id) baseline_json AS baseline" +
    " FROM " + BASELINE_TABLE +
    " WHERE tenant_id=$1 AND location_id=$2" +
    " ORDER BY baseline_id,version DESC",
    [authorization.tenantId, authorization.locationId]
  );
  return context.json({ baselines: result.rows.map(row => row.baseline) });
}));

/**
 * Create a draft for owner review, or submit the next immutable version.
 * Organization, location, owner and timestamps are server-derived.
 */
api.post("/baselines", async context => {
  const env = context.env || {};
  requireOrigin(context, env);
  const body = ensureObject(await readJson(context, 48 * 1024), "baseline submission");
  exactKeys(body, ["expectedVersion", "baseline"], "baseline submission");
  if (!Number.isSafeInteger(body.expectedVersion) || body.expectedVersion < 0) {
    fail("BASELINE_REVISION_REQUIRED", "Indica la versión actual que estás reemplazando (0 si es el primer registro).");
  }
  const requested = ensureObject(body.baseline, "baseline");
  const baselineId = routeId(requested.baselineId);
  return withScope(context, "operating_system.baseline.manage", async (client, authorization, user) => {
    await acquireBaselineLock(client, authorization.tenantId, authorization.locationId, baselineId);
    const previous = await latestBaseline(client, authorization.tenantId, authorization.locationId, baselineId, true);
    const previousVersion = previous ? Number(previous.version) : 0;
    if (previousVersion !== body.expectedVersion) {
      fail("BASELINE_VERSION_CONFLICT", "El baseline cambió en otra sesión. Actualiza la versión antes de enviar.", 409);
    }
    if (previous && previous.baselineJson.ownerActorId !== user.userId) {
      throw new AuthorizationError("BASELINE_OWNER_MISMATCH", "Solo el propietario registrado puede actualizar este baseline.", 403);
    }
    if (previous && ["suspended", "retired"].includes(previous.baselineJson.status)) {
      fail("BASELINE_NOT_REOPENABLE", "Un baseline suspendido o retirado no puede reabrirse. Crea un baseline nuevo.", 409);
    }
    const consentInput = ensureObject(requested.monitoringConsent, "monitoringConsent");
    const candidate = {
      ...requested,
      version: previousVersion + 1,
      tenantId: authorization.tenantId,
      locationId: authorization.locationId,
      ownerActorId: user.userId,
      status: "owner_review_pending",
      monitoringConsent: {
        ...consentInput,
        status: "not_granted",
        grantedByActorId: null,
        grantedAt: null,
        revokedAt: null,
        revocationReason: null
      },
      createdAt: nowIso(),
      approvedAt: null,
      approvedByActorId: null
    };
    const baseline = parseContract(() => validateOperatingSystemBaseline(candidate));
    const saved = await insertBaseline(client, authorization, user, baseline);
    return context.json({ ok: true, baseline: saved, consentRequired: true }, 201);
  });
});

/** The registered owner explicitly approves and grants read-only monitoring consent. */
api.post("/baselines/:baselineId/approve", async context => {
  const env = context.env || {};
  requireOrigin(context, env);
  const body = ensureObject(await readJson(context, 2 * 1024), "baseline approval");
  exactKeys(body, ["expectedVersion"], "baseline approval");
  if (!Number.isSafeInteger(body.expectedVersion) || body.expectedVersion < 1) {
    fail("BASELINE_REVISION_REQUIRED", "Indica la versión exacta que estás aprobando.");
  }
  const baselineId = routeId(context.req.param("baselineId"));
  return withScope(context, "operating_system.baseline.manage", async (client, authorization, user) => {
    await acquireBaselineLock(client, authorization.tenantId, authorization.locationId, baselineId);
    const previous = await latestBaseline(client, authorization.tenantId, authorization.locationId, baselineId, true);
    if (!previous || Number(previous.version) !== body.expectedVersion) {
      fail("BASELINE_VERSION_CONFLICT", "La versión pendiente cambió o ya no existe.", 409);
    }
    const prior = previous.baselineJson;
    if (prior.ownerActorId !== user.userId) {
      throw new AuthorizationError("BASELINE_OWNER_MISMATCH", "Solo el propietario registrado puede aprobar y consentir el monitoreo.", 403);
    }
    if (prior.status !== "owner_review_pending" || !prior.monitoringConsent.purposeCodes?.length) {
      fail("BASELINE_NOT_READY_FOR_APPROVAL", "El baseline requiere revisión y al menos una finalidad de monitoreo explícita.", 409);
    }
    const now = nowIso();
    const approved = parseContract(() => validateOperatingSystemBaseline({
      ...prior,
      version: Number(previous.version) + 1,
      status: "approved",
      monitoringConsent: {
        ...prior.monitoringConsent,
        status: "granted",
        grantedByActorId: user.userId,
        grantedAt: now,
        revokedAt: null,
        revocationReason: null
      },
      approvedAt: now,
      approvedByActorId: user.userId
    }));
    const saved = await insertBaseline(client, authorization, user, approved);
    return context.json({ ok: true, baseline: saved, monitoringAuthorized: true }, 201);
  });
});

/** The registered owner can revoke monitoring without deleting evidence. */
api.post("/baselines/:baselineId/suspend", async context => {
  const env = context.env || {};
  requireOrigin(context, env);
  const body = ensureObject(await readJson(context, 4 * 1024), "baseline suspension");
  exactKeys(body, ["expectedVersion", "reason"], "baseline suspension");
  if (!Number.isSafeInteger(body.expectedVersion) || body.expectedVersion < 1) {
    fail("BASELINE_REVISION_REQUIRED", "Indica la versión exacta del baseline que vas a suspender.");
  }
  if (typeof body.reason !== "string" || !body.reason.trim() || body.reason.trim().length > 500) {
    fail("SUSPENSION_REASON_REQUIRED", "Explica el motivo de la suspensión (máximo 500 caracteres).");
  }
  const baselineId = routeId(context.req.param("baselineId"));
  return withScope(context, "operating_system.baseline.manage", async (client, authorization, user) => {
    await acquireBaselineLock(client, authorization.tenantId, authorization.locationId, baselineId);
    const latest = await latestBaseline(client, authorization.tenantId, authorization.locationId, baselineId, true);
    if (!latest || Number(latest.version) !== body.expectedVersion) {
      fail("BASELINE_VERSION_CONFLICT", "La versión del baseline cambió o ya no existe.", 409);
    }
    const prior = latest.baselineJson;
    if (prior.ownerActorId !== user.userId) {
      throw new AuthorizationError("BASELINE_OWNER_MISMATCH", "Solo el propietario registrado puede suspender el monitoreo.", 403);
    }
    if (!["approved", "monitoring"].includes(prior.status)
      || prior.monitoringConsent.status !== "granted") {
      fail("BASELINE_NOT_ACTIVE", "Solo puede suspenderse un baseline aprobado con consentimiento vigente.", 409);
    }
    const revokedAt = nowIso();
    const suspended = parseContract(() => validateOperatingSystemBaseline({
      ...prior,
      version: Number(latest.version) + 1,
      status: "suspended",
      monitoringConsent: {
        ...prior.monitoringConsent,
        status: "revoked",
        revokedAt,
        revocationReason: body.reason.trim()
      }
    }));
    const saved = await insertBaseline(client, authorization, user, suspended);
    return context.json({ ok: true, baseline: saved, monitoringAuthorized: false }, 201);
  });
});

api.get("/baselines/:baselineId/observations", context => withScope(context, "operating_system.monitoring.read", async (client, authorization) => {
  const baselineId = routeId(context.req.param("baselineId"));
  const latest = await latestBaseline(client, authorization.tenantId, authorization.locationId, baselineId);
  if (!latest) fail("BASELINE_NOT_FOUND", "No existe ese baseline en esta organización y sucursal.", 404);
  const result = await client.query(
    "SELECT observation_json AS observation FROM " + OBSERVATION_TABLE +
    " WHERE tenant_id=$1 AND location_id=$2 AND baseline_id=$3" +
    " ORDER BY baseline_version DESC,observed_at DESC,recorded_at DESC,observation_id DESC",
    [authorization.tenantId, authorization.locationId, baselineId]
  );
  return context.json({
    baselineId,
    latestBaselineVersion: Number(latest.version),
    observations: result.rows.map(row => row.observation)
  });
}));

/** Append one observation to the exact, owner-approved baseline version. */
api.post("/baselines/:baselineId/observations", async context => {
  const env = context.env || {};
  requireOrigin(context, env);
  const body = ensureObject(await readJson(context, 24 * 1024), "monitoring observation");
  exactKeys(body, [
    "observationId","baselineVersion","systemId","pathwayId","sourceRef","observedAt",
    "healthStatus","dataCompletenessPercent","sourceAvailabilityPercent","metrics","anomalies","evidenceRefs"
  ], "monitoring observation");
  const baselineId = routeId(context.req.param("baselineId"));
  return withScope(context, "operating_system.monitoring.write", async (client, authorization, user) => {
    const current = await latestBaseline(client, authorization.tenantId, authorization.locationId, baselineId);
    if (!current) fail("BASELINE_NOT_FOUND", "No existe ese baseline en esta organización y sucursal.", 404);
    const baseline = current.baselineJson;
    if (!["approved", "monitoring"].includes(baseline.status) || baseline.monitoringConsent.status !== "granted") {
      fail("MONITORING_NOT_AUTHORIZED", "Primero se requiere aprobación del propietario y consentimiento vigente.", 403);
    }
    if (Number(current.version) !== body.baselineVersion) {
      fail("OBSERVATION_BASELINE_VERSION_MISMATCH", "La observación debe usar la versión aprobada más reciente.", 409);
    }
    const observation = parseContract(() => validateOperationalMonitoringObservation({
      ...body,
      schemaVersion: 1,
      baselineId,
      baselineVersion: Number(current.version),
      tenantId: authorization.tenantId,
      recordedAt: nowIso()
    }, baseline));
    const inserted = await client.query(
      "INSERT INTO " + OBSERVATION_TABLE +
      " (tenant_id,location_id,observation_id,baseline_id,baseline_version,system_id,pathway_id,observed_at,recorded_at,observation_json,created_by)" +
      " VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11)" +
      " ON CONFLICT (tenant_id,location_id,observation_id) DO NOTHING RETURNING observation_id",
      [authorization.tenantId,authorization.locationId,observation.observationId,baselineId,
        observation.baselineVersion,observation.systemId,observation.pathwayId,observation.observedAt,
        observation.recordedAt,JSON.stringify(observation),user.userId]
    );
    if (!inserted.rowCount) fail("OBSERVATION_ID_CONFLICT", "El folio de observación ya fue utilizado en esta organización y sucursal.", 409);
    return context.json({ ok: true, observation }, 201);
  });
});


/**
 * Bounded, read-only spreadsheet import. The raw CSV is processed in memory
 * and discarded; only normalized observations and a SHA-256 source reference
 * are persisted. Re-importing the exact file is idempotently rejected.
 */
api.post("/baselines/:baselineId/imports/csv", async context => {
  const env = context.env || {};
  requireOrigin(context, env);
  const body = ensureObject(await readJson(context, 72 * 1024), "CSV import");
  exactKeys(body, [
    "expectedBaselineVersion","fileName","csvText","delimiter","decimalSeparator",
    "systemId","pathwayId","sourceRef","observedAtColumn","metricColumns"
  ], "CSV import");
  if (!Number.isSafeInteger(body.expectedBaselineVersion) || body.expectedBaselineVersion < 1) {
    fail("BASELINE_REVISION_REQUIRED", "Indica la versión aprobada exacta para esta importación.");
  }
  if (typeof body.fileName !== "string" || !body.fileName.trim() || body.fileName.length > 120 || /[\u0000-\u001f]/.test(body.fileName)) {
    fail("CSV_FILE_NAME_INVALID", "El nombre del archivo no es válido.");
  }
  if (typeof body.csvText !== "string" || body.csvText.length > CSV_MAX_BYTES) {
    fail("CSV_TOO_LARGE", "El CSV supera el límite permitido.", 413);
  }
  if (!Array.isArray(body.metricColumns) || body.metricColumns.length < 1 || body.metricColumns.length > 50) {
    fail("CSV_METRIC_MAPPING_REQUIRED", "Mapea al menos una columna numérica a una métrica del baseline.");
  }
  const parsed = parseContract(() => parseOperatingCsv(body.csvText, body.delimiter));
  const headerIndex = new Map(parsed.headers.map((name,index)=>[name,index]));
  if (typeof body.observedAtColumn !== "string" || !headerIndex.has(body.observedAtColumn)) {
    fail("CSV_TIMESTAMP_COLUMN_REQUIRED", "Selecciona la columna de fecha/periodo que existe en el archivo.");
  }
  const mappings = body.metricColumns.map((mapping,index)=>{
    ensureObject(mapping,"metricColumns["+index+"]");
    exactKeys(mapping,["metricId","columnName"],"metricColumns["+index+"]");
    if (typeof mapping.metricId!=="string" || !CODE.test(mapping.metricId)
      || typeof mapping.columnName!=="string" || !headerIndex.has(mapping.columnName)) {
      fail("CSV_METRIC_MAPPING_INVALID","Una métrica o una columna de origen no existe en el baseline/archivo.");
    }
    return { metricId:mapping.metricId,columnName:mapping.columnName,columnIndex:headerIndex.get(mapping.columnName) };
  });
  if (new Set(mappings.map(item=>item.metricId)).size!==mappings.length
    || new Set(mappings.map(item=>item.columnName)).size!==mappings.length) {
    fail("CSV_METRIC_MAPPING_DUPLICATE","Cada métrica y columna CSV solo puede mapearse una vez.");
  }

  const baselineId = routeId(context.req.param("baselineId"));
  return withScope(context, "operating_system.monitoring.write", async (client, authorization, user) => {
    const latest = await latestBaseline(client,authorization.tenantId,authorization.locationId,baselineId);
    if (!latest) fail("BASELINE_NOT_FOUND","No existe ese baseline en esta organización y sucursal.",404);
    const baseline = latest.baselineJson;
    if (Number(latest.version)!==body.expectedBaselineVersion) {
      fail("BASELINE_VERSION_CONFLICT","El baseline cambió desde que abriste la importación.",409);
    }
    if (!["approved","monitoring"].includes(baseline.status) || baseline.monitoringConsent.status!=="granted") {
      fail("MONITORING_NOT_AUTHORIZED","El propietario debe aprobar el baseline y consentir el monitoreo antes de importar.",403);
    }
    const system = baseline.systems.find(item=>item.systemId===body.systemId);
    if (!system || system.integrationMode!=="file_ingest" || system.accessMode!=="read_only"
      || !["owner_confirmed","connected","degraded"].includes(system.connectionStatus)) {
      fail("CSV_SYSTEM_NOT_ELIGIBLE","La importación CSV requiere un sistema tipo hoja de cálculo confirmado y de solo lectura.");
    }
    if (!system.sourceRefs.includes(body.sourceRef)) {
      fail("CSV_SOURCE_NOT_REGISTERED","La fuente indicada no está registrada en el sistema del baseline.");
    }
    const pathway = baseline.pathways.find(item=>item.pathwayId===body.pathwayId);
    if (!pathway || !pathway.systemRefs.includes(system.systemId)) {
      fail("CSV_PATHWAY_SYSTEM_MISMATCH","La ruta operativa no está vinculada al sistema seleccionado.");
    }
    const mappedMetrics = mappings.map(mapping=>{
      const definition=pathway.metrics.find(metric=>metric.metricId===mapping.metricId);
      if (!definition) fail("CSV_METRIC_OUTSIDE_PATHWAY","La métrica "+mapping.metricId+" no pertenece a la ruta operativa seleccionada.");
      return {...mapping,unit:definition.unit};
    });
    const sourceHash=await sha256Hex(body.csvText);
    const importIdentity=await sha256Hex([
      sourceHash,authorization.tenantId,authorization.locationId,baselineId,
      String(latest.version),system.systemId,pathway.pathwayId,body.sourceRef
    ].join("|"));
    const recordedAt=nowIso();
    const observations=[];
    for(let index=0;index<parsed.records.length;index+=1){
      const row=parsed.records[index];
      const rowNumber=index+2;
      const observedAt=parseContract(()=>parseOperatingCsvDate(row[headerIndex.get(body.observedAtColumn)],rowNumber));
      const metrics=mappedMetrics.map(mapping=>({
        metricId:mapping.metricId,
        value:parseContract(()=>parseCsvMetric(row[mapping.columnIndex],body.decimalSeparator,mapping.metricId,rowNumber)),
        unit:mapping.unit,
        classification:"documented",
        observedAt,
        evidenceRefs:["csv_sha256:"+sourceHash+":row:"+rowNumber]
      }));
      const completenessPercent=Math.round((metrics.length/Math.max(1,pathway.metrics.length))*10000)/100;
      const observation={
        schemaVersion:1,
        observationId:"csv_"+importIdentity.slice(0,16)+"_"+String(index+1).padStart(3,"0"),
        baselineId,
        baselineVersion:Number(latest.version),
        tenantId:authorization.tenantId,
        systemId:system.systemId,
        pathwayId:pathway.pathwayId,
        sourceRef:body.sourceRef,
        observedAt,
        recordedAt,
        healthStatus:completenessPercent>=baseline.monitoringPolicy.minimumDataCompletenessPercent
          ?"healthy":"degraded",
        dataCompletenessPercent:completenessPercent,
        sourceAvailabilityPercent:100,
        metrics,
        anomalies:[],
        evidenceRefs:["csv_sha256:"+sourceHash,"csv_record:"+String(index+1)]
      };
      observations.push(parseContract(()=>validateOperationalMonitoringObservation(observation,baseline)));
    }

    for(const observation of observations){
      const inserted=await client.query(
        "INSERT INTO "+OBSERVATION_TABLE+
        " (tenant_id,location_id,observation_id,baseline_id,baseline_version,system_id,pathway_id,observed_at,recorded_at,observation_json,created_by)"+
        " VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11)"+
        " ON CONFLICT (tenant_id,location_id,observation_id) DO NOTHING RETURNING observation_id",
        [authorization.tenantId,authorization.locationId,observation.observationId,baselineId,
          observation.baselineVersion,observation.systemId,observation.pathwayId,
          observation.observedAt,observation.recordedAt,JSON.stringify(observation),user.userId]
      );
      if(!inserted.rowCount) fail("CSV_ALREADY_IMPORTED","Este archivo ya se importó a esta versión, sistema y ruta. La importación se revirtió sin duplicar registros.",409);
    }
    return context.json({
      ok:true,
      importMode:"read_only",
      rawFileStored:false,
      fileFingerprint:sourceHash,
      fileName:body.fileName.trim(),
      importedCount:observations.length,
      baselineId,
      baselineVersion:Number(latest.version),
      sourceRef:body.sourceRef,
      observationIds:observations.map(item=>item.observationId)
    },201);
  });
});

api.get("/baselines/:baselineId/readiness", context => withScope(context, "operating_system.monitoring.read", async (client, authorization) => {
  const baselineId = routeId(context.req.param("baselineId"));
  const latest = await latestBaseline(client, authorization.tenantId, authorization.locationId, baselineId);
  if (!latest) fail("BASELINE_NOT_FOUND", "No existe ese baseline en esta organización y sucursal.", 404);
  const baseline = latest.baselineJson;
  const observations = await observationsFor(
    client, authorization.tenantId, authorization.locationId, baselineId, Number(latest.version)
  );
  const previousAssessment = await client.query(
    "SELECT outcome_evidence AS \"outcomeEvidence\",owner_review AS \"ownerReview\" FROM " + ASSESSMENT_TABLE +
    " WHERE tenant_id=$1 AND location_id=$2 AND baseline_id=$3 AND baseline_version=$4" +
    " ORDER BY created_at DESC,assessment_id DESC LIMIT 1",
    [authorization.tenantId,authorization.locationId,baselineId,Number(latest.version)]
  );
  const evidence = previousAssessment.rows[0];
  const storedOwnerReview = evidence?.ownerReview || null;
  const ownerOutcomeReview = storedOwnerReview ? {
    actorId: storedOwnerReview.actorId,
    decision: storedOwnerReview.decision,
    reviewedAt: storedOwnerReview.reviewedAt,
    evidenceRefs: storedOwnerReview.evidenceRefs
  } : null;
  const readiness = parseContract(() => evaluateOperatingTrustReadiness({
    baseline, observations,
    outcomeEvidence: evidence?.outcomeEvidence || [],
    ownerOutcomeReview,
    now: nowIso()
  }));
  const {
    outcomeEvidence: _privateOutcomeEvidence,
    ownerOutcomeReview: _privateOwnerReview,
    ...publicReadiness
  } = readiness;
  return context.json({ ok: true, readiness: publicReadiness });
}));

/** Owner-attested outcome review; no automated or agent-generated approval. */
api.post("/baselines/:baselineId/outcome-review", async context => {
  const env = context.env || {};
  requireOrigin(context, env);
  const body = ensureObject(await readJson(context, 16 * 1024), "owner outcome review");
  exactKeys(body, ["expectedBaselineVersion","outcomeEvidence","decision","evidenceRefs","ownerStatement"], "owner outcome review");
  if (typeof body.ownerStatement !== "string" || body.ownerStatement.trim().length < 10 || body.ownerStatement.trim().length > 1500) {
    fail("OWNER_STATEMENT_REQUIRED", "Describe qué registro verificaste y por qué confirmas o cuestionas el resultado (10 a 1,500 caracteres).");
  }
  if (!Number.isSafeInteger(body.expectedBaselineVersion) || body.expectedBaselineVersion < 1) {
    fail("BASELINE_REVISION_REQUIRED", "Indica la versión exacta del baseline evaluado.");
  }
  if (!["confirmed", "contested"].includes(body.decision)) fail("INVALID_OWNER_DECISION", "La decisión debe ser confirmed o contested.");
  if (!Array.isArray(body.outcomeEvidence) || body.outcomeEvidence.length < 1 || body.outcomeEvidence.length > 100) {
    fail("OUTCOME_EVIDENCE_REQUIRED", "Se requiere al menos una medición con evidencia vinculada.");
  }
  if (!Array.isArray(body.evidenceRefs) || body.evidenceRefs.length < 1 || body.evidenceRefs.length > 20) {
    fail("OWNER_REVIEW_EVIDENCE_REQUIRED", "La revisión del propietario debe citar evidencia.");
  }
  const baselineId = routeId(context.req.param("baselineId"));
  return withScope(context, "operating_system.outcome.review", async (client, authorization, user) => {
    const latest = await latestBaseline(client, authorization.tenantId, authorization.locationId, baselineId);
    if (!latest) fail("BASELINE_NOT_FOUND", "No existe ese baseline en esta organización y sucursal.", 404);
    const baseline = latest.baselineJson;
    if (Number(latest.version) !== body.expectedBaselineVersion) {
      fail("BASELINE_VERSION_CONFLICT", "La línea base cambió desde que se midió el resultado.", 409);
    }
    if (baseline.ownerActorId !== user.userId) {
      throw new AuthorizationError("OWNER_OUTCOME_REVIEW_REQUIRED", "Solo el propietario registrado puede confirmar el resultado.", 403);
    }
    if (!["approved", "monitoring"].includes(baseline.status)) {
      fail("BASELINE_NOT_MONITORING", "El baseline debe estar aprobado para evaluar resultados.", 409);
    }
    const observations = await observationsFor(
      client, authorization.tenantId, authorization.locationId, baselineId, Number(latest.version)
    );
    const assessedAt = nowIso();
    const outcomeEvidence = body.outcomeEvidence.map((item,index) => {
      ensureObject(item, "outcomeEvidence[" + index + "]");
      exactKeys(item, ["metricId","baselineValue","observedValue","unit","observationId","evidenceRefs"], "outcomeEvidence[" + index + "]");
      return { ...item, assessedByActorId: user.userId, assessedAt };
    });
    const ownerOutcomeReview = {
      actorId: user.userId,
      decision: body.decision,
      reviewedAt: assessedAt,
      evidenceRefs: body.evidenceRefs
    };
    const ownerReviewRecord = {
      ...ownerOutcomeReview,
      statement: body.ownerStatement.trim()
    };
    const readiness = parseContract(() => evaluateOperatingTrustReadiness({
      baseline, observations, outcomeEvidence, ownerOutcomeReview, now: assessedAt
    }));
    const assessmentId = randomUUID();
    await client.query(
      "INSERT INTO " + ASSESSMENT_TABLE +
      " (tenant_id,location_id,assessment_id,baseline_id,baseline_version,outcome_evidence,owner_review,readiness_snapshot,created_by)" +
      " VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8::jsonb,$9)",
      [authorization.tenantId,authorization.locationId,assessmentId,baselineId,Number(latest.version),
        JSON.stringify(outcomeEvidence),JSON.stringify(ownerReviewRecord),JSON.stringify(readiness),user.userId]
    );
    return context.json({ ok: true, assessmentId, readiness }, 201);
  });
});

export default api;
