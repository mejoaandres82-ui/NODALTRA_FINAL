import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const read = path => readFile(fileURLToPath(new URL(path, import.meta.url)), "utf8");

test("route stop failures require and persist an incident reason", async () => {
  const source = await read("../src/economic-network.mjs");
  const start = source.indexOf('api.post("/routes/:routeId/stops/:stopId/status"');
  const end = source.indexOf('api.get("/payments"', start);
  assert.ok(start >= 0 && end > start);
  const route = source.slice(start, end);
  assert.match(route, /ROUTE_STOP_FAILURE_NOTE_REQUIRED/);
  assert.match(route, /optionalString\(body\.note, 500\)/);
  assert.match(route, /notes=CASE WHEN \$5='failed'/);
  assert.match(route, /CONCAT_WS\(E'\\\\n'/);
  assert.match(route, /UPDATE nodaltra_shipments SET status='failed'/);
  assert.match(route, /event_type,actor_id,details/);
  assert.match(route, /JSON\.stringify\(\{ routeId, stopId, note: incidentNote \}\)/);
});

test("payment creation links a purchase or B2B order and derives the participant direction", async () => {
  const views = await read("../src/business-operations.mjs");
  const client = await read("../src/client.mjs");
  assert.match(views, /value: "purchase_order:" \+ order\.purchaseOrderId/);
  assert.match(views, /value: "b2b_order:" \+ order\.orderId/);
  assert.match(client, /const derivedDirection=selectedSource\?\.dataset\.direction/);
  assert.match(client, /sourceType,sourceId,amountMinor/);
  assert.match(client, /event\.target\.id==="payment-source"/);
});

test("the B2B buyer receives one confirmation control and fulfillment exceptions are recorded on shipments", async () => {
  const client = await read("../src/client.mjs");
  const buyerConfirmation = [...client.matchAll(/if\(buyer&&order\.status==="delivered"\)actions\+/g)];
  assert.equal(buyerConfirmation.length, 1);
  assert.match(client, /window\.prompt\("Describe el motivo de la incidencia o devolución/);
  assert.match(client, /data-agro-fulfillment-status/);
  assert.match(client, /status:next,note:String\(note\|\|""\)\.trim\(\)\|\|null/);
});
