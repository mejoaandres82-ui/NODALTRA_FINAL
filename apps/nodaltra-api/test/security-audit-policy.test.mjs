import test from "node:test";
import assert from "node:assert/strict";
import { listSecurityAuditCoverage, resolveSecurityAuditPolicy, SECURITY_AUDIT_MATRIX_VERSION } from "../src/security-audit-policy.mjs";

test("audit matrix is versioned and covers high-risk identity and MFA lifecycle routes", () => {
  assert.equal(SECURITY_AUDIT_MATRIX_VERSION, "nodaltra-access-v4");
  const cases = [
    ["GET", "/api/auth/mfa/status", "mfa.status.read"],
    ["POST", "/api/auth/mfa/enroll", "mfa.factor.enrollment_started"],
    ["POST", "/api/auth/mfa/11111111-1111-4111-8111-111111111111/challenge", "mfa.factor.challenge_started"],
    ["POST", "/api/auth/mfa/11111111-1111-4111-8111-111111111111/verify", "mfa.factor.verify_requested"],
    ["DELETE", "/api/auth/mfa/11111111-1111-4111-8111-111111111111", "mfa.factor.removal_requested"]
  ];
  for (const [method,path,action] of cases) {
    const policy = resolveSecurityAuditPolicy(method,path);
    assert.equal(policy.action,action);
    assert.equal(policy.resourceType,"audit-log");
    assert.equal(policy.auditOwner,"middleware");
  }
});

test("domain-managed routes are explicitly marked to prevent duplicate middleware writes", () => {
  for (const [method,path] of [
    ["POST","/api/members/11111111-1111-4111-8111-111111111111/suspend"],
    ["POST","/api/members/invitations"],
    ["POST","/api/members/invitations/11111111-1111-4111-8111-111111111111/revoke"],
    ["POST","/api/security/assignments"],
    ["DELETE","/api/security/assignments/purchase-order/11111111-1111-4111-8111-111111111111"],
    ["POST","/api/economic/purchase-orders/11111111-1111-4111-8111-111111111111/approve"]
  ]) {
    const policy = resolveSecurityAuditPolicy(method,path);
    assert.equal(policy?.auditOwner,"handler");
  }
  assert.equal(resolveSecurityAuditPolicy("POST","/api/unknown/path"),null);
});

test("coverage export does not leak request payloads, query strings or credentials", () => {
  const rows = listSecurityAuditCoverage();
  assert.ok(rows.length >= 10);
  assert.equal(rows.some(row => JSON.stringify(row).includes("password")),false);
  const resolved = resolveSecurityAuditPolicy("POST","/api/auth/mfa/11111111-1111-4111-8111-111111111111/verify?code=123456");
  assert.equal(resolved.path,"/api/auth/mfa/:id/verify");
  assert.equal(JSON.stringify(resolved).includes("123456"),false);
});
