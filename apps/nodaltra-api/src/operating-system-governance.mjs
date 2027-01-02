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
import {
  getProductionPathwayBlueprints,
  getProductionMethodReferences,
  evaluateMaizeProductionPathway,
  evaluateBovineProductionPathway
} from "../../../packages/nodaltra-intelligence-engine/src/production-pathways.mjs";
import { ingestWeatherTarget } from "./weather-ingestion.mjs";
import { buildDataAcquisitionPlan, getDataAcquisitionCatalog } from "./data-acquisition.mjs";
import { fetchSensorThingsObservations, searchCopernicusStac } from "./data-acquisition-integrations.mjs";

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

/** Authenticated templates only; discovered systems are not treated as connected and create no grants. */
api.get("/production-pathways", context => withScope(
  context,
  "operating_system.baseline.read",
  async (client, authorization) => context.json({
    ok: true,
    schemaVersion: 1,
    tenantId: authorization.tenantId,
    locationId: authorization.locationId,
    templates: getProductionPathwayBlueprints(),
    methodReferences: getProductionMethodReferences(),
    defaultGrantsCreated: false,
    systemsConnected: false,
    message: "Estas son plantillas de medición. La organización debe registrar sus sistemas, validar cada fuente y aprobar explícitamente el monitoreo antes de enviar observaciones."
  })
));

api.get("/data-acquisition/sources", context => withScope(
  context,
  "operating_system.baseline.read",
  async (client, authorization) => context.json({
    ok: true,
    tenantId: authorization.tenantId,
    locationId: authorization.locationId,
    ...getDataAcquisitionCatalog({ countryCode: "MX" }),
    executionPolicy: {
      connectionsCreated: false,
      credentialsRead: false,
      observationsWritten: false,
      agentGrantsCreated: false,
      crossTenantSharingEnabled: false
    }
  })
));

api.get("/baselines/:baselineId/acquisition-plan", context => withScope(
  context,
  "operating_system.baseline.read",
  async (client, authorization) => {
    const baselineId = routeId(context.req.param("baselineId"));
    const latest = await latestBaseline(client, authorization.tenantId, authorization.locationId, baselineId);
    if (!latest) fail("BASELINE_NOT_FOUND", "No existe ese baseline en esta organización y sucursal.", 404);
    const baseline = parseContract(() => validateOperatingSystemBaseline(latest.baselineJson));
    const plan = buildDataAcquisitionPlan(baseline);
    const cropReadiness = await client.query(
      "SELECT count(*)::integer AS total,max(agricultural_year)::integer AS latest_year,max(imported_at) AS latest_imported_at FROM public.nodaltra_agro_ref_crop_production"
    );
    const sniimReadiness = await client.query(
      "SELECT count(*)::integer AS total,max(observed_on)::text AS latest_observed_on,max(reviewed_at) AS latest_reviewed_at FROM public.nodaltra_agro_ref_market_quotes WHERE source_code=$1 AND review_status='human_reviewed'",
      ["SNIIM_REVIEWED_CAPTURE"]
    );
    const bieReadiness = await client.query(
      "SELECT count(*)::integer AS total,max(period_end)::text AS latest_period_end,max(imported_at) AS latest_imported_at FROM public.nodaltra_agro_ref_indicators WHERE source_code=$1",
      ["INEGI_BIE_API"]
    );
    const denueReadiness = await client.query(
      "SELECT count(*)::integer AS total,max(retrieved_at) AS latest_retrieved_at,count(DISTINCT activity_code)::integer AS activity_classes FROM public.nodaltra_agro_ref_establishments WHERE source_code=$1",
      ["INEGI_DENUE_API"]
    );
    const cropSource = plan.recommendations.find(item => item.sourceId === "siap_agricultural_municipal");
    if (cropSource && Number(cropReadiness.rows[0]?.total || 0) > 0) {
      cropSource.status = "platform_reference_available";
      cropSource.authorized = true;
      cropSource.blockers = [];
      cropSource.gates.ingestionVerified = true;
      cropSource.recordsAvailable = Number(cropReadiness.rows[0].total);
      cropSource.latestYear = cropReadiness.rows[0].latest_year;
      cropSource.latestImportedAt = cropReadiness.rows[0].latest_imported_at;
      cropSource.nextAction = "La referencia oficial está cargada y disponible para análisis regional. No sustituye mediciones ni inventario de una unidad productiva.";
    }
    const sniimSource = plan.recommendations.find(item => item.sourceId === "sniim_market_prices");
    if (sniimSource && Number(sniimReadiness.rows[0]?.total || 0) > 0) {
      sniimSource.status = "platform_reference_available";
      sniimSource.authorized = true;
      sniimSource.blockers = [];
      sniimSource.gates.ingestionVerified = true;
      sniimSource.recordsAvailable = Number(sniimReadiness.rows[0].total);
      sniimSource.latestObservedOn = sniimReadiness.rows[0].latest_observed_on;
      sniimSource.latestReviewedAt = sniimReadiness.rows[0].latest_reviewed_at;
      sniimSource.nextAction = "Las cotizaciones revisadas están disponibles como referencia de mercado. No son precio pagado al productor ni una oferta vinculante.";
    }
    const bieSource = plan.recommendations.find(item => item.sourceId === "inegi_bie_api");
    if (bieSource && Number(bieReadiness.rows[0]?.total || 0) > 0) {
      bieSource.status = "platform_reference_available";
      bieSource.authorized = true;
      bieSource.blockers = [];
      bieSource.gates.ingestionVerified = true;
      bieSource.recordsAvailable = Number(bieReadiness.rows[0].total);
      bieSource.latestPeriodEnd = bieReadiness.rows[0].latest_period_end;
      bieSource.latestImportedAt = bieReadiness.rows[0].latest_imported_at;
      bieSource.nextAction = "Las series INEGI BIE configuradas están disponibles en el ledger público para contexto económico. No equivalen a precio de compra ni a inventario de una empresa.";
    }
    const denueSource = plan.recommendations.find(item => item.sourceId === "inegi_denue_api");
    if (denueSource && Number(denueReadiness.rows[0]?.total || 0) > 0) {
      denueSource.status = "platform_reference_available";
      denueSource.authorized = true;
      denueSource.blockers = [];
      denueSource.gates.ingestionVerified = true;
      denueSource.recordsAvailable = Number(denueReadiness.rows[0].total);
      denueSource.activityClassesAvailable = Number(denueReadiness.rows[0].activity_classes);
      denueSource.latestRetrievedAt = denueReadiness.rows[0].latest_retrieved_at;
      denueSource.nextAction = "El directorio DENUE está disponible como referencia de establecimientos por actividad y municipio. No representa compradores verificados, demanda, inventario ni consentimiento de contacto.";
    }
    plan.statusCounts = plan.recommendations.reduce((counts,item) => {
      counts[item.status] = (counts[item.status] || 0) + 1;
      return counts;
    }, {});
    return context.json({
      ok: true,
      tenantId: authorization.tenantId,
      locationId: authorization.locationId,
      plan
    });
  }
));

api.get("/baselines/:baselineId/systems/:systemId/sensor-observations", context => withScope(
  context,
  "operating_system.baseline.read",
  async (client, authorization) => {
    const baselineId = routeId(context.req.param("baselineId"));
    const systemId = routeId(context.req.param("systemId"));
    const latest = await latestBaseline(client, authorization.tenantId, authorization.locationId, baselineId);
    if (!latest) fail("BASELINE_NOT_FOUND", "No existe ese baseline en esta organización y sucursal.", 404);
    const baseline = parseContract(() => validateOperatingSystemBaseline(latest.baselineJson));
    if (baseline.monitoringConsent?.status !== "granted" || !["approved","monitoring"].includes(baseline.status)) {
      fail("OWNER_CONSENT_REQUIRED", "El propietario no ha autorizado el monitoreo para este baseline.", 403);
    }
    const system = (baseline.systems || []).find(item => item.systemId === systemId);
    if (!system || !(system.sourceRefs || []).includes("ogc_sensorthings")) {
      fail("SENSORTHINGS_SYSTEM_NOT_REGISTERED", "El sistema no declara la fuente OGC SensorThings.", 404);
    }
    if (system.accessMode !== "read_only" || !["connected","owner_confirmed"].includes(system.connectionStatus) || !(system.dataClasses || []).includes("operational_metric")) {
      fail("SENSORTHINGS_SYSTEM_NOT_APPROVED", "El sistema debe estar confirmado, ser de solo lectura y tener la clase de datos autorizada.", 403);
    }
    const registryRaw = context.env?.SENSORTHINGS_CONNECTIONS_JSON;
    if (typeof registryRaw !== "string" || !registryRaw.trim()) {
      fail("SENSORTHINGS_SECRET_REGISTRY_NOT_CONFIGURED", "Falta el registro secreto de conexiones SensorThings.", 503);
    }
    let registry;
    try { registry = JSON.parse(registryRaw); }
    catch { fail("SENSORTHINGS_SECRET_REGISTRY_INVALID", "El registro secreto SensorThings no contiene JSON válido.", 503); }
    const connectionKey = authorization.tenantId + ":" + authorization.locationId + ":" + systemId;
    const connection = registry?.[connectionKey];
    if (!connection || typeof connection !== "object") {
      fail("SENSORTHINGS_CONNECTION_NOT_CONFIGURED", "No existe una conexión SensorThings para este tenant, sucursal y sistema.", 503);
    }
    try {
      const result = await fetchSensorThingsObservations({
        baseUrl:connection.baseUrl, approvedOrigin:connection.approvedOrigin, accessToken:connection.accessToken,
        startDateTime:context.req.query("start"), endDateTime:context.req.query("end"),
        limit:context.req.query("limit") == null ? 100 : Number(context.req.query("limit"))
      });
      return context.json({
        ok:true, tenantId:authorization.tenantId, locationId:authorization.locationId,
        baselineId, baselineVersion:baseline.version, systemId, ...result
      });
    } catch (error) {
      return context.json({ ok:false, error:error.code || "SENSORTHINGS_FAILED", message:error.message || "No fue posible leer SensorThings." }, error.status || 502);
    }
  }
));
api.get("/baselines/:baselineId/geospatial-sites/:siteId/stac-search", context => withScope(
  context,
  "operating_system.baseline.read",
  async (client, authorization) => {
    const baselineId = routeId(context.req.param("baselineId"));
    const siteId = routeId(context.req.param("siteId"));
    const latest = await latestBaseline(client, authorization.tenantId, authorization.locationId, baselineId);
    if (!latest) fail("BASELINE_NOT_FOUND", "No existe ese baseline en esta organización y sucursal.", 404);
    const baseline = parseContract(() => validateOperatingSystemBaseline(latest.baselineJson));
    if (baseline.status !== "approved" && baseline.status !== "monitoring") {
      fail("BASELINE_NOT_APPROVED", "El baseline debe estar aprobado para consultar metadatos geoespaciales.", 403);
    }
    if (baseline.monitoringConsent?.status !== "granted" || !(baseline.monitoringConsent.purposeCodes || []).includes("geospatial_catalog_search")) {
      fail("GEOSPATIAL_DISCLOSURE_CONSENT_REQUIRED", "El propietario no ha autorizado la finalidad geospatial_catalog_search.", 403);
    }
    const site = (baseline.geospatialSites || []).find(item => item.siteId === siteId);
    if (!site || site.externalDisclosureAcknowledged !== true || !(site.providerIds || []).includes("copernicus_stac")) {
      fail("COPERNICUS_SITE_NOT_APPROVED", "El sitio no tiene una autorización explícita de divulgación a Copernicus.", 403);
    }
    const system = (baseline.systems || []).find(item =>
      item.integrationMode === "public_api_read" && item.accessMode === "read_only" &&
      ["owner_confirmed","connected"].includes(item.connectionStatus) &&
      (item.sourceRefs || []).includes("copernicus_stac") && (item.dataClasses || []).includes("geospatial_location")
    );
    if (!system) fail("COPERNICUS_PUBLIC_SYSTEM_NOT_APPROVED", "No existe un sistema Copernicus público de solo lectura confirmado.", 403);
    try {
      const result = await searchCopernicusStac({
        bbox:site.bbox, startDate:context.req.query("start"), endDate:context.req.query("end"),
        collection:String(context.req.query("collection") || "sentinel-2-l2a"),
        limit:context.req.query("limit") == null ? 20 : Number(context.req.query("limit"))
      });
      return context.json({
        ok:true, tenantId:authorization.tenantId, locationId:authorization.locationId,
        baselineId, baselineVersion:baseline.version, siteId, collection:result.collection,
        totalReturned:result.totalReturned, items:result.items, sourceCode:result.sourceCode,
        imageryDownloaded:false, sourceUrl:result.sourceUrl
      });
    } catch (error) {
      return context.json({ ok:false, error:error.code || "COPERNICUS_STAC_FAILED", message:error.message || "No fue posible consultar el catálogo Copernicus." }, error.status || 502);
    }
  }
));
api.get("/baselines", context => withScope(context, "operating_system.baseline.read", async (client, authorization) => {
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
  const readiness = parseContract(() => evaluateOperatingTrustReadiness({
    baseline, observations,
    outcomeEvidence: evidence?.outcomeEvidence || [],
    ownerOutcomeReview: evidence?.ownerReview || null,
    now: nowIso()
  }));
  const {
    outcomeEvidence: _privateOutcomeEvidence,
    ownerOutcomeReview: _privateOwnerReview,
    ...publicReadiness
  } = readiness;
  return context.json({ ok: true, readiness: publicReadiness });
}));

/** Owner-only on-demand sync; the SQL capability rechecks the latest consent before every append. */
api.post("/baselines/:baselineId/weather-ingestion", async context => {
  const env = context.env || {};
  requireOrigin(context, env);
  const baselineId = routeId(context.req.param("baselineId"));
  const targets = await withScope(
    context,
    "operating_system.monitoring.write",
    async (client, authorization, user) => {
      const latest = await latestBaseline(
        client, authorization.tenantId, authorization.locationId, baselineId
      );
      if (!latest) fail("BASELINE_NOT_FOUND", "No existe ese baseline en esta organización y sucursal.", 404);
      const baseline = parseContract(() => validateOperatingSystemBaseline(latest.baselineJson));
      if (baseline.ownerActorId !== user.userId) {
        throw new AuthorizationError("WEATHER_OWNER_ONLY", "Solo el propietario registrado puede solicitar la sincronización meteorológica.", 403);
      }
      if (!["approved", "monitoring"].includes(baseline.status)
        || baseline.monitoringConsent.status !== "granted") {
        fail("MONITORING_NOT_AUTHORIZED", "La sincronización requiere baseline aprobado y consentimiento vigente.", 403);
      }
      if (!Array.isArray(baseline.weatherSites) || baseline.weatherSites.length === 0) {
        fail("WEATHER_SITE_NOT_CONFIGURED", "Registra y confirma primero un sitio meteorológico y la divulgación de coordenadas.", 409);
      }
      return baseline.weatherSites.map(weatherSite => ({
        tenantId: authorization.tenantId,
        locationId: authorization.locationId,
        baselineId,
        baselineVersion: Number(latest.version),
        ownerActorId: user.userId,
        weatherSite,
        validationBaseline: baseline
      }));
    }
  );

  const pool = createPgPool(env);
  const results = [];
  for (const target of targets) {
    results.push(await ingestWeatherTarget(target, {
      pool,
      userAgent: env.MET_NORWAY_USER_AGENT
    }));
  }
  return context.json({
    ok: true,
    baselineId,
    targetCount: targets.length,
    insertedCount: results.reduce((sum, item) => sum + item.inserted, 0),
    duplicateCount: results.reduce((sum, item) => sum + item.duplicates, 0),
    results,
    execution: "owner_requested_read_only_weather_ingestion",
    predictionsEnabled: false,
    executableActions: []
  });
});

/** Deterministic read-only analysis over already persisted, owner-authorized observations. */
api.get("/baselines/:baselineId/production-analysis", context => withScope(
  context,
  "operating_system.monitoring.read",
  async (client, authorization) => {
    const baselineId = routeId(context.req.param("baselineId"));
    const latest = await latestBaseline(
      client, authorization.tenantId, authorization.locationId, baselineId
    );
    if (!latest) fail("BASELINE_NOT_FOUND", "No existe ese baseline en esta organización y sucursal.", 404);
    const baseline = latest.baselineJson;
    if (![ "approved", "monitoring" ].includes(baseline.status)
      || baseline.monitoringConsent?.status !== "granted") {
      fail("MONITORING_NOT_AUTHORIZED", "El baseline no tiene autorización vigente para analizar observaciones.", 403);
    }
    const observations = await observationsFor(
      client, authorization.tenantId, authorization.locationId, baselineId, Number(latest.version)
    );
    const pathwayIds = new Set((baseline.pathways || []).map(pathway => pathway.pathwayId));
    const results = [];
    const requestedSpecialties = [];
    if ([ "crop_cycle_monitoring", "crop_water_demand", "maize_harvest_sampling" ]
      .some(pathwayId => pathwayIds.has(pathwayId))) {
      requestedSpecialties.push("crop_production");
      results.push(evaluateMaizeProductionPathway({ baseline, observations }));
    }
    if ([ "livestock_cycle_monitoring", "livestock_feed_efficiency" ]
      .some(pathwayId => pathwayIds.has(pathwayId))) {
      requestedSpecialties.push("livestock_operations");
      results.push(evaluateBovineProductionPathway({ baseline, observations }));
    }
    return context.json({
      ok: true,
      baselineId,
      baselineVersion: Number(latest.version),
      tenantId: authorization.tenantId,
      locationId: authorization.locationId,
      generatedAt: nowIso(),
      observationCount: observations.length,
      requestedSpecialties,
      results,
      execution: "read_only_analysis_of_persisted_observations",
      predictionEnabled: false,
      executableActions: [],
      defaultGrantsCreated: false
    });
  }
));

/** Owner-attested outcome review; no automated or agent-generated approval. */
api.post("/baselines/:baselineId/outcome-review", async context => {
  const env = context.env || {};
  requireOrigin(context, env);
  const body = ensureObject(await readJson(context, 16 * 1024), "owner outcome review");
  exactKeys(body, ["expectedBaselineVersion","outcomeEvidence","decision","evidenceRefs"], "owner outcome review");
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
    const readiness = parseContract(() => evaluateOperatingTrustReadiness({
      baseline, observations, outcomeEvidence, ownerOutcomeReview, now: assessedAt
    }));
    const assessmentId = randomUUID();
    await client.query(
      "INSERT INTO " + ASSESSMENT_TABLE +
      " (tenant_id,location_id,assessment_id,baseline_id,baseline_version,outcome_evidence,owner_review,readiness_snapshot,created_by)" +
      " VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8::jsonb,$9)",
      [authorization.tenantId,authorization.locationId,assessmentId,baselineId,Number(latest.version),
        JSON.stringify(outcomeEvidence),JSON.stringify(ownerOutcomeReview),JSON.stringify(readiness),user.userId]
    );
    return context.json({ ok: true, assessmentId, readiness }, 201);
  });
});

export default api;
