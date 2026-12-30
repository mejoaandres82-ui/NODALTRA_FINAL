import test from "node:test";
import assert from "node:assert/strict";
import {
  mfaProviderRequest,
  normalizeMfaFactors,
  readMfaFactors,
  validateMfaCode
} from "../src/auth.mjs";

test("TOTP factor normalization exposes identifiers and status but never the shared secret", () => {
  const factors = normalizeMfaFactors({
    factors: [
      { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", factor_type: "totp", status: "verified", friendly_name: "Teléfono", secret: "SHOULD_NOT_ESCAPE" },
      { id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", factor_type: "totp", status: "unverified", friendly_name: "Respaldo" },
      { id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", factor_type: "phone", status: "verified", friendly_name: "SMS" },
      { factor_type: "totp", status: "verified" }
    ]
  });
  assert.deepEqual(factors, [
    { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", factorType: "totp", status: "verified", friendlyName: "Teléfono", createdAt: null },
    { id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", factorType: "totp", status: "unverified", friendlyName: "Respaldo", createdAt: null },
    { id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", factorType: "phone", status: "verified", friendlyName: "SMS", createdAt: null }
  ]);
  assert.doesNotMatch(JSON.stringify(factors), /SHOULD_NOT_ESCAPE|secret/i);
});

test("TOTP codes require exactly six numeric digits", () => {
  assert.equal(validateMfaCode("123456"), true);
  assert.equal(validateMfaCode(" 123456 "), true);
  assert.equal(validateMfaCode("12345"), false);
  assert.equal(validateMfaCode("1234567"), false);
  assert.equal(validateMfaCode("12a456"), false);
});

test("MFA provider requests use only the user's access token and publishable key", async () => {
  const originalFetch = globalThis.fetch;
  let request;
  globalThis.fetch = async (url, init = {}) => {
    request = { url: String(url), method: init.method, headers: new Headers(init.headers || {}), body: init.body };
    return new Response(JSON.stringify({ factors: [] }), { status: 200, headers: { "content-type": "application/json" } });
  };
  try {
    const result = await mfaProviderRequest(
      { SUPABASE_URL: "https://project.supabase.co", SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test" },
      "x".repeat(80),
      "/user"
    );
    assert.deepEqual(result, { factors: [] });
    assert.equal(request.url, "https://project.supabase.co/auth/v1/user");
    assert.equal(request.method, "GET");
    assert.equal(request.headers.get("apikey"), "sb_publishable_test");
    assert.equal(request.headers.get("authorization"), "Bearer " + "x".repeat(80));
    assert.equal(request.body, undefined);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("MFA provider request supports factor challenge verbs without leaking request data", async () => {
  const originalFetch = globalThis.fetch;
  let request;
  globalThis.fetch = async (url, init = {}) => {
    request = { url: String(url), method: init.method, headers: new Headers(init.headers || {}), body: JSON.parse(init.body || "{}") };
    return new Response(JSON.stringify({ id: "challenge-1" }), { status: 200, headers: { "content-type": "application/json" } });
  };
  try {
    const result = await mfaProviderRequest(
      { SUPABASE_URL: "https://project.supabase.co", SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test" },
      "x".repeat(80),
      "/factors/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/challenge",
      { method: "POST", body: {} }
    );
    assert.equal(result.id, "challenge-1");
    assert.equal(request.method, "POST");
    assert.deepEqual(request.body, {});
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("MFA provider rate limits and invalid verification codes map to stable safe errors", async () => {
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response(JSON.stringify({ message: "provider detail" }), { status: 429 });
    await assert.rejects(
      () => mfaProviderRequest({ SUPABASE_URL: "https://project.supabase.co", SUPABASE_PUBLISHABLE_KEY: "key" }, "x".repeat(80), "/user"),
      error => error.code === "AUTH_RATE_LIMITED" && error.status === 429 && !error.message.includes("provider detail")
    );
    globalThis.fetch = async () => new Response(JSON.stringify({ message: "TOTP secret detail" }), { status: 400 });
    await assert.rejects(
      () => mfaProviderRequest({ SUPABASE_URL: "https://project.supabase.co", SUPABASE_PUBLISHABLE_KEY: "key" }, "x".repeat(80), "/factors/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/verify", { method: "POST", body: { code: "111111" } }),
      error => error.code === "MFA_CODE_INVALID" && error.status === 422 && !error.message.includes("TOTP secret")
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("MFA provider only accepts the caller's factors collection", async () => {
  await assert.rejects(
    () => mfaProviderRequest({ SUPABASE_URL: "https://project.supabase.co", SUPABASE_PUBLISHABLE_KEY: "key" }, "x".repeat(80), "/admin/users"),
    { code: "MFA_REQUEST_INVALID" }
  );
});

test("MFA factor listing uses the authenticated GoTrue user response and separates verified factors", async () => {
  const originalFetch = globalThis.fetch;
  let observedUrl = "";
  globalThis.fetch = async (url, init = {}) => {
    observedUrl = String(url);
    assert.equal(new Headers(init.headers || {}).get("authorization"), "Bearer " + "x".repeat(80));
    return new Response(JSON.stringify({
      id: "user-1",
      factors: [
        { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", factor_type: "totp", status: "verified", friendly_name: "Principal" },
        { id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", factor_type: "totp", status: "unverified", friendly_name: "Pendiente" }
      ]
    }), { status: 200, headers: { "content-type": "application/json" } });
  };
  try {
    const factors = await readMfaFactors(
      { SUPABASE_URL: "https://project.supabase.co", SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test" },
      "x".repeat(80)
    );
    assert.equal(observedUrl, "https://project.supabase.co/auth/v1/user");
    assert.deepEqual(factors.map(factor => factor.status), ["verified", "unverified"]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("MFA provider rejects valid factor paths used with an unexpected HTTP verb", async () => {
  await assert.rejects(
    () => mfaProviderRequest({ SUPABASE_URL: "https://project.supabase.co", SUPABASE_PUBLISHABLE_KEY: "key" }, "x".repeat(80), "/user", { method: "DELETE" }),
    { code: "MFA_REQUEST_INVALID" }
  );
  await assert.rejects(
    () => mfaProviderRequest({ SUPABASE_URL: "https://project.supabase.co", SUPABASE_PUBLISHABLE_KEY: "key" }, "x".repeat(80), "/factors", { method: "GET" }),
    { code: "MFA_REQUEST_INVALID" }
  );
});
