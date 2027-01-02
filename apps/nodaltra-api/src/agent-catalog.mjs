import { Hono } from "hono";
import { createPgPool, withTransaction } from "./db.mjs";
import { requireUser } from "./auth.mjs";
import { AuthorizationError, authorizeScope } from "./authorization.mjs";
import { HttpInputError, scopeHeaders } from "./http.mjs";
import {
  getSpecialistAgentCatalog,
  getSpecialistAgentProfile
} from "../../../packages/nodaltra-intelligence-contracts/src/agent-specialist-registry.mjs";

const api = new Hono();
const CODE = /^[a-z][a-z0-9_.-]{1,63}$/;

async function withCatalogReadScope(context, handler) {
  const env = context.env || {};
  const user = await requireUser(context, env);
  const scope = scopeHeaders(context);
  if (!scope.tenantId || !scope.locationId) {
    throw new AuthorizationError("SCOPE_REQUIRED", "Selecciona una organización y sucursal antes de consultar el catálogo.", 400);
  }
  return withTransaction(createPgPool(env), async client => {
    const authorization = await authorizeScope(client, {
      userId: user.userId,
      tenantId: scope.tenantId,
      locationId: scope.locationId
    }, "agent.grant.read");
    return handler(authorization);
  });
}

/** Static server-authored catalog; reading it never creates a grant or starts an agent. */
api.get("/", context => withCatalogReadScope(context, authorization => context.json({
  schemaVersion: 1,
  tenantId: authorization.tenantId,
  locationId: authorization.locationId,
  grantCreation: "separate_owner_request_and_maker_checker_approval",
  defaultGrantsCreated: false,
  agents: getSpecialistAgentCatalog()
})));

api.get("/:agentId", context => withCatalogReadScope(context, authorization => {
  const agentId = context.req.param("agentId");
  if (!CODE.test(agentId || "")) {
    throw new HttpInputError("INVALID_AGENT_ID", "El identificador de especialidad no es válido.", 400);
  }
  const profile = getSpecialistAgentProfile(agentId);
  if (!profile) {
    return context.json({ error: "AGENT_PROFILE_NOT_FOUND" }, 404);
  }
  return context.json({
    schemaVersion: 1,
    tenantId: authorization.tenantId,
    locationId: authorization.locationId,
    defaultGrantsCreated: false,
    agent: profile
  });
}));

export default api;
