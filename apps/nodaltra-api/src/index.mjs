import { Hono } from "hono";
import { randomUUID } from "node:crypto";
import { createPgPool, withTransaction, checkDatabase } from "./db.mjs";
import { AuthError, assertHighRiskAal2, completePasswordRecovery, login, logout, readAccessToken, readRefreshToken, refresh, requestPasswordRecovery, requireOrigin, requireUser, requireVerifiedEmail, signUpWithEmail, verifyAccessToken, clearAuthCookies } from "./auth.mjs";
import { AuthorizationError, authorizeScope, getUserScopes } from "./authorization.mjs";
import { HttpInputError, errorResponse, readBodyText, readJson, scopeHeaders } from "./http.mjs";
import economicNetworkApi from "./economic-network.mjs";
import agroNetworkApi from "./agro-network.mjs";
import problemResolutionApi from "./problem-resolution.mjs";
import { normalizeFieldIntake, storeFieldIntake } from "./field-assistance.mjs";
import { normalizeFieldEvent, appendFieldIntakeEvent } from "./field-events.mjs";
import { normalizeAgentMessages, runFieldAgent } from "./field-agent.mjs";
import intelligenceApi, { resolveAgroLotDecisionContext } from "./intelligence.mjs";
import operatingSystemGovernanceApi from "./operating-system-governance.mjs";
import agentGovernanceApi, { executeAuthorizedAgentTool, AgentGrantRuntimeError } from "./agent-governance.mjs";
import agentCatalogApi from "./agent-catalog.mjs";
import { hasValidProducerInvitation } from "./producer-invitations.mjs";
import { runScheduledWeatherIngestion } from "./weather-ingestion.mjs";
import { normalizeProducerSignalRequest, storeProducerSignal, normalizeProducerSignalEvent, appendProducerSignalEvent } from "./producer-signals.mjs";
import { readAgroEconomicIntelligence } from "./agro-economic-intelligence.mjs";
import { readAgroLivestockIntelligence } from "./agro-livestock-intelligence.mjs";
import { readDenueEstablishmentReference, validateDenueReferenceQuery } from "./agro-denue-reference.mjs";
import { fetchInegiBieIndicator, fetchInegiDenueByActivity } from "./data-acquisition-integrations.mjs";
import { normalizeFlowEventRow, normalizeFlowEvent } from "./flow-observability.mjs";
import { DeviceRegistryError } from "../../../packages/nodaltra-postgres-command-ledger/src/device-registry.mjs";
import { applyCatalogSnapshot, CatalogSyncError } from "../../../packages/nodaltra-postgres-command-ledger/src/catalog-sync.mjs";
import { createInvitation, listInvitations, revokeInvitation, acceptInvitation } from "../../../packages/nodaltra-postgres-command-ledger/src/invitations.mjs";
import { readManagedCatalog, setCatalogSourceMode, createCatalogItem, updateCatalogItem } from "../../../packages/nodaltra-postgres-command-ledger/src/catalog-management.mjs";
import { assertBusinessModelModule, listBusinessModels, resolveBusinessModel } from "../../../packages/nodaltra-business-models/src/index.mjs";
import { DEFAULT_ROLE_TEMPLATES, ROLE_TEMPLATE_VERSION } from "./role-templates.mjs";
import securityApi from "./resource-assignments.mjs";
import mfaApi from "./mfa.mjs";
import { appendSecurityAudit } from "./security-audit.mjs";

const SECURITY_HEADERS = {
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "referrer-policy": "strict-origin-when-cross-origin",
  "permissions-policy": "camera=(), microphone=(), geolocation=()",
  "strict-transport-security": "max-age=31536000",
  "cross-origin-opener-policy": "same-origin",
  "cross-origin-resource-policy": "same-origin"
};

function rateLimitResponse(context, status, code, message, retryAfter) {
  return context.json({ error: code, message, requestId: context.get("requestId") || null }, status, {
    ...SECURITY_HEADERS,
    "x-request-id": context.get("requestId") || "unavailable",
    ...(retryAfter ? { "retry-after": String(retryAfter) } : {})
  });
}

async function enforceEdgeRateLimit(context, bindingName, keyPrefix) {
  const limiter = context.env?.[bindingName];
  if (!limiter || typeof limiter.limit !== "function") {
    return rateLimitResponse(context, 503, "RATE_LIMIT_UNAVAILABLE",
      "La protección temporal no está configurada. Intenta más tarde.", 30);
  }

  // cf-connecting-ip is supplied by Cloudflare at the edge. Never trust a
  // client-controlled X-Forwarded-For value for rate-limit identity.
  const clientIp = context.req.header("cf-connecting-ip") || "unknown-client";
  try {
    const decision = await limiter.limit({ key: keyPrefix + ":" + clientIp });
    if (decision?.success) return null;
    return rateLimitResponse(
      context, 429, "RATE_LIMITED",
      "Demasiados intentos. Espera antes de volver a intentarlo.", 60
    );
  } catch {
    // Fail closed for protected write/auth paths. Tests provide explicit fixture limiters.
    return rateLimitResponse(
      context, 503, "RATE_LIMIT_UNAVAILABLE",
      "La protección temporal no está disponible. Intenta más tarde.", 30
    );
  }
}

export const app = new Hono();

app.use("*", async (context, next) => {
  const requestId = randomUUID();
  const startedAt = Date.now();
  const method = context.req.method.toUpperCase();
  const path = context.req.path;
  let status = null;
  let errorCode = null;
  context.set("requestId", requestId);

  const safePath = path
    .replace(/^\/api\/devices\/[^/]+\/revoke$/, "/api/devices/:deviceId/revoke")
    .replace(/^\/api\/members\/[^/]+\/suspend$/, "/api/members/:membershipId/suspend")
    .replace(/^\/api\/members\/invitations\/[^/]+\/revoke$/, "/api/members/invitations/:invitationId/revoke")
    .replace(/^\/api\/catalog\/items\/[^/]+$/, "/api/catalog/items/:itemId")
    .replace(/^\/api\/economic\/(suppliers|purchase-orders|routes|shipments|payments|marketplace\/orders)\/[^/]+(?:\/[^/]+)?$/, "/api/economic/:resource/:id")
    .replace(/^\/api\/agro\/network\/(production-units|cycles|lots|offers|demand|herds|fulfillments)\/[^/]+(?:\/[^/]+)?$/, "/api/agro/network/:resource/:id")
    .replace(/^\/api\/problems\/(cases|interventions|tasks)\/[^/]+(?:\/[^/]+)?$/, "/api/problems/:resource/:id");

  try {
    // Apply abuse controls independently of Origin and to every state-changing method.
    if (["POST", "PUT", "PATCH", "DELETE"].includes(method)) {
      let bindingName = null;
      let keyPrefix = null;
      if (path === "/api/auth/signup") {
        bindingName = "AUTH_SIGNUP_LIMITER";
        keyPrefix = "auth-signup";
      } else if (path === "/api/agents/assist") {
        bindingName = "AI_AGENT_LIMITER";
        keyPrefix = "ai-agent";
      } else if (path === "/api/auth/login" || path.startsWith("/api/auth/password-recovery/")) {
        bindingName = "AUTH_LOGIN_LIMITER";
        keyPrefix = "auth-login";
      } else if (path === "/api/auth/refresh" || path === "/api/auth/logout") {
        bindingName = "AUTH_SESSION_LIMITER";
        keyPrefix = "auth-session";
      } else if (
        path === "/api/commands" ||
        path === "/api/platform/bootstrap" ||
        path === "/api/platform/business-model-profile" ||
        path === "/api/devices/register" ||
        path.startsWith("/api/inventory/") ||
        path.startsWith("/api/catalog/") ||
        path.startsWith("/api/economic/") ||
        path.startsWith("/api/agro/network/") ||
        path.startsWith("/api/problems/") ||
        path.startsWith("/api/field/") ||
        path.startsWith("/api/agents/") ||
        path.startsWith("/api/intelligence/operating-system/") ||
        path.startsWith("/api/members/") ||
        path.startsWith("/api/security/assignments") ||
        /^\/api\/devices\/[^/]+\/revoke$/.test(path)
      ) {
        bindingName = "MUTATION_LIMITER";
        keyPrefix = "mutations";
      }
      if (bindingName) {
        const limited = await enforceEdgeRateLimit(context, bindingName, keyPrefix);
        if (limited) {
          status = limited.status;
          return limited;
        }
      }
    }

    await next();
    status = context.res.status;
  } catch (error) {
    errorCode = typeof error?.code === "string" ? error.code : "INTERNAL_ERROR";
    status = Number.isInteger(error?.status) ? error.status : 500;
    throw error;
  } finally {
    console.log(JSON.stringify({
      event: "http_request",
      requestId,
      method,
      path: safePath,
      status: status ?? context.res.status,
      durationMs: Date.now() - startedAt,
      ...(errorCode ? { errorCode } : {})
    }));
  }

  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    if (name === "cache-control" && !context.req.path.startsWith("/api/")) continue;
    context.header(name, value);
  }
  context.header("x-request-id", requestId);
});

app.onError((error, context) => errorResponse(context, error));

// Restaurant / KDS / public QR ordering is intentionally outside the active
// NODALTRA product scope. Deny these paths before authentication or DB access.
function disabledRestaurantVertical(context) {
  return context.json({
    error: "VERTICAL_DISABLED",
    message: "El vertical de restaurantes, cocina, pedidos de mostrador y menú QR está fuera del alcance activo de NODALTRA."
  }, 404);
}
for (const path of [
  "/api/commands", "/api/commands/*",
  "/api/orders/*",
  "/api/kitchen/*",
  "/api/inventory/*",
  "/api/public/menus", "/api/public/menus/*",
  "/api/catalog/public-access", "/api/catalog/public-access/*",
  "/api/catalog/import-menu"
]) app.use(path, disabledRestaurantVertical);

app.route("/api/economic", economicNetworkApi);
app.route("/api/agro/network", agroNetworkApi);
app.route("/api/problems", problemResolutionApi);

app.use("/api/auth/mfa/*", async (context, next) => {
  const method = context.req.method.toUpperCase();
  const path = context.req.path;
  const action = method === "GET" ? "mfa.status.read" :
    path.endsWith("/enroll") ? "mfa.factor.enrollment_started" :
    path.endsWith("/challenge") ? "mfa.factor.challenge_started" :
    path.endsWith("/verify") ? "mfa.factor.verified" :
    method === "DELETE" ? "mfa.factor.removed" : "mfa.factor.requested";
  const user = await requireUser(context, context.env || {});
  const scope = scopeHeaders(context);
  if (!scope.tenantId || !scope.locationId) {
    throw new AuthError("SCOPE_REQUIRED", "Selecciona una organización y sucursal para registrar la acción de seguridad.", 400);
  }
  await withAuthorizedScope(context.env || {}, user, scope, null, async (client, authorization) => {
    await appendSecurityAudit(client, context, user, authorization, {
      action,
      resourceType: "audit-log",
      decision: "allow",
      metadata: {
        stage: "request_attempt",
        method,
        endpoint: path.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/gi, ":id")
      }
    });
  });
  await next();
});

app.route("/api/security", securityApi);
app.route("/api/auth/mfa", mfaApi);
app.route("/api/intelligence/agro", intelligenceApi);
app.route("/api/intelligence/operating-system", operatingSystemGovernanceApi);
app.route("/api/agents/governance", agentGovernanceApi);
app.route("/api/agents/catalog", agentCatalogApi);

app.post("/api/field/intakes", async context => {
  const env = context.env || {};
  requireOrigin(context, env);
  const user = await requireUser(context, env);
  const verifiedEmail = await requireVerifiedEmail(context, env, user);
  const body = ensureBodyObject(await readJson(context, 16 * 1024));
  const intake = normalizeFieldIntake(body);
  const saved = await withAuthorizedScope(
    env,
    user,
    scopeHeaders(context),
    "field.intake.submit",
    (client, authorization) => storeFieldIntake(client, {
      tenantId: authorization.tenantId,
      locationId: authorization.locationId,
      userId: user.userId,
      userEmail: verifiedEmail,
      userName: user.displayName,
      intake
    })
  );
  return context.json({ ok: true, intake: saved }, saved.duplicate ? 200 : 201);
});

const FIELD_INTAKE_LIST_SQL =
  "SELECT i.intake_id AS \"intakeId\",i.intake_type AS \"intakeType\",i.payload," +
  "COALESCE(e.status,'received') AS status,COALESCE(e.public_message,'') AS \"latestPublicMessage\"," +
  "i.created_by_email AS \"createdByEmail\",i.created_by_name AS \"createdByName\",i.created_at AS \"createdAt\"," +
  "COALESCE(e.created_at,i.created_at) AS \"updatedAt\" " +
  "FROM public.nodaltra_field_intakes i LEFT JOIN LATERAL (" +
  "SELECT status,public_message,created_at FROM public.nodaltra_field_intake_events e " +
  "WHERE e.tenant_id=i.tenant_id AND e.location_id=i.location_id AND e.intake_id=i.intake_id " +
  "ORDER BY e.created_at DESC,e.event_id DESC LIMIT 1) e ON true ";

app.get("/api/field/intakes", async context => {
  const env = context.env || {};
  const user = await requireUser(context, env);
  const intakes = await withAuthorizedScope(
    env,
    user,
    scopeHeaders(context),
    "team.manage",
    async (client, authorization) => {
      const result = await client.query(
        FIELD_INTAKE_LIST_SQL +
        "WHERE i.tenant_id=$1 AND i.location_id=$2 ORDER BY i.created_at DESC LIMIT 100",
        [authorization.tenantId, authorization.locationId]
      );
      return result.rows;
    }
  );
  return context.json({ intakes });
});

app.get("/api/field/my-intakes", async context => {
  const env = context.env || {};
  const user = await requireUser(context, env);
  const intakes = await withAuthorizedScope(
    env,
    user,
    scopeHeaders(context),
    "field.intake.submit",
    async (client, authorization) => {
      const result = await client.query(
        FIELD_INTAKE_LIST_SQL +
        "WHERE i.tenant_id=$1 AND i.location_id=$2 AND i.created_by=$3 ORDER BY i.created_at DESC LIMIT 30",
        [authorization.tenantId, authorization.locationId, user.userId]
      );
      return result.rows;
    }
  );
  return context.json({ intakes });
});

app.post("/api/field/intakes/:intakeId/events", async context => {
  const env = context.env || {};
  requireOrigin(context, env);
  const user = await requireUser(context, env);
  const body = ensureBodyObject(await readJson(context, 4 * 1024));
  const event = normalizeFieldEvent(body, context.req.param("intakeId"));
  const saved = await withAuthorizedScope(
    env,
    user,
    scopeHeaders(context),
    "team.manage",
    (client, authorization) => appendFieldIntakeEvent(client, {
      tenantId: authorization.tenantId,
      locationId: authorization.locationId,
      userId: user.userId,
      event
    })
  );
  return context.json({ ok: true, event: saved }, saved.duplicate ? 200 : 201);
});

app.post("/api/agents/assist", async context => {
  const env = context.env || {};
  requireOrigin(context, env);
  const user = await requireUser(context, env);
  const body = ensureBodyObject(await readJson(context, 12 * 1024));
  const messages = normalizeAgentMessages(body.messages);
  const scope = scopeHeaders(context);
  const access = await withAuthorizedScope(
    env,
    user,
    scope,
    "field.intake.submit",
    async (_client, authorization) => ({ permissions: authorization.permissions || [] })
  );
  const permissions = new Set(access.permissions);
  const agentRunId = randomUUID();
  const enabledTools = new Set(["suggest_field_flow","get_my_field_requests"]);
  if (permissions.has("agro.reference.read") || permissions.has("operations.read")) {
    enabledTools.add("get_agro_economic_reference");
    enabledTools.add("get_livestock_reference");
    enabledTools.add("get_denue_establishment_reference");
  }
  if (permissions.has("agro.public_demand.read")) enabledTools.add("get_public_buyer_demand");
  if (permissions.has("operations.read")) enabledTools.add("get_agro_lot_decision_context");

  const executeTool = async (name, args) => {
    if (name === "suggest_field_flow") {
      const allowed = new Set(["sale_request","production_record","transport_request","support_request","problem_report"]);
      if (!allowed.has(args.flow)) return { ok:false, message:"Ese flujo no está disponible." };
      return { ok:true, suggestedFlow:args.flow, reason:typeof args.reason==="string"?args.reason.slice(0,180):"" };
    }
    if (name === "get_my_field_requests") {
      return withAuthorizedScope(env,user,scope,"field.intake.submit",async client=>{
        const result=await client.query(
          FIELD_INTAKE_LIST_SQL+
          "WHERE i.tenant_id=$1 AND i.location_id=$2 AND i.created_by=$3 ORDER BY i.created_at DESC LIMIT 10",
          [scope.tenantId,scope.locationId,user.userId]
        );
        return { intakes:result.rows };
      });
    }
    if (name === "get_agro_lot_decision_context") {
      const lotId = typeof args.lotId === "string" && args.lotId.trim() ? args.lotId.trim() : null;
      const lotCode = typeof args.lotCode === "string" && args.lotCode.trim() ? args.lotCode.trim() : null;
      if (Boolean(lotId) === Boolean(lotCode)) {
        return { ok: false, code: "LOT_LOCATOR_REQUIRED", message: "Indica exactamente un ID o folio de lote." };
      }
      return withAuthorizedScope(env, user, scope, "operations.read", async (client, authorization) => {
        try {
          return await executeAuthorizedAgentTool(client, {
            authorization,
            actorId: user.userId,
            runId: agentRunId,
            agentId: "inventory_availability",
            serviceId: "agro_inventory_monitoring",
            serviceVersion: 1,
            request: {
              systemId: "nodaltra_agro_inventory",
              pathwayId: "inventory_to_sale",
              resourceType: "lot_inventory_summary",
              dataClass: "inventory_availability",
              purposeCode: "operational_monitoring",
              toolCode: "get_agro_lot_decision_context",
              actionCode: "inventory_read",
              actionLevel: "L1",
              now: new Date().toISOString()
            },
            handler: async transactionClient => ({
              result: await resolveAgroLotDecisionContext(transactionClient, {
                tenantId: authorization.tenantId,
                locationId: authorization.locationId,
                actorId: user.userId,
                membershipId: authorization.membershipId,
                tenantName: authorization.tenantName,
                locationName: authorization.locationName,
                permissions: authorization.permissions,
                lotId,
                lotCode
              }),
              recordCount: 1
            })
          });
        } catch (error) {
          if (error instanceof AgentGrantRuntimeError) {
            return {
              ok: false,
              code: error.code,
              message: "El acceso del agente a los datos privados está bloqueado porque falta una autorización vigente o se agotó un límite. Solicita revisión al propietario de la organización."
            };
          }
          throw error;
        }
      });
    }
    if (name === "get_public_buyer_demand") {
      return withAuthorizedScope(env,user,scope,"agro.public_demand.read",async client=>{
        const stateCode=typeof args.stateCode==="string"?args.stateCode.toUpperCase():"MX-PUE";
        if (!/^MX-[A-Z]{3}$/.test(stateCode)) return {ok:false,message:"La clave geográfica no es válida."};
        const search=typeof args.query==="string"?args.query.trim().slice(0,100):"";
        const categories=new Set(["crop","livestock","dairy","eggs","honey","aquaculture","processed","inputs","feed","other"]);
        const category=typeof args.productCategory==="string"&&categories.has(args.productCategory)?args.productCategory:null;
        const rows=await client.query(
          "SELECT public_ref AS \"publicRef\",product_category AS \"productCategory\",product_name AS \"productName\","+
          "quantity_open::text AS \"quantityOpen\",quantity_unit AS \"quantityUnit\",target_price_minor AS \"targetPriceMinor\",currency,"+
          "destination_state_code AS \"stateCode\",destination_municipality_name AS \"municipalityName\","+
          "delivery_from AS \"deliveryFrom\",delivery_until AS \"deliveryUntil\" "+
          "FROM public.nodaltra_agro_public_demand WHERE destination_state_code=$1 "+
          "AND ($2::text IS NULL OR product_name ILIKE ('%' || $2 || '%')) "+
          "AND ($3::text IS NULL OR product_category=$3) "+
          "ORDER BY delivery_from NULLS LAST,product_name LIMIT 8",
          [stateCode,search||null,category]
        );
        return {
          scope:stateCode,
          visibility:"public_anonymized",
          demands:rows.rows,
          notice:"Solo se muestran solicitudes de compra públicas y anonimizadas. No son compradores verificados ni compromisos de compra."
        };
      });
    }
    if (name === "get_denue_establishment_reference") {
      const permission = permissions.has("agro.reference.read") ? "agro.reference.read" : "operations.read";
      let query;
      try {
        query = validateDenueReferenceQuery({
          municipality: typeof args.municipality === "string" ? args.municipality : "",
          activityCode: typeof args.activityCode === "string" ? args.activityCode : null,
          limit: args.limit == null ? 10 : args.limit,
          offset: args.offset == null ? 0 : args.offset
        });
      } catch (error) {
        return {
          ok: false,
          code: error.code || "INVALID_DENUE_REFERENCE_QUERY",
          message: error.message || "La consulta DENUE no es válida."
        };
      }
      return withAuthorizedScope(env, user, scope, permission, async client =>
        readDenueEstablishmentReference(client, query)
      );
    }
    if (name === "get_agro_economic_reference" || name === "get_livestock_reference") {
      const permission=permissions.has("agro.reference.read")?"agro.reference.read":"operations.read";
      const stateCode=typeof args.stateCode==="string"?args.stateCode.toUpperCase():"MX-PUE";
      if (!/^MX-[A-Z]{3}$/.test(stateCode)) return { ok:false, message:"La clave geográfica no es válida." };
      return withAuthorizedScope(env,user,scope,permission,async client=>{
        if (name === "get_agro_economic_reference") {
          const data=await readAgroEconomicIntelligence(client,{stateCode});
          return {
            geographyCode:data.geographyCode,
            asOf:data.asOf,
            indicators:(data.indicators||[]).slice(0,20).map(row=>({
              source:row.source_name,authority:row.authority,name:row.indicator_name,
              periodEnd:row.period_end,geography:row.geography_label,value:row.value,
              unit:row.unit,variationBasis:row.variation_basis,referenceBase:row.reference_base,
              sourceUrl:row.source_url
            })),
            marketQuotes:(data.marketQuotes||[]).slice(0,12).map(row=>({
              observedOn:row.observed_on,market:row.market_name,product:row.product_name,
              origin:row.origin,quality:row.quality_grade,presentation:row.presentation,
              minimum:row.price_min,maximum:row.price_max,mode:row.price_mode,
              currency:row.currency_code,source:row.source_name,sourceUrl:row.source_url
            })),
            evidenceAssessment:data.evidenceAssessment,
            interpretationRules:data.interpretationRules
          };
        }
        const data=await readAgroLivestockIntelligence(client,{stateCode});
        return {
          geographyCode:data.geographyCode,
          asOf:data.asOf,
          summary:data.summary,
          production:(data.production||[]).slice(0,25).map(row=>({
            source:row.source_code,periodEnd:row.period_end,geography:row.geography_label,
            municipality:row.municipality_label,species:row.species_name,product:row.product_name,
            stage:row.production_stage,volume:row.volume,unit:row.volume_unit,
            annualChangePct:row.annual_change_pct,averagePriceMxn:row.average_price_mxn,
            priceUnit:row.price_unit,productionValueMxn:row.production_value_mxn,
            sourceUrl:row.source_url
          })),
          priceIndicators:(data.priceIndicators||[]).slice(0,15),
          marketReferenceQuotes:(data.marketReferenceQuotes||[]).slice(0,12),
          interpretationRules:data.interpretationRules
        };
      });
    }
    return { ok:false, message:"Herramienta no permitida." };
  };

  const result=await runFieldAgent({
    ai:env.AI,
    model:env.NODALTRA_AGENT_MODEL||"@cf/google/gemma-4-26b-a4b-it",
    messages,
    executeTool,
    enabledTools
  });
  return context.json({ok:true,...result});
});



const PRODUCER_SIGNAL_LIST_SQL =
  "SELECT s.signal_id AS \"signalId\",s.issue_code AS \"issueCode\",s.domain,s.summary,s.narrative,"+
  "s.reported_at AS \"reportedAt\",s.state_code AS \"stateCode\",s.municipality,"+
  "s.participant_role AS \"participantRole\",s.participant_scale AS \"participantScale\","+
  "s.production_sector AS \"productionSector\",s.product,s.production_stage AS \"productionStage\","+
  "s.impact,s.attempted_actions AS \"attemptedActions\",s.requested_support AS \"requestedSupport\","+
  "s.privacy_mode AS \"privacyMode\",s.safety_sensitive AS \"safetySensitive\",CASE WHEN s.consent->>'contactForFollowUp'='true' THEN s.follow_up_email ELSE NULL END AS \"followUpEmail\","+
  "COALESCE(e.status,'received') AS status,COALESCE(e.public_message,'') AS \"latestPublicMessage\","+
  "s.created_at AS \"createdAt\",COALESCE(e.created_at,s.created_at) AS \"updatedAt\" "+
  "FROM public.nodaltra_producer_signals s LEFT JOIN LATERAL ("+
  "SELECT status,public_message,created_at FROM public.nodaltra_producer_signal_events e "+
  "WHERE e.tenant_id=s.tenant_id AND e.location_id=s.location_id AND e.signal_id=s.signal_id "+
  "ORDER BY e.event_sequence DESC LIMIT 1) e ON true ";

app.post("/api/field/signals", async context => {
  const env = context.env || {};
  requireOrigin(context, env);
  const user = await requireUser(context, env);
  const verifiedEmail = await requireVerifiedEmail(context, env, user);
  const body = ensureBodyObject(await readJson(context, 16 * 1024));
  const request = normalizeProducerSignalRequest(body);
  const saved = await withAuthorizedScope(
    env,user,scopeHeaders(context),"field.intake.submit",
    (client, authorization) => storeProducerSignal(client,{
      tenantId:authorization.tenantId,locationId:authorization.locationId,
      userId:user.userId,contactEmail:verifiedEmail,request
    })
  );
  return context.json({ok:true,signal:saved},saved.duplicate?200:201);
});

app.get("/api/field/signals", async context => {
  const env = context.env || {};
  const user = await requireUser(context,env);
  const signals = await withAuthorizedScope(
    env,user,scopeHeaders(context),"team.manage",
    async (client,authorization) => {
      const result = await client.query(
        PRODUCER_SIGNAL_LIST_SQL+
        "WHERE s.tenant_id=$1 AND s.location_id=$2 ORDER BY s.created_at DESC LIMIT 100",
        [authorization.tenantId,authorization.locationId]
      );
      return result.rows;
    }
  );
  return context.json({signals});
});

app.get("/api/field/my-signals", async context => {
  const env=context.env||{};
  const user=await requireUser(context,env);
  const signals=await withAuthorizedScope(
    env,user,scopeHeaders(context),"field.intake.submit",
    async (client,authorization)=>{
      const result=await client.query(
        PRODUCER_SIGNAL_LIST_SQL+
        "WHERE s.tenant_id=$1 AND s.location_id=$2 AND s.created_by=$3 "+
        "ORDER BY s.created_at DESC LIMIT 30",
        [authorization.tenantId,authorization.locationId,user.userId]
      );
      return result.rows;
    }
  );
  return context.json({signals});
});

app.post("/api/field/signals/:signalId/events",async context=>{
  const env=context.env||{};
  requireOrigin(context,env);
  const user=await requireUser(context,env);
  const body=ensureBodyObject(await readJson(context,4*1024));
  const event=normalizeProducerSignalEvent(body,context.req.param("signalId"));
  const saved=await withAuthorizedScope(
    env,user,scopeHeaders(context),"team.manage",
    (client,authorization)=>appendProducerSignalEvent(client,{
      tenantId:authorization.tenantId,locationId:authorization.locationId,userId:user.userId,event
    })
  );
  return context.json({ok:true,event:saved},saved.duplicate?200:201);
});

app.post("/api/auth/signup",async context=>{
  const env=context.env||{};
  requireOrigin(context,env);
  const body=ensureBodyObject(await readJson(context,12*1024));
  const email=typeof body.email==="string"?body.email.trim().toLowerCase():"";
  const tenantId=typeof body.tenantId==="string"?body.tenantId:"";
  const locationId=typeof body.locationId==="string"?body.locationId:"";
  const token=typeof body.token==="string"?body.token:"";
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254||
    !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(tenantId)||
    !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(locationId)||
    !/^[A-Za-z0-9_-]{43}$/.test(token)){
    throw new AuthError("INVALID_SIGNUP","El enlace de invitación o los datos de registro no son válidos.",400);
  }
  const invitationValid=await withTransaction(getPool(env),client=>
    hasValidProducerInvitation(client,{tenantId,locationId,email,token})
  );
  if(!invitationValid)throw new AuthError("INVITATION_INVALID_OR_EXPIRED","La invitación no existe, expiró, fue revocada o no corresponde a este correo.",403);
  await signUpWithEmail(env,{email,password:body.password,displayName:body.displayName});
  return context.json({
    ok:true,confirmationRequired:true,
    message:"Te enviamos un correo para confirmar tu cuenta. Después de confirmarlo, vuelve a abrir el enlace de invitación e inicia sesión para activar tu acceso."
  },202);
});


// Official INEGI/SIAP/SNIIM reference intelligence. Read-only for tenant users.
app.get("/api/agro/economic-intelligence", async context => {
  const user = await requireUser(context, context.env || {});
  const stateCode = String(context.req.query("state") || "MX-QRO").trim().toUpperCase();
  if (!/^MX-[A-Z]{3}$/.test(stateCode)) {
    throw new HttpInputError("INVALID_STATE_CODE", "Usa una clave geográfica con formato MX-XXX.");
  }
  const intelligence = await withAuthorizedScope(
    context.env || {},
    user,
    scopeHeaders(context),
    "operations.read",
    client => readAgroEconomicIntelligence(client, { stateCode })
  );
  return context.json(intelligence);
});

// SIAP livestock production, producer/consumer price indicators and official sources.
app.get("/api/agro/livestock", async context => {
  const user = await requireUser(context, context.env || {});
  const stateCode = String(context.req.query("state") || "MX-QRO").trim().toUpperCase();
  const municipalityCode = String(context.req.query("municipality") || "").trim();
  if (!/^MX-[A-Z]{3}$/.test(stateCode)) {
    throw new HttpInputError("INVALID_STATE_CODE", "Usa una clave geográfica con formato MX-XXX.");
  }
  if (municipalityCode && !/^\d{2}-\d{3}$/.test(municipalityCode)) {
    throw new HttpInputError("INVALID_MUNICIPALITY_CODE", "Usa una clave municipal con formato EE-MMM.");
  }
  const intelligence = await withAuthorizedScope(
    context.env || {},
    user,
    scopeHeaders(context),
    "operations.read",
    client => readAgroLivestockIntelligence(client, { stateCode, municipalityCode: municipalityCode || null })
  );
  return context.json(intelligence);
});

// SIAP municipal annual crop-production reference data. Read-only inside authorized tenant scope.
app.get("/api/agro/crop-production", async context => {
  const user = await requireUser(context, context.env || {});
  const stateCode = String(context.req.query("state") || "MX-QRO").trim().toUpperCase();
  const municipalityCode = String(context.req.query("municipality") || "").trim();
  const crop = String(context.req.query("crop") || "").trim();
  const yearValue = context.req.query("year");
  const year = yearValue == null || yearValue === "" ? null : Number(yearValue);
  const limitValue = context.req.query("limit");
  const limit = limitValue == null || limitValue === "" ? 100 : Number(limitValue);
  const offsetValue = context.req.query("offset");
  const offset = offsetValue == null || offsetValue === "" ? 0 : Number(offsetValue);
  if (!/^MX-[A-Z]{3}$/.test(stateCode)) throw new HttpInputError("INVALID_STATE_CODE", "Usa una clave geográfica con formato MX-XXX.");
  if (municipalityCode && !/^\d{2}-\d{3}$/.test(municipalityCode)) throw new HttpInputError("INVALID_MUNICIPALITY_CODE", "Usa una clave municipal con formato EE-MMM.");
  if (crop.length > 100 || (crop && !/^[\p{L}\p{N} ._()/-]+$/u.test(crop))) throw new HttpInputError("INVALID_CROP_FILTER", "El filtro de cultivo contiene caracteres no permitidos o supera 100 caracteres.");
  if (year !== null && (!Number.isInteger(year) || year < 2003 || year > 2025)) throw new HttpInputError("INVALID_AGRICULTURAL_YEAR", "El año agrícola debe estar entre 2003 y 2025.");
  if (!Number.isInteger(limit) || limit < 1 || limit > 200) throw new HttpInputError("INVALID_RESULT_LIMIT", "limit debe estar entre 1 y 200.");
  if (!Number.isInteger(offset) || offset < 0 || offset > 100000) throw new HttpInputError("INVALID_RESULT_OFFSET", "offset debe estar entre 0 y 100000.");
  const result = await withAuthorizedScope(
    context.env || {}, user, scopeHeaders(context), "operations.read", async client => {
      const parameters = [stateCode, municipalityCode || null, year, crop || null];
      const filter = "geography_code=$1 AND ($2::text IS NULL OR municipality_code=$2) AND ($3::integer IS NULL OR agricultural_year=$3) AND ($4::text IS NULL OR crop_code=$4 OR lower(crop_name) LIKE '%' || lower($4) || '%')";
      const select = [
        'SELECT agricultural_year AS "agriculturalYear",geography_code AS "geographyCode",geography_label AS "stateName",',
        'municipality_code AS "municipalityCode",municipality_label AS "municipalityName",crop_code AS "cropCode",crop_name AS "cropName",',
        'variety_code AS "varietyCode",variety_name AS "varietyName",production_unit AS "productionUnit",cycle_code AS "cycleCode",cycle_name AS "cycleName",',
        'modality_code AS "modalityCode",modality_name AS "modalityName",sown_area_ha AS "sownAreaHa",harvested_area_ha AS "harvestedAreaHa",damaged_area_ha AS "damagedAreaHa",',
        'production_volume AS "productionVolume",yield_per_ha AS "yieldPerHa",average_rural_price_mxn AS "averageRuralPriceMxn",price_unit AS "priceUnit",',
        'production_value_source_thousand_mxn AS "productionValueSourceThousandMxn",production_value_mxn AS "productionValueMxn",source_sha256 AS "sourceSha256",source_url AS "sourceUrl",imported_at AS "importedAt"',
        'FROM public.nodaltra_agro_ref_crop_production WHERE ', filter,
        'ORDER BY agricultural_year DESC,crop_name,variety_name,cycle_name,modality_name LIMIT $5 OFFSET $6'
      ].join(" ");
      const [records, summary] = await Promise.all([
        client.query(select, [...parameters, limit, offset]),
        client.query("SELECT count(*)::integer AS total,max(agricultural_year)::integer AS latest_year,max(imported_at) AS latest_imported_at FROM public.nodaltra_agro_ref_crop_production WHERE " + filter, parameters)
      ]);
      return {
        sourceCode:"SIAP_AGRICOLA_MUNI", stateCode, municipalityCode:municipalityCode || null, crop:crop || null, year,
        total:summary.rows[0].total, latestYear:summary.rows[0].latest_year, latestImportedAt:summary.rows[0].latest_imported_at,
        limit, offset, records:records.rows
      };
    }
  );
  return context.json({ok:true,...result});
});


// INEGI BIE: allowlisted indicator IDs only; credentials remain server-side.
app.get("/api/agro/inegi/indicators/:indicatorId", async context => {
  const user = await requireUser(context, context.env || {});
  const indicatorId = context.req.param("indicatorId");
  const geographyCode = String(context.req.query("geography") || "00");
  const historical = context.req.query("historical") !== "false";
  const result = await withAuthorizedScope(context.env || {}, user, scopeHeaders(context), "operations.read", async () => {
    try {
      return await fetchInegiBieIndicator({
        indicatorId, geographyCode, historical,
        token: context.env?.INEGI_BIE_TOKEN,
        allowedIndicatorIds: context.env?.INEGI_BIE_ALLOWED_INDICATORS
      });
    } catch (error) {
      return { connectorError: error };
    }
  });
  if (result.connectorError) {
    const error = result.connectorError;
    return context.json({ ok:false, error:error.code || "INEGI_BIE_FAILED", message:error.message }, error.status || 502);
  }
  return context.json({ ok:true, ...result });
});

// DENUE: municipal SCIAN query. The adapter suppresses contact fields and exact address.
app.get("/api/agro/inegi/denue", async context => {
  const user = await requireUser(context, context.env || {});
  const municipality = String(context.req.query("municipality") || "");
  if (!/^\d{5}$/.test(municipality)) throw new HttpInputError("INVALID_INEGI_MUNICIPALITY", "municipality requiere la clave geoestadística de cinco dígitos.");
  const result = await withAuthorizedScope(context.env || {}, user, scopeHeaders(context), "operations.read", async () => {
    try {
      return await fetchInegiDenueByActivity({
        stateCode:municipality.slice(0,2),
        municipalityCode:municipality.slice(2),
        activityCode:String(context.req.query("activity") || ""),
        start:context.req.query("start") == null ? 1 : Number(context.req.query("start")),
        limit:context.req.query("limit") == null ? 20 : Number(context.req.query("limit")),
        token:context.env?.INEGI_DENUE_TOKEN,
        allowedActivityCodes:context.env?.INEGI_DENUE_ALLOWED_ACTIVITY_CODES
      });
    } catch (error) {
      return { connectorError:error };
    }
  });
  if (result.connectorError) {
    const error = result.connectorError;
    return context.json({ ok:false, error:error.code || "INEGI_DENUE_FAILED", message:error.message }, error.status || 502);
  }
  return context.json({ ok:true, ...result });
});

// Persisted DENUE directory: authenticated, scoped, no contact or exact-address fields.
app.get("/api/agro/inegi/denue/reference", async context => {
  const user = await requireUser(context, context.env || {});
  let query;
  try {
    query = validateDenueReferenceQuery({
      municipality: String(context.req.query("municipality") || ""),
      activityCode: context.req.query("activity") || null,
      limit: context.req.query("limit") == null ? 25 : Number(context.req.query("limit")),
      offset: context.req.query("offset") == null ? 0 : Number(context.req.query("offset"))
    });
  } catch (error) {
    throw new HttpInputError(error.code || "INVALID_DENUE_REFERENCE_QUERY", error.message);
  }
  const result = await withAuthorizedScope(
    context.env || {}, user, scopeHeaders(context), "operations.read",
    client => readDenueEstablishmentReference(client, query)
  );
  return context.json({ ok: true, ...result });
});

// Copernicus STAC: public search metadata only, with bounded farm-scale geometry and time.
const getPool = env => createPgPool(env);

async function assertTenantModule(client, tenantId, moduleCode) {
  const result = await client.query(
    "SELECT profile_json FROM nodaltra_business_model_profiles WHERE tenant_id=$1",
    [tenantId]
  );
  return assertBusinessModelModule(result.rows[0]?.profile_json ?? null, moduleCode);
}

async function withAuthorizedScope(env, user, scope, permission, handler, requiredModule = null) {
  if (!scope.tenantId || !scope.locationId) {
    throw new AuthorizationError("SCOPE_REQUIRED", "Selecciona una organización y sucursal antes de continuar.", 400);
  }
  return withTransaction(getPool(env), async client => {
    const authorization = await authorizeScope(client, {
      userId: user.userId, tenantId: scope.tenantId, locationId: scope.locationId
    }, permission);
    if (requiredModule) await assertTenantModule(client, authorization.tenantId, requiredModule);
    return handler(client, authorization);
  });
}

function ensureBodyObject(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new HttpInputError("INVALID_BODY", "El cuerpo debe ser un objeto JSON.");
  }
  return body;
}

function constantTimeEqual(left, right) {
  if (typeof left !== "string" || typeof right !== "string") return false;
  const a = new TextEncoder().encode(left);
  const b = new TextEncoder().encode(right);
  const size = Math.max(a.length, b.length);
  let mismatch = a.length ^ b.length;
  for (let i = 0; i < size; i++) mismatch |= (a[i] || 0) ^ (b[i] || 0);
  return mismatch === 0;
}

app.get("/healthz", context => context.json({ ok: true, service: "nodaltra-api", status: "alive" }));
app.get("/api/healthz", context => context.json({ ok: true, service: "nodaltra-api", status: "alive" }));

app.get("/readyz", async context => {
  const env = context.env || {};
  if (!env.HYPERDRIVE?.connectionString || !env.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY || !env.APP_ORIGIN ||
      typeof env.AUTH_LOGIN_LIMITER?.limit !== "function" ||
      typeof env.AUTH_SESSION_LIMITER?.limit !== "function" ||
      typeof env.MUTATION_LIMITER?.limit !== "function") {
    return context.json({ ok: false, status: "not_configured", missing: [
      ...(!env.HYPERDRIVE?.connectionString ? ["HYPERDRIVE"] : []),
      ...(!env.SUPABASE_URL ? ["SUPABASE_URL"] : []),
      ...(!env.SUPABASE_PUBLISHABLE_KEY ? ["SUPABASE_PUBLISHABLE_KEY"] : []),
      ...(!env.APP_ORIGIN ? ["APP_ORIGIN"] : []),
      ...(typeof env.AUTH_LOGIN_LIMITER?.limit !== "function" ? ["AUTH_LOGIN_LIMITER"] : []),
      ...(typeof env.AUTH_SESSION_LIMITER?.limit !== "function" ? ["AUTH_SESSION_LIMITER"] : []),
      ...(typeof env.MUTATION_LIMITER?.limit !== "function" ? ["MUTATION_LIMITER"] : [])
    ] }, 503);
  }
  try {
    await checkDatabase(getPool(env));
    return context.json({ ok: true, status: "ready" });
  } catch {
    return context.json({ ok: false, status: "database_unavailable" }, 503);
  }
});

app.get("/api/auth/bootstrap-status", async context => {
  const pool = getPool(context.env || {});
  const result = await withTransaction(pool, client => client.query(
    "SELECT bootstrapped_at FROM nodaltra_platform_state WHERE singleton_id=1"
  ));
  const bootstrapped = Boolean(result.rows[0]?.bootstrapped_at);
  return context.json({
    authRequired: true,
    required: false,
    configured: Boolean(context.env?.SUPABASE_URL && context.env?.SUPABASE_PUBLISHABLE_KEY),
    available: false,
    bootstrapRequired: !bootstrapped,
    bootstrapAvailable: !bootstrapped && typeof context.env?.BOOTSTRAP_SECRET === "string" && context.env.BOOTSTRAP_SECRET.length >= 32
  });
});

app.post("/api/auth/login", async context => {
  requireOrigin(context, context.env || {});
  const body = ensureBodyObject(await readJson(context, 16 * 1024));
  const result = await login(context, context.env || {}, { email: body.email, password: body.password });
  const scopes = await withTransaction(getPool(context.env || {}), client => getUserScopes(client, result.user.id));
  return context.json({ ...result, scopes });
});

app.post("/api/auth/password-recovery/request", async context => {
  requireOrigin(context, context.env || {});
  const body = ensureBodyObject(await readJson(context, 16 * 1024));
  await requestPasswordRecovery(context.env || {}, body.email);
  return context.json({
    ok: true,
    message: "Si la cuenta existe, recibirás un correo con instrucciones para recuperar el acceso."
  });
});

app.post("/api/auth/password-recovery/complete", async context => {
  requireOrigin(context, context.env || {});
  const body = ensureBodyObject(await readJson(context, 16 * 1024));
  await completePasswordRecovery(context.env || {}, {
    accessToken: body.accessToken,
    password: body.password
  });
  clearAuthCookies(context);
  return context.json({ ok: true, message: "Contraseña actualizada. Inicia sesión nuevamente." });
});

app.post("/api/auth/refresh", async context => {
  requireOrigin(context, context.env || {});
  return context.json(await refresh(context, context.env || {}, readRefreshToken(context.req.raw)));
});

app.post("/api/auth/logout", async context => {
  requireOrigin(context, context.env || {});
  const token = readAccessToken(context.req.raw);
  let accessToken = token;
  if (token) {
    try { await verifyAccessToken(token, context.env || {}); } catch { accessToken = null; }
  }
  return context.json(await logout(context, context.env || {}, accessToken, readRefreshToken(context.req.raw)));
});

app.get("/api/auth/me", async context => {
  const user = await requireUser(context, context.env || {});
  const scopes = await withTransaction(getPool(context.env || {}), client => getUserScopes(client, user.userId));
  return context.json({ user: { id: user.userId, email: user.email, displayName: user.displayName }, scopes });
});

app.get("/api/auth/scopes", async context => {
  const user = await requireUser(context, context.env || {});
  const scopes = await withTransaction(getPool(context.env || {}), client => getUserScopes(client, user.userId));
  return context.json({ scopes });
});

app.get("/api/platform/business-model-profile", async context => {
  const user = await requireUser(context, context.env || {});
  const result = await withAuthorizedScope(context.env || {}, user, scopeHeaders(context), "operations.read", async (client, authorization) => {
    const profile = await client.query(
      "SELECT schema_version AS \"schemaVersion\",industry_code AS \"industryCode\",organization_structure AS \"organizationStructure\",revision,profile_json AS profile,\"updated_by\" AS \"updatedBy\",updated_at AS \"updatedAt\" FROM nodaltra_business_model_profiles WHERE tenant_id=$1",
      [authorization.tenantId]
    );
    const row = profile.rows[0] || null;
    return {
      configured: Boolean(row),
      revision: row ? Number(row.revision) : 0,
      profile: row ? {
        schemaVersion: row.schemaVersion,
        industryCode: row.industryCode,
        organizationStructure: row.organizationStructure,
        revision: Number(row.revision),
        profile: row.profile,
        updatedBy: row.updatedBy,
        updatedAt: row.updatedAt
      } : null
    };
  });
  return context.json({ ...result, models: listBusinessModels() });
});

app.post("/api/platform/business-model-profile", async context => {
  requireOrigin(context, context.env || {});
  const user = await requireUser(context, context.env || {});
  const body = ensureBodyObject(await readJson(context, 8 * 1024));
  if (!Number.isSafeInteger(body.expectedRevision) || body.expectedRevision < 0) {
    throw new HttpInputError("INVALID_PROFILE_REVISION", "Se requiere la revisión actual del modelo de negocio.");
  }

  const resolved = resolveBusinessModel({
    industryCode: body.industryCode,
    organizationStructure: body.organizationStructure,
    enabledModules: body.enabledModules,
    settings: body.settings
  });

  const result = await withAuthorizedScope(context.env || {}, user, scopeHeaders(context), "platform.organization.manage", async (client, authorization) => {
    const prior = await client.query(
      "SELECT revision FROM nodaltra_business_model_profiles WHERE tenant_id=$1 FOR UPDATE",
      [authorization.tenantId]
    );
    let revision = body.expectedRevision + 1;

    if (prior.rowCount) {
      const currentRevision = Number(prior.rows[0].revision);
      if (!Number.isSafeInteger(currentRevision) || currentRevision !== body.expectedRevision) {
        throw new HttpInputError("PROFILE_VERSION_CONFLICT", "El modelo cambió desde que abriste esta configuración. Actualiza los datos antes de guardar.", 409);
      }
      const updated = await client.query(
        "UPDATE nodaltra_business_model_profiles SET schema_version=$2,industry_code=$3,organization_structure=$4,revision=$5,profile_json=$6::jsonb,updated_by=$7,updated_at=now() WHERE tenant_id=$1 AND revision=$8 RETURNING revision",
        [authorization.tenantId,resolved.schemaVersion,resolved.industryCode,resolved.organizationStructure,revision,JSON.stringify(resolved),user.userId,currentRevision]
      );
      if (!updated.rowCount) throw new HttpInputError("PROFILE_VERSION_CONFLICT", "El modelo cambió en otra sesión. Actualiza antes de guardar.", 409);
    } else {
      if (body.expectedRevision !== 0) {
        throw new HttpInputError("PROFILE_VERSION_CONFLICT", "El modelo todavía no existe o fue creado en otra sesión. Actualiza antes de guardar.", 409);
      }
      const inserted = await client.query(
        "INSERT INTO nodaltra_business_model_profiles(tenant_id,schema_version,industry_code,organization_structure,revision,profile_json,updated_by) VALUES($1,$2,$3,$4,$5,$6::jsonb,$7) ON CONFLICT(tenant_id) DO NOTHING RETURNING revision",
        [authorization.tenantId,resolved.schemaVersion,resolved.industryCode,resolved.organizationStructure,revision,JSON.stringify(resolved),user.userId]
      );
      if (!inserted.rowCount) throw new HttpInputError("PROFILE_VERSION_CONFLICT", "El modelo fue creado en otra sesión. Actualiza antes de guardar.", 409);
    }

    await client.query(
      "INSERT INTO nodaltra_business_model_profile_revisions(tenant_id,revision,schema_version,profile_json,changed_by) VALUES($1,$2,$3,$4::jsonb,$5)",
      [authorization.tenantId,revision,resolved.schemaVersion,JSON.stringify(resolved),user.userId]
    );
    return { revision, profile: resolved };
  });

  return context.json({ ok: true, ...result });
});

app.post("/api/platform/bootstrap", async context => {
  requireOrigin(context, context.env || {});
  const user = await requireUser(context, context.env || {});
  const body = ensureBodyObject(await readJson(context, 8 * 1024));
  const secret = context.env?.BOOTSTRAP_SECRET;
  if (typeof secret !== "string" || secret.length < 32 || !constantTimeEqual(secret, body.bootstrapToken)) {
    throw new AuthError("BOOTSTRAP_UNAVAILABLE", "El alta inicial no está disponible.", 403);
  }
  const tenantName = typeof body.tenantName === "string" ? body.tenantName.trim() : "";
  const locationName = typeof body.locationName === "string" ? body.locationName.trim() : "";
  if (!tenantName || tenantName.length > 160 || !locationName || locationName.length > 160) {
    throw new HttpInputError("INVALID_BOOTSTRAP", "Indica un nombre de organización y sucursal válidos.");
  }
  const tenantId = "tenant-" + randomUUID();
  const locationId = "location-" + randomUUID();
  const membershipId = randomUUID();
  const roleId = randomUUID();
  const bindingId = randomUUID();
  const roles = DEFAULT_ROLE_TEMPLATES.map(template => ({
    roleId: template.code === "owner" ? roleId : randomUUID(),
    code: template.code,
    name: template.name,
    templateVersion: ROLE_TEMPLATE_VERSION,
    permissions: [...template.permissions]
  }));
  await withTransaction(getPool(context.env || {}), async client => {
    await client.query("SELECT set_config('app.user_id',$1,true)", [user.userId]);
    const state = await client.query("SELECT bootstrapped_at FROM nodaltra_platform_state WHERE singleton_id=1 FOR UPDATE");
    if (!state.rowCount || state.rows[0].bootstrapped_at) {
      throw new AuthError("PLATFORM_ALREADY_BOOTSTRAPPED", "La configuración inicial ya fue completada.", 409);
    }
    await client.query("SELECT set_config('app.tenant_id',$1,true),set_config('app.location_id',$2,true)", [tenantId, locationId]);
    await client.query("INSERT INTO nodaltra_tenants(tenant_id,name,status) VALUES($1,$2,'active')", [tenantId, tenantName]);
    await client.query("INSERT INTO nodaltra_locations(tenant_id,location_id,name,status) VALUES($1,$2,$3,'active')", [tenantId, locationId, locationName]);
    await client.query("INSERT INTO nodaltra_catalog_control(tenant_id,location_id,source_mode) VALUES($1,$2,'manual')", [tenantId, locationId]);
    await client.query(
      "INSERT INTO nodaltra_memberships(tenant_id,membership_id,user_id,email,display_name,status) VALUES($1,$2,$3,$4,$5,'active')",
      [tenantId, membershipId, user.userId, user.email, user.displayName]
    );
    for (const role of roles) {
      await client.query(
        "INSERT INTO nodaltra_roles(tenant_id,role_id,code,name,is_system,template_version) VALUES($1,$2,$3,$4,true,$5)",
        [tenantId,role.roleId,role.code,role.name,role.templateVersion]
      );
      for (const code of role.permissions) {
        await client.query(
          "INSERT INTO nodaltra_role_permissions(tenant_id,role_id,permission_code) VALUES($1,$2,$3)",
          [tenantId,role.roleId,code]
        );
      }
    }
    await client.query(
      "INSERT INTO nodaltra_membership_role_bindings(tenant_id,binding_id,membership_id,role_id,scope_type,scope_id) VALUES($1,$2,$3,$4,'tenant','*')",
      [tenantId, bindingId, membershipId, roleId]
    );
    await client.query("UPDATE nodaltra_platform_state SET bootstrapped_at=now(),tenant_id=$1,created_by=$2 WHERE singleton_id=1", [tenantId, user.userId]);
  });
  return context.json({ ok: true, tenantId, locationId, message: "Plataforma inicializada. Retira el secreto de bootstrap del entorno." }, 201);
});

app.get("/api/catalog/manage", async context => {
  const user = await requireUser(context, context.env || {});
  const catalog = await withAuthorizedScope(context.env || {}, user, scopeHeaders(context), "catalog.manage", async (client, authorization) => readManagedCatalog(client, authorization), "catalog_basic");
  return context.json(catalog);
});


app.post("/api/catalog/source-mode", async context => {
  requireOrigin(context, context.env || {});
  const user = await requireUser(context, context.env || {});
  const body = ensureBodyObject(await readJson(context, 4 * 1024));
  const result = await withAuthorizedScope(context.env || {}, user, scopeHeaders(context), "catalog.manage", async (client, authorization) => setCatalogSourceMode(client, { ...authorization, sourceMode: body.sourceMode }), "catalog_basic");
  return context.json({ ok: true, ...result });
});

app.post("/api/catalog/items", async context => {
  requireOrigin(context, context.env || {});
  const user = await requireUser(context, context.env || {});
  const body = ensureBodyObject(await readJson(context, 8 * 1024));
  const item = await withAuthorizedScope(context.env || {}, user, scopeHeaders(context), "catalog.manage", async (client, authorization) => createCatalogItem(client, { ...authorization, itemId: randomUUID(), input: body }), "catalog_basic");
  return context.json({ ok: true, item }, 201);
});

app.put("/api/catalog/items/:itemId", async context => {
  requireOrigin(context, context.env || {});
  const user = await requireUser(context, context.env || {});
  const body = ensureBodyObject(await readJson(context, 8 * 1024));
  const item = await withAuthorizedScope(context.env || {}, user, scopeHeaders(context), "catalog.manage", async (client, authorization) => updateCatalogItem(client, { ...authorization, itemId: context.req.param("itemId"), input: body }), "catalog_basic");
  return context.json({ ok: true, item });
});
app.get("/api/catalog/items", async context => {
  const user = await requireUser(context, context.env || {});
  const items = await withAuthorizedScope(context.env || {}, user, scopeHeaders(context), "operations.read", async (client, authorization) => {
    const result = await client.query(
      "SELECT item_id AS \"productId\",name,category,description,price_minor AS \"priceMinor\",currency,catalog_version AS \"catalogVersion\" FROM nodaltra_catalog_items WHERE tenant_id=$1 AND location_id=$2 AND status='active' ORDER BY category,name LIMIT 500",
      [authorization.tenantId, authorization.locationId]
    );
    return result.rows;
  }, "catalog_basic");
  return context.json({ items });
});

app.get("/api/members/roles", async context => {
  const user = await requireUser(context, context.env || {});
  const roles = await withAuthorizedScope(context.env || {}, user, scopeHeaders(context), "team.manage", async (client, authorization) => {
    const result = await client.query(
      "SELECT r.role_id AS \"roleId\",r.code,r.name,r.template_version AS \"templateVersion\",COALESCE(array_agg(rp.permission_code) FILTER (WHERE rp.permission_code IS NOT NULL),'{}') AS permissions " +
      "FROM nodaltra_roles r LEFT JOIN nodaltra_role_permissions rp ON rp.tenant_id=r.tenant_id AND rp.role_id=r.role_id " +
      "WHERE r.tenant_id=$1 GROUP BY r.role_id,r.code,r.name,r.template_version,r.is_system ORDER BY r.is_system DESC,r.name",
      [authorization.tenantId]
    );
    return result.rows;
  });
  return context.json({ roles });
});

app.get("/api/members", async context => {
  const user = await requireUser(context, context.env || {});
  const members = await withAuthorizedScope(context.env || {}, user, scopeHeaders(context), "team.manage", async (client, authorization) => {
    const canManageTenant = authorization.permissions.includes("platform.organization.manage");
    const result = await client.query(
      "SELECT * FROM public.nodaltra_list_members($1,$2,$3,$4,$5)",
      [authorization.tenantId,authorization.locationId,user.userId,canManageTenant,200]
    );
    return result.rows;
  });
  return context.json({ members });
});

app.post("/api/members/:membershipId/suspend", async context => {
  requireOrigin(context, context.env || {});
  const user = await requireUser(context, context.env || {});
  const membershipId = context.req.param("membershipId");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(membershipId)) {
    throw new HttpInputError("INVALID_MEMBERSHIP_ID", "El identificador del miembro no es válido.");
  }
  const result = await withAuthorizedScope(context.env || {}, user, scopeHeaders(context), "platform.organization.manage", async (client, authorization) => {
    assertHighRiskAal2(user, context.env || {});
    try {
      const suspended = await client.query(
        "SELECT public.nodaltra_suspend_member($1,$2,$3,$4) AS \"membershipId\"",
        [authorization.tenantId,authorization.locationId,user.userId,context.req.param("membershipId")]
      );
      await appendSecurityAudit(client,context,user,authorization,{
        action:"membership.suspended",resourceType:"membership",resourceId:membershipId,
        targetMembershipId:membershipId,metadata:{operation:"suspend"}
      });
      return suspended.rows[0];
    } catch (error) {
      if (error?.code === "P0002") throw new AuthorizationError("MEMBER_NOT_FOUND","El miembro no existe o ya está suspendido.",404);
      if (error?.code === "23514") throw new AuthorizationError("LAST_OWNER_PROTECTED","No se puede suspender al último propietario activo.",409);
      if (error?.code === "42501") throw new AuthorizationError("MEMBER_SUSPENSION_DENIED","No se puede suspender esta cuenta.",403);
      throw error;
    }
  });
  return context.json({ ok: true, ...result });
});

app.get("/api/members/invitations", async context => {
  const user = await requireUser(context, context.env || {});
  const invitations = await withAuthorizedScope(context.env || {}, user, scopeHeaders(context), "team.manage", async (client, authorization) => {
    return listInvitations(client, { ...authorization, canManageTenant: authorization.permissions.includes("platform.organization.manage") });
  });
  return context.json({ invitations });
});

app.post("/api/members/invitations", async context => {
  requireOrigin(context, context.env || {});
  const user = await requireUser(context, context.env || {});
  const body = ensureBodyObject(await readJson(context, 8 * 1024));
  const invitation = await withAuthorizedScope(context.env || {}, user, scopeHeaders(context), "team.manage", async (client, authorization) => {
    assertHighRiskAal2(user, context.env || {});
    if (body.scopeType && !["tenant","location"].includes(body.scopeType)) throw new HttpInputError("INVALID_INVITATION_SCOPE", "El alcance de invitación no es válido.");
    const scopeType = body.scopeType === "tenant" ? "tenant" : "location";
    if (scopeType === "tenant" && !authorization.permissions.includes("platform.organization.manage")) {
      throw new AuthorizationError("PERMISSION_DENIED", "Solo un administrador de la organización puede invitar a todo el tenant.", 403);
    }
    const created = await createInvitation(client, {
      ...authorization,
      userId: user.userId,
      email: body.email,
      roleId: body.roleId,
      scopeType,
      scopeId: scopeType === "tenant" ? "*" : authorization.locationId,
      appOrigin: context.env?.APP_ORIGIN,
      permissions: authorization.permissions
    });
    await appendSecurityAudit(client,context,user,authorization,{
      action:"membership.invitation.created",resourceType:"role",resourceId:body.roleId,
      metadata:{scopeType}
    });
    return created;
  });
  return context.json({ ok: true, invitation }, 201);
});

app.post("/api/members/invitations/:invitationId/revoke", async context => {
  requireOrigin(context, context.env || {});
  const user = await requireUser(context, context.env || {});
  const result = await withAuthorizedScope(context.env || {}, user, scopeHeaders(context), "team.manage", async (client, authorization) => {
    assertHighRiskAal2(user, context.env || {});
    const revoked = await revokeInvitation(client, {
      tenantId: authorization.tenantId,
      locationId: authorization.locationId,
      canManageTenant: authorization.permissions.includes("platform.organization.manage"),
      invitationId: context.req.param("invitationId")
    });
    await appendSecurityAudit(client,context,user,authorization,{
      action:"membership.invitation.revoked",resourceType:"membership",resourceId:context.req.param("invitationId"),
      metadata:{operation:"revoke_invitation"}
    });
    return revoked;
  });
  return context.json({ ok: true, ...result });
});

app.post("/api/members/invitations/accept", async context => {
  requireOrigin(context, context.env || {});
  const user = await requireUser(context, context.env || {});
  const body = ensureBodyObject(await readJson(context, 8 * 1024));
  if (typeof body.tenantId !== "string" || !/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/.test(body.tenantId) ||
      typeof body.locationId !== "string" || !/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/.test(body.locationId)) {
    throw new HttpInputError("INVALID_INVITATION_SCOPE", "La organización o sucursal del enlace no es válida.");
  }
  await requireVerifiedEmail(context, context.env || {}, user);
  const accepted = await withTransaction(getPool(context.env || {}), client => acceptInvitation(client, {
    tenantId: body.tenantId,
    locationId: body.locationId,
    userId: user.userId,
    email: user.email,
    displayName: user.displayName,
    token: body.token
  }));
  const scopes = await withTransaction(getPool(context.env || {}), client => getUserScopes(client, user.userId));
  return context.json({ ok: true, ...accepted, scopes });
});

app.get("/api/ops/flow-events", async context => {
  const user = await requireUser(context, context.env || {});
  const view = context.req.query("view") || "mine";
  if (view !== "mine" && view !== "location") {
    throw new HttpInputError("INVALID_FLOW_VIEW", "La vista debe ser mine o location.", 422);
  }
  const limit = Number(context.req.query("limit") || "80");
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 200) {
    throw new HttpInputError("INVALID_FLOW_LIMIT", "El límite debe ser un entero entre 1 y 200.", 422);
  }
  const sourceSystem = context.req.query("sourceSystem") || "";
  if (sourceSystem && !["nodaltra-core","nodaltra-agro","nodaltra-economic-network"].includes(sourceSystem)) {
    throw new HttpInputError("INVALID_FLOW_SOURCE", "El sistema de origen no está disponible en este runtime.", 422);
  }
  const flowKey = context.req.query("flowKey") || "";
  if (flowKey && !/^[a-z][a-z0-9_.-]{1,79}$/.test(flowKey)) {
    throw new HttpInputError("INVALID_FLOW_KEY", "La familia del flujo no es válida.", 422);
  }

  const events = await withAuthorizedScope(
    context.env || {},
    user,
    scopeHeaders(context),
    "operations.read",
    async (client, authorization) => {
      const values = [authorization.tenantId, authorization.locationId];
      const predicates = [];
      if (view === "mine") {
        values.push(user.userId);
        predicates.push("e.actor_id=$" + values.length);
      }
      if (sourceSystem) {
        values.push(sourceSystem);
        predicates.push("e.source_system=$" + values.length);
      }
      if (flowKey) {
        values.push(flowKey);
        predicates.push("e.flow_key=$" + values.length);
      }
      values.push(limit);
      const limitParameter = values.length;
      const predicateSql = predicates.length ? " AND " + predicates.join(" AND ") : "";
      const result = await client.query(
        "SELECT e.event_id,e.flow_run_id,e.source_system,e.flow_key,e.stage_key,e.outcome,e.sequence," +
        "e.occurred_at,e.source_event_id," +
        "(o.event_id IS NOT NULL) AS outbox_exists,o.attempts AS delivery_attempts," +
        "o.available_at,o.locked_until,o.published_at,o.dead_lettered_at," +
        "COALESCE(consumer.acknowledgements,0)::integer AS consumer_acknowledgements " +
        "FROM nodaltra_flow_events e " +
        "LEFT JOIN nodaltra_outbox o ON o.event_id=e.source_event_id AND o.tenant_id=e.tenant_id AND o.location_id=e.location_id " +
        "LEFT JOIN LATERAL (SELECT count(*)::integer AS acknowledgements FROM nodaltra_consumer_inbox i " +
        "WHERE i.tenant_id=e.tenant_id AND i.location_id=e.location_id AND i.event_id=e.source_event_id) consumer ON TRUE " +
        "WHERE e.tenant_id=$1 AND e.location_id=$2" + predicateSql +
        " ORDER BY e.occurred_at DESC,e.sequence DESC,e.event_id DESC LIMIT $" + limitParameter,
        values
      );
      return result.rows.map(row => normalizeFlowEvent({
        schemaVersion: 1,
        eventId: row.event_id,
        flowRunId: row.flow_run_id,
        sourceSystem: row.source_system,
        flowKey: row.flow_key,
        stageKey: row.stage_key,
        eventType: row.stage_key,
        outcome: row.outcome,
        sequence: Number(row.sequence),
        occurredAt: row.occurred_at,
        ...(row.outbox_exists ? {
          deliveryStatus: normalizeFlowEventRow({
            event_id: row.source_event_id,
            event_type: row.stage_key,
            aggregate_type: row.flow_key,
            aggregate_version: row.sequence,
            occurred_at: row.occurred_at,
            outbox_exists: row.outbox_exists,
            delivery_attempts: row.delivery_attempts,
            available_at: row.available_at,
            locked_until: row.locked_until,
            published_at: row.published_at,
            dead_lettered_at: row.dead_lettered_at,
            consumer_acknowledgements: row.consumer_acknowledgements
          }).deliveryStatus,
          attempts: Number(row.delivery_attempts ?? 0),
          consumerAcknowledgements: Number(row.consumer_acknowledgements ?? 0)
        } : {})
      }));
    }
  );
  return context.json({ view, sourceSystem: sourceSystem || null, flowKey: flowKey || null, limit, observedAt: new Date().toISOString(), events });
});

app.get("/api/devices", async context => {
  const user = await requireUser(context, context.env || {});
  const devices = await withAuthorizedScope(context.env || {}, user, scopeHeaders(context), "platform.organization.manage", async (client, authorization) => {
    const result = await client.query(
      "SELECT device_id AS \"deviceId\",status,registered_at AS \"registeredAt\",revoked_at AS \"revokedAt\" FROM nodaltra_devices WHERE tenant_id=$1 AND location_id=$2 ORDER BY registered_at DESC LIMIT 200",
      [authorization.tenantId, authorization.locationId]
    );
    return result.rows;
  });
  return context.json({ devices });
});

app.post("/api/devices/register", async context => {
  requireOrigin(context, context.env || {});
  const user = await requireUser(context, context.env || {});
  const body = ensureBodyObject(await readJson(context, 8 * 1024));
  const device = await withAuthorizedScope(context.env || {}, user, scopeHeaders(context), "platform.organization.manage", async (client, authorization) => {
    const deviceId = body.deviceId;
    if (typeof deviceId !== "string" || !/^[a-zA-Z0-9][a-zA-Z0-9._:-]{2,79}$/.test(deviceId)) {
      throw new DeviceRegistryError("INVALID_DEVICE", "El identificador del dispositivo no es válido.");
    }
    const prior = await client.query(
      "SELECT status,location_id FROM nodaltra_devices WHERE tenant_id=$1 AND device_id=$2 FOR UPDATE",
      [authorization.tenantId, deviceId]
    );
    if (prior.rowCount) {
      if (prior.rows[0].location_id !== authorization.locationId) throw new DeviceRegistryError("DEVICE_SCOPE_CONFLICT", "El dispositivo ya está asociado a otra sucursal.", 409);
      if (prior.rows[0].status === "revoked") throw new DeviceRegistryError("DEVICE_REVOKED", "Un dispositivo revocado requiere un nuevo identificador.", 409);
      return { deviceId, status: "active", alreadyRegistered: true };
    }
    await client.query(
      "INSERT INTO nodaltra_devices(tenant_id,device_id,location_id,status) VALUES($1,$2,$3,'active')",
      [authorization.tenantId, deviceId, authorization.locationId]
    );
    return { deviceId, status: "active", alreadyRegistered: false };
  });
  return context.json({ ok: true, ...device }, device.alreadyRegistered ? 200 : 201);
});

app.post("/api/devices/:deviceId/revoke", async context => {
  requireOrigin(context, context.env || {});
  const user = await requireUser(context, context.env || {});
  const device = await withAuthorizedScope(context.env || {}, user, scopeHeaders(context), "platform.organization.manage", async (client, authorization) => {
    const deviceId = context.req.param("deviceId");
    const result = await client.query(
      "UPDATE nodaltra_devices SET status='revoked',revoked_at=now() WHERE tenant_id=$1 AND location_id=$2 AND device_id=$3 AND status='active' RETURNING device_id",
      [authorization.tenantId, authorization.locationId, deviceId]
    );
    if (!result.rowCount) throw new DeviceRegistryError("DEVICE_NOT_ACTIVE", "No existe un dispositivo activo en esta sucursal.", 404);
    return { deviceId, status: "revoked" };
  });
  return context.json({ ok: true, ...device });
});

app.post("/api/catalog/sync", async context => {
  const env = context.env || {};
  const tenantId = env.CATALOG_SYNC_TENANT_ID;
  const locationId = env.CATALOG_SYNC_LOCATION_ID;
  if (!tenantId || !locationId || !env.CATALOG_SYNC_SECRET) {
    throw new CatalogSyncError("SYNC_NOT_CONFIGURED", "La sincronización del catálogo no está configurada.", 503);
  }
  await withTransaction(getPool(env), async client => {
    await client.query(
      "SELECT set_config('app.tenant_id',$1,true),set_config('app.location_id',$2,true)",
      [tenantId,locationId]
    );
    await assertTenantModule(client,tenantId,"catalog_basic");
  });
  const raw = await readBodyText(context, 1024 * 1024);
  const result = await applyCatalogSnapshot(getPool(env), {
    tenantId, locationId, rawBody: raw,
    timestamp: context.req.header("x-catalog-timestamp"),
    signature: context.req.header("x-catalog-signature"),
    secret: env.CATALOG_SYNC_SECRET
  });
  return context.json({ ok: true, ...result });
});

export default {
  async fetch(request, env, executionContext) {
    const pathname = new URL(request.url).pathname;
    if (pathname.startsWith("/api/") || pathname === "/healthz" || pathname === "/readyz") {
      return app.fetch(request, env, executionContext);
    }
    if (env?.ASSETS) return env.ASSETS.fetch(request);
    return new Response("Not Found", { status: 404, headers: { "cache-control": "no-store" } });
  },
  async scheduled(controller, env, executionContext) {
    executionContext.waitUntil(
      runScheduledWeatherIngestion(env, {
        now: new Date(controller.scheduledTime || Date.now())
      }).then(result => {
        console.log(JSON.stringify({
          event: "weather_ingestion_completed",
          targetCount: result.targetCount,
          processedCount: result.processedCount,
          insertedCount: result.insertedCount,
          duplicateCount: result.duplicateCount
        }));
      }).catch(error => {
        console.error(JSON.stringify({
          event: "weather_ingestion_failed",
          errorCode: typeof error?.code === "string" ? error.code : "WEATHER_INGESTION_FAILED"
        }));
      })
    );
  }
};
