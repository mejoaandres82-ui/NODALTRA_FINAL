import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { DEFAULT_ROLE_TEMPLATES, ROLE_TEMPLATE_VERSION } from "../src/role-templates.mjs";

const read = path => readFile(fileURLToPath(new URL(path, import.meta.url)), "utf8");

test("new system role templates are versioned and least-privilege by default", () => {
  assert.equal(ROLE_TEMPLATE_VERSION, 9);
  const roles = new Map(DEFAULT_ROLE_TEMPLATES.map(role => [role.code, role]));
  assert.deepEqual([...roles.keys()].sort(), [
    "agro_cost_recorder", "agro_input_controller", "agro_input_storekeeper",
    "auditor_readonly", "carrier_driver", "case_owner", "field_advisor",
    "logistics_dispatcher", "manager", "operator", "owner", "producer", "procurement_approver",
    "procurement_clerk", "procurement_preparer", "quality_inspector", "viewer"
  ]);
  assert.deepEqual([...roles.get("procurement_clerk").permissions], ["procurement.assigned.read"]);
  assert.deepEqual([...roles.get("procurement_preparer").permissions], ["procurement.read", "procurement.order.create", "procurement.order.submit"]);
  assert.deepEqual([...roles.get("procurement_approver").permissions], ["procurement.assigned.read", "procurement.order.approve"]);
  assert.equal(roles.get("procurement_preparer").permissions.includes("procurement.order.approve"), false);
  assert.equal(roles.get("procurement_approver").permissions.includes("procurement.order.create"), false);

  assert.deepEqual([...roles.get("carrier_driver").permissions], ["logistics.assigned.read"]);
  assert.deepEqual([...roles.get("logistics_dispatcher").permissions], ["logistics.assigned.read"]);
  assert.deepEqual([...roles.get("case_owner").permissions], ["field.assigned.read"]);
  assert.deepEqual([...roles.get("producer").permissions], ["field.intake.submit"]);
  assert.deepEqual([...roles.get("auditor_readonly").permissions], ["security.audit.read"]);
  assert.deepEqual([...roles.get("agro_cost_recorder").permissions].sort(), ["agro.cost.capture", "agro.cost.read"]);
  assert.deepEqual([...roles.get("agro_input_storekeeper").permissions].sort(), ["agro.inventory.issue", "agro.inventory.read", "agro.inventory.receive", "procurement.assigned.read"]);
  assert.deepEqual([...roles.get("agro_input_controller").permissions].sort(), ["agro.inventory.adjust", "agro.inventory.item.manage", "agro.inventory.quarantine", "agro.inventory.read"]);
  assert.equal(roles.get("agro_input_storekeeper").permissions.includes("agro.inventory.adjust"), false);
  assert.equal(roles.get("agro_input_controller").permissions.includes("agro.inventory.receive"), false);
  for (const roleCode of ["owner", "manager"]) {
    for (const permission of ["agro.cost.read", "agro.cost.capture", "agro.cost.allocate", "agro.cost.reverse",
      "agro.cost.coverage.attest", "agro.economics.read", "agro.inventory.read", "agro.inventory.item.manage",
      "agro.inventory.receive", "agro.inventory.issue", "agro.inventory.adjust", "agro.inventory.quarantine"]) {
      assert.equal(roles.get(roleCode).permissions.includes(permission), true, roleCode + " must include " + permission);
    }
  }
  assert.deepEqual([...roles.get("operator").permissions].sort(), ["operations.manage", "operations.read"]);
  assert.deepEqual([...roles.get("viewer").permissions], ["operations.read"]);

  for (const roleCode of ["operator", "viewer"]) {
    const permissions = roles.get(roleCode).permissions;
    for (const restricted of [
      "procurement.read", "procurement.manage", "logistics.read", "logistics.manage",
      "finance.read", "finance.manage", "b2b.read", "b2b.manage",
      "agent.grant.manage", "agent.grant.approve", "agent.grant.revoke"
    ]) assert.equal(permissions.includes(restricted), false, roleCode + " must not include " + restricted);
  }
  assert.equal(Object.isFrozen(DEFAULT_ROLE_TEMPLATES), true);
});

test("bootstrap persists template version and member role API returns it", async () => {
  const index = await read("../src/index.mjs");
  assert.match(index, /DEFAULT_ROLE_TEMPLATES\.map/);
  assert.match(index, /role\.templateVersion/);
  assert.match(index, /template_version/);
  assert.match(index, /r\.template_version AS \\"templateVersion\\"/);
  const migration = await read("../../../packages/nodaltra-postgres-command-ledger/migrations/053_role_template_version_and_minimum_privilege.sql");
  const agroMigration = await read("../../../packages/nodaltra-postgres-command-ledger/migrations/063_agro_cost_inventory_role_permissions.sql");
  const producerMigration = await read("../../../packages/nodaltra-postgres-command-ledger/migrations/064_producer_invitation_role.sql");
  assert.match(migration, /ADD COLUMN IF NOT EXISTS template_version/);
  assert.ok(agroMigration.includes("template_version=8"));
  assert.match(producerMigration, /template_version = 9/);
  assert.match(producerMigration, /code = .producer./);
  assert.match(producerMigration, /field.intake.submit/);
  assert.ok(agroMigration.includes("agro_cost_recorder"));
  assert.ok(agroMigration.includes("r.code IN") && agroMigration.includes("owner") && agroMigration.includes("manager"));
  assert.match(migration, /r\.code IN \('operator', 'viewer'\)/);
});

test("B2B workspace navigation and data loaders require both module and b2b.read", async () => {
  const client = await read("../src/client.mjs");
  assert.match(client, /const canReadAgroNetwork=\(\)=>state\.enabledModules\.includes\("agro_marketplace"\)&&state\.scope\?\.permissions\?\.includes\("b2b\.read"\)===true;/);
  const shellStart = client.indexOf("function renderShell(){");
  const shellEnd = client.indexOf("function businessModelModuleMarkup", shellStart);
  assert.ok(shellStart >= 0 && shellEnd > shellStart);
  assert.match(client.slice(shellStart, shellEnd), /canReadAgroNetwork\(\)/);
  assert.match(client, /state\.tab==="agro-network"&&!canReadAgroNetwork\(\)/);
  assert.match(client, /canBuy=canReadAgroNetwork\(\)/);
  assert.match(client, /canDispatch=state\.enabledModules\.includes\("logistics_dispatch"\)&&state\.scope\?\.permissions\?\.includes\("logistics\.read"\)===true/);
});
