import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { DEFAULT_ROLE_TEMPLATES, ROLE_TEMPLATE_VERSION } from "../src/role-templates.mjs";

const read = path => readFile(fileURLToPath(new URL(path, import.meta.url)), "utf8");

test("P1 workforce templates grant only their assigned-read domain", () => {
  assert.equal(ROLE_TEMPLATE_VERSION, 4);
  const roles = new Map(DEFAULT_ROLE_TEMPLATES.map(role => [role.code, role]));
  assert.deepEqual([...roles.get("procurement_clerk").permissions], ["procurement.assigned.read"]);
  assert.deepEqual([...roles.get("procurement_preparer").permissions], ["procurement.read", "procurement.order.create", "procurement.order.submit"]);
  assert.deepEqual([...roles.get("procurement_approver").permissions], ["procurement.assigned.read", "procurement.order.approve"]);

  assert.deepEqual([...roles.get("logistics_dispatcher").permissions], ["logistics.assigned.read"]);
  assert.deepEqual([...roles.get("field_advisor").permissions], ["field.assigned.read"]);
  assert.deepEqual([...roles.get("quality_inspector").permissions], ["field.assigned.read"]);
  assert.deepEqual([...roles.get("auditor_readonly").permissions], ["security.audit.read"]);
  for (const code of ["procurement_clerk", "logistics_dispatcher", "field_advisor", "quality_inspector"]) {
    const permissions = roles.get(code).permissions;
    assert.equal(permissions.includes("finance.read"), false);
    assert.equal(permissions.includes("procurement.read"), false);
    assert.equal(permissions.includes("logistics.read"), false);
    assert.equal(permissions.includes("operations.read"), false);
    assert.equal(permissions.some(permission => permission.endsWith(".manage")), false);
  }
});

test("resource assignment API is mounted, allowlisted and requires a manager capability", async () => {
  const [index, api] = await Promise.all([
    read("../src/index.mjs"),
    read("../src/resource-assignments.mjs")
  ]);
  assert.match(index, /app\.route\("\/api\/security", securityApi\)/);
  assert.match(index, /path\.startsWith\("\/api\/security\/assignments"\)/);
  for (const resource of [
    "nodaltra_purchase_order_assignments",
    "nodaltra_shipment_assignments",
    "nodaltra_route_assignments",
    "nodaltra_problem_case_assignments"
  ]) assert.ok(api.includes(resource), "Missing assignment resource " + resource);
  assert.match(api, /security\.assignments\.manage/);
  assert.match(api, /nodaltra_membership_has_permission/);
  assert.match(api, /ASSIGNEE_ROLE_MISSING/);
  assert.match(api, /starts_at<=now\(\)/);
  assert.match(api, /expires_at IS NULL OR .*expires_at>now\(\)/);
  assert.match(api, /assignment\.created/);
  assert.match(api, /assignment\.revoked/);
  assert.match(api, /assignment\.expired/);
  assert.match(api, /api\.delete\("\/assignments\/:resourceType\/:assignmentId"/);
  assert.doesNotMatch(api, /DELETE FROM public\.nodaltra_.*_assignments/i);
});

test("assigned-only procurement and logistics endpoints bind access to the authenticated membership", async () => {
  const economic = await read("../src/economic-network.mjs");
  assert.match(economic, /"procurement\.assigned\.read"/);
  assert.match(economic, /a\.membership_id=\$4/);
  assert.match(economic, /"logistics\.assigned\.read"/);
  assert.match(economic, /a\.membership_id=\$4/);
  assert.match(economic, /ROUTE_NOT_FOUND/);
});

test("assigned field users cannot enumerate unassigned or security-restricted cases", async () => {
  const problem = await read("../src/problem-resolution.mjs");
  assert.match(problem, /"field\.assigned\.read"/);
  assert.match(problem, /problem_domain<>'security'/);
  assert.match(problem, /a\.membership_id=\$4/);

  const assignments = await read("../src/resource-assignments.mjs");
  assert.match(assignments, /RESTRICTED_CASE_ASSIGNMENT/);
  assert.match(assignments, /problem_domain === "security"/);
});

test("security audit events are append-only at both migration and runtime privilege layers", async () => {
  const [migration, runtime] = await Promise.all([
    read("../../../packages/nodaltra-postgres-command-ledger/migrations/054_resource_assignments_and_security_audit.sql"),
    read("../../../packages/nodaltra-postgres-command-ledger/src/postgres-runtime.mjs")
  ]);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.nodaltra_security_audit_events/);
  assert.match(migration, /FORCE ROW LEVEL SECURITY/);
  assert.match(migration, /security\.audit\.read/);
  assert.match(migration, /nodaltra_reject_security_audit_mutation/);
  assert.match(migration, /BEFORE UPDATE OR DELETE/);
  assert.match(runtime, /'nodaltra_security_audit_events'/);
  const appendOnlyStart = runtime.indexOf("const appendOnlyTables = new Set([");
  const appendOnlyEnd = runtime.indexOf("]);", appendOnlyStart);
  assert.ok(appendOnlyStart >= 0 && appendOnlyEnd > appendOnlyStart);
  assert.match(runtime.slice(appendOnlyStart, appendOnlyEnd), /'nodaltra_security_audit_events'/);
  assert.match(runtime, /'054_resource_assignments_and_security_audit\.sql'/);
});

test("team workspace exposes assignment and audit controls only to their dedicated permissions", async () => {
  const client = await read("../src/client.mjs");
  assert.match(client, /security\.assignments\.manage/);
  assert.match(client, /resource-assignment-form/);
  assert.match(client, /data-revoke-assignment/);
  assert.match(client, /security\.audit\.read/);
  assert.match(client, /api\("\/api\/security\/audit-events\?limit=100"\)/);
  assert.match(client, /field-cases/);
  assert.match(client, /dispatchEvent\(new Event\("change"/);
});


test("purchase order assignment supports the scoped Agro storekeeper role", async () => {
  const [api, client, migration] = await Promise.all([
    read("../src/resource-assignments.mjs"),
    read("../src/client.mjs"),
    read("../../../packages/nodaltra-postgres-command-ledger/migrations/063_agro_cost_inventory_role_permissions.sql")
  ]);
  assert.match(api, /roles: Object\.freeze\(\["procurement_clerk", "procurement_approver", "agro_input_storekeeper", "observer"\]\)/);
  assert.match(client, /\["agro_input_storekeeper","Almacenista de insumos Agro"\]/);
  assert.match(migration, /nodaltra_purchase_order_assignments_work_role_check/);
  assert.match(migration, /agro_input_storekeeper/);
});
