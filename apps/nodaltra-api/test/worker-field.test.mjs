import test from "node:test";
import assert from "node:assert/strict";
import { app } from "../src/index.mjs";

const pass = { limit: async () => ({ success: true }) };
const safeEnv = {
  APP_ORIGIN: "https://app.example.com",
  AUTH_LOGIN_LIMITER: pass,
  AUTH_SESSION_LIMITER: pass,
  AUTH_SIGNUP_LIMITER: pass,
  AI_AGENT_LIMITER: pass,
  MUTATION_LIMITER: pass
};

test("Acompaña y las señales privadas requieren sesión autenticada", async () => {
  const cases = [
    ["/api/field/intakes", "POST"],
    ["/api/field/intakes", "GET"],
    ["/api/field/my-intakes", "GET"],
    ["/api/field/intakes/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/events", "POST"],
    ["/api/field/signals", "POST"],
    ["/api/field/signals", "GET"],
    ["/api/field/my-signals", "GET"],
    ["/api/field/signals/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/events", "POST"],
    ["/api/agents/assist", "POST"]
  ];
  for (const [path, method] of cases) {
    const response = await app.request(path, {
      method,
      headers: { origin: safeEnv.APP_ORIGIN, "content-type": "application/json" },
      ...(method === "POST" ? { body: "{}" } : {})
    }, safeEnv);
    assert.equal(response.status, 401, path);
    assert.equal((await response.json()).error, "AUTHENTICATION_REQUIRED", path);
  }
});

test("el asistente utiliza su limitador dedicado antes de autenticar", async () => {
  const keys = [];
  const response = await app.request("/api/agents/assist", {
    method: "POST",
    headers: {
      origin: safeEnv.APP_ORIGIN,
      "cf-connecting-ip": "203.0.113.81",
      "content-type": "application/json"
    },
    body: "{}"
  }, {
    ...safeEnv,
    AI_AGENT_LIMITER: {
      limit: async ({ key }) => { keys.push(key); return { success: false }; }
    }
  });
  assert.equal(response.status, 429);
  assert.deepEqual(keys, ["ai-agent:203.0.113.81"]);
  assert.equal((await response.json()).error, "RATE_LIMITED");
});

test("el alta de productores limita los intentos y rechaza invitaciones mal formadas", async () => {
  const limited = await app.request("/api/auth/signup", {
    method: "POST",
    headers: { "cf-connecting-ip": "203.0.113.82", origin: safeEnv.APP_ORIGIN, "content-type": "application/json" },
    body: "{}"
  }, {
    ...safeEnv,
    AUTH_SIGNUP_LIMITER: { limit: async () => ({ success: false }) }
  });
  assert.equal(limited.status, 429);
  const rejected = await app.request("/api/auth/signup", {
    method: "POST",
    headers: { origin: safeEnv.APP_ORIGIN, "content-type": "application/json" },
    body: JSON.stringify({
      email: "producer@example.com",
      tenantId: "tenant-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      locationId: "location-bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      token: "invalid",
      password: "correct-horse-battery-staple"
    })
  }, safeEnv);
  assert.equal(rejected.status, 400);
  assert.equal((await rejected.json()).error, "INVALID_SIGNUP");
});
