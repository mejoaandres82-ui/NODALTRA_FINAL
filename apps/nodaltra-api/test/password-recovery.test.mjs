import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { app } from "../src/index.mjs";
import { completePasswordRecovery, requestPasswordRecovery } from "../src/auth.mjs";

const allowRateLimit = { limit: async () => ({ success: true }) };
const requestWithTestRateLimits = (input, init = {}, env = {}) => app.request(input, init, {
  AUTH_LOGIN_LIMITER: allowRateLimit,
  MUTATION_LIMITER: allowRateLimit,
  ...env
});

const makeToken = async ({ issuer, method = "otp" }) => {
  const { publicKey, privateKey } = await generateKeyPair("ES256");
  const kid = randomUUID();
  const jwk = await exportJWK(publicKey);
  Object.assign(jwk, { kid, alg: "ES256", use: "sig" });
  const subject = randomUUID();
  const token = await new SignJWT({
    email: "owner@example.com",
    amr: [{ method }]
  })
    .setProtectedHeader({ alg: "ES256", kid })
    .setIssuer(issuer)
    .setAudience("authenticated")
    .setSubject(subject)
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(privateKey);
  return { token, jwk, subject };
};

test("la solicitud de recuperación fija el callback a APP_ORIGIN/campo y normaliza el correo", async () => {
  const originalFetch = globalThis.fetch;
  const env = {
    SUPABASE_URL: "https://recovery-request.example.com",
    SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
    APP_ORIGIN: "https://nodaltra.example.com"
  };
  let observedUrl = "";
  let observedHeaders;
  let observedBody;
  globalThis.fetch = async (url, init = {}) => {
    observedUrl = String(url);
    observedHeaders = new Headers(init.headers || {});
    observedBody = JSON.parse(init.body);
    return new Response("{}", { status: 200, headers: { "content-type": "application/json" } });
  };
  try {
    await requestPasswordRecovery(env, " Owner@Example.com ");
    const parsed = new URL(observedUrl);
    assert.equal(parsed.origin, env.SUPABASE_URL);
    assert.equal(parsed.pathname, "/auth/v1/recover");
    assert.equal(parsed.searchParams.get("redirect_to"), "https://nodaltra.example.com/campo");
    assert.equal(observedHeaders.get("apikey"), env.SUPABASE_PUBLISHABLE_KEY);
    assert.deepEqual(observedBody, { email: "owner@example.com" });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("la solicitud de recuperación no enumera cuentas y usa el rate limiter de login", async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  const keys = [];
  globalThis.fetch = async () => {
    calls += 1;
    return new Response("{}", { status: 200 });
  };
  try {
    const response = await requestWithTestRateLimits("/api/auth/password-recovery/request", {
      method: "POST",
      headers: {
        origin: "https://nodaltra.example.com",
        "cf-connecting-ip": "203.0.113.20",
        "content-type": "application/json"
      },
      body: JSON.stringify({ email: "owner@example.com" })
    }, {
      APP_ORIGIN: "https://nodaltra.example.com",
      SUPABASE_URL: "https://recovery-api.example.com",
      SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
      AUTH_LOGIN_LIMITER: {
        limit: async ({ key }) => { keys.push(key); return { success: true }; }
      }
    });
    assert.equal(response.status, 200);
    assert.match((await response.json()).message, /Si la cuenta existe/);
    assert.equal(calls, 1);
    assert.deepEqual(keys, ["auth-login:203.0.113.20"]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("la solicitud de recuperación rechaza un Origin externo", async () => {
  const response = await requestWithTestRateLimits("/api/auth/password-recovery/request", {
    method: "POST",
    headers: { origin: "https://attacker.invalid", "content-type": "application/json" },
    body: JSON.stringify({ email: "owner@example.com" })
  }, { APP_ORIGIN: "https://nodaltra.example.com" });
  assert.equal(response.status, 403);
  assert.equal((await response.json()).error, "ORIGIN_REJECTED");
});

test("el flujo de recuperación exige una contraseña de al menos 12 caracteres", async () => {
  await assert.rejects(
    () => completePasswordRecovery({
      SUPABASE_URL: "https://recovery-password.example.com",
      SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test"
    }, { accessToken: "unused", password: "too-short" }),
    { code: "WEAK_PASSWORD", status: 422 }
  );
});

test("solo un token OTP válido permite actualizar contraseña y revoca sesiones", async () => {
  const originalFetch = globalThis.fetch;
  const supabaseUrl = "https://recovery-otp-success.example.com";
  const issuer = supabaseUrl + "/auth/v1";
  const { token, jwk } = await makeToken({ issuer });
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    const href = String(url);
    calls.push({ url: href, method: init.method || "GET", headers: new Headers(init.headers || {}) });
    if (href === issuer + "/.well-known/jwks.json") {
      return new Response(JSON.stringify({ keys: [jwk] }), { status: 200, headers: { "content-type": "application/json", "cache-control": "public, max-age=300" } });
    }
    if (href === issuer + "/user" && init.method === "PUT") {
      assert.deepEqual(JSON.parse(init.body), { password: "A-new-strong-password-2026!" });
      return new Response(JSON.stringify({ id: "user-id" }), { status: 200, headers: { "content-type": "application/json" } });
    }
    if (href === issuer + "/logout?scope=global" && init.method === "POST") {
      return new Response(null, { status: 204 });
    }
    throw new Error("Unexpected recovery request: " + href);
  };
  try {
    const result = await completePasswordRecovery({
      SUPABASE_URL: supabaseUrl,
      SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test"
    }, { accessToken: token, password: "A-new-strong-password-2026!" });
    assert.deepEqual(result, { ok: true });
    assert.equal(calls.some(call => call.url === issuer + "/user" && call.method === "PUT"), true);
    assert.equal(calls.some(call => call.url === issuer + "/logout?scope=global" && call.method === "POST"), true);
    const userUpdate = calls.find(call => call.url === issuer + "/user");
    assert.equal(userUpdate.headers.get("authorization"), "Bearer " + token);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("una sesión de contraseña ordinaria no puede usarse como enlace de recuperación", async () => {
  const originalFetch = globalThis.fetch;
  const supabaseUrl = "https://recovery-otp-reject.example.com";
  const issuer = supabaseUrl + "/auth/v1";
  const { token, jwk } = await makeToken({ issuer, method: "password" });
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    const href = String(url);
    calls.push(href);
    if (href === issuer + "/.well-known/jwks.json") {
      return new Response(JSON.stringify({ keys: [jwk] }), { status: 200, headers: { "content-type": "application/json", "cache-control": "public, max-age=300" } });
    }
    throw new Error("No password update should be sent.");
  };
  try {
    await assert.rejects(
      () => completePasswordRecovery({
        SUPABASE_URL: supabaseUrl,
        SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test"
      }, { accessToken: token, password: "A-new-strong-password-2026!" }),
      { code: "RECOVERY_SESSION_REQUIRED", status: 403 }
    );
    assert.equal(calls.some(url => url === issuer + "/user"), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
