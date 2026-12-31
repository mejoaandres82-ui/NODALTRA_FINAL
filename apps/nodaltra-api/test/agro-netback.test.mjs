import test from "node:test";
import { normalizeAgroSettlement } from "../src/agro-settlements.mjs";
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
function makeClient({coverageStatus="complete",sales=true,settlement=true,marketQuote=null,lotSpec=null,quoteMapping=null,specSchema=null,specDimensions=[]}={}) {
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
      if(sql.includes("GROUP BY e.currency")) {
        return {rowCount:1,rows:[{
          currency:"MXN",netAllocatedMinor:"900000",costEntryCount:12,
          firstCostDate:"2026-03-01",lastCostDate:"2026-11-15",costCodes:["seed","fertilizer","labor"],recognitionBases:["consumed_input"]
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
      if(sql.includes("FROM public.nodaltra_agro_b2b_settlements h")) {
        return settlement&&sales?{rowCount:1,rows:[{settlementId:"66666666-6666-4666-8666-666666666666",statementReference:"LIQ-2026-001",issuedOn:"2026-12-20",currency:"MXN",productionLotId:lotId,expectedFulfillmentCount:1,expectedQuantity:"90.000000",expectedGrossMinor:"1125000",lineCount:1,settledQuantity:"90.000000",grossAmountMinor:"1125000",discountMinor:"25000",returnsMinor:"0",rebateMinor:"0",withholdingMinor:"0",taxWithheldMinor:"20000",penaltyMinor:"0",commissionMinor:"0",freightMinor:"0",otherDeductionMinor:"0",netPayableMinor:"1080000",lines:[]}]}:{rowCount:0,rows:[]};
      }
      if(sql.includes("FROM public.nodaltra_agro_fulfillments WHERE")) {
        return sales?{rowCount:1,rows:[{fulfillmentId:"77777777-7777-4777-8777-777777777777",productionLotId:lotId,quantity:"90.000000",quantityUnit:"kg",status:"delivered"}]}:{rowCount:0,rows:[]};
      }
      if(sql.includes("FROM public.nodaltra_agro_lot_spec_snapshots")) {
        return lotSpec?{rowCount:1,rows:[lotSpec]}:{rowCount:0,rows:[]};
      }
      if(sql.includes("FROM public.nodaltra_agro_ref_market_quote_spec_mappings")) {
        return quoteMapping?{rowCount:1,rows:[quoteMapping]}:{rowCount:0,rows:[]};
      }
      if(sql.includes("FROM public.nodaltra_agro_ref_product_spec_schemas")) {
        return specSchema?{rowCount:1,rows:[specSchema]}:{rowCount:0,rows:[]};
      }
      if(sql.includes("FROM public.nodaltra_agro_ref_product_spec_dimensions d")) {
        return {rowCount:specDimensions.length,rows:specDimensions};
      }
      if(sql.includes("FROM public.nodaltra_payment_records p")) {
        return {rowCount:1,rows:[{
          paymentCount:1,settledPaymentCount:1,matchedSettledPaymentCount:1,
          settledAmountMinor:"1080000",reconciledAmountMinor:"1080000"
        }]};
      }
      if(sql.includes("FROM public.nodaltra_agro_ref_market_quotes"))return marketQuote?{rowCount:1,rows:[marketQuote]}:{rowCount:0,rows:[]};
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
 assert.equal(result.realizedSales[0].cashReceivedPerDeliveredUnit,"120.000000");
 assert.equal(result.realizedSales[0].netSettlementPerDeliveredUnit,"120.000000");
 assert.equal(result.realizedSales[0].settlementStatus,"complete");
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
 assert.equal(result.realizedSales[0].readiness,"verified_net_settlement");
 assert.equal(result.realizedSales[0].cashReceivedPerDeliveredUnit,"120.000000");
 assert.equal(result.realizedSales[0].netSettlementPerDeliveredUnit,"120.000000");
 assert.equal(result.realizedSales[0].settlement.totalDeductionsMinor,"45000");
 assert.ok(!result.priceFloor.method.includes("wholesale"));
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
  if(sql.includes("FROM public.nodaltra_agro_cost_allocations a"))return {rowCount:0,rows:[]};
  return original(sql,params);
 };
 const noCost=await readAgroLotNetback(empty,{tenantId:"tenant-a",locationId:"location-a",productionLotId:lotId});
 assert.equal(noCost.priceFloor,null);
 assert.ok(noCost.blockers.some(x=>x.code==="NO_ACTUAL_COST_ALLOCATED_TO_LOT"));

 const mixed=makeClient({coverageStatus:"complete",sales:false});
 const base=mixed.query.bind(mixed);
 mixed.query=async(sql,params)=>{
  if(sql.includes("FROM public.nodaltra_agro_cost_allocations a"))return {rowCount:2,rows:[
   {currency:"MXN",netAllocatedMinor:"900000",costEntryCount:10,firstCostDate:"2026-03-01",lastCostDate:"2026-11-15",costCodes:["feed"]},
   {currency:"USD",netAllocatedMinor:"10000",costEntryCount:2,firstCostDate:"2026-05-01",lastCostDate:"2026-10-01",costCodes:["transport"]}
  ]};
  return base(sql,params);
 };
 const mixedResult=await readAgroLotNetback(mixed,{tenantId:"tenant-a",locationId:"location-a",productionLotId:lotId});
 assert.equal(mixedResult.priceFloor,null);
 assert.ok(mixedResult.blockers.some(x=>x.code==="MIXED_COST_CURRENCIES"));
});

test("B2B settlement derives net payable from explicit minor-unit deductions",()=>{
 const payload={orderId:"55555555-5555-4555-8555-555555555555",statementReference:"LIQ-2026-001",issuedOn:"2026-12-20",note:"Estado de cuenta revisado contra entregas confirmadas.",idempotencyKey:"settlement:order-001:2026",lines:[{fulfillmentId:"77777777-7777-4777-8777-777777777777",grossAmountMinor:1125000,discountMinor:25000,returnsMinor:0,rebateMinor:0,withholdingMinor:0,taxWithheldMinor:20000,penaltyMinor:0,commissionMinor:0,freightMinor:0,otherDeductionMinor:0}]};
 const value=normalizeAgroSettlement(payload);assert.equal(value.grossTotalMinor,1125000);assert.equal(value.totalDeductionsMinor,45000);assert.equal(value.netPayableMinor,1080000);
 assert.throws(()=>normalizeAgroSettlement({...payload,extra:true}),{code:"UNKNOWN_SETTLEMENT_FIELD"});
 assert.throws(()=>normalizeAgroSettlement({...payload,lines:[{...payload.lines[0],grossAmountMinor:"1.25"}]}),{code:"INVALID_GROSSAMOUNTMINOR"});
 assert.throws(()=>normalizeAgroSettlement({...payload,lines:[{...payload.lines[0],taxWithheldMinor:2000000}]}),{code:"DEDUCTIONS_EXCEED_GROSS"});
 assert.throws(()=>normalizeAgroSettlement({...payload,lines:[payload.lines[0],payload.lines[0]]}),{code:"DUPLICATE_FULFILLMENT"});
 const incomplete={...payload.lines[0]};delete incomplete.freightMinor;
 assert.throws(()=>normalizeAgroSettlement({...payload,lines:[incomplete]}),{code:"MISSING_DEDUCTION_FIELD"});
});
test("an order without a seller statement cannot be netback verified",async()=>{
 const client=makeClient({coverageStatus:"complete",sales:true,settlement:false});
 const result=await readAgroLotNetback(client,{tenantId:"tenant-a",locationId:"location-a",productionLotId:lotId,now:new Date("2026-12-30T18:00:00.000Z")});
 assert.equal(result.realizedSales[0].settlementStatus,"missing");assert.equal(result.realizedSales[0].readiness,"settlement_statement_missing");
 assert.equal(result.realizedSales[0].netSettlementPerDeliveredUnit,null);assert.equal(result.realizedSales[0].cashReceivedPerDeliveredUnit,null);
});

test("market quote remains context-only until lot specification and quote mapping are independently verified",async()=>{
 const client=makeClient({marketQuote:{
  sourceCode:"SNIIM_QRO",sourceName:"Sistema Nacional de Información e Integración de Mercados",
  authority:"Secretaría de Economía",observedOn:"2026-12-20",marketCode:"QRO_ABASTO",
  marketName:"Mercado de Abasto de Querétaro",origin:"Nacional",qualityGrade:"Primera",
  presentation:"Caja 10 kg",normalizedMinPerKg:"18.000000",normalizedMaxPerKg:"24.000000",
  normalizedModePerKg:"21.000000",currency:"MXN",normalizationMethod:"declared net content",
  sourceUrl:"https://example.invalid/source",notes:"Referencia de prueba"
 }});
 const result=await readAgroLotNetback(client,{tenantId:"tenant-a",locationId:"location-a",productionLotId:lotId,now:new Date("2026-12-30T18:00:00.000Z")});
 assert.equal(result.marketReference.status,"context_only");
 assert.equal(result.marketReference.freshness,"current");
 assert.equal(result.marketReference.comparability.productCode,"matched");
 assert.equal(result.marketReference.comparability.state,"matched");
 assert.equal(result.marketReference.comparability.lotSpecificationStatus,"missing");
 assert.equal(result.marketReference.comparability.quoteMappingStatus,"missing");
 assert.equal(result.marketReference.comparability.status,"lot_spec_missing");
 assert.deepEqual(result.marketReference.comparability.matchedDimensions,[]);
 assert.equal(result.marketReference.comparability.farmGateEquivalent,false);
 assert.equal(result.marketReference.priceComparison,null);
 assert.match(result.marketReference.warning,/todavía no tiene una especificación comercial declarada/);
});
test("future-dated market observations are not treated as current references",async()=>{
 const client=makeClient({marketQuote:{
  sourceCode:"SNIIM_QRO",sourceName:"Sistema Nacional de Información e Integración de Mercados",
  authority:"Secretaría de Economía",observedOn:"2026-12-31",marketCode:"QRO_ABASTO",
  marketName:"Mercado de Abasto de Querétaro",origin:"Nacional",qualityGrade:"Primera",
  presentation:"Caja 10 kg",normalizedMinPerKg:"18.000000",normalizedMaxPerKg:"24.000000",
  normalizedModePerKg:"21.000000",currency:"MXN",normalizationMethod:"declared net content",
  sourceUrl:"https://example.invalid/source",notes:"Referencia futura de prueba"
 }});
 const result=await readAgroLotNetback(client,{tenantId:"tenant-a",locationId:"location-a",productionLotId:lotId,now:new Date("2026-12-30T18:00:00.000Z")});
 assert.equal(result.marketReference.status,"invalid_date");
 assert.equal(result.marketReference.freshness,"invalid_future_date");
 assert.equal(result.marketReference.priceComparison,null);
 assert.match(result.marketReference.warning,/posterior a la fecha de evaluación/);
});

const commercialSchemaCode="agro.crop.tomate_saladette";
const commercialSpecification={
 schemaCode:commercialSchemaCode,
 schemaVersion:1,
 dimensions:{
  quality_grade_code:{schemeCode:"MEX_SAGARPA_GRADE_V1",code:"PRIMERA"},
  variety_code:{schemeCode:"NODALTRA_CULTIVAR_V1",code:"SALADette".toUpperCase()},
  presentation_code:{code:"BOX"},
  net_content:{value:"30",unit:"kg"},
  condition_code:{code:"AMBIENT"},
  delivery_basis_code:{code:"FARM_GATE"},
  delivery_point_code:{schemeCode:"SNIIM_MARKET_V1",code:"QRO_MERCADO_ABASTO"},
  calibre_code:{schemeCode:"NODALTRA_CALIBRE_V1",code:"MEDIUM"}
 }
};
const commercialSpecSchemaRow={
 schemaCode:commercialSchemaCode,schemaVersion:1,productCategory:"crop",productCode:"TOM-SAL",
 schemaName:"Tomate saladette v1",schemaStatus:"active"
};
const commercialSpecDimensions=[
 {dimensionCode:"quality_grade_code",displayName:"Grado",valueMode:"schemed",unitCode:null,comparisonRule:"exact",requiredForComparability:true,tolerance:"0",minimumValue:null,maximumValue:null,values:[]},
 {dimensionCode:"variety_code",displayName:"Variedad",valueMode:"schemed",unitCode:null,comparisonRule:"exact",requiredForComparability:true,tolerance:"0",minimumValue:null,maximumValue:null,values:[]},
 {dimensionCode:"calibre_code",displayName:"Calibre",valueMode:"schemed",unitCode:null,comparisonRule:"exact",requiredForComparability:true,tolerance:"0",minimumValue:null,maximumValue:null,values:[]},
 {dimensionCode:"presentation_code",displayName:"Presentación",valueMode:"controlled",unitCode:null,comparisonRule:"exact",requiredForComparability:true,tolerance:"0",minimumValue:null,maximumValue:null,values:[{valueCode:"BOX",valueNamespace:"NODALTRA",displayLabel:"Caja"}]},
 {dimensionCode:"net_content",displayName:"Contenido neto",valueMode:"numeric",unitCode:"kg",comparisonRule:"numeric_tolerance",requiredForComparability:true,tolerance:"0.01",minimumValue:"0.000001",maximumValue:"100000",values:[]},
 {dimensionCode:"condition_code",displayName:"Conservación",valueMode:"controlled",unitCode:null,comparisonRule:"exact",requiredForComparability:true,tolerance:"0",minimumValue:null,maximumValue:null,values:[{valueCode:"AMBIENT",valueNamespace:"NODALTRA",displayLabel:"Ambiente"}]},
 {dimensionCode:"delivery_basis_code",displayName:"Base comercial",valueMode:"controlled",unitCode:null,comparisonRule:"exact",requiredForComparability:true,tolerance:"0",minimumValue:null,maximumValue:null,values:[{valueCode:"FARM_GATE",valueNamespace:"NODALTRA",displayLabel:"En origen"}]},
 {dimensionCode:"delivery_point_code",displayName:"Punto de entrega",valueMode:"schemed",unitCode:null,comparisonRule:"exact",requiredForComparability:true,tolerance:"0",minimumValue:null,maximumValue:null,values:[]}
];
test("market reference becomes comparable only with independently verified lot spec and quote mapping",async()=>{
 const client=makeClient({
  marketQuote:{
   quoteId:"88888888-8888-4888-8888-888888888888",
   sourceCode:"SNIIM_QRO",sourceName:"Sistema Nacional de Información e Integración de Mercados",
   authority:"Secretaría de Economía",observedOn:"2026-12-20",marketCode:"QRO_ABASTO",
   marketName:"Mercado de Abasto de Querétaro",origin:"Nacional",qualityGrade:"Primera",
   presentation:"Caja 30 kg",normalizedMinPerKg:"18.000000",normalizedMaxPerKg:"24.000000",
   normalizedModePerKg:"21.000000",currency:"MXN",normalizationMethod:"declared net content",
   sourceUrl:"https://example.invalid/source",notes:"Referencia de prueba"
  },
  lotSpec:{
   snapshotId:"66666666-6666-4666-8666-666666666666",
   schemaCode:commercialSchemaCode,schemaVersion:1,specification:commercialSpecification,
   revision:1,reviewDecision:"verified",reviewedAt:"2026-12-21T12:00:00.000Z"
  },
  quoteMapping:{
   mappingStatus:"verified",
   normalizedSpecification:{...commercialSpecification,dimensions:{...commercialSpecification.dimensions,net_content:{value:"30.005",unit:"kg"}}},
   mappingMethod:"source_document",mappingEvidenceReference:"SNIIM-QRO-RAW-2026-12",
   revision:2,mappedAt:"2026-12-21T10:00:00.000Z",reviewedAt:"2026-12-21T12:00:00.000Z"
  },
  specSchema:commercialSpecSchemaRow,
  specDimensions:commercialSpecDimensions
 });
 const result=await readAgroLotNetback(client,{tenantId:"tenant-a",locationId:"location-a",productionLotId:lotId,now:new Date("2026-12-30T18:00:00.000Z")});
 assert.equal(result.marketReference.status,"comparable");
 assert.equal(result.marketReference.comparability.status,"compatible");
 assert.equal(result.marketReference.comparability.lotSpecificationStatus,"verified");
 assert.equal(result.marketReference.comparability.quoteMappingStatus,"verified");
 assert.deepEqual(result.marketReference.comparability.missingDimensions,[]);
 assert.deepEqual(result.marketReference.comparability.mismatchedDimensions,[]);
 assert.equal(result.marketReference.useAsFarmGatePrice,false);
 assert.equal(result.marketReference.priceComparison,null);
});
test("market reference stays context-only when source mapping is pending review",async()=>{
 const client=makeClient({
  marketQuote:{quoteId:"88888888-8888-4888-8888-888888888888",sourceCode:"SNIIM_QRO",sourceName:"SNIIM",observedOn:"2026-12-20",marketCode:"QRO",marketName:"Mercado de Abasto",origin:"Nacional",qualityGrade:"Primera",presentation:"Caja",normalizedMinPerKg:"18",normalizedMaxPerKg:"24",normalizedModePerKg:"21",currency:"MXN"},
  lotSpec:{snapshotId:"66666666-6666-4666-8666-666666666666",schemaCode:commercialSchemaCode,schemaVersion:1,specification:commercialSpecification,revision:1,reviewDecision:"verified"},
  quoteMapping:{mappingStatus:"pending_review",normalizedSpecification:commercialSpecification},
  specSchema:commercialSpecSchemaRow,specDimensions:commercialSpecDimensions
 });
 const result=await readAgroLotNetback(client,{tenantId:"tenant-a",locationId:"location-a",productionLotId:lotId,now:new Date("2026-12-30T18:00:00.000Z")});
 assert.equal(result.marketReference.status,"context_only");
 assert.equal(result.marketReference.comparability.status,"quote_mapping_unverified");
 assert.equal(result.marketReference.priceComparison,null);
});
