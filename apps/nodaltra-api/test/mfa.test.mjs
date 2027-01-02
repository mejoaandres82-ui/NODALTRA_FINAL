import { setMfaSessionCookies } from "../src/auth.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeMfaFactors,
  mfaRequiredForHighRisk,
  mfaProviderRequest,
  MfaError
} from "../src/mfa.mjs";

test("MFA session cookies are issued only after AAL2 is verified", () => {
  const headers = [];
  const context = { header: (name, value, options) => headers.push({ name, value, options }) };
  const session = {
    access_token: "verified-access-token",
    refresh_token: "verified-refresh-token",
    expires_in: 3600
  };

  assert.throws(
    () => setMfaSessionCookies(context, session, { assuranceLevel: "aal1" }),
    error => error.code === "MFA_AAL2_NOT_CONFIRMED" && error.status === 403
  );
  assert.equal(headers.length, 0);

  const result = setMfaSessionCookies(context, session, { assuranceLevel: "aal2" });
  assert.deepEqual(result, { expiresIn: 900 });
  assert.equal(headers.length, 2);
  assert.match(headers[0].value, /^__Host-nodaltra_access=/);
  assert.match(headers[1].value, /^__Host-nodaltra_refresh=/);
  for (const header of headers) {
    assert.match(header.value, /HttpOnly; Secure; SameSite=Strict/);
    assert.equal(header.options.append, true);
  }
});

test("MFA cookie rotation rejects a session without both provider tokens", () => {
  const headers = [];
  const context = { header: (name, value, options) => headers.push({ name, value, options }) };
  assert.throws(
    () => setMfaSessionCookies(context, { access_token: "only-access" }, { assuranceLevel: "aal2" }),
    error => error.code === "MFA_SESSION_MISSING"
  );
  assert.equal(headers.length, 0);
});

test("factor normalization exposes only safe metadata and never returns the TOTP secret", () => {
  const factors = normalizeMfaFactors({
    all: [
      { id: "factor-1", factor_type: "totp", status: "verified", friendly_name: "Phone", created_at: "2027-01-01", secret: "DO-NOT-LEAK", qr_code: "data:image/svg+xml,secret" },
      { id: "factor-2", factor_type: "phone", status: "verified", phone: "+1" },
      { id: "", factor_type: "totp", status: "unverified" }
    ]
  });
  assert.deepEqual(factors, [{
    id: "factor-1", factorType: "totp", status: "verified",
    friendlyName: "Phone", createdAt: "2027-01-01", updatedAt: null
  }]);
  assert.equal(JSON.stringify(factors).includes("DO-NOT-LEAK"), false);
  assert.equal(JSON.stringify(factors).includes("qr_code"), false);
});

test("high-risk AAL2 is disabled unless the exact explicit true flag is configured", () => {
  assert.equal(mfaRequiredForHighRisk({}), false);
  assert.equal(mfaRequiredForHighRisk({ NODALTRA_REQUIRE_AAL2_FOR_HIGH_RISK: "false" }), false);
  assert.equal(mfaRequiredForHighRisk({ NODALTRA_REQUIRE_AAL2_FOR_HIGH_RISK: "1" }), false);
  assert.equal(mfaRequiredForHighRisk({ NODALTRA_REQUIRE_AAL2_FOR_HIGH_RISK: "true" }), true);
});

test("provider calls use the caller JWT and do not expose upstream error bodies", async () => {
  const originalFetch = globalThis.fetch;
  let captured;
  globalThis.fetch = async (url, init) => {
    captured = { url, init };
    return new Response(JSON.stringify({ id: "challenge-1" }), { status: 200, headers: { "content-type": "application/json" } });
  };
  try {
    const value = await mfaProviderRequest(
      { SUPABASE_URL: "https://project.supabase.co", SUPABASE_ANON_KEY: "public-test-key" },
      "user-access-jwt",
      "/factors",
      "GET"
    );
    assert.equal(value.id, "challenge-1");
    assert.equal(captured.url, "https://project.supabase.co/auth/v1/factors");
    assert.equal(captured.init.headers.authorization, "Bearer user-access-jwt");
    assert.equal(captured.init.headers.apikey, "public-test-key");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("provider configuration rejects non-HTTPS external URLs", async () => {
  await assert.rejects(
    () => mfaProviderRequest({ SUPABASE_URL: "http://attacker.example", SUPABASE_ANON_KEY: "x" }, "jwt", "/factors"),
    error => error instanceof MfaError && error.code === "MFA_PROVIDER_UNAVAILABLE"
  );
});

test("provider error responses are converted to bounded error messages", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ message: "sensitive-provider-detail" }), { status: 403 });
  try {
    await assert.rejects(
      () => mfaProviderRequest({ SUPABASE_URL: "https://project.supabase.co", SUPABASE_ANON_KEY: "key" }, "jwt", "/factors"),
      error => error instanceof MfaError && error.message.includes("No se pudo completar") && !error.message.includes("sensitive-provider-detail")
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
