import test from "node:test";
import assert from "node:assert/strict";
import { appendSecurityAudit } from "../src/security-audit.mjs";

const context = { get: key => key === "requestId" ? "request-123" : undefined };
const user = { userId: "user-1" };
const authorization = { tenantId: "tenant-1", locationId: "location-1", membershipId: "membership-1" };

test("security audit writer appends versioned, scoped, sanitized events", async () => {
  const calls = [];
  const client = { query: async (...args) => { calls.push(args); return { rowCount: 1 }; } };
  await appendSecurityAudit(client, context, user, authorization, {
    action: "purchase_order.approval_denied",
    resourceType: "purchase-order",
    resourceId: "44444444-4444-4444-8444-444444444444",
    decision: "deny",
    reasonCode: "MAKER_CHECKER_VIOLATION",
    metadata: { method: "POST", endpoint: "/api/economic/purchase-orders/:id/approve" }
  });
  assert.equal(calls.length, 1);
  assert.match(calls[0][0], /nodaltra-access-v4/);
  assert.equal(calls[0][1][0], "tenant-1");
  assert.equal(calls[0][1][1], "location-1");
  assert.equal(calls[0][1][3], "user-1");
  assert.equal(calls[0][1][4], "membership-1");
  assert.equal(calls[0][1][5], "purchase_order.approval_denied");
  assert.equal(calls[0][1][10], "deny");
  assert.equal(calls[0][1][11], "MAKER_CHECKER_VIOLATION");
  assert.equal(calls[0][1][12], "request-123");
  assert.match(calls[0][1][13], /purchase-orders\\/:id\\/approve/);
  assert.equal(calls[0][1][11], "MAKER_CHECKER_VIOLATION");
});

test("security audit writer rejects unbounded metadata and unknown resource types", async () => {
  let called = false;
  const client = { query: async () => { called = true; } };
  await assert.rejects(
    () => appendSecurityAudit(client, context, user, authorization, {
      action: "resource.read", resourceType: "purchase-order",
      metadata: { note: "á".repeat(3000) }
    }),
    /4 KB/
  );
  await assert.rejects(
    () => appendSecurityAudit(client, context, user, authorization, {
      action: "resource.read", resourceType: "unknown-resource"
    }),
    /Invalid security audit event contract/
  );
  assert.equal(called, false);
});
