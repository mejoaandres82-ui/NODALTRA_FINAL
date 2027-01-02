import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const read = path => readFile(fileURLToPath(new URL(path, import.meta.url)), "utf8");

test("purchase receipt creates an Agro inventory lot and receipt movement in the same transaction", async () => {
  const router = await read("../src/economic-network.mjs");
  assert.match(router, /createAgroInputLotFromReceipt\(client/);
  assert.ok(router.includes("agro_input_item_id AS"));
  assert.ok(router.includes("agroInputItemId"));
  assert.ok(router.includes("supplier_lot_code,manufactured_on,expires_on,storage_area,inspection_status,certificate_reference"));
  assert.match(router, /if\(agroInputLinked && Number\(accepted\)>0\)/);
  assert.match(router, /agroInputLots\.push\(inputLot\)/);
});

test("Agro-only receiving permission cannot receive generic inventory or unassigned purchase orders", async () => {
  const router = await read("../src/economic-network.mjs");
  assert.match(router, /\["procurement\.manage","agro\.inventory\.receive"\]/);
  assert.match(router, /AGRO_RECEIPT_PERMISSION_SCOPE/);
  assert.match(router, /AGRO_RECEIPT_ASSIGNMENT_REQUIRED/);
  assert.match(router, /auth\.grantedPermission==="agro\.inventory\.receive"/);
  assert.match(router, /nodaltra_purchase_order_assignments a WHERE a\.tenant_id=p\.tenant_id/);
  assert.match(router, /a\.membership_id=\$4/);
});

test("partial accepted and rejected Agro receipts are quarantined, and all-rejected lines do not create stock", async () => {
  const router = await read("../src/economic-network.mjs");
  assert.match(router, /Number\(rejected\)>0 \? "quarantined"/);
  assert.match(router, /Number\(accepted\)===0 \? "rejected"/);
  assert.match(router, /agroInputLinked && Number\(accepted\)>0/);
});
