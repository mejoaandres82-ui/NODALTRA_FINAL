import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { DEFAULT_ROLE_TEMPLATES, ROLE_TEMPLATE_VERSION } from "../src/role-templates.mjs";

const read = path => readFile(fileURLToPath(new URL(path, import.meta.url)), "utf8");

test("new system role templates are versioned and least-privilege by default", () => {
  assert.equal(ROLE_TEMPLATE_VERSION, 3);
  const roles = new Map(DEFAULT_ROLE_TEMPLATES.map(role => [role.code, role]));
  assert.deepEqual([...roles.keys()].sort(), ["manager", "operator", "owner", "viewer"]);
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
  assert.match(migration, /ADD COLUMN IF NOT EXISTS template_version/);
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
