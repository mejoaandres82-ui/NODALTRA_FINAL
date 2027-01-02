import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const read=path=>readFile(fileURLToPath(new URL(path,import.meta.url)),"utf8");

test("the Worker mounts the protected Agro network behind existing restaurant deny rules",async()=>{
 const [index,router]=await Promise.all([read("../src/index.mjs"),read("../src/agro-network.mjs")]);
 assert.match(index,/import agroNetworkApi from "\.\/agro-network\.mjs"/);
 assert.match(index,/app\.route\("\/api\/agro\/network", agroNetworkApi\)/);
 assert.match(index,/path\.startsWith\("\/api\/agro\/network\/"\)/);
 assert.match(index,/VERTICAL_DISABLED/);
 assert.match(index,/"\/api\/orders\/\*"/);
 assert.match(index,/"\/api\/kitchen\/\*"/);
 assert.match(index,/"\/api\/inventory\/\*"/);
 for(const endpoint of [
  'api.get("/production-units"',
  'api.post("/production-units"',
  'api.post("/cycles"',
  'api.post("/lots"',
  'api.post("/lots/:lotId/losses"',
  'api.post("/lots/:lotId/quality-checks"',
  'api.get("/lots/:lotId/costs"',
  'api.post("/lots/:lotId/costs"',
  'api.post("/lots/:lotId/costs/:costEntryId/reviews"',
  'api.post("/offers"',
  'api.post("/demand"',
  'api.get("/demand/:demandId/matches"',
  'api.post("/matches/:matchId/order"',
  'api.get("/herds"',
  'api.post("/herds/:herdId/health"'
 ]) assert.ok(router.includes(endpoint), "Falta endpoint "+endpoint);
 assert.match(router,/authorizeScope/);
 assert.match(router,/assertBusinessModelModule/);
 assert.match(router,/requireOrigin/);
});

test("the authenticated client exposes only Agro operations, traceability and organization controls",async()=>{
 const client=await read("../src/client.mjs");
 const start=client.indexOf("function renderShell(){"),end=client.indexOf("function businessModelModuleMarkup",start);
 assert.ok(start>=0&&end>start);
 const nav=client.slice(start,end);
 assert.match(nav,/agro-network/);
 assert.match(nav,/agro-market/);
 assert.match(nav,/Herramientas avanzadas/);
 assert.match(nav,/Trazabilidad/);
 assert.doesNotMatch(nav,/top-tabs/);
 assert.doesNotMatch(nav,/orders_basic|kitchen_kds|inventory_ingredient_ledger|Orders|Kitchen|Inventory/);
 for(const form of ["agro-unit-form","agro-lot-form","agro-offer-form","agro-demand-form","agro-herd-form","agro-loss-form","agro-quality-form","agro-cost-form","agro-cost-review-form"]) assert.ok(client.includes(form), "Falta formulario "+form);
 assert.match(client,/api\("\/api\/agro\/economic-intelligence\?/);
 assert.match(client,/data-agro-economics/);
 assert.match(client,/api\("\/api\/intelligence\/agro\/lots/);
 assert.match(client,/Solicitudes públicas de compra/);
 assert.match(client,/No es oferta/);
 assert.match(client,/api\("\/api\/agro\/network\/lots\/"/);
});

test("the authenticated Agro interface connects cycle planning, lot linkage, order decisions and dispatch", async () => {
 const client = await read("../src/client.mjs");
 const router = await read("../src/agro-network.mjs");
 assert.match(router,/api\.get\("\/cycles"/);
 assert.match(router,/api\.post\("\/cycles"/);
 assert.match(client,/id="agro-cycle-form"/);
 assert.match(client,/api\("\/api\/agro\/network\/cycles"/);
 assert.match(client,/name="productionCycleId"/);
 assert.match(client,/data-agro-order-decision/);
 assert.match(client,/data-agro-order-status/);
 assert.match(client,/agro-shipment-form/);
 assert.match(client,/api\("\/api\/economic\/shipments"/);
 assert.match(client,/api\("\/api\/agro\/network\/fulfillments"/);
 assert.match(client,/data-agro-fulfillment-status/);
});

test("lot cost capture requires independent review and decision UI exposes evidence gates",async()=>{
 const [router,client,intelligence,engine,costContext]=await Promise.all([
  read("../src/agro-network.mjs"),read("../src/client.mjs"),
  read("../src/intelligence.mjs"),
  read("../../../packages/nodaltra-intelligence-engine/src/index.mjs"),
   read("../src/agro-lot-cost-context.mjs")
 ]);
 assert.match(router,/canManage:true/);
 const costsReadRoute=router.slice(router.indexOf('api.get("/lots/:lotId/costs"'),router.indexOf('api.post("/lots/:lotId/costs"'));
 assert.match(costsReadRoute,/scoped\(ctx,"operations.manage"/);
 assert.match(router,/COST_REVIEW_REQUIRED/);
 assert.match(router,/COST_REVIEW_SEPARATION_REQUIRED/);
 assert.match(router,/pg_advisory_xact_lock\(hashtextextended/);
 assert.match(router,/agro-cost-review/);
 assert.match(router,/agro-cost:/);
 assert.match(router,/schemaAvailable:false,costEntries:\[\]/);
 assert.match(router,/AGRO_COST_LEDGER_MIGRATION_PENDING/);
 assert.match(router,/COST_REVIEW_EVIDENCE_REQUIRED/);
 assert.match(router,/allocationMethod!==null&&!methods\.has\(allocationMethod\)/);
 assert.match(router,/nodaltra_agro_cost_reviews/);
 assert.match(intelligence,/const costLedgerVisible = permissionSet\.has\("agro\.economics\.read"\)/);
 assert.match(intelligence,/readAgroLotAppendOnlyCostContext\(client, \{ tenantId, locationId, lot \}\)/);
 assert.match(intelligence,/const ownOffersVisible = Array\.isArray\(permissions\) && permissions\.includes\("operations\.manage"\)/);
 assert.match(intelligence,/const ownOfferResult = ownOffersVisible \? await client\.query/);
 assert.match(intelligence,/costLedgerAvailable/);
 assert.match(intelligence,/marketReferenceAvailable/);
 assert.match(costContext,/FROM public\.nodaltra_agro_cost_entries/);
 assert.match(engine,/cost_ledger_permission_required/);
 assert.match(engine,/cost_ledger_migration_pending/);
 assert.match(engine,/market_reference_migration_pending/);
 assert.match(client,/Tu rol no tiene permiso para consultar los costos privados/);
 assert.match(client,/El ledger de costos requiere aplicar la migración 051/);
 assert.match(client,/La referencia SNIIM requiere aplicar la migración 048/);
 assert.match(client,/La referencia SIAP municipal requiere aplicar la migración 047/);
 assert.match(client,/Tu rol no tiene permiso para consultar los precios internos/);
 assert.match(client,/error\.status===403/);
 assert.match(intelligence,/FROM public\.nodaltra_agro_ref_market_quotes/);
 assert.match(intelligence,/FROM public\.nodaltra_agro_ref_crop_production/);
 assert.match(engine,/commission_and_deductions/);
 assert.match(engine,/Faltan costos de venta explícitos; se omiten neto y punto de equilibrio/);
 assert.match(engine,/seller_asking_reference/);
 assert.match(client,/Registrar costo del lote/);
 assert.match(client,/Guardar revisión independiente/);
 assert.match(client,/No se recomienda vender hasta acreditar costos/);
});
