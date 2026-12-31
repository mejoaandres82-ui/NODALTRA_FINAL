import test from "node:test";
import assert from "node:assert/strict";
import { scoreAgroOffer } from "../src/agro-network.mjs";

test("scores product, destination, price, quantity and delivery transparently",()=>{
 const result=scoreAgroOffer(
  {product_category:"crop",product_code:"tomato",product_name:"Tomate saladette",quantity_unit:"kg",currency:"MXN",quantity_requested:"100",quantity_committed:"0",quantity_fulfilled:"0",destination_state_code:"MX-QRO",destination_municipality_code:"22-014",target_price_minor:1200,delivery_from:"2026-12-22",delivery_until:"2026-12-30"},
  {product_category:"crop",product_code:"tomato",product_name:"Tomate",quantity_unit:"kg",currency:"MXN",quantity_available:"250",minimum_quantity:"20",price_minor:1000,state_code:"MX-QRO",municipality_code:"22-014",delivery_from:"2026-12-23"}
 );
 assert.equal(result.score,100);
 assert.deepEqual(result.breakdown,{product:30,region:15,price:15,quantity:10,delivery:10,quality:0,commercialSpec:0});
 assert.deepEqual(result.scoreBasis,{earned:80,available:80});
 assert.equal(result.commercialSpecCompatibility.status,"not_requested");
 assert.equal(result.qualityCompatibility.status,"not_requested");
});
test("rejects mismatched product, unit or currency",()=>{
 const result=scoreAgroOffer(
  {product_category:"crop",product_code:"maize",product_name:"Maíz",quantity_unit:"kg",currency:"MXN",quantity_requested:"10",destination_state_code:"MX-QRO"},
  {product_category:"livestock",product_code:"cattle",product_name:"Bovino",quantity_unit:"ton",currency:"USD",quantity_available:"100",minimum_quantity:"1",price_minor:100,state_code:"MX-QRO"}
 );
 assert.equal(result.eligible,false);
 assert.equal(result.score,0);
});

test("excludes a B2B offer when requested quality is not evidenced by the lot",()=>{
 const demand={product_category:"crop",product_code:"maize",product_name:"Maíz",quantity_unit:"kg",currency:"MXN",quantity_requested:"10",destination_state_code:"MX-QRO",quality_requirements:{schemaVersion:1,attributes:[{code:"moisture_pct",operator:"lte",value:14,unit:"%",evidencePolicy:"lab_or_certificate"}]}};
 const offer={product_category:"crop",product_code:"maize",product_name:"Maíz",quantity_unit:"kg",currency:"MXN",quantity_available:"100",minimum_quantity:"1",price_minor:100,state_code:"MX-QRO",quality_check_status:"passed",lot_quality_status:"verified",quality_check_results:{capturedIn:"NODALTRA"}};
 const result=scoreAgroOffer(demand,offer);
 assert.equal(result.eligible,false);
 assert.equal(result.score,0);
 assert.equal(result.qualityCompatibility.status,"insufficient_evidence");
});

test("awards quality points only when every buyer threshold is satisfied with sufficient evidence",()=>{
 const demand={product_category:"crop",product_code:"maize",product_name:"Maíz",quantity_unit:"kg",currency:"MXN",quantity_requested:"10",quantity_committed:"0",quantity_fulfilled:"0",destination_state_code:"MX-QRO",destination_municipality_code:"22-014",quality_requirements:{schemaVersion:1,attributes:[{code:"moisture_pct",operator:"lte",value:14,unit:"%",evidencePolicy:"lab_or_certificate"}]}};
 const offer={product_category:"crop",product_code:"maize",product_name:"Maíz",quantity_unit:"kg",currency:"MXN",quantity_available:"100",minimum_quantity:"1",price_minor:100,state_code:"MX-QRO",municipality_code:"22-014",quality_check_status:"passed",lot_quality_status:"verified",quality_check_results:{schemaVersion:1,attributes:[{code:"moisture_pct",value:12,unit:"%",evidenceType:"laboratory_test",method:"Humedad gravimétrica",evidenceRef:"LAB-01",observedAt:"2026-12-29T10:00:00Z"}]}};
 const result=scoreAgroOffer(demand,offer);
 assert.equal(result.eligible,true);
 assert.equal(result.score,100);
 assert.equal(result.breakdown.quality,10);
 assert.equal(result.qualityCompatibility.status,"compatible");
});

test("excludes a B2B offer when measured quality breaches the buyer threshold",()=>{
 const demand={product_category:"crop",product_code:"maize",product_name:"Maíz",quantity_unit:"kg",currency:"MXN",quantity_requested:"10",destination_state_code:"MX-QRO",quality_requirements:{schemaVersion:1,attributes:[{code:"moisture_pct",operator:"lte",value:14,unit:"%"}]}};
 const offer={product_category:"crop",product_code:"maize",product_name:"Maíz",quantity_unit:"kg",currency:"MXN",quantity_available:"100",minimum_quantity:"1",price_minor:100,state_code:"MX-QRO",quality_check_status:"passed",lot_quality_status:"verified",quality_check_results:{schemaVersion:1,attributes:[{code:"moisture_pct",value:16,unit:"%",evidenceType:"instrument_measured",method:"Medidor de humedad",observedAt:"2026-12-29T10:00:00Z"}]}};
 const result=scoreAgroOffer(demand,offer);
 assert.equal(result.eligible,false);
 assert.equal(result.qualityCompatibility.status,"incompatible");
});

import {
 normalizeAgroCommercialSpecification,
 normalizeAgroCommercialRequirements,
 compareAgroCommercialSpecifications,
 evaluateAgroCommercialSpecCompatibility
} from "../src/agro-product-specs.mjs";

const commercialSchema={
 schemaCode:"agro.crop.tomate_saladette",schemaVersion:1,productCategory:"crop",productCode:"tomate_saladette",
 dimensions:[
  {dimensionCode:"quality_grade_code",valueMode:"schemed",requiredForComparability:true},
  {dimensionCode:"variety_code",valueMode:"schemed",requiredForComparability:true},
  {dimensionCode:"calibre_code",valueMode:"schemed",requiredForComparability:true},
  {dimensionCode:"presentation_code",valueMode:"controlled",requiredForComparability:true,values:[{valueCode:"BOX"}]},
  {dimensionCode:"net_content",valueMode:"numeric",unitCode:"kg",comparisonRule:"numeric_tolerance",requiredForComparability:true,tolerance:"0.01",minimumValue:"0.000001",maximumValue:"100000"},
  {dimensionCode:"condition_code",valueMode:"controlled",requiredForComparability:true,values:[{valueCode:"AMBIENT"},{valueCode:"CHILLED"}]},
  {dimensionCode:"delivery_basis_code",valueMode:"controlled",requiredForComparability:true,values:[{valueCode:"FARM_GATE"}]},
  {dimensionCode:"delivery_point_code",valueMode:"schemed",requiredForComparability:true}
 ]
};
const commercialSpec=(gradeScheme="SNIIM_QRO_RAW_V1",gradeCode="PRIMERA",netContent="30")=>({
 schemaCode:"agro.crop.tomate_saladette",schemaVersion:1,dimensions:{
  quality_grade_code:{schemeCode:gradeScheme,code:gradeCode},
  variety_code:{schemeCode:"NODALTRA_CULTIVAR_V1",code:"SALADette".toUpperCase()},
  calibre_code:{schemeCode:"NODALTRA_CALIBRE_V1",code:"MEDIUM"},
  presentation_code:{code:"BOX"},
  net_content:{value:netContent,unit:"kg"},
  condition_code:{code:"AMBIENT"},
  delivery_basis_code:{code:"FARM_GATE"},
  delivery_point_code:{schemeCode:"SNIIM_MARKET_V1",code:"QRO_MERCADO_ABASTO"}
 }
});

test("normalizes a product-specific commercial specification with exact namespace and units",()=>{
 const normalized=normalizeAgroCommercialSpecification(commercialSpec(),commercialSchema);
 assert.equal(normalized.schemaCode,commercialSchema.schemaCode);
 assert.deepEqual(normalized.dimensions.quality_grade_code,{schemeCode:"SNIIM_QRO_RAW_V1",code:"PRIMERA"});
 assert.deepEqual(normalized.dimensions.presentation_code,{code:"BOX"});
 assert.equal(normalized.dimensions.net_content.value,"30");
});
test("rejects unknown dimensions, values, invalid schemes and unit mismatches",()=>{
 assert.throws(()=>normalizeAgroCommercialSpecification({...commercialSpec(),dimensions:{...commercialSpec().dimensions,unknown_dimension:{code:"X"}}},commercialSchema),{code:"UNKNOWN_SPEC_DIMENSION"});
 assert.throws(()=>normalizeAgroCommercialSpecification({...commercialSpec(),dimensions:{...commercialSpec().dimensions,presentation_code:{code:"PALLET"}}},commercialSchema),{code:"UNKNOWN_CONTROLLED_SPEC_VALUE"});
 assert.throws(()=>normalizeAgroCommercialSpecification({...commercialSpec(),dimensions:{...commercialSpec().dimensions,net_content:{value:30,unit:"lb"}}},commercialSchema),{code:"SPEC_UNIT_MISMATCH"});
 assert.throws(()=>normalizeAgroCommercialSpecification({...commercialSpec(),dimensions:{...commercialSpec().dimensions,quality_grade_code:{schemeCode:"bad scheme",code:"PRIMERA"}}},commercialSchema),{code:"INVALID_SCHEMED_SPEC_VALUE"});
});
test("only exact namespace and code pairs match for grade and variety",()=>{
 const demand=normalizeAgroCommercialRequirements(commercialSpec("MEX_SAGARPA_GRADE_V1","PRIMERA","30"),commercialSchema);
 const exact=normalizeAgroCommercialSpecification(commercialSpec("MEX_SAGARPA_GRADE_V1","PRIMERA","30.005"),commercialSchema);
 const match=compareAgroCommercialSpecifications(demand,exact,commercialSchema);
 assert.equal(match.eligible,true);
 assert.equal(match.status,"compatible");
 const otherScheme=normalizeAgroCommercialSpecification(commercialSpec("SNIIM_QRO_RAW_V1","PRIMERA","30"),commercialSchema);
 const mismatch=compareAgroCommercialSpecifications(demand,otherScheme,commercialSchema);
 assert.equal(mismatch.eligible,false);
 assert.equal(mismatch.status,"incompatible");
 assert.ok(mismatch.mismatchedDimensions.includes("quality_grade_code"));
});
test("commercial demand is hard-blocked when the lot specification is not independently verified",()=>{
 const demand={commercial_requirements:commercialSpec()};
 const pending=evaluateAgroCommercialSpecCompatibility(demand,{commercial_spec_status:"missing",commercial_specification:null},commercialSchema);
 assert.equal(pending.eligible,false);
 assert.equal(pending.status,"insufficient_evidence");
 const absentSchema=evaluateAgroCommercialSpecCompatibility(demand,{commercial_spec_status:"verified",commercial_specification:commercialSpec()},null);
 assert.equal(absentSchema.eligible,false);
 assert.equal(absentSchema.status,"insufficient_evidence");
 const verified=evaluateAgroCommercialSpecCompatibility(demand,{commercial_spec_status:"verified",commercial_specification:commercialSpec()},commercialSchema);
 assert.equal(verified.eligible,true);
 assert.equal(verified.status,"compatible");
});

test("commercial numeric tolerance uses exact decimal arithmetic at large magnitudes",()=>{
 const schema={...commercialSchema,dimensions:commercialSchema.dimensions.map(d=>d.dimensionCode==="net_content"?{...d,tolerance:"0",maximumValue:"9999999999"}:d)};
 const left=normalizeAgroCommercialSpecification(commercialSpec("MEX_SAGARPA_GRADE_V1","PRIMERA","1000000000.00000001"),schema);
 const right=normalizeAgroCommercialSpecification(commercialSpec("MEX_SAGARPA_GRADE_V1","PRIMERA","1000000000.00000002"),schema);
 const result=compareAgroCommercialSpecifications(left,right,schema);
 assert.equal(result.eligible,false);
 assert.equal(result.status,"incompatible");
 assert.ok(result.mismatchedDimensions.includes("net_content"));
});
