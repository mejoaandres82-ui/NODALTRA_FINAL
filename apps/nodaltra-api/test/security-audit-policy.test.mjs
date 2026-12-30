import test from "node:test";
import assert from "node:assert/strict";
import { classifySensitiveRequest, requiresAal2ForSensitiveMutation } from "../src/security-audit-policy.mjs";

test("audit coverage includes MFA, organization, catalog, membership, field and Agro endpoints", () => {
  const cases = [
    ["GET","/api/auth/mfa/status","mfa-factor","mfa-factor.list"],
    ["POST","/api/auth/mfa/verify","mfa-factor","mfa-factor.mutate"],
    ["POST","/api/platform/bootstrap","platform","platform.mutate"],
    ["POST","/api/platform/business-model-profile","platform","platform.mutate"],
    ["GET","/api/catalog/items","catalog","catalog.list"],
    ["PUT","/api/catalog/items/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","catalog","catalog.update"],
    ["POST","/api/members/invitations/accept","membership","membership.mutate"],
    ["POST","/api/field/intakes","field-intake","field-intake.mutate"],
    ["POST","/api/field/signals","producer-signal","producer-signal.mutate"],
    ["POST","/api/agents/assist","producer-signal","producer-signal.mutate"],
    ["POST","/api/agro/network/lots","agro-record","agro-record.mutate"],
    ["GET","/api/ops/flow-events","agro-record","agro-record.list"]
  ];
  for (const [method,path,resourceType,action] of cases) {
    const classified = classifySensitiveRequest(method,path);
    assert.equal(classified.resourceType,resourceType,path);
    assert.equal(classified.action,action,path);
  }
});

test("audit classifier avoids duplicate events for modules with their own audit transaction", () => {
  for (const path of [
    "/api/economic/purchase-orders",
    "/api/problems/cases",
    "/api/security/assignments"
  ]) assert.equal(classifySensitiveRequest("POST",path),null);
  assert.equal(classifySensitiveRequest("POST","/api/members/invitations"),null);
  assert.equal(classifySensitiveRequest("POST","/api/members/invitations/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/revoke"),null);
  assert.equal(classifySensitiveRequest("POST","/api/members/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/suspend"),null);
});

test("audit metadata normalizes UUIDs and classifies only API paths", () => {
  const event = classifySensitiveRequest("GET","/api/catalog/items/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");
  assert.equal(event.endpoint,"/api/catalog/items/:id");
  assert.equal(classifySensitiveRequest("GET","/api/auth/me"),null);
  assert.equal(classifySensitiveRequest("GET","/healthz"),null);
});

test("AAL2 is required for high-risk administration and commercial mutations, but not ordinary reads or the MFA enrollment flow", () => {
  for (const path of [
    "/api/platform/business-model-profile",
    "/api/catalog/items",
    "/api/members/invitations",
    "/api/economic/purchase-orders",
    "/api/economic/payments",
    "/api/agro/network/lots",
    "/api/field/intakes"
  ]) assert.equal(requiresAal2ForSensitiveMutation("POST",path),true,path);
  assert.equal(requiresAal2ForSensitiveMutation("GET","/api/economic/purchase-orders"),false);
  assert.equal(requiresAal2ForSensitiveMutation("POST","/api/auth/mfa/enroll"),false);
  assert.equal(requiresAal2ForSensitiveMutation("POST","/api/members/invitations/accept"),false);
  assert.equal(requiresAal2ForSensitiveMutation("POST","/api/agents/assist"),false);
});

test("expanded audit migration is registered and includes all new resource domains", async () => {
  const [runtime,migration,audit] = await Promise.all([
    import("node:fs/promises").then(fs=>fs.readFile(new URL("../../../packages/nodaltra-postgres-command-ledger/src/postgres-runtime.mjs",import.meta.url),"utf8")),
    import("node:fs/promises").then(fs=>fs.readFile(new URL("../../../packages/nodaltra-postgres-command-ledger/migrations/047_security_audit_operations_coverage.sql",import.meta.url),"utf8")),
    import("node:fs/promises").then(fs=>fs.readFile(new URL("../src/security-audit.mjs",import.meta.url),"utf8"))
  ]);
  assert.ok(runtime.includes("047_security_audit_operations_coverage.sql"));
  for (const type of ["platform","catalog","field-intake","producer-signal","agro-record","mfa-factor","device"]) {
    assert.ok(migration.includes("'" + type + "'"),type);
    assert.ok(audit.includes('"' + type + '"'),type);
  }
  assert.match(migration,/nodaltra_security_audit_events/);
});
