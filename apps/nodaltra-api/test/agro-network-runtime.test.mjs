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
 assert.match(router,/normalizeAgroQualityRequirements/);
 assert.match(router,/evaluateAgroQualityCompatibility/);
 assert.match(router,/nodaltra_agro_quality_checks/);
});

test("the authenticated client exposes only Agro operations, traceability and organization controls",async()=>{
 const client=await read("../src/client.mjs");
 const start=client.indexOf("function renderShell(){"),end=client.indexOf("function businessModelModuleMarkup",start);
 assert.ok(start>=0&&end>start);
 const nav=client.slice(start,end);
 assert.match(nav,/agro-network/);
 assert.match(nav,/agro-market/);
 assert.match(nav,/Flujos de datos/);
 assert.doesNotMatch(nav,/orders_basic|kitchen_kds|inventory_ingredient_ledger|Orders|Kitchen|Inventory/);
 for(const form of ["agro-unit-form","agro-lot-form","agro-offer-form","agro-demand-form","agro-herd-form","agro-loss-form","agro-quality-form"]) assert.ok(client.includes(form), "Falta formulario "+form);
 assert.match(client,/api\("\/api\/agro\/economic-intelligence\?/);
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


test("buyer demands and producer lot controls expose the versioned quality contract", async () => {
 const [client,router,quality] = await Promise.all([
  read("../src/client.mjs"),
  read("../src/agro-network.mjs"),
  read("../src/agro-quality.mjs")
 ]);
 assert.match(client,/id="agro-demand-category"/);
 assert.match(client,/name="qualityCode'\+index\+'/);
 assert.match(client,/name="qualityValue'\+index\+'/);
 assert.match(client,/name="evidenceType"/);
 assert.match(client,/name="observedAt"/);
 assert.match(router,/normalizeAgroQualityRequirements/);
 assert.match(router,/normalizeAgroQualityResults/);
 assert.match(router,/quality_check_results/);
 assert.match(router,/public\.nodaltra_agro_public_quality_evidence/);
 assert.match(router,/lot_quality_status/);
 assert.match(router,/qualityExclusions/);
 assert.match(router,/insufficient_evidence/);
 assert.match(client,/REVISIÓN DE CALIDAD/);
 assert.match(quality,/export function evaluateAgroQualityCompatibility/);
});

test("Agro cost ledger routes require dedicated read, capture, allocation and reversal permissions", async () => {
 const [router,contract,roles,client] = await Promise.all([
  read("../src/agro-network.mjs"),
  read("../src/agro-costs.mjs"),
  read("../src/role-templates.mjs"),
  read("../src/client.mjs")
 ]);
 assert.match(router,/agro\.cost\.read/);
 assert.match(router,/agro\.cost\.capture/);
 assert.match(router,/agro\.cost\.allocate/);
 assert.match(router,/agro\.cost\.reverse/);
 assert.match(router,/api\.get\("\/costs"/);
 assert.match(router,/api\.get\("\/costs\/summary"/);
 assert.match(router,/api\.post\("\/costs"/);
 assert.match(router,/api\.post\("\/costs\/:costEntryId\/allocations"/);
 assert.match(router,/api\.post\("\/costs\/:costEntryId\/reversals"/);
 assert.match(contract,/normalizeAgroCostEntry/);
 assert.match(contract,/normalizeAgroCostAllocation/);
 assert.match(router,/pg_advisory_xact_lock/);
 const costsStart=router.indexOf('api.get("/costs"');
 const costsEnd=router.indexOf('api.get("/costs/summary"',costsStart);
 const costListRoute=router.slice(costsStart,costsEnd);
 assert.doesNotMatch(costListRoute,/FOR UPDATE/);
 assert.match(roles,/agro_cost_recorder/);
 assert.match(client,/const canReadAgroCosts=/);
 assert.match(client,/\["agro-costs","Costos"\]/);
 assert.match(client,/function renderAgroCostsWorkspace/);
 assert.match(client,/async function loadAgroCostsTab/);
 assert.match(client,/agro-cost-entry-form/);
 assert.match(client,/agro-cost-allocation-form/);
 assert.match(client,/agro-cost-reversal-form/);
});

test("producer cost ledger UI is permission-gated and connected to each cost workflow", async () => {
 const client = await read("../src/client.mjs");
 const router = await read("../src/agro-network.mjs");
 assert.match(client,/agro\.cost\.read/);
 assert.match(client,/agro\.cost\.capture/);
 assert.match(client,/agro\.cost\.allocate/);
 assert.match(client,/agro\.cost\.reverse/);
 assert.match(client,/agro-cost-entry-form/);
 assert.match(client,/agro-cost-allocation-form/);
 assert.match(client,/agro-cost-reversal-form/);
 assert.match(client,/agro-cost-summary-form/);
 assert.match(client,/agroCostCodeOptionsMarkup/);
 assert.match(router,/api\.get\("\/costs"/);
 assert.match(router,/api\.get\("\/costs\/summary"/);
 assert.match(router,/api\.post\("\/costs"/);
 assert.match(router,/api\.post\("\/costs\/:costEntryId\/allocations"/);
 assert.match(router,/api\.post\("\/costs\/:costEntryId\/reversals"/);
});

test("Agro input inventory routes preserve purchase, lot, consumption and cost boundaries", async () => {
 const [router,economic,service,roles,client]=await Promise.all([
  read("../src/agro-network.mjs"),
  read("../src/economic-network.mjs"),
  read("../src/agro-input-inventory.mjs"),
  read("../src/role-templates.mjs"),
  read("../src/client.mjs")
 ]);
 for(const permission of ["agro.inventory.read","agro.inventory.item.manage","agro.inventory.issue","agro.inventory.adjust","agro.inventory.quarantine"])assert.match(router,new RegExp(permission.replaceAll(".","\\.")));
 assert.match(economic,/agro\.inventory\.receive/);
 assert.match(router,/api\.post\("\/inputs\/movements\/:movementId\/reversals"/);
 assert.match(router,/reverseAgroInputConsumption/);
 assert.match(economic,/agro_input_item_id/);
 assert.match(economic,/MIXED_INVENTORY_VERTICALS/);
 assert.match(economic,/createAgroInputLotFromReceipt/);
 assert.match(service,/nodaltra_agro_input_movements/);
 assert.match(service,/nodaltra_agro_cost_entries/);
 assert.match(service,/nodaltra_agro_cost_allocations/);
 assert.match(service,/reverseAgroInputConsumption/);
 assert.match(roles,/agro_input_storekeeper/);
 assert.match(roles,/agro_input_controller/);
 assert.match(client,/agro-inputs/);
});


test("Agro receiving permission stays limited to Agro purchase lines and an Agro-enabled profile",async()=>{
 const [economic,client,operations]=await Promise.all([
  read("../src/economic-network.mjs"),
  read("../src/client.mjs"),
  read("../src/business-operations.mjs")
 ]);
 assert.match(economic,/function agroProcurementModule\(profile,auth\)/);
 assert.match(economic,/auth\.permissions\.includes\("agro\.inventory\.receive"\)/);
 assert.match(economic,/!auth\.permissions\.includes\("procurement\.read"\)/);
 assert.match(economic,/!auth\.permissions\.includes\("procurement\.assigned\.read"\)/);
 assert.match(economic,/profile\.enabledModules\.includes\("agro_production"\)/);
 assert.match(economic,/agroProcurementModule, async \(client, auth\)/);
 assert.match(economic,/agroProcurementModule,async \(client,auth,user\)/);
 assert.match(economic,/AGRO_RECEIVER_SCOPE_ONLY/);
 assert.match(economic,/auth\.grantedPermission==="agro\.inventory\.receive"&&!auth\.permissions\.includes\("procurement\.read"\)/);
 assert.match(client,/const agroReceivingModuleAvailable=canReceiveAgro&&!canReadAll&&!canReadAssigned&&state\.enabledModules\.includes\("agro_production"\)/);
 assert.match(client,/const canReceiveAgroOnly=/);
 assert.match(client,/Recepciones de insumos/);
 assert.match(client,/tabs\.push\(\["procurement","Recepciones"\]\)/);
 assert.match(client,/canReceiveOrder:state\.scope\.permissions\.includes\("procurement\.manage"\)\|\|canReceiveAgro/);
 assert.match(operations,/agro-receipt-fields/);
 assert.match(operations,/name="supplierLotCode"/);
 assert.match(operations,/name="inspectionStatus"/);
 assert.match(operations,/name="expiresOn"/);
});

test("purchase and receiving UI links supplier item and Agro lot metadata without exposing manager actions to storekeepers",async()=>{
 const [client,operations,economic]=await Promise.all([
  read("../src/client.mjs"),
  read("../src/business-operations.mjs"),
  read("../src/economic-network.mjs")
 ]);
 assert.match(client,/agro-supplier-item-form/);
 assert.match(client,/purchase-order-supplier-item/);
 assert.match(client,/agroInputItemId/);
 assert.match(client,/supplierLotCode/);
 assert.match(client,/certificateReference/);
 assert.match(operations,/id="agro-supplier-item-form"/);
 assert.match(operations,/id="purchase-order-supplier-item"/);
 assert.match(operations,/supplierItemOptions/);
 assert.match(operations,/requiresSupplierBatch/);
 assert.match(operations,/expiryRequired/);
 assert.match(economic,/function stableRequestValue\(/);
 assert.match(economic,/function requestSha256\(/);
 const purchaseRoute=economic.slice(economic.indexOf('api.post("/purchase-orders",'),economic.indexOf("async function transitionPurchaseOrder"));
 const receiptRoute=economic.slice(economic.indexOf('api.post("/purchase-orders/:purchaseOrderId/receive"'),economic.indexOf('api.get("/carriers"'));
 assert.match(purchaseRoute,/requestSha256\(body\)/);
 assert.match(purchaseRoute,/request_sha256/);
 assert.match(purchaseRoute,/priorHash!==requestHash/);
 assert.match(receiptRoute,/requestSha256\(\{purchaseOrderId,body\}\)/);
 assert.match(receiptRoute,/request_sha256/);
 assert.match(receiptRoute,/prior\.rows\[0\]\.requestSha256!==requestHash/);
});


test("lot netback and full-cost attestation APIs use manager-only permissions and the deterministic engine",async()=>{
 const [router,engine,roles,client]=await Promise.all([
  read("../src/agro-network.mjs"),
  read("../src/agro-netback.mjs"),
  read("../src/role-templates.mjs"),
  read("../src/client.mjs")
 ]);
 assert.match(router,/agro\.economics\.read/);
 assert.match(router,/agro\.cost\.coverage\.attest/);
 assert.match(router,/api\.get\("\/economics\/netback\/:lotId"/);
 assert.match(router,/api\.post\("\/costs\/coverage-attestations"/);
 assert.match(router,/readAgroLotNetback/);
 assert.match(router,/validateAgroCostCoverageAttestation/);
 assert.match(engine,/costCoverage/);
 assert.match(engine,/MIXED_COST_CURRENCIES/);
 assert.match(engine,/fullySettledAndReconciled/);
 assert.match(engine,/useAsFarmGatePrice:false/);
 assert.match(engine,/calculateAgroTargetPrice/);
 assert.match(roles,/agro\.cost\.coverage\.attest/);
 assert.match(roles,/agro\.economics\.read/);
 assert.match(client,/agro-netback/);
 assert.match(client,/agro-cost-coverage-form/);
 assert.match(client,/agro-netback-select-form/);
 assert.match(client,/Guardar declaración append-only/);
});

test("Agro B2B settlement is a protected append-only seller workflow",async()=>{
 const [router,engine,contract,roles,client]=await Promise.all([read("../src/agro-network.mjs"),read("../src/agro-netback.mjs"),read("../src/agro-settlements.mjs"),read("../src/role-templates.mjs"),read("../src/client.mjs")]);
 assert.match(router,/api\.post\("\/settlements"/);assert.match(router,/agro\.settlement\.manage/);assert.match(router,/normalizeAgroSettlement/);
 assert.match(engine,/nodaltra_agro_b2b_settlements/);assert.match(engine,/netSettlementPerDeliveredUnit/);
 assert.match(contract,/export function normalizeAgroSettlement/);assert.match(roles,/agro\.settlement\.manage/);
});

test("Agro market quotes stay context-only until lot and quote specifications are independently verified",async()=>{
 const [engine,client]=await Promise.all([read("../src/agro-netback.mjs"),read("../src/client.mjs")]);
 assert.match(engine,/lotSpecificationStatus:lotSpec\?\.reviewDecision\?\?"missing"/);
 assert.match(engine,/quoteMappingStatus:mapping\?\.mappingStatus\?\?"missing"/);
 assert.match(engine,/priceComparison:null/);assert.match(engine,/nodaltra_agro_ref_market_quote_spec_mappings/);
 assert.match(client,/REFERENCIA DE MERCADO · SOLO CONTEXTO/);
 assert.match(client,/Dimensiones faltantes/);
});

test("Agro commercial specifications are versioned, reviewed independently and gate B2B matches",async()=>{
 const [router,contract,migration,roles]=await Promise.all([
  read("../src/agro-network.mjs"),read("../src/agro-product-specs.mjs"),
  read("../../../packages/nodaltra-postgres-command-ledger/migrations/053_agro_product_commercial_specifications.sql"),
  read("../src/role-templates.mjs")
 ]);
 assert.match(router,/api\.post\("\/lots\/:lotId\/commercial-specifications"/);
 assert.match(router,/api\.post\("\/lots\/:lotId\/commercial-specifications\/:snapshotId\/reviews"/);
 assert.match(router,/normalizeAgroCommercialRequirements/);
 assert.match(router,/commercialSpecExclusions/);
 assert.match(contract,/compareAgroCommercialSpecifications/);
 assert.match(migration,/nodaltra_agro_lot_spec_reviews/);
 assert.match(migration,/schema_definition jsonb/);
 assert.match(roles,/ROLE_TEMPLATE_VERSION = 9/);
});

test("B2B market matching includes verified commercial specification diagnostics",async()=>{
 const [router,contract,migration]=await Promise.all([
  read("../src/agro-network.mjs"),
  read("../src/agro-product-specs.mjs"),
  read("../../../packages/nodaltra-postgres-command-ledger/migrations/053_agro_product_commercial_specifications.sql")
 ]);
 assert.match(router,/commercial_requirements/);
 assert.match(router,/commercialSpecExclusions/);
 assert.match(router,/commercial_spec_status/);
 assert.match(contract,/status:"insufficient_evidence"/);
 assert.match(migration,/nodaltra_agro_public_lot_spec_evidence/);
 assert.match(migration,/schema_definition jsonb/);
});

test("Agro commercial specification workspace supports declaration and independent review",async()=>{
 const client=await read("../src/client.mjs");
 assert.match(client,/agro-product-specs/);
 assert.match(client,/agro-commercial-spec-form/);
 assert.match(client,/agro-commercial-spec-review-form/);
 assert.match(client,/La persona declarante no puede aprobar su propia especificación/);
});

test("product-spec workspace uses its own lot permission and supports independent source-quote mapping",async()=>{
 const [router,client]=await Promise.all([read("../src/agro-network.mjs"),read("../src/client.mjs")]);
 assert.match(router,/api\.get\("\/commercial-specification-lots"/);
 assert.match(router,/api\.get\("\/reference\/market-quote-spec-mappings"/);
 assert.match(router,/api\.post\("\/reference\/market-quote-spec-mappings\/:quoteId"/);
 assert.match(router,/api\.post\("\/reference\/market-quote-spec-mappings\/:quoteId\/:schemaCode\/:schemaVersion\/reviews"/);
 assert.match(client,/commercial-specification-lots/);
 assert.match(client,/agro-quote-spec-map-form/);
 assert.match(client,/agro-quote-spec-review-form/);
});

test("quote mapping review queue remains available when a branch has no own production lots",async()=>{
 const client=await read("../src/client.mjs");
 assert.match(client,/if\(!lots\.length\)\{/);
 assert.match(client,/Cola de revisión de mercado/);
 assert.match(client,/renderAgroQuoteMappingWorkspace\(\{mappings,canMap,canVerify\}\)/);
});
