import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { DEFAULT_ROLE_TEMPLATES, ROLE_TEMPLATE_VERSION } from "../src/role-templates.mjs";

const read = path => readFile(fileURLToPath(new URL(path, import.meta.url)), "utf8");

test("system role templates are versioned and least-privilege by default", () => {
  assert.equal(ROLE_TEMPLATE_VERSION, 9);
  const roles = new Map(DEFAULT_ROLE_TEMPLATES.map(role => [role.code, role]));
  assert.deepEqual([...roles.keys()].sort(), ["agro_cost_recorder", "agro_input_controller", "agro_input_storekeeper", "auditor_readonly", "carrier_driver", "case_owner", "field_advisor", "logistics_dispatcher", "manager", "operator", "owner", "procurement_approver", "procurement_clerk", "procurement_preparer", "quality_inspector", "viewer"]);

  assert.deepEqual([...roles.get("operator").permissions].sort(), ["operations.manage", "operations.read"]);
  assert.deepEqual([...roles.get("viewer").permissions], ["operations.read"]);

  assert.deepEqual([...roles.get("procurement_clerk").permissions], ["procurement.assigned.read"]);
  assert.deepEqual([...roles.get("procurement_preparer").permissions].sort(), ["procurement.order.create", "procurement.order.submit", "procurement.read"]);
  assert.deepEqual([...roles.get("procurement_approver").permissions].sort(), ["procurement.assigned.read", "procurement.order.approve"]);
  assert.equal(roles.get("procurement_preparer").permissions.includes("procurement.order.approve"), false);
  assert.equal(roles.get("procurement_approver").permissions.includes("procurement.order.create"), false);
  assert.deepEqual([...roles.get("logistics_dispatcher").permissions], ["logistics.assigned.read"]);
  assert.deepEqual([...roles.get("field_advisor").permissions], ["field.assigned.read"]);
  assert.deepEqual([...roles.get("quality_inspector").permissions].sort(), ["agro.product-spec.read","agro.product-spec.verify","field.assigned.read"]);
  assert.deepEqual([...roles.get("agro_input_storekeeper").permissions].sort(), ["agro.inventory.issue","agro.inventory.read","agro.inventory.receive"]);
  assert.deepEqual([...roles.get("agro_input_controller").permissions].sort(), ["agro.inventory.adjust","agro.inventory.item.manage","agro.inventory.quarantine","agro.inventory.read"]);
  assert.equal(roles.get("agro_input_storekeeper").permissions.includes("agro.inventory.adjust"), false);
  assert.equal(roles.get("agro_input_controller").permissions.includes("agro.inventory.receive"), false);
  assert.deepEqual([...roles.get("auditor_readonly").permissions], ["security.audit.read"]);

  for (const roleCode of ["operator", "viewer"]) {
    const permissions = roles.get(roleCode).permissions;
    for (const restricted of [
      "procurement.read", "procurement.manage",
      "logistics.read", "logistics.manage",
      "finance.read", "finance.manage",
      "b2b.read", "b2b.manage"
    ]) assert.equal(permissions.includes(restricted), false, roleCode + " must not include " + restricted);
  }
});

test("bootstrap persists the role-template version and the roles API returns it", async () => {
  const index = await read("../src/index.mjs");
  assert.match(index, /DEFAULT_ROLE_TEMPLATES\.map/);
  assert.match(index, /role\.templateVersion/);
  assert.match(index, /template_version/);
  assert.match(index, /r\.template_version AS \\"templateVersion\\"/);

  const migration = await read("../../../packages/nodaltra-postgres-command-ledger/migrations/044_role_template_version_and_minimum_privilege.sql");
  assert.match(migration, /ADD COLUMN IF NOT EXISTS template_version/);
  assert.match(migration, /r\.code IN \('operator', 'viewer'\)/);
  assert.match(migration, /'finance\.read'/);
});

test("B2B workspace navigation and data loaders both require b2b.read", async () => {
  const client = await read("../src/client.mjs");
  assert.match(client, /const canReadAgroNetwork=\(\)=>state\.enabledModules\.includes\("agro_marketplace"\)&&state\.scope\?\.permissions\?\.includes\("b2b\.read"\)===true;/);

  const shellStart = client.indexOf("function renderShell(){");
  const shellEnd = client.indexOf("function businessModelModuleMarkup", shellStart);
  assert.ok(shellStart >= 0 && shellEnd > shellStart);
  const shell = client.slice(shellStart, shellEnd);
  assert.match(shell, /canReadAgroNetwork\(\)/);

  assert.match(client, /state\.tab==="agro-network"&&!canReadAgroNetwork\(\)/);
  assert.match(client, /if\(!canReadAgroNetwork\(\)\)/);
  assert.match(client, /canBuy=canReadAgroNetwork\(\)/);
});

test("procurement maker-checker permissions and immutable trigger are registered", async () => {
  const roles = new Map(DEFAULT_ROLE_TEMPLATES.map(role => [role.code, role]));
  assert.equal(roles.get("procurement_preparer").permissions.includes("procurement.order.approve"), false);
  assert.equal(roles.get("procurement_approver").permissions.includes("procurement.order.create"), false);
  const runtime = await read("../../../packages/nodaltra-postgres-command-ledger/src/postgres-runtime.mjs");
  assert.ok(runtime.includes("046_procurement_maker_checker_and_audit_expansion.sql"));
  const migration = await read("../../../packages/nodaltra-postgres-command-ledger/migrations/046_procurement_maker_checker_and_audit_expansion.sql");
  assert.match(migration, /nodaltra_enforce_purchase_order_maker_checker/);
  assert.ok(migration.includes("NEW.approved_by=NEW.created_by"));
  assert.match(migration, /procurement_approver/);
});
