import { createRemoteJWKSet, jwtVerify } from "jose";

const ACCESS_COOKIE = "__Host-nodaltra_access";
const REFRESH_COOKIE = "__Host-nodaltra_refresh";
const ACCESS_MAX_AGE = 15 * 60;
const REFRESH_MAX_AGE = 30 * 24 * 60 * 60;
const jwksByIssuer = new Map();

export class AuthError extends Error {
  constructor(code, message, status = 401) {
    super(message);
    this.name = "AuthError";
    this.code = code;
    this.status = status;
  }
}

const cleanUrl = value => String(value || "").replace(/\/+$/, "");
const authBase = env => cleanUrl(env.SUPABASE_URL) + "/auth/v1";

function getJwks(env) {
  const base = cleanUrl(env.SUPABASE_URL);
  if (!base || !env.SUPABASE_PUBLISHABLE_KEY) {
    throw new AuthError("AUTH_PROVIDER_NOT_CONFIGURED", "La autenticación pública no está configurada.", 503);
  }
  const issuer = base + "/auth/v1";
  if (!jwksByIssuer.has(issuer)) jwksByIssuer.set(issuer, createRemoteJWKSet(new URL(issuer + "/.well-known/jwks.json")));
  return { issuer, jwks: jwksByIssuer.get(issuer) };
}

export function parseCookies(header = "") {
  const values = new Map();
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index <= 0) continue;
    try { values.set(part.slice(0, index).trim(), decodeURIComponent(part.slice(index + 1).trim())); } catch {}
  }
  return values;
}

export function readAccessToken(request) {
  const bearer = request.headers.get("authorization") || "";
  if (/^Bearer\s+/i.test(bearer)) return bearer.replace(/^Bearer\s+/i, "").trim();
  return parseCookies(request.headers.get("cookie") || "").get(ACCESS_COOKIE) || null;
}

export function readRefreshToken(request) {
  return parseCookies(request.headers.get("cookie") || "").get(REFRESH_COOKIE) || null;
}

export async function verifyAccessToken(token, env) {
  if (typeof token !== "string" || token.length < 40 || token.length > 8192) {
    throw new AuthError("AUTHENTICATION_REQUIRED", "Inicia sesión para continuar.");
  }
  const { issuer, jwks } = getJwks(env);
  let verified;
  try {
    verified = await jwtVerify(token, jwks, { issuer, audience: "authenticated", algorithms: ["ES256", "RS256"] });
  } catch {
    throw new AuthError("AUTHENTICATION_REQUIRED", "La sesión no es válida o expiró.");
  }
  const subject = verified.payload.sub;
  if (typeof subject !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(subject)) {
    throw new AuthError("AUTHENTICATION_REQUIRED", "La identidad de la sesión no es válida.");
  }
  return {
    userId: subject,
    email: typeof verified.payload.email === "string" ? verified.payload.email : null,
    displayName: typeof verified.payload.user_metadata?.full_name === "string"
      ? verified.payload.user_metadata.full_name
      : (typeof verified.payload.email === "string" ? verified.payload.email : "Usuario"),
    authMethods: Array.isArray(verified.payload.amr) ? verified.payload.amr : [],
    assuranceLevel: verified.payload.aal === "aal2" ? "aal2" : "aal1"
  };
}

async function authRequest(env, path, body, accessToken = null) {
  getJwks(env);
  const headers = { apikey: env.SUPABASE_PUBLISHABLE_KEY, "content-type": "application/json" };
  if (accessToken) headers.authorization = "Bearer " + accessToken;
  const response = await fetch(authBase(env) + path, { method: "POST", headers, body: JSON.stringify(body) });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 429) throw new AuthError("AUTH_RATE_LIMITED", "El proveedor de identidad limitó temporalmente los intentos.", 429);
    if (response.status === 400 || response.status === 401) throw new AuthError("INVALID_CREDENTIALS", "Las credenciales no son válidas o la sesión expiró.", 401);
    throw new AuthError("AUTH_PROVIDER_ERROR", "El proveedor de identidad no pudo completar la solicitud.", 503);
  }
  return result;
}

function appendCookie(context, name, value, maxAge) {
  context.header("Set-Cookie", name + "=" + encodeURIComponent(value) +
    "; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=" + maxAge, { append: true });
}

export function clearAuthCookies(context) {
  for (const name of [ACCESS_COOKIE, REFRESH_COOKIE]) {
    context.header("Set-Cookie", name + "=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT", { append: true });
  }
}

export async function login(context, env, { email, password }) {
  if (typeof email !== "string" || email.trim().length < 3 || email.length > 254 ||
      typeof password !== "string" || password.length < 1 || password.length > 128) {
    throw new AuthError("INVALID_CREDENTIALS", "Las credenciales no son válidas.", 401);
  }
  const result = await authRequest(env, "/token?grant_type=password", {
    email: email.trim().toLowerCase(), password
  });
  if (!result.access_token || !result.refresh_token) throw new AuthError("AUTH_PROVIDER_ERROR", "El proveedor no devolvió una sesión válida.", 503);
  const identity = await verifyAccessToken(result.access_token, env);
  const age = Math.min(ACCESS_MAX_AGE, Math.max(60, Number(result.expires_in) || ACCESS_MAX_AGE));
  appendCookie(context, ACCESS_COOKIE, result.access_token, age);
  appendCookie(context, REFRESH_COOKIE, result.refresh_token, REFRESH_MAX_AGE);
  return { ok: true, expiresIn: age, user: { id: identity.userId, email: identity.email, displayName: identity.displayName } };
}

/** Create an account through Supabase Auth. Membership is still granted only by accepting a valid, email-bound invitation. */
export async function signUpWithEmail(env, { email, password, displayName }) {
  const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail) || normalizedEmail.length > 254) {
    throw new AuthError("INVALID_SIGNUP", "Indica un correo electrónico válido.", 400);
  }
  if (typeof password !== "string" || password.length < 12 || password.length > 128) {
    throw new AuthError("INVALID_SIGNUP", "La contraseña debe tener entre 12 y 128 caracteres.", 400);
  }
  const name = typeof displayName === "string" ? displayName.normalize("NFC").replace(/\s+/g, " ").trim().slice(0, 160) : "";
  const base = cleanUrl(env?.APP_ORIGIN);
  let redirectTo;
  try {
    const origin = new URL(base);
    if (origin.protocol !== "https:" || origin.origin !== base) throw new Error("Invalid application origin");
    redirectTo = new URL("/campo", origin).toString();
  } catch {
    throw new AuthError("AUTH_PROVIDER_NOT_CONFIGURED", "El origen de confirmación no está configurado correctamente.", 503);
  }
  getJwks(env);
  let response;
  try {
    response = await fetch(authBase(env) + "/signup?redirect_to=" + encodeURIComponent(redirectTo), {
      method: "POST",
      headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, "content-type": "application/json" },
      body: JSON.stringify({
        email: normalizedEmail,
        password,
        data: name ? { full_name: name } : {}
      })
    });
  } catch {
    throw new AuthError("AUTH_PROVIDER_UNAVAILABLE", "No se pudo conectar con el servicio de registro. Intenta más tarde.", 503);
  }
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 429) throw new AuthError("AUTH_RATE_LIMITED", "El proveedor de identidad limitó temporalmente los registros.", 429);
    if (response.status >= 500) throw new AuthError("AUTH_PROVIDER_ERROR", "El proveedor de identidad no pudo completar el registro.", 503);
    throw new AuthError("SIGNUP_REJECTED", "No se pudo iniciar el registro. Revisa el correo y la contraseña o entra si ya tienes una cuenta.", 400);
  }
  const user = result?.user || result;
  if (!user?.id) throw new AuthError("AUTH_PROVIDER_ERROR", "El proveedor no devolvió una cuenta válida.", 503);
  // Never create a NODALTRA session from sign-up. A separate email confirmation
  // must happen before login and before the invitation can be consumed.
  if (result?.session || result?.access_token || result?.refresh_token || user.email_confirmed_at) {
    throw new AuthError("EMAIL_CONFIRMATION_REQUIRED", "El proyecto Supabase debe exigir confirmación de correo antes de permitir el alta.", 503);
  }
  return { ok: true, confirmationRequired: true, email: normalizedEmail };
}

/**
 * Sends a password recovery email without revealing whether the email is registered.
 * The redirect is pinned to this Worker's own /campo route; clients cannot supply
 * an arbitrary redirect destination.
 */
export async function requestPasswordRecovery(env, email) {
  if (typeof email !== "string" || email.trim().length < 3 || email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    throw new AuthError("INVALID_RECOVERY_EMAIL", "Escribe un correo electrónico válido.", 422);
  }
  getJwks(env);
  let redirectTo;
  try {
    redirectTo = new URL("/campo", cleanUrl(env.APP_ORIGIN)).toString();
  } catch {
    throw new AuthError("ORIGIN_NOT_CONFIGURED", "APP_ORIGIN no está configurado.", 503);
  }
  const response = await fetch(
    authBase(env) + "/recover?redirect_to=" + encodeURIComponent(redirectTo),
    {
      method: "POST",
      headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, "content-type": "application/json" },
      body: JSON.stringify({ email: email.trim().toLowerCase() })
    }
  );
  if (!response.ok) {
    if (response.status === 429) throw new AuthError("AUTH_RATE_LIMITED", "Demasiados intentos. Espera antes de solicitar otro correo.", 429);
    throw new AuthError("AUTH_PROVIDER_ERROR", "No se pudo solicitar la recuperación. Intenta nuevamente más tarde.", 503);
  }
  return { ok: true };
}

/**
 * Completes a recovery using the short-lived access token delivered by Supabase.
 * Recovery links arrive as a URL fragment; the client strips that fragment before
 * making this request. Only OTP-authenticated tokens may enter this path.
 */
export async function completePasswordRecovery(env, { accessToken, password }) {
  if (typeof password !== "string" || password.length < 12 || password.length > 128) {
    throw new AuthError("WEAK_PASSWORD", "La contraseña debe tener entre 12 y 128 caracteres.", 422);
  }
  if (typeof accessToken !== "string" || accessToken.length < 40 || accessToken.length > 8192) {
    throw new AuthError("RECOVERY_SESSION_INVALID", "El enlace de recuperación no es válido o ya expiró.", 401);
  }
  const identity = await verifyAccessToken(accessToken, env);
  if (!identity.authMethods.some(method => method?.method === "otp")) {
    throw new AuthError("RECOVERY_SESSION_REQUIRED", "Este enlace no corresponde a una recuperación de contraseña. Solicita uno nuevo.", 403);
  }

  const headers = {
    apikey: env.SUPABASE_PUBLISHABLE_KEY,
    authorization: "Bearer " + accessToken,
    "content-type": "application/json"
  };
  const response = await fetch(authBase(env) + "/user", {
    method: "PUT",
    headers,
    body: JSON.stringify({ password })
  });
  if (!response.ok) {
    if (response.status === 429) throw new AuthError("AUTH_RATE_LIMITED", "Demasiados intentos. Espera antes de volver a intentarlo.", 429);
    if (response.status === 422) throw new AuthError("WEAK_PASSWORD", "Supabase rechazó la contraseña. Usa una contraseña más larga y distinta a las anteriores.", 422);
    if (response.status === 400 || response.status === 401) throw new AuthError("RECOVERY_SESSION_INVALID", "El enlace de recuperación no es válido o ya expiró. Solicita uno nuevo.", 401);
    throw new AuthError("AUTH_PROVIDER_ERROR", "El proveedor de identidad no pudo actualizar la contraseña.", 503);
  }

  // A recovery link can be copied or exposed. Revoke refresh-token sessions after
  // the password change; the user signs in again with the new password.
  try {
    await fetch(authBase(env) + "/logout?scope=global", {
      method: "POST",
      headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, authorization: "Bearer " + accessToken }
    });
  } catch {}
  return { ok: true };
}

export async function refresh(context, env, refreshToken) {
  if (typeof refreshToken !== "string" || refreshToken.length < 20 || refreshToken.length > 8192) {
    throw new AuthError("AUTHENTICATION_REQUIRED", "La sesión expiró. Inicia sesión nuevamente.");
  }
  const result = await authRequest(env, "/token?grant_type=refresh_token", { refresh_token: refreshToken });
  if (!result.access_token || !result.refresh_token) throw new AuthError("AUTHENTICATION_REQUIRED", "La sesión expiró. Inicia sesión nuevamente.");
  await verifyAccessToken(result.access_token, env);
  const age = Math.min(ACCESS_MAX_AGE, Math.max(60, Number(result.expires_in) || ACCESS_MAX_AGE));
  appendCookie(context, ACCESS_COOKIE, result.access_token, age);
  appendCookie(context, REFRESH_COOKIE, result.refresh_token, REFRESH_MAX_AGE);
  return { ok: true, expiresIn: age };
}

export async function logout(context, env, accessToken, refreshToken = null) {
  let activeAccessToken = accessToken;
  if (!activeAccessToken && refreshToken && env.SUPABASE_URL && env.SUPABASE_PUBLISHABLE_KEY) {
    try {
      const refreshed = await authRequest(env, "/token?grant_type=refresh_token", { refresh_token: refreshToken });
      activeAccessToken = refreshed.access_token || null;
    } catch {}
  }
  if (activeAccessToken && env.SUPABASE_URL && env.SUPABASE_PUBLISHABLE_KEY) {
    try {
      await fetch(authBase(env) + "/logout", {
        method: "POST",
        headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, authorization: "Bearer " + activeAccessToken }
      });
    } catch {}
  }
  clearAuthCookies(context);
  return { ok: true };
}

export async function requireUser(context, env) {
  return verifyAccessToken(readAccessToken(context.req.raw), env);
}

/** Verify email ownership against Supabase Auth before accepting email-bound invitations. */
export async function requireVerifiedEmail(context, env, identity) {
  const token = readAccessToken(context.req.raw);
  if (!token || !env?.SUPABASE_URL || !env?.SUPABASE_PUBLISHABLE_KEY) {
    throw new AuthError("EMAIL_VERIFICATION_UNAVAILABLE", "No se pudo verificar el correo de la sesión.", 503);
  }
  let response;
  try {
    response = await fetch(authBase(env) + "/user", {
      method: "GET",
      headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, authorization: "Bearer " + token }
    });
  } catch {
    throw new AuthError("EMAIL_VERIFICATION_UNAVAILABLE", "No se pudo verificar el correo con el proveedor de identidad.", 503);
  }
  if (!response.ok) throw new AuthError("EMAIL_VERIFICATION_UNAVAILABLE", "No se pudo verificar el correo con el proveedor de identidad.", 503);
  const profile = await response.json().catch(() => ({}));
  const verifiedEmail = typeof profile.email === "string" ? profile.email.trim().toLowerCase() : "";
  if (!profile.email_confirmed_at || !verifiedEmail || verifiedEmail !== String(identity?.email || "").trim().toLowerCase()) {
    throw new AuthError("EMAIL_NOT_VERIFIED", "Confirma el correo de la cuenta que recibió la invitación antes de aceptarla.", 403);
  }
  return verifiedEmail;
}

export function requireOrigin(context, env) {
  const expected = typeof env.APP_ORIGIN === "string" ? env.APP_ORIGIN.replace(/\/+$/, "") : "";
  if (!expected) throw new AuthError("ORIGIN_NOT_CONFIGURED", "APP_ORIGIN no está configurado.", 503);
  if ((context.req.header("origin") || "") !== expected) {
    throw new AuthError("ORIGIN_REJECTED", "El origen de la solicitud no está permitido.", 403);
  }
}
/** Optionally require a verified Supabase MFA session for high-risk mutations. */
export function assertHighRiskAal2(identity, env = {}) {
  if (env.NODALTRA_REQUIRE_AAL2_FOR_HIGH_RISK !== "true") return;
  if (identity?.assuranceLevel !== "aal2") {
    throw new AuthError("MFA_STEP_UP_REQUIRED", "Confirma un segundo factor de autenticación para completar esta acción.", 403);
  }
}

export function normalizeMfaFactors(value) {
  const source = Array.isArray(value) ? value : Array.isArray(value?.factors) ? value.factors : Array.isArray(value?.all) ? value.all : [];
  return source.filter(factor => factor && typeof factor.id === "string" && ["totp", "phone"].includes(factor.factor_type))
    .map(factor => ({
      id: factor.id,
      factorType: factor.factor_type,
      status: factor.status === "verified" ? "verified" : "unverified",
      friendlyName: typeof factor.friendly_name === "string" ? factor.friendly_name.slice(0, 64) : (factor.factor_type === "phone" && typeof factor.phone === "string" ? factor.phone.slice(0, 40) : "Autenticador"),
      createdAt: typeof factor.created_at === "string" ? factor.created_at : null
    }));
}


export function validateMfaCode(code) {
  return typeof code === "string" && /^\d{6}$/.test(code.trim());
}


export async function mfaProviderRequest(env, accessToken, path, { method = "GET", body } = {}) {
  getJwks(env);
  if (typeof accessToken !== "string" || accessToken.length < 40 || accessToken.length > 8192) {
    throw new AuthError("AUTHENTICATION_REQUIRED", "Inicia sesión para administrar la autenticación multifactor.", 401);
  }
  const factorId = "[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}";
  const expectedMethod = path === "/user" ? "GET"
    : path === "/factors" ? "POST"
    : new RegExp("^/factors/" + factorId + "/(?:challenge|verify)$","i").test(path) ? "POST"
    : new RegExp("^/factors/" + factorId + "$","i").test(path) ? "DELETE"
    : null;
  if (!expectedMethod || method !== expectedMethod || path.includes("..") || path.includes("?")) {
    throw new AuthError("MFA_REQUEST_INVALID", "La operación MFA solicitada no es válida.", 400);
  }
  let response;
  try {
    response = await fetch(authBase(env) + path, {
      method,
      headers: {
        apikey: env.SUPABASE_PUBLISHABLE_KEY,
        authorization: "Bearer " + accessToken,
        "content-type": "application/json"
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) })
    });
  } catch {
    throw new AuthError("AUTH_PROVIDER_UNAVAILABLE", "No se pudo conectar con el servicio de autenticación. Intenta nuevamente.", 503);
  }
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 429) throw new AuthError("AUTH_RATE_LIMITED", "Demasiados intentos. Espera antes de volver a intentarlo.", 429);
    if (response.status === 401) throw new AuthError("MFA_SESSION_INVALID", "La sesión de autenticación expiró. Inicia sesión nuevamente.", 401);
    if (response.status === 403) throw new AuthError("MFA_STEP_UP_REQUIRED", "Verifica tu segundo factor antes de cambiar los autenticadores.", 403);
    if (response.status === 404) throw new AuthError("MFA_FACTOR_NOT_FOUND", "El autenticador ya no existe o no pertenece a esta cuenta.", 404);
    if (response.status === 400 || response.status === 422) {
      throw new AuthError(method === "POST" && path.endsWith("/verify") ? "MFA_CODE_INVALID" : "MFA_REQUEST_REJECTED",
        method === "POST" && path.endsWith("/verify")
          ? "El código no es válido o venció. Comprueba tu app autenticadora e inténtalo otra vez."
          : "Supabase rechazó la operación de autenticación multifactor.", 422);
    }
    throw new AuthError("AUTH_PROVIDER_ERROR", "El proveedor de identidad no pudo completar la operación MFA.", 503);
  }
  return result;
}


export async function readMfaFactors(env, accessToken) {
  // GoTrue exposes the authenticated user's factors through GET /user;
  // supabase-js listFactors() derives its all/totp collections from user.factors.
  const response = await mfaProviderRequest(env, accessToken, "/user");
  return normalizeMfaFactors(response);
}


export async function getMfaStatus(context, env) {
  const identity = await requireUser(context, env);
  const token = readAccessToken(context.req.raw);
  const factors = await readMfaFactors(env, token);
  const verified = factors.filter(factor => factor.status === "verified");
  return {
    assuranceLevel: identity.assuranceLevel,
    factors,
    verifiedFactorCount: verified.length,
    unverifiedFactorCount: factors.length - verified.length,
    needsChallenge: verified.length > 0 && identity.assuranceLevel !== "aal2",
    requiresAal2ForSensitiveActions: env.NODALTRA_REQUIRE_AAL2_FOR_HIGH_RISK === "true",
    requiresEnrollment: env.NODALTRA_REQUIRE_AAL2_FOR_HIGH_RISK === "true" && verified.length === 0,
    maxFactors: 2
  };
}


export async function beginMfaEnrollment(context, env, friendlyName) {
  const identity = await requireUser(context, env);
  const token = readAccessToken(context.req.raw);
  const factors = await readMfaFactors(env, token);
  if (factors.some(factor => factor.status === "unverified")) {
    throw new AuthError("MFA_PENDING_ENROLLMENT", "Termina o elimina el enrolamiento pendiente antes de iniciar otro.", 409);
  }
  if (factors.length >= 2) {
    throw new AuthError("MFA_FACTOR_LIMIT", "Mantén como máximo dos autenticadores: uno principal y otro de respaldo.", 409);
  }
  if (factors.some(factor => factor.status === "verified") && identity.assuranceLevel !== "aal2") {
    throw new AuthError("MFA_STEP_UP_REQUIRED", "Verifica tu autenticador actual antes de agregar otro.", 403);
  }
  const label = typeof friendlyName === "string" ? friendlyName.trim().replace(/\s+/g, " ") : "";
  if (!label || label.length > 64) {
    throw new AuthError("MFA_FRIENDLY_NAME_INVALID", "Escribe un nombre de hasta 64 caracteres para reconocer este dispositivo.", 422);
  }
  const result = await mfaProviderRequest(env, token, "/factors", {
    method: "POST",
    body: { factor_type: "totp", friendly_name: label }
  });
  if (typeof result.id !== "string" || !result.totp ||
      typeof result.totp.qr_code !== "string" || typeof result.totp.secret !== "string") {
    throw new AuthError("AUTH_PROVIDER_ERROR", "Supabase no devolvió los datos del autenticador TOTP.", 503);
  }
  return {
    factor: {
      id: result.id,
      factorType: "totp",
      friendlyName: label,
      status: "unverified",
      qrCode: result.totp.qr_code,
      secret: result.totp.secret,
      uri: typeof result.totp.uri === "string" ? result.totp.uri : null
    }
  };
}


export async function verifyMfaFactor(context, env, { factorId, code, purpose = "challenge" }) {
  const identity = await requireUser(context, env);
  const token = readAccessToken(context.req.raw);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(factorId || "")) {
    throw new AuthError("MFA_FACTOR_INVALID", "El autenticador seleccionado no es válido.", 422);
  }
  if (!validateMfaCode(code)) {
    throw new AuthError("MFA_CODE_INVALID", "Escribe los seis dígitos de tu app autenticadora.", 422);
  }
  if (!["challenge", "enroll"].includes(purpose)) {
    throw new AuthError("MFA_PURPOSE_INVALID", "La finalidad de verificación no es válida.", 422);
  }
  const factors = await readMfaFactors(env, token);
  const factor = factors.find(item => item.id === factorId);
  if (!factor || (purpose === "challenge" && factor.status !== "verified") ||
      (purpose === "enroll" && factor.status !== "unverified")) {
    throw new AuthError("MFA_FACTOR_NOT_AVAILABLE", "El autenticador ya no está disponible para este paso.", 409);
  }
  if (purpose === "enroll" && factors.some(item => item.status === "verified") && identity.assuranceLevel !== "aal2") {
    throw new AuthError("MFA_STEP_UP_REQUIRED", "Verifica tu autenticador actual antes de agregar otro.", 403);
  }
  const challenge = await mfaProviderRequest(env, token, "/factors/" + encodeURIComponent(factorId) + "/challenge", {
    method: "POST",
    body: {}
  });
  if (typeof challenge.id !== "string") {
    throw new AuthError("AUTH_PROVIDER_ERROR", "Supabase no generó un desafío de autenticación válido.", 503);
  }
  const verified = await mfaProviderRequest(env, token, "/factors/" + encodeURIComponent(factorId) + "/verify", {
    method: "POST",
    body: { challenge_id: challenge.id, code: code.trim() }
  });
  const accessToken = verified.access_token || verified.session?.access_token;
  const refreshToken = verified.refresh_token || verified.session?.refresh_token;
  if (typeof accessToken !== "string" || typeof refreshToken !== "string") {
    throw new AuthError("AUTH_PROVIDER_ERROR", "La verificación no devolvió una sesión renovada.", 503);
  }
  const upgradedIdentity = await verifyAccessToken(accessToken, env);
  if (upgradedIdentity.assuranceLevel !== "aal2") {
    throw new AuthError("MFA_UPGRADE_FAILED", "El proveedor no confirmó el nivel de autenticación AAL2.", 503);
  }
  const age = Math.min(ACCESS_MAX_AGE, Math.max(60, Number(verified.expires_in) || ACCESS_MAX_AGE));
  appendCookie(context, ACCESS_COOKIE, accessToken, age);
  appendCookie(context, REFRESH_COOKIE, refreshToken, REFRESH_MAX_AGE);
  return { ok: true, assuranceLevel: "aal2", factorId };
}


export async function unenrollMfaFactor(context, env, factorId) {
  const identity = await requireUser(context, env);
  const token = readAccessToken(context.req.raw);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(factorId || "")) {
    throw new AuthError("MFA_FACTOR_INVALID", "El autenticador seleccionado no es válido.", 422);
  }
  const factors = await readMfaFactors(env, token);
  const factor = factors.find(item => item.id === factorId);
  if (!factor) throw new AuthError("MFA_FACTOR_NOT_FOUND", "El autenticador no pertenece a esta cuenta.", 404);
  const verifiedCount = factors.filter(item => item.status === "verified").length;
  if (factor.status === "verified" && identity.assuranceLevel !== "aal2") {
    throw new AuthError("MFA_STEP_UP_REQUIRED", "Verifica tu segundo factor antes de retirar un autenticador.", 403);
  }
  if (factor.status === "verified" && verifiedCount <= 1 && env.NODALTRA_REQUIRE_AAL2_FOR_HIGH_RISK === "true") {
    throw new AuthError("MFA_BACKUP_REQUIRED", "Registra y verifica un segundo autenticador antes de retirar el último factor.", 409);
  }
  await mfaProviderRequest(env, token, "/factors/" + encodeURIComponent(factorId), { method: "DELETE" });
  if (factor.status === "verified") {
    // Discard the AAL2 cookie after changing the factor set; sign in again against the new factor state.
    await logout(context, env, token, null);
    return { ok: true, signedOut: true };
  }
  return { ok: true, signedOut: false };
}

async function authRequest(env, path, body, accessToken = null) {
  getJwks(env);
  const headers = { apikey: env.SUPABASE_PUBLISHABLE_KEY, "content-type": "application/json" };
  if (accessToken) headers.authorization = "Bearer " + accessToken;
  const response = await fetch(authBase(env) + path, { method: "POST", headers, body: JSON.stringify(body) });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 429) throw new AuthError("AUTH_RATE_LIMITED", "El proveedor de identidad limitó temporalmente los intentos.", 429);
    if (response.status === 400 || response.status === 401) throw new AuthError("INVALID_CREDENTIALS", "Las credenciales no son válidas o la sesión expiró.", 401);
    throw new AuthError("AUTH_PROVIDER_ERROR", "El proveedor de identidad no pudo completar la solicitud.", 503);
  }
  return result;
}

function appendCookie(context, name, value, maxAge) {
  context.header("Set-Cookie", name + "=" + encodeURIComponent(value) +
    "; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=" + maxAge, { append: true });
}

/** Persist the verified Supabase session returned by a successful MFA verify call. */
export function setMfaSessionCookies(context, session, env = {}) {
  const accessToken = session?.access_token;
  const refreshToken = session?.refresh_token;
  if (typeof accessToken !== "string" || !accessToken || typeof refreshToken !== "string" || !refreshToken) {
    throw new AuthError("MFA_SESSION_MISSING", "El proveedor no devolvió una sesión verificada.", 502);
  }
  const accessName = typeof ACCESS_COOKIE === "string" ? ACCESS_COOKIE : "nodaltra_access";
  const refreshName = typeof REFRESH_COOKIE === "string" ? REFRESH_COOKIE : "nodaltra_refresh";
  const accessAge = Number.isFinite(ACCESS_MAX_AGE) ? ACCESS_MAX_AGE : 900;
  const refreshAge = Number.isFinite(REFRESH_MAX_AGE) ? REFRESH_MAX_AGE : 2592000;
  const secure = env.COOKIE_SECURE === "false" ? "" : "; Secure";
  const sameSite = env.AUTH_COOKIE_SAMESITE === "Strict" ? "Strict" : "Lax";
  const appendCookie = (name, value, maxAge) => {
    context.header(
      "Set-Cookie",
      name + "=" + encodeURIComponent(value) + "; Max-Age=" + maxAge +
        "; Path=/; HttpOnly; SameSite=" + sameSite + secure,
      { append: true }
    );
  };
  appendCookie(accessName, accessToken, accessAge);
  appendCookie(refreshName, refreshToken, refreshAge);
}
