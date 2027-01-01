import test from "node:test";
import assert from "node:assert/strict";
import { buildDataAcquisitionPlan, getDataAcquisitionCatalog, getDataAcquisitionStandards, validateAcquisitionEvidenceMetadata } from "../src/data-acquisition.mjs";

const ownerId = "11111111-1111-4111-8111-111111111111";
function baseline(overrides = {}) {
  return {
    schemaVersion:1, baselineId:"qro_producer_baseline", version:3,
    tenantId:"tenant-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    locationId:"location-bbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    ownerActorId:ownerId, status:"approved",
    jurisdiction:{countryCode:"MX",stateCode:"MX-QUE",municipalityCode:"MX-QUE-014"},
    businessProfile:{industryCode:"agriculture",organizationType:"producer",activityCodes:["crop_production","livestock_production","wholesale_sale"]},
    systems:[{systemId:"nodaltra_public_meteorology",systemType:"government_portal",integrationMode:"public_api_read",accessMode:"read_only",sourceRefs:["nasa_power_daily","met_norway_locationforecast"],dataClasses:["operational_metric","geospatial_location"],connectionStatus:"connected"}],
    pathways:[], monitoringConsent:{status:"granted",purposeCodes:["operational_monitoring"]},
    dataPolicy:{permittedDataClasses:["operational_metric","geospatial_location","inventory_availability","quality_summary","product_specification","commercial_quote","product_catalog"],permittedPurposes:["operational_monitoring"],modelTrainingAllowed:false,crossTenantSharingAllowed:false},
    ...overrides
  };
}
test("catálogo declara fuentes oficiales, cobertura, modalidad de integración y limitaciones",()=>{
 const catalog=getDataAcquisitionCatalog({countryCode:"MX"});
 assert.ok(catalog.sources.length>=12);
 assert.equal(new Set(catalog.sources.map(source=>source.sourceId)).size,catalog.sources.length);
 assert.ok(catalog.sources.some(source=>source.sourceId==="siap_siacon_agricultural_annual"&&source.official));
 assert.ok(catalog.sources.some(source=>source.sourceId==="ogc_sensorthings"&&source.integrationMode==="api_read"));
 assert.ok(catalog.sources.some(source=>source.sourceId==="owner_manual_field_observations"&&source.integrationMode==="manual_attestation"));
});
test("WaPOR está excluido para México y no rellena datos geográficos ausentes",()=>{
 const source=getDataAcquisitionCatalog({countryCode:"MX"}).sources.find(item=>item.sourceId==="fao_wapor");
 assert.equal(source.coverageForRequestedCountry,false); assert.equal(source.recommended,false);
});
test("NASA y MET existentes se presentan en solo lectura, sin grants de agentes",()=>{
 const plan=buildDataAcquisitionPlan(baseline());
 for(const sourceId of ["nasa_power_daily","met_norway_locationforecast"]){
  const item=plan.recommendations.find(value=>value.sourceId===sourceId);
  assert.equal(item.status,"connected_read_only"); assert.equal(item.authorized,true);
  assert.equal(item.automaticCollectionEnabled,false); assert.equal(item.crossTenantSharingEnabled,false);
 }
 assert.equal(plan.executionPolicy.agentGrantsCreated,false);
});
test("SIAP agrícola requiere registrar un sistema y cargar exportación de propietario",()=>{
 const item=buildDataAcquisitionPlan(baseline()).recommendations.find(value=>value.sourceId==="siap_siacon_agricultural_annual");
 assert.equal(item.status,"owner_connection_required"); assert.equal(item.authorized,false);
 assert.match(item.nextAction,/Registrar el sistema/);
});
test("sin consentimiento no hay captura automática aunque existan conexiones declaradas",()=>{
 const plan=buildDataAcquisitionPlan(baseline({status:"owner_review_pending",monitoringConsent:{status:"not_granted"}}));
 assert.equal(plan.consentGranted,false);
 for(const item of plan.recommendations){assert.equal(item.automaticCollectionEnabled,false);assert.notEqual(item.status,"connected_read_only");}
});
test("nuevas clases de datos requieren revisión explícita de política",()=>{
 const plan=buildDataAcquisitionPlan(baseline({dataPolicy:{permittedDataClasses:["operational_metric","geospatial_location"]}}));
 const item=plan.recommendations.find(value=>value.sourceId==="sniim_market_prices");
 assert.equal(item.status,"data_policy_review_required");
});
test("metadatos de evidencia preservan SHA-256 y rechazan campos o URLs arbitrarios",()=>{
 const result=validateAcquisitionEvidenceMetadata({sourceId:"siap_siacon_agricultural_annual",sourceSha256:"a".repeat(64),retrievedAt:"2027-01-01T12:00:00.000Z",temporalKind:"documented",geographicResolution:"municipal"});
 assert.equal(result.sourceSha256,"a".repeat(64)); assert.match(result.sourceUrl,/^https:/);
 assert.throws(()=>validateAcquisitionEvidenceMetadata({sourceId:"siap_siacon_agricultural_annual",sourceUrl:"http://example.com"}),{code:"SOURCE_URL_HTTPS_REQUIRED"});
 assert.throws(()=>validateAcquisitionEvidenceMetadata({sourceId:"siap_siacon_agricultural_annual",accessToken:"secret"}),{code:"UNKNOWN_EVIDENCE_METADATA_FIELD"});
 assert.throws(()=>validateAcquisitionEvidenceMetadata({sourceId:"missing"}),{code:"UNKNOWN_DATA_SOURCE"});
});
test("estándares interoperables seleccionados permanecen identificados por versión",()=>{
 const standards=getDataAcquisitionStandards();
 for(const id of ["ogc-sensorthings-2.0","ogc-stac-1.1","adapt-2.0"]) assert.ok(standards.some(item=>item.standardId===id));
});
