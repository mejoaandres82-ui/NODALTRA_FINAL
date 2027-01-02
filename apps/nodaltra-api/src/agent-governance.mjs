import { Hono } from "hono";
import { randomUUID } from "node:crypto";
import { createPgPool, withTransaction } from "./db.mjs";
import { requireOrigin, requireUser } from "./auth.mjs";
import { AuthorizationError, authorizeScope } from "./authorization.mjs";
import { HttpInputError, readJson, scopeHeaders } from "./http.mjs";
import {
  authorizeAgentOperation,
  validateAgentAuthorizationGrant
} from "../../../packages/nodaltra-intelligence-contracts/src/index.mjs";
import {
  validateSpecialistAgentBaselineBinding,
  validateSpecialistAgentRuntimeRequest
} from "../../../packages/nodaltra-intelligence-contracts/src/agent-specialist-registry.mjs";

const api = new Hono();
const GRANT_TABLE = "public.nodaltra_agent_authorization_grants";
const RESERVATION_TABLE = "public.nodaltra_agent_tool_call_reservations";
const BASELINE_TABLE = "public.nodaltra_operating_system_baselines";
const CODE = /^[a-z][a-z0-9_.-]{1,63}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export class AgentGrantRuntimeError extends Error {
  constructor(code, message, status = 403) {
    super(message);
    this.name = "AgentGrantRuntimeError";
    this.code = code;
    this.status = status;
  }
}

function fail(code, message, status = 400) {
  throw new HttpInputError(code, message, status);
}
function ensureObject(value, field) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    fail("INVALID_BODY", field + " debe ser un objeto JSON.");
  }
  return value;
}
function exactKeys(value, allowed, field) {
  const unknown = Object.keys(value).filter(key => !allowed.includes(key));
  if (unknown.length) fail("UNKNOWN_BODY_FIELD", field + " contiene campos no permitidos: " + unknown.join(", "));
}
function routeId(value) {
  if (typeof value !== "string" || !CODE.test(value)) {
    fail("INVALID_GRANT_ID", "El identificador del grant no es válido.");
  }
  return value;
}
function nowIso() {
  return new Date().toISOString();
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
async function acquireGrantLock(client, tenantId, locationId, grantId) {
  await client.query(
    "SELECT pg_advisory_xact_lock(hashtextextended($1,0))",
    [tenantId + ":" + locationId + ":agent-grant:" + grantId]
  );
}
async function latestGrant(client, tenantId, locationId, grantId, forUpdate = false) {
  const result = await client.query(
    "SELECT version,grant_json AS \"grant\",status FROM " + GRANT_TABLE +
    " WHERE tenant_id=$1 AND location_id=$2 AND grant_id=$3 ORDER BY version DESC LIMIT 1" +
    (forUpdate ? " FOR UPDATE" : ""),
    [tenantId, locationId, grantId]
  );
  return result.rows[0] || null;
}
async function latestBaseline(client, tenantId, locationId, baselineId) {
  const result = await client.query(
    "SELECT version,baseline_json AS baseline FROM " + BASELINE_TABLE +
    " WHERE tenant_id=$1 AND location_id=$2 AND baseline_id=$3 ORDER BY version DESC LIMIT 1",
    [tenantId, locationId, baselineId]
  );
  return result.rows[0] || null;
}

/**
 * A grant is valid only for the exact current approved baseline in this
 * authenticated tenant/location. It cannot outlive a baseline revision,
 * changed consent, removed system/pathway, or narrower data-purpose policy.
 */
export function validateGrantBaselineBinding(grant, baseline, request = null) {
  if (!baseline || baseline.tenantId !== grant.tenantId
    || baseline.baselineId !== grant.baselineId
    || Number(baseline.version) !== grant.baselineVersion
    || !["approved", "monitoring"].includes(baseline.status)
    || baseline.monitoringConsent?.status !== "granted") {
    throw new AgentGrantRuntimeError(
      "AGENT_BASELINE_NOT_CURRENT",
      "El grant ya no corresponde a la línea base aprobada más reciente con consentimiento vigente."
    );
  }

  const systems = new Map((baseline.systems || []).map(item => [item.systemId, item]));
  const pathways = new Map((baseline.pathways || []).map(item => [item.pathwayId, item]));
  const systemIds = new Set(grant.scope.systemIds);
  const permittedClasses = new Set(baseline.dataPolicy?.permittedDataClasses || []);
  const permittedPurposes = new Set(baseline.dataPolicy?.permittedPurposes || []);
  const consentPurposes = new Set(baseline.monitoringConsent?.purposeCodes || []);

  for (const systemId of grant.scope.systemIds) {
    const system = systems.get(systemId);
    if (!system || system.accessMode !== "read_only") {
      throw new AgentGrantRuntimeError("AGENT_SYSTEM_OUTSIDE_BASELINE", "El grant requiere un sistema registrado con acceso explícitamente read-only en la línea base aprobada.");
    }
  }
  for (const pathwayId of grant.scope.pathwayIds) {
    const pathway = pathways.get(pathwayId);
    if (!pathway || !(pathway.systemRefs || []).some(systemId => systemIds.has(systemId))) {
      throw new AgentGrantRuntimeError("AGENT_PATHWAY_OUTSIDE_BASELINE", "El grant incluye un pathway que no está vinculado a sus sistemas aprobados.");
    }
  }
  for (const dataClass of grant.scope.dataClasses) {
    if (!permittedClasses.has(dataClass)) {
      throw new AgentGrantRuntimeError("AGENT_DATA_CLASS_OUTSIDE_BASELINE", "El grant excede las clases de datos autorizadas por el propietario.");
    }
  }
  for (const purpose of grant.purposeCodes) {
    if (!permittedPurposes.has(purpose) || !consentPurposes.has(purpose)) {
      throw new AgentGrantRuntimeError("AGENT_PURPOSE_OUTSIDE_CONSENT", "La finalidad del grant no está cubierta por la política y consentimiento vigentes.");
    }
  }

  if (request) {
    try {
      validateSpecialistAgentRuntimeRequest({
        agentId: grant.agentId,
        serviceId: grant.serviceId,
        serviceVersion: grant.serviceVersion,
        request
      });
    } catch (error) {
      throw new AgentGrantRuntimeError(
        error?.code || "AGENT_RUNTIME_REQUEST_NOT_REGISTERED",
        error?.message || "La solicitud no coincide con el mapeo server-side del agente."
      );
    }
    const system = systems.get(request.systemId);
    const pathway = pathways.get(request.pathwayId);
    if (!system || !pathway
      || !(pathway.systemRefs || []).includes(request.systemId)
      || !(system.dataClasses || []).includes(request.dataClass)
      || !(pathway.dataClasses || []).includes(request.dataClass)) {
      throw new AgentGrantRuntimeError("AGENT_TOOL_BASELINE_MISMATCH", "La herramienta solicitada no coincide con el sistema, pathway y clase de datos aprobados.");
    }
  }

  try {
    validateSpecialistAgentBaselineBinding(grant, baseline);
  } catch (error) {
    throw new AgentGrantRuntimeError(
      error?.code || "AGENT_PROFILE_BASELINE_MISMATCH",
      error?.message || "El grant no coincide con el registro server-side de especialidades."
    );
  }
  return true;
}

async function insertGrant(client, authorization, user, grant, revokedByActorId = null) {
  const result = await client.query(
    "INSERT INTO " + GRANT_TABLE +
    " (tenant_id,location_id,grant_id,version,agent_id,service_id,service_version,baseline_id,baseline_version,status," +
    "issued_by_actor_id,approved_by_actor_id,revoked_by_actor_id,expires_at,grant_json,created_by)" +
    " VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::jsonb,$16)" +
    " RETURNING grant_json AS \"grant\"",
    [
      authorization.tenantId, authorization.locationId, grant.grantId, grant.version,
      grant.agentId, grant.serviceId, grant.serviceVersion, grant.baselineId, grant.baselineVersion,
      grant.status, grant.issuedByActorId, grant.approvedByActorId, revokedByActorId,
      grant.expiresAt, JSON.stringify(grant), user.userId
    ]
  );
  return result.rows[0].grant;
}

api.get("/grants", context => withScope(
  context,
  "agent.grant.read",
  async (client, authorization) => {
    const result = await client.query(
      "SELECT DISTINCT ON (grant_id) grant_json AS \"grant\" FROM " + GRANT_TABLE +
      " WHERE tenant_id=$1 AND location_id=$2 ORDER BY grant_id,version DESC",
      [authorization.tenantId, authorization.locationId]
    );
    return context.json({ grants: result.rows.map(row => row.grant) });
  }
));

api.get("/grants/:grantId/history", context => withScope(
  context,
  "agent.grant.read",
  async (client, authorization) => {
    const grantId = routeId(context.req.param("grantId"));
    const result = await client.query(
      "SELECT grant_json AS \"grant\" FROM " + GRANT_TABLE +
      " WHERE tenant_id=$1 AND location_id=$2 AND grant_id=$3 ORDER BY version ASC",
      [authorization.tenantId, authorization.locationId, grantId]
    );
    return context.json({ history: result.rows.map(row => row.grant) });
  }
));

/** Create a pending capability. The tenant, location, issuer and version are server-derived. */
api.post("/grants", async context => {
  const env = context.env || {};
  requireOrigin(context, env);
  const body = ensureObject(await readJson(context, 24 * 1024), "agent grant submission");
  exactKeys(body, ["expectedVersion", "grant"], "agent grant submission");
  if (body.expectedVersion !== 0) {
    fail("GRANT_VERSION_CONFLICT", "Un grant nuevo debe iniciar con expectedVersion=0.", 409);
  }
  const requested = ensureObject(body.grant, "grant");
  const grantId = routeId(requested.grantId);
  return withScope(context, "agent.grant.manage", async (client, authorization, user) => {
    await acquireGrantLock(client, authorization.tenantId, authorization.locationId, grantId);
    const previous = await latestGrant(client, authorization.tenantId, authorization.locationId, grantId, true);
    if (previous) fail("GRANT_ID_ALREADY_USED", "El grantId ya tiene historial. Usa un identificador nuevo.", 409);
    const candidate = {
      ...requested,
      schemaVersion: 1,
      grantId,
      version: 1,
      tenantId: authorization.tenantId,
      status: "pending",
      issuedByActorId: user.userId,
      approvedByActorId: null,
      approvedAt: null,
      revokedAt: null,
      revocationReason: null
    };
    const grant = validateAgentAuthorizationGrant(candidate);
    const baseline = await latestBaseline(client, authorization.tenantId, authorization.locationId, grant.baselineId);
    validateGrantBaselineBinding(grant, baseline?.baseline);
    const saved = await insertGrant(client, authorization, user, grant);
    return context.json({ ok: true, grant: saved, approvalRequired: true }, 201);
  });
});

/** Maker-checker approval: the approver must differ from the actor who issued the pending grant. */
api.post("/grants/:grantId/approve", async context => {
  const env = context.env || {};
  requireOrigin(context, env);
  const body = ensureObject(await readJson(context, 2 * 1024), "agent grant approval");
  exactKeys(body, ["expectedVersion"], "agent grant approval");
  if (!Number.isSafeInteger(body.expectedVersion) || body.expectedVersion < 1) {
    fail("GRANT_VERSION_REQUIRED", "Indica la versión exacta del grant pendiente.");
  }
  const grantId = routeId(context.req.param("grantId"));
  return withScope(context, "agent.grant.approve", async (client, authorization, user) => {
    await acquireGrantLock(client, authorization.tenantId, authorization.locationId, grantId);
    const previous = await latestGrant(client, authorization.tenantId, authorization.locationId, grantId, true);
    if (!previous || Number(previous.version) !== body.expectedVersion) {
      fail("GRANT_VERSION_CONFLICT", "El grant cambió o ya no existe.", 409);
    }
    const prior = previous.grant;
    if (previous.status !== "pending" || prior.issuedByActorId === user.userId) {
      throw new AuthorizationError("GRANT_MAKER_CHECKER_REQUIRED", "La aprobación debe realizarla otra persona distinta a quien emitió el grant.", 403);
    }
    const baseline = await latestBaseline(client, authorization.tenantId, authorization.locationId, prior.baselineId);
    const approved = validateAgentAuthorizationGrant({
      ...prior,
      version: Number(previous.version) + 1,
      status: "active",
      approvedByActorId: user.userId,
      approvedAt: nowIso(),
      revokedAt: null,
      revocationReason: null
    });
    validateGrantBaselineBinding(approved, baseline?.baseline);
    const saved = await insertGrant(client, authorization, user, approved);
    return context.json({ ok: true, grant: saved, runtimeEnforcement: "per-tool-call" }, 201);
  });
});

/** Revocation is a new immutable version; the next tool call reads this latest state. */
api.post("/grants/:grantId/revoke", async context => {
  const env = context.env || {};
  requireOrigin(context, env);
  const body = ensureObject(await readJson(context, 4 * 1024), "agent grant revocation");
  exactKeys(body, ["expectedVersion", "reason"], "agent grant revocation");
  if (!Number.isSafeInteger(body.expectedVersion) || body.expectedVersion < 1) {
    fail("GRANT_VERSION_REQUIRED", "Indica la versión exacta del grant que vas a revocar.");
  }
  if (typeof body.reason !== "string" || !body.reason.trim() || body.reason.trim().length > 500) {
    fail("GRANT_REVOCATION_REASON_REQUIRED", "La revocación requiere un motivo (máximo 500 caracteres).");
  }
  const grantId = routeId(context.req.param("grantId"));
  return withScope(context, "agent.grant.revoke", async (client, authorization, user) => {
    await acquireGrantLock(client, authorization.tenantId, authorization.locationId, grantId);
    const previous = await latestGrant(client, authorization.tenantId, authorization.locationId, grantId, true);
    if (!previous || Number(previous.version) !== body.expectedVersion) {
      fail("GRANT_VERSION_CONFLICT", "El grant cambió o ya no existe.", 409);
    }
    if (previous.status !== "active") {
      fail("GRANT_NOT_ACTIVE", "Solo puede revocarse un grant activo.", 409);
    }
    const prior = previous.grant;
    const revoked = validateAgentAuthorizationGrant({
      ...prior,
      version: Number(previous.version) + 1,
      status: "revoked",
      revokedAt: nowIso(),
      revocationReason: body.reason.trim()
    });
    const saved = await insertGrant(client, authorization, user, revoked, user.userId);
    return context.json({ ok: true, grant: saved, revoked: true }, 201);
  });
});

/**
 * Executes one read-only agent tool inside the caller's existing authorized
 * transaction. Grant state, baseline consent and quotas are rechecked for every
 * invocation. The callback must use this same client and have no side effects.
 */
export async function executeAuthorizedAgentTool(client, {
  authorization,
  actorId,
  runId,
  agentId,
  serviceId,
  serviceVersion,
  request,
  handler,
  now = nowIso()
} = {}) {
  if (!client || typeof client.query !== "function" || typeof handler !== "function") {
    throw new TypeError("Agent tool execution requires a transaction client and handler.");
  }
  if (!authorization?.tenantId || !authorization?.locationId
    || !authorization.permissions?.includes("agent.grant.execute")
    || !UUID.test(actorId || "") || !UUID.test(runId || "")) {
    throw new AgentGrantRuntimeError("AGENT_EXECUTION_SCOPE_REQUIRED", "La sesión o el permiso de ejecución del agente no está disponible.");
  }
  if (!request || typeof request !== "object" || Array.isArray(request)) {
    throw new TypeError("Agent tool request policy is required.");
  }
  if (request.actionLevel !== "L1") {
    throw new AgentGrantRuntimeError(
      "AGENT_ACTION_LEVEL_NOT_EXECUTABLE",
      "Este runtime ejecuta únicamente lecturas L1. L0/L2/L3 requieren rutas separadas de metadatos, borradores o revisión humana."
    );
  }

  const candidates = await client.query(
    "SELECT DISTINCT ON (grant_id) grant_id,version,grant_json AS \"grant\" FROM " + GRANT_TABLE +
    " WHERE tenant_id=$1 AND location_id=$2 AND agent_id=$3 AND service_id=$4" +
    " ORDER BY grant_id,version DESC",
    [authorization.tenantId, authorization.locationId, agentId, serviceId]
  );

  let selected = null;
  let lastReason = "AGENT_GRANT_REQUIRED";
  for (const row of candidates.rows) {
    let grant;
    try {
      grant = validateAgentAuthorizationGrant(row.grant);
      if (grant.status !== "active" || grant.version !== Number(row.version)) continue;
      const baselineRow = await latestBaseline(client, authorization.tenantId, authorization.locationId, grant.baselineId);
      validateGrantBaselineBinding(grant, baselineRow?.baseline, request);
      const decision = authorizeAgentOperation({
        grant,
        authenticatedTenantId: authorization.tenantId,
        agentId,
        serviceId,
        serviceVersion,
        ...request,
        now
      });
      if (decision.decision === "allow" && decision.toolCallPermitted && decision.canExecute === false
        && decision.businessSideEffectPermitted === false) {
        selected = { grant, baseline: baselineRow.baseline, decision };
        break;
      }
      lastReason = decision.reasonCode || "REQUEST_OUTSIDE_GRANT_SCOPE";
    } catch (error) {
      lastReason = error?.code || "AGENT_GRANT_INVALID";
    }
  }
  if (!selected) {
    throw new AgentGrantRuntimeError(
      lastReason === "AGENT_GRANT_REQUIRED" ? "AGENT_GRANT_REQUIRED" : lastReason,
      "El agente no tiene un grant vigente que autorice exactamente este sistema, pathway, finalidad, herramienta y acción."
    );
  }

  const grant = selected.grant;
  await client.query(
    "SELECT pg_advisory_xact_lock(hashtextextended($1,0))",
    [authorization.tenantId + ":" + authorization.locationId + ":agent-grant:" + grant.grantId]
  );
  const current = await latestGrant(client, authorization.tenantId, authorization.locationId, grant.grantId);
  if (!current || Number(current.version) !== grant.version || current.status !== "active") {
    throw new AgentGrantRuntimeError("AGENT_GRANT_REVOKED", "El grant cambió o fue revocado antes de ejecutar la herramienta.");
  }
  const currentGrant = validateAgentAuthorizationGrant(current.grant);
  const currentBaseline = await latestBaseline(client, authorization.tenantId, authorization.locationId, currentGrant.baselineId);
  validateGrantBaselineBinding(currentGrant, currentBaseline?.baseline, request);
  const currentDecision = authorizeAgentOperation({
    grant: currentGrant,
    authenticatedTenantId: authorization.tenantId,
    agentId,
    serviceId,
    serviceVersion,
    ...request,
    now
  });
  if (currentDecision.decision !== "allow" || !currentDecision.toolCallPermitted || currentDecision.canExecute !== false) {
    throw new AgentGrantRuntimeError(currentDecision.reasonCode || "AGENT_TOOL_DENIED", "La autorización del agente ya no permite esta herramienta.");
  }

  const usage = await client.query(
    "SELECT COUNT(*) FILTER (WHERE run_id=$5) AS run_calls," +
    "COUNT(*) FILTER (WHERE created_at>=now()-interval '1 hour') AS hour_calls " +
    "FROM " + RESERVATION_TABLE +
    " WHERE tenant_id=$1 AND location_id=$2 AND grant_id=$3 AND grant_version=$4",
    [authorization.tenantId, authorization.locationId, grant.grantId, grant.version, runId]
  );
  const runCalls = Number(usage.rows[0]?.run_calls || 0);
  const hourCalls = Number(usage.rows[0]?.hour_calls || 0);
  if (runCalls >= grant.limits.maxToolCallsPerRun) {
    throw new AgentGrantRuntimeError("AGENT_RUN_QUOTA_EXCEEDED", "El agente alcanzó el máximo de llamadas permitido para esta ejecución.", 429);
  }
  if (hourCalls >= grant.limits.maxCallsPerHour) {
    throw new AgentGrantRuntimeError("AGENT_HOURLY_QUOTA_EXCEEDED", "El agente alcanzó el máximo de llamadas permitido por hora.", 429);
  }

  const execution = await handler(client, authorization, grant);
  if (!execution || typeof execution !== "object" || !Object.prototype.hasOwnProperty.call(execution, "result")) {
    throw new TypeError("Agent tool handler must return { result, recordCount }.");
  }
  const requestedRecordCount = Number(execution.recordCount ?? 0);
  const validRecordCount = Number.isSafeInteger(requestedRecordCount) && requestedRecordCount >= 0;
  const recordCount = validRecordCount
    ? Math.min(requestedRecordCount, grant.limits.maxRecordsPerRead + 1)
    : grant.limits.maxRecordsPerRead + 1;
  const serialized = JSON.stringify(execution.result ?? null);
  const requestedResultBytes = new TextEncoder().encode(serialized).byteLength;
  const resultBytes = Math.min(requestedResultBytes, grant.limits.maxResultBytes + 1);

  // Persist the completed read attempt before rejecting an oversized result.
  // The caller converts AgentGrantRuntimeError into a safe response inside the
  // same transaction, so the attempted call still consumes its run/hour quota.
  await client.query(
    "INSERT INTO " + RESERVATION_TABLE +
    " (tenant_id,location_id,reservation_id,grant_id,grant_version,run_id,agent_id,service_id,service_version," +
    "system_id,pathway_id,resource_type,data_class,purpose_code,tool_code,action_code,action_level,record_count,result_bytes,created_by)" +
    " VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)",
    [
      authorization.tenantId, authorization.locationId, randomUUID(), grant.grantId, grant.version,
      runId, agentId, serviceId, serviceVersion, request.systemId, request.pathwayId,
      request.resourceType, request.dataClass, request.purposeCode, request.toolCode,
      request.actionCode, request.actionLevel, recordCount, resultBytes, actorId
    ]
  );
  if (!validRecordCount || requestedRecordCount > grant.limits.maxRecordsPerRead) {
    throw new AgentGrantRuntimeError("AGENT_RECORD_QUOTA_EXCEEDED", "La consulta excede el número de registros permitido por el grant.", 413);
  }
  if (requestedResultBytes > grant.limits.maxResultBytes) {
    throw new AgentGrantRuntimeError("AGENT_RESULT_QUOTA_EXCEEDED", "El resultado excede el tamaño permitido por el grant.", 413);
  }
  return execution.result;
}

export default api;
