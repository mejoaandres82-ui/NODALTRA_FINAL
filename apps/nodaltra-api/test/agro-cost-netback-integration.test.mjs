import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const read = path => readFile(fileURLToPath(new URL(path, import.meta.url)), "utf8");

test("Agro cost and netback API writes only to the versioned V2 ledger", async () => {
  const router = await read("../src/agro-network.mjs");
  const inventory = await read("../src/agro-input-inventory.mjs");
  const netback = await read("../src/agro-netback.mjs");
  for (const route of [
    'api.get("/costs"', 'api.post("/costs"', 'api.post("/costs/:costEntryId/allocations"',
    'api.post("/costs/:costEntryId/reversals"', 'api.post("/costs/coverage-attestations"',
    'api.get("/economics/netback/:lotId"', 'api.get("/inputs"', 'api.post("/inputs"'
  ]) assert.ok(router.includes(route), "missing route " + route);
  assert.ok(router.includes("nodaltra_agro_cost_entries_v2"));
  assert.ok(router.includes("nodaltra_agro_cost_allocations_v2"));
  assert.ok(inventory.includes("nodaltra_agro_cost_entries_v2"));
  assert.ok(inventory.includes("nodaltra_agro_cost_allocations_v2"));
  assert.ok(netback.includes("nodaltra_agro_cost_entries_v2"));
  assert.ok(netback.includes("nodaltra_agro_cost_allocations_v2"));
  const v2Routes=router.slice(router.indexOf('api.get("/costs"'),router.indexOf("export default api;"));
  assert.equal(/nodaltra_agro_cost_entries(?!_v2)/.test(v2Routes),false);
});

test("legacy cost capture and independent review routes remain available", async () => {
  const router = await read("../src/agro-network.mjs");
  assert.ok(router.includes('api.get("/lots/:lotId/costs"'));
  assert.ok(router.includes('api.post("/lots/:lotId/costs"'));
  assert.ok(router.includes('api.post("/lots/:lotId/costs/:costEntryId/reviews"'));
});

test("the canonical database manifest appends migration 063 after 062", async () => {
  const runtime = await read("../../../packages/nodaltra-postgres-command-ledger/src/postgres-runtime.mjs");
  const migration = await read("../../../packages/nodaltra-postgres-command-ledger/migrations/063_agro_cost_inventory_role_permissions.sql");
  assert.ok(runtime.includes("062_remove_duplicate_outbox_pending_index.sql','063_agro_cost_inventory_role_permissions.sql"));
  assert.ok(migration.includes("nodaltra_tenants"));
  assert.ok(migration.includes("ON CONFLICT (tenant_id,code) DO NOTHING"));
  assert.ok(migration.includes("agro.cost.coverage.attest"));
  assert.ok(migration.includes("agro.inventory.quarantine"));
});
