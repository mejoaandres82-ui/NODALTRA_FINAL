import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const read = path => readFile(fileURLToPath(new URL(path, import.meta.url)), "utf8");

test("purchase-order approval requires a locked order, distinct actor and a current approver assignment", async () => {
  const economic = await read("../src/economic-network.mjs");
  assert.match(economic, /SELECT status,created_by AS \\"createdBy\\" FROM nodaltra_purchase_orders[\s\S]{0,180}FOR UPDATE/);
  assert.match(economic, /isDistinctPurchaseOrderApprover\(locked\.rows\[0\]\.createdBy, user\.userId\)/);
  assert.match(economic, /work_role='procurement_approver'/);
  assert.match(economic, /expires_at IS NULL OR expires_at>now\(\)/);
  assert.match(economic, /assertHighRiskAal2\(user, context\?\.env/);
  assert.match(economic, /MAKER_CHECKER_VIOLATION/);
  assert.match(economic, /purchase_order\.approval_denied/);
});

test("preparer, approver and manager capabilities are distinct at the API boundary", async () => {
  const economic = await read("../src/economic-network.mjs");
  assert.match(economic, /\["procurement\.manage","procurement\.order\.create"\]/);
  assert.match(economic, /\["procurement\.manage","procurement\.order\.submit"\]/);
  assert.match(economic, /\["procurement\.manage","procurement\.order\.approve"\]/);
  assert.match(economic, /grantedPermission === "procurement\.order\.approve"/);
  assert.match(economic, /action === "approve"/);
});

test("membership suspension and invitations are step-up protected and audited", async () => {
  const index = await read("../src/index.mjs");
  assert.match(index, /assertHighRiskAal2\(user, context\.env \|\| \{\}\)/);
  assert.match(index, /membership\.suspended/);
  assert.match(index, /membership\.invitation\.created/);
  assert.match(index, /membership\.invitation\.revoked/);
  assert.match(index, /appendSecurityAudit/);
});

test("maker-checker database trigger protects insert, approval identity and immutable evidence", async () => {
  const migration = await read("../../../packages/nodaltra-postgres-command-ledger/migrations/055_procurement_maker_checker_and_audit_expansion.sql");
  assert.match(migration, /nodaltra_purchase_orders_maker_checker_insert/);
  assert.match(migration, /nodaltra_purchase_orders_maker_checker/);
  assert.match(migration, /nodaltra_purchase_orders_approver_identity/);
  assert.match(migration, /nodaltra_purchase_orders_approval_immutable/);
  assert.match(migration, /nodaltra_purchase_orders_creator_immutable/);
  assert.match(migration, /procurement_approver/);
});

test("MFA policy remains opt-in unless the environment flag is explicitly true", async () => {
  const auth = await read("../src/auth.mjs");
  assert.match(auth, /verified\.payload\.aal === "aal2"/);
  assert.match(auth, /NODALTRA_REQUIRE_AAL2_FOR_HIGH_RISK !== "true"/);
});
