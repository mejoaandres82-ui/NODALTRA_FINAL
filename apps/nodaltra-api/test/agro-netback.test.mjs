import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateAgroTargetPrice,
  calculateAgroUnitCost,
  readAgroLotNetback,
  validateAgroCostCoverageAttestation
} from "../src/agro-netback.mjs";

const lotId="11111111-1111-4111-8111-111111111111";
const costCodes=[
  "seed","fertilizer","crop_protection","feed","veterinary","medicine","breeding",
  "labor","family_labor","water","energy","fuel","machinery_rental",
  "machinery_depreciation","land_rent","land_opportunity","harvesting",
  "packaging","sorting","storage","cold_storage","transport","commission",
  "insurance","maintenance","financing","administration","other"
];

function attestation(overrides={}) {
  return {
    productionLotId:lotId,
    coverageStatus:"complete",
    costScope:"full_economic",
    periodStart:"2026-01-01",
    periodEnd:"2026-12-31",
    includedCostCodes:costCodes,
    excludedCostCodes:[],
    evidence:[{type:"invoice",reference:"EXP-2026-001"}],
    note:"Revisión documental de costos de la unidad y el lote.",
    idempotencyKey:"coverage:lot-001:2026"
    ,...overrides
  };
}
function makeClient({coverageStatus="complete",sales=true,costFingerprint="allocation-a",legacyCosts=[]}={}) {
  const calls=[];
  return {
    calls,
    async query(sql,params=[]) {
      calls.push({sql,params});
      if(sql.includes("FROM public.nodaltra_agro_lots WHERE")) {
        return {rowCount:1,rows:[{
          productionLotId:lotId,productionUnitId:"22222222-2222-4222-8222-222222222222",
          productionCycleId:"33333333-3333-4333-8333-333333333333",lotCode:"HARV-001",
          productCategory:"crop",productCode:"TOM-SAL",productName:"Jitomate saladette",
          quantityProduced:"100.000000",quantityLost:"10.000000",quantityUnit:"kg",
          currency:"MXN",stateCode:"MX-QRO",municipalityCode:"014",
          municipalityName:"Querétaro",producedOn:"2026-10-01",harvestOn:"2026-11-15",status:"available"
        }]};
      }
      if(sql.includes("nodaltra_agro_cost_coverage_attestations")) {
        return coverageStatus==="none"?{rowCount:0,rows:[]}:{rowCount:1,rows:[{
          attestationId:"44444444-4444-4444-8444-444444444444",coverageStatus,
          costScope:"full_economic",periodStart:"2026-01-01",periodEnd:"2026-12-31",
          includedCostCodes:costCodes,excludedCostCodes:[],note:"Reviewed",evidence:[],
          createdAt:"2026-12-20T12:00:00.000Z"
        }]};
      }
      if(sql.includes("FROM public.nodaltra_agro_cost_entries WHERE")) return {rowCount:legacyCosts.length,rows:legacyCosts};
      if(sql.includes("GROUP BY e.currency")) {
        return {rowCount:1,rows:[{
          currency:"MXN",netAllocatedMinor:"900000",costEntryCount:12,
          firstCostDate:"2026-03-01",lastCostDate:"2026-11-15",costCodes:["seed","fertilizer","labor"],recognitionBases:["consumed_input"],allocationFingerprints:[costFingerprint]
        }]};
      }
      if(sql.includes("GROUP BY a.target_type"))return {rowCount:0,rows:[]};
      if(sql.includes("FROM public.nodaltra_agro_fulfillments f")) {
        return sales?{rowCount:1,rows:[{
          orderId:"55555555-5555-4555-8555-555555555555",orderStatus:"completed",
          orderedQuantity:"90.000000",contractTotalMinor:"1125000",currency:"MXN",
          orderLineCount:1,orderUnit:"kg",deliveredQuantity:"90.000000",fulfillmentCount:1
        }]}:{rowCount:0,rows:[]};
      }
      if(sql.includes("FROM public.nodaltra_payment_records p")) {
        return {rowCount:1,rows:[{
          paymentCount:1,settledPaymentCount:1,matchedSettledPaymentCount:1,
          settledAmountMinor:"1125000",reconciledAmountMinor:"1125000"
        }]};
      }
      if(sql.includes("FROM public.nodaltra_agro_ref_market_quotes"))return {rowCount:0,rows:[]};
      throw new Error("Unexpected SQL in test stub: "+sql.slice(0,120));
    }
  };
}

test("unit cost and target-margin price use exact integer minor units",()=>{
 assert.equal(calculateAgroUnitCost("900000","90"),"100.000000");
 assert.equal(calculateAgroUnitCost("100000","50"),"20.000000");
 assert.equal(calculateAgroUnitCost("1000","3"),"3.333333");
 assert.equal(calculateAgroTargetPrice("100.000000",2000),"125.000000");
 assert.equal(calculateAgroTargetPrice("100.000000",5000),"200.000000");
 assert.throws(()=>calculateAgroTargetPrice("100",0),/entre 100 y 9000/);
});

test("complete attestation must classify every cost code exactly once",()=>{
 const normalized=validateAgroCostCoverageAttestation(attestation());
 assert.equal(normalized.coverageStatus,"complete");
 assert.equal(normalized.includedCostCodes.length,costCodes.length);
 assert.throws(()=>validateAgroCostCoverageAttestation(attestation({
  excludedCostCodes:["feed"]
 })),{code:"INVALID_EXCLUDED_COST_CODES"});
 assert.throws(()=>validateAgroCostCoverageAttestation(attestation({
  includedCostCodes:["seed"]
 })),{code:"INCOMPLETE_COST_CODE_CLASSIFICATION"});
});

test("cash operating coverage cannot include imputed family labor, depreciation or land opportunity",()=>{
 assert.throws(()=>validateAgroCostCoverageAttestation(attestation({
  costScope:"cash_operating",includedCostCodes:costCodes,excludedCostCodes:[]
 })),{code:"CASH_SCOPE_INCLUDES_NONCASH_COST"});
});
test("attestation evidence only accepts references and hashes, not arbitrary payloads",()=>{
 assert.throws(()=>validateAgroCostCoverageAttestation(attestation({
  evidence:[{type:"invoice",reference:"EXP-1",password:"secret"}]
 })),{code:"UNKNOWN_EVIDENCE_FIELD"});
});

test("partial cost coverage blocks break-even price even when actual costs exist",async()=>{
 const client=makeClient({coverageStatus:"partial",sales:true});
 const result=await readAgroLotNetback(client,{
  tenantId:"tenant-a",locationId:"location-a",productionLotId:lotId,
  targetMarginBps:2000,now:new Date("2026-12-30T18:00:00.000Z")
 });
 assert.equal(result.decisionStatus,"blocked");
 assert.equal(result.priceFloor,null);
 assert.ok(result.blockers.some(x=>x.code==="COST_COVERAGE_NOT_ATTESTED"));
 assert.equal(result.realizedSales[0].cashReceivedPerDeliveredUnit,"125.000000");
 assert.equal(result.realizedSales[0].grossCashCollectedPerDeliveredUnit,"125.000000");
 assert.equal(result.realizedSales[0].netbackPerDeliveredUnit,null);
 assert.equal(result.netback,null);
 assert.equal(result.realizedSales[0].netbackStatus,"blocked_missing_commercial_deductions");
 assert.equal(result.marketReference.status,"missing");
});

test("full coverage, one currency and saleable output enable break-even and target margin",async()=>{
 const client=makeClient({coverageStatus:"complete",sales:true});
 const result=await readAgroLotNetback(client,{
  tenantId:"tenant-a",locationId:"location-a",productionLotId:lotId,
  targetMarginBps:2000,now:new Date("2026-12-30T18:00:00.000Z")
 });
 assert.equal(result.decisionStatus,"price_floor_ready");
 assert.equal(result.priceFloor.amountPerUnit,"100.000000");
 assert.equal(result.priceFloor.currency,"MXN");
 assert.equal(result.priceFloor.quantityUnit,"kg");
 assert.equal(result.targetMarginScenario.minimumAskPricePerUnit,"125.000000");
 assert.equal(result.realizedSales[0].readiness,"verified_cash_realization");
 assert.equal(result.realizedSales[0].cashReceivedPerDeliveredUnit,"125.000000");
 assert.ok(!result.priceFloor.method.includes("wholesale"));
});

test("economic context hash changes when a cost allocation fingerprint changes",async()=>{
 const first=await readAgroLotNetback(makeClient({sales:false,costFingerprint:"allocation-a"}),{tenantId:"tenant-a",locationId:"location-a",productionLotId:lotId});
 const second=await readAgroLotNetback(makeClient({sales:false,costFingerprint:"allocation-b"}),{tenantId:"tenant-a",locationId:"location-a",productionLotId:lotId});
 assert.match(first.economicContextSha256,new RegExp("^[a-f0-9]{64}$"));
 assert.notEqual(first.economicContextSha256,second.economicContextSha256);
 assert.equal(first.netback,null);
 assert.equal(first.netbackStatus,"blocked_missing_commercial_deductions");
});
test("missing settled and reconciled cash never becomes realized price",async()=>{
 const client=makeClient({coverageStatus:"complete",sales:false});
 const result=await readAgroLotNetback(client,{
  tenantId:"tenant-a",locationId:"location-a",productionLotId:lotId,
  now:new Date("2026-12-30T18:00:00.000Z")
 });
 assert.equal(result.decisionStatus,"price_floor_ready");
 assert.deepEqual(result.realizedSales,[]);
});

test("parent-cycle or unit costs in the attested period block a lot floor until measured allocation",async()=>{
 const client=makeClient({coverageStatus:"complete",sales:false});
 const base=client.query.bind(client);
 client.query=async(sql,params)=>{
  if(sql.includes("GROUP BY a.target_type"))return {rowCount:1,rows:[{
   target_type:"production_cycle",cost_entry_count:2,allocated_minor:"250000"
  }]};
  return base(sql,params);
 };
 const result=await readAgroLotNetback(client,{
  tenantId:"tenant-a",locationId:"location-a",productionLotId:lotId,
  now:new Date("2026-12-30T18:00:00.000Z")
 });
 assert.equal(result.priceFloor,null);
 assert.ok(result.blockers.some(x=>x.code==="PARENT_COSTS_NOT_ALLOCATED_TO_LOT"));
});

test("coverage cannot exclude a cost concept that already has actual lot allocations",async()=>{
 const client=makeClient({coverageStatus:"complete",sales:false});
 const base=client.query.bind(client);
 client.query=async(sql,params)=>{
  if(sql.includes("nodaltra_agro_cost_coverage_attestations")){
   const result=await base(sql,params);
   result.rows[0].includedCostCodes=costCodes.filter(code=>code!=="seed");
   result.rows[0].excludedCostCodes=["seed"];
   return result;
  }
  return base(sql,params);
 };
 const result=await readAgroLotNetback(client,{
  tenantId:"tenant-a",locationId:"location-a",productionLotId:lotId,
  now:new Date("2026-12-30T18:00:00.000Z")
 });
 assert.equal(result.priceFloor,null);
 assert.ok(result.blockers.some(x=>x.code==="ATTESTATION_EXCLUDES_CAPTURED_COSTS"));
});

test("no actual costs and mixed currencies keep price floor blocked",async()=>{
 const empty=makeClient({coverageStatus:"complete",sales:false});
 const original=empty.query.bind(empty);
 empty.query=async(sql,params)=>{
  if(sql.includes("FROM public.nodaltra_agro_cost_allocations_v2 a"))return {rowCount:0,rows:[]};
  return original(sql,params);
 };
 const noCost=await readAgroLotNetback(empty,{tenantId:"tenant-a",locationId:"location-a",productionLotId:lotId});
 assert.equal(noCost.priceFloor,null);
 assert.ok(noCost.blockers.some(x=>x.code==="NO_ACTUAL_COST_ALLOCATED_TO_LOT"));

 const mixed=makeClient({coverageStatus:"complete",sales:false});
 const base=mixed.query.bind(mixed);
 mixed.query=async(sql,params)=>{
  if(sql.includes("FROM public.nodaltra_agro_cost_allocations_v2 a"))return {rowCount:2,rows:[
   {currency:"MXN",netAllocatedMinor:"900000",costEntryCount:10,firstCostDate:"2026-03-01",lastCostDate:"2026-11-15",costCodes:["feed"]},
   {currency:"USD",netAllocatedMinor:"10000",costEntryCount:2,firstCostDate:"2026-05-01",lastCostDate:"2026-10-01",costCodes:["transport"]}
  ]};
  return base(sql,params);
 };
 const mixedResult=await readAgroLotNetback(mixed,{tenantId:"tenant-a",locationId:"location-a",productionLotId:lotId});
 assert.equal(mixedResult.priceFloor,null);
 assert.ok(mixedResult.blockers.some(x=>x.code==="MIXED_COST_CURRENCIES"));
});


test("legacy actual lot costs block V2 price-floor decisions until explicitly reconciled", async () => {
 const client=makeClient({legacyCosts:[{
  costEntryId:"66666666-6666-4666-8666-666666666666",
  costCode:"seed",recordBasis:"actual",amountMinor:"25000",currency:"MXN",
  occurredOn:"2026-06-01",evidenceStatus:"declared",allocationStatus:"direct"
 }]});
 const report=await readAgroLotNetback(client,{
  tenantId:"tenant-a",locationId:"location-a",productionLotId:lotId,targetMarginBps:2000
 });
 assert.equal(report.decisionStatus,"blocked");
 assert.equal(report.priceFloor,null);
 assert.equal(report.legacyCostContext.actualEntryCount,1);
 assert.ok(report.blockers.some(item=>item.code==="LEGACY_ACTUAL_COSTS_REQUIRE_V2_RECONCILIATION"));
});

test("direct V2 and legacy lot costs are filtered to the attested coverage period",async()=>{
 const client=makeClient({sales:false});
 const result=await readAgroLotNetback(client,{
  tenantId:"tenant-a",locationId:"location-a",productionLotId:lotId,
  now:new Date("2026-12-30T18:00:00.000Z")
 });
 assert.equal(result.costCoverage.periodStart,"2026-01-01");
 assert.equal(result.costCoverage.periodEnd,"2026-12-31");
 const legacyCall=client.calls.find(call=>call.sql.includes("FROM public.nodaltra_agro_cost_entries WHERE"));
 const lotCostCall=client.calls.find(call=>call.sql.includes("GROUP BY e.currency"));
 assert.deepEqual(legacyCall.params,["tenant-a","location-a",lotId,"2026-01-01","2026-12-31"]);
 assert.deepEqual(lotCostCall.params,["tenant-a","location-a",lotId,"2026-01-01","2026-12-31"]);
 assert.match(legacyCall.sql,/occurred_on >= \$4::date/);
 assert.match(lotCostCall.sql,/e\.incurred_at::date >= \$4::date/);
});
