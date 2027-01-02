import { Hono } from "hono";
import { readAccessToken, requireOrigin, requireUser, setMfaSessionCookies, verifyAccessToken } from "./auth.mjs";

const api = new Hono();
api.use("*", async (context, next) => {
  await next();
  context.header("Cache-Control", "no-store, private");
  context.header("Pragma", "no-cache");
});

const FACTOR_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CODE = /^\d{6,8}$/;

export class MfaError extends Error {
  constructor(code, message, status = 400) {
    super(message);
    this.name = "MfaError";
    this.code = code;
    this.status = status;
  }
}

async function readSmallJson(context, maxBytes = 4096) {
  const length = Number(context.req.header("content-length") || 0);
  if (Number.isFinite(length) && length > maxBytes) {
    throw new MfaError("MFA_REQUEST_TOO_LARGE", "La solicitud excede el tamaño permitido.", 413);
  }
  const raw = await context.req.text();
  if (new TextEncoder().encode(raw).length > maxBytes) {
    throw new MfaError("MFA_REQUEST_TOO_LARGE", "La solicitud excede el tamaño permitido.", 413);
  }
  if (!raw) return {};
  let value;
  try { value = JSON.parse(raw); } catch { throw new MfaError("MFA_REQUEST_INVALID", "El cuerpo JSON no es válido."); }
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new MfaError("MFA_REQUEST_INVALID", "El cuerpo JSON debe ser un objeto.");
  }
  return value;
}


function providerConfig(env) {
  const base = env.SUPABASE_URL || env.NODALTRA_SUPABASE_URL;
  const apiKey = env.SUPABASE_ANON_KEY || env.SUPABASE_PUBLISHABLE_KEY;
  if (!base || !apiKey) throw new MfaError("MFA_PROVIDER_UNAVAILABLE", "La autenticación multifactor no está configurada.", 503);
  let url;
  try { url = new URL(base); } catch { throw new MfaError("MFA_PROVIDER_UNAVAILABLE", "La URL del proveedor MFA no es válida.", 503); }
  if (url.protocol !== "https:" && url.hostname !== "localhost" && url.hostname !== "127.0.0.1") {
    throw new MfaError("MFA_PROVIDER_UNAVAILABLE", "El proveedor MFA requiere HTTPS.", 503);
  }
  url.pathname = url.pathname.replace(/\/$/, "");
  return { base: url.toString().replace(/\/$/, ""), apiKey };
}

export async function mfaProviderRequest(env, accessToken, path, method = "GET", body) {
  const { base, apiKey } = providerConfig(env);
  const response = await fetch(base + "/auth/v1" + path, {
    method,
    headers: {
      apikey: apiKey,
      authorization: "Bearer " + accessToken,
      ...(body === undefined ? {} : { "content-type": "application/json" })
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const status = response.status === 401 ? 401 : response.status === 429 ? 429 : 502;
    const code = response.status === 429 ? "MFA_PROVIDER_RATE_LIMITED" :
      response.status === 401 ? "AUTH_SESSION_EXPIRED" : "MFA_PROVIDER_ERROR";
    throw new MfaError(code, response.status === 429
      ? "El proveedor MFA limitó temporalmente la solicitud."
      : response.status === 401
        ? "La sesión expiró. Inicia sesión de nuevo."
        : "No se pudo completar la operación MFA.", status);
  }
  return payload;
}

export function normalizeMfaFactors(payload) {
  const all = Array.isArray(payload?.all) ? payload.all : [
    ...(Array.isArray(payload?.totp) ? payload.totp : []),
    ...(Array.isArray(payload?.phone) ? payload.phone : [])
  ];
  return all.map(factor => ({
    id: factor.id,
    factorType: factor.factor_type,
    status: factor.status,
    friendlyName: factor.friendly_name || "",
    createdAt: factor.created_at || null,
    updatedAt: factor.updated_at || null
  })).filter(factor => typeof factor.id === "string" && factor.id.length > 0 && factor.factorType === "totp");
}

async function identity(context) {
  const env = context.env || {};
  const user = await requireUser(context, env);
  const token = readAccessToken(context);
  if (!token) throw new MfaError("AUTH_SESSION_REQUIRED", "Inicia sesión para administrar tu segundo factor.", 401);
  const verified = await verifyAccessToken(token, env);
  return { env, user, token, verified };
}

async function ownedFactor(env, token, factorId) {
  if (!FACTOR_ID.test(factorId || "")) throw new MfaError("MFA_FACTOR_NOT_FOUND", "El factor no existe.", 404);
  const factors = normalizeMfaFactors(await mfaProviderRequest(env, token, "/factors"));
  const factor = factors.find(item => item.id === factorId);
  if (!factor) throw new MfaError("MFA_FACTOR_NOT_FOUND", "El factor no existe en tu cuenta.", 404);
  return { factors, factor };
}

export function mfaRequiredForHighRisk(env) {
  return env.NODALTRA_REQUIRE_AAL2_FOR_HIGH_RISK === "true";
}

api.get("/status", async context => {
  try {
    const { env, token, verified } = await identity(context);
    const factors = normalizeMfaFactors(await mfaProviderRequest(env, token, "/factors"));
    const totp = factors.filter(factor => factor.factorType === "totp");
    return context.json({
      assuranceLevel: verified.assuranceLevel || "aal1",
      requiredForHighRisk: mfaRequiredForHighRisk(env),
      hasVerifiedFactor: totp.some(factor => factor.status === "verified"),
      factors: totp
    });
  } catch (error) {
    return context.json({ error: error.code || "MFA_STATUS_FAILED", message: error.message || "No se pudo leer el estado MFA." }, error.status || 401);
  }
});

api.post("/enroll", async context => {
  requireOrigin(context, context.env || {});
  try {
    const { env, token } = await identity(context);
    const body = await readSmallJson(context);
    const friendlyName = typeof body.friendlyName === "string" ? body.friendlyName.trim() : "NODALTRA authenticator";
    if (friendlyName.length < 3 || friendlyName.length > 48) throw new MfaError("MFA_FRIENDLY_NAME_INVALID", "El nombre del autenticador debe contener entre 3 y 48 caracteres.");
    const result = await mfaProviderRequest(env, token, "/factors", "POST", {
      factor_type: "totp",
      friendly_name: friendlyName
    });
    if (!result?.id || !result?.totp?.secret || !result?.totp?.qr_code) {
      throw new MfaError("MFA_ENROLLMENT_RESPONSE_INVALID", "El proveedor no devolvió los datos de enrolamiento esperados.", 502);
    }
    return context.json({
      factorId: result.id,
      factorType: "totp",
      friendlyName,
      qrCode: result.totp.qr_code,
      secret: result.totp.secret,
      uri: result.totp.uri || null,
      status: result.status || "unverified",
      expiresAt: result.expires_at || null
    }, 201);
  } catch (error) {
    return context.json({ error: error.code || "MFA_ENROLLMENT_FAILED", message: error.message || "No se pudo iniciar el enrolamiento MFA." }, error.status || 400);
  }
});

api.post("/:factorId/challenge", async context => {
  requireOrigin(context, context.env || {});
  try {
    const { env, token } = await identity(context);
    const factorId = context.req.param("factorId");
    await ownedFactor(env, token, factorId);
    const result = await mfaProviderRequest(env, token, "/factors/" + encodeURIComponent(factorId) + "/challenge", "POST", {});
    if (!result?.id) throw new MfaError("MFA_CHALLENGE_INVALID", "El proveedor no devolvió un desafío válido.", 502);
    return context.json({ factorId, challengeId: result.id, expiresAt: result.expires_at || null });
  } catch (error) {
    return context.json({ error: error.code || "MFA_CHALLENGE_FAILED", message: error.message || "No se pudo iniciar la verificación." }, error.status || 400);
  }
});

api.post("/:factorId/verify", async context => {
  requireOrigin(context, context.env || {});
  try {
    const { env, token } = await identity(context);
    const factorId = context.req.param("factorId");
    const body = await context.req.json().catch(() => ({}));
    const challengeId = typeof body.challengeId === "string" ? body.challengeId : "";
    const code = typeof body.code === "string" ? body.code.trim() : "";
    if (!/^[0-9a-f-]{8,64}$/i.test(challengeId) || !CODE.test(code)) {
      throw new MfaError("MFA_CHALLENGE_INPUT_INVALID", "El código o desafío no tiene un formato válido.");
    }
    const { factor } = await ownedFactor(env, token, factorId);
    if (factor.status === "verified" && !requiredForHighRisk(env)) {
      // Re-verifying a verified factor is still permitted to perform a step-up.
    }
    const result = await mfaProviderRequest(env, token, "/factors/" + encodeURIComponent(factorId) + "/verify", "POST", {
      challenge_id: challengeId,
      code
    });
    const session = result?.access_token && result?.refresh_token ? result :
      result?.session?.access_token && result?.session?.refresh_token ? result.session : null;
    if (!session) throw new MfaError("MFA_SESSION_MISSING", "El proveedor confirmó el factor pero no devolvió una sesión de nivel AAL2.", 502);
    const elevated = await verifyAccessToken(session.access_token, env);
    if (elevated.assuranceLevel !== "aal2") throw new MfaError("MFA_AAL2_NOT_CONFIRMED", "El proveedor no elevó la sesión a AAL2.", 502);
    setMfaSessionCookies(context, session, elevated);
    return context.json({ ok: true, assuranceLevel: elevated.assuranceLevel, factorId });
  } catch (error) {
    return context.json({ error: error.code || "MFA_VERIFY_FAILED", message: error.message || "No se pudo verificar el segundo factor." }, error.status || 400);
  }
});

api.delete("/:factorId", async context => {
  requireOrigin(context, context.env || {});
  try {
    const { env, token, verified } = await identity(context);
    const factorId = context.req.param("factorId");
    const body = await context.req.json().catch(() => ({}));
    if (body.confirm !== "REMOVE") {
      throw new MfaError("MFA_REMOVAL_CONFIRMATION_REQUIRED", "Confirma explícitamente el retiro del autenticador.", 400);
    }
    const { factors, factor } = await ownedFactor(env, token, factorId);
    const verifiedTotp = factors.filter(item => item.factorType === "totp" && item.status === "verified");
    if (mfaRequiredForHighRisk(env) && factor.status === "verified" && verifiedTotp.length <= 1) {
      throw new MfaError("MFA_LAST_FACTOR_REQUIRED", "No puedes retirar el último autenticador mientras AAL2 sea obligatorio.", 409);
    }
    if (mfaRequiredForHighRisk(env) && verified.assuranceLevel !== "aal2") {
      throw new MfaError("MFA_STEP_UP_REQUIRED", "Confirma tu segundo factor antes de retirar un autenticador.", 403);
    }
    await mfaProviderRequest(env, token, "/factors/" + encodeURIComponent(factorId), "DELETE");
    return context.json({ ok: true, factorId, removed: true });
  } catch (error) {
    return context.json({ error: error.code || "MFA_UNENROLL_FAILED", message: error.message || "No se pudo retirar el autenticador." }, error.status || 400);
  }
});

export default api;
