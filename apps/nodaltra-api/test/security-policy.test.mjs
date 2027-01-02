import test from "node:test";
import assert from "node:assert/strict";
import { assertHighRiskAal2, AuthError } from "../src/auth.mjs";
import { isDistinctPurchaseOrderApprover } from "../src/security-policy.mjs";

test("MFA step-up is disabled unless the explicit enforcement flag is enabled", () => {
  assert.doesNotThrow(() => assertHighRiskAal2({ assuranceLevel: "aal1" }, {}));
  assert.doesNotThrow(() => assertHighRiskAal2({ assuranceLevel: "aal1" }, { NODALTRA_REQUIRE_AAL2_FOR_HIGH_RISK: "false" }));
});

test("MFA step-up denies AAL1 and accepts only verified AAL2 when enabled", () => {
  assert.throws(
    () => assertHighRiskAal2({ assuranceLevel: "aal1" }, { NODALTRA_REQUIRE_AAL2_FOR_HIGH_RISK: "true" }),
    error => error instanceof AuthError && error.code === "MFA_STEP_UP_REQUIRED" && error.status === 403
  );
  assert.doesNotThrow(() => assertHighRiskAal2({ assuranceLevel: "aal2" }, { NODALTRA_REQUIRE_AAL2_FOR_HIGH_RISK: "true" }));
});

test("purchase-order maker and approver must be distinct identities", () => {
  assert.equal(isDistinctPurchaseOrderApprover("maker-user", "approver-user"), true);
  assert.equal(isDistinctPurchaseOrderApprover("same-user", "same-user"), false);
  assert.equal(isDistinctPurchaseOrderApprover(null, "approver-user"), false);
  assert.equal(isDistinctPurchaseOrderApprover("maker-user", ""), false);
});
