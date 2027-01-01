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
 assert.ok(catalog.sources.some(source=>source.sourceId==="siap_agricultural_municipal"&&source.sourceCode==="SIAP_AGRICOLA_MUNI"&&source.official));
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
test("SIAP agrícola municipal es referencia pública de plataforma separada del consentimiento de la parcela",()=>{
 const item=buildDataAcquisitionPlan(baseline()).recommendations.find(value=>value.sourceId==="siap_agricultural_municipal");
 const source=getDataAcquisitionCatalog({countryCode:"MX"}).sources.find(value=>value.sourceId==="siap_agricultural_municipal");
 assert.equal(item.sourceScope,"platform_reference"); assert.equal(item.sourceCode,"SIAP_AGRICOLA_MUNI");
 assert.equal(item.status,"platform_reference_pending"); assert.equal(item.gates.ownerConsent,null);
 assert.equal(item.authorized,false); assert.equal(source.coveragePeriod,"2003-2025");
 assert.equal(item.downloadUrl,"https://nube.agricultura.gob.mx/index.php?ANIO=2025&view=10AE434F-A2158368-A120BC5A-EDF4AFAA");
});
test("sin consentimiento no hay captura automática aunque existan conexiones declaradas",()=>{
 const plan=buildDataAcquisitionPlan(baseline({status:"owner_review_pending",monitoringConsent:{status:"not_granted"}}));
 assert.equal(plan.consentGranted,false);
 const publicSiap=plan.recommendations.find(item=>item.sourceId==="siap_agricultural_municipal");
 const tenantWeather=plan.recommendations.find(item=>item.sourceId==="nasa_power_daily");
 assert.equal(publicSiap.status,"platform_reference_pending"); assert.equal(publicSiap.gates.ownerConsent,null);
 assert.equal(tenantWeather.status,"owner_consent_required");
 for(const item of plan.recommendations) assert.equal(item.automaticCollectionEnabled,false);
});
test("nuevas clases de datos requieren revisión explícita de política",()=>{
 const plan=buildDataAcquisitionPlan(baseline({dataPolicy:{permittedDataClasses:["operational_metric","geospatial_location"]}}));
 const item=plan.recommendations.find(value=>value.sourceId==="owner_csv_exports");
 assert.equal(item.status,"data_policy_review_required");
});
test("metadatos de evidencia preservan SHA-256 y rechazan campos o URLs arbitrarios",()=>{
 const result=validateAcquisitionEvidenceMetadata({sourceId:"siap_agricultural_municipal",sourceSha256:"a".repeat(64),retrievedAt:"2027-01-01T12:00:00.000Z",temporalKind:"documented",geographicResolution:"municipal"});
 assert.equal(result.sourceSha256,"a".repeat(64)); assert.match(result.sourceUrl,/^https:/);
 assert.throws(()=>validateAcquisitionEvidenceMetadata({sourceId:"siap_agricultural_municipal",sourceUrl:"http://example.com"}),{code:"SOURCE_URL_HTTPS_REQUIRED"});
 assert.throws(()=>validateAcquisitionEvidenceMetadata({sourceId:"siap_siacon_agricultural_annual",accessToken:"secret"}),{code:"UNKNOWN_EVIDENCE_METADATA_FIELD"});
 assert.throws(()=>validateAcquisitionEvidenceMetadata({sourceId:"missing"}),{code:"UNKNOWN_DATA_SOURCE"});
});
test("Copernicus STAC es un conector público de metadatos y SNIIM requiere ingesta revisada",()=>{
 const plan=buildDataAcquisitionPlan(baseline());
 const stac=plan.recommendations.find(item=>item.sourceId==="copernicus_stac");
 const sniim=plan.recommendations.find(item=>item.sourceId==="sniim_market_prices");
 const bie=plan.recommendations.find(item=>item.sourceId==="inegi_bie_api");
 assert.equal(stac.sourceScope,"platform_reference");
 assert.equal(stac.status,"platform_connector_available");
 assert.equal(stac.authorized,true);
 assert.equal(stac.automaticCollectionEnabled,false);
 assert.equal(sniim.status,"platform_capture_required");
 assert.equal(sniim.authorized,false);
 assert.ok(sniim.blockers.includes("HUMAN_REVIEWED_CAPTURE_REQUIRED"));
 assert.equal(bie.status,"platform_connection_required");
 assert.equal(bie.authorized,false);
});
test("estándares interoperables seleccionados permanecen identificados por versión",()=>{
 const standards=getDataAcquisitionStandards();
 for(const id of ["ogc-sensorthings-2.0","ogc-stac-1.1","adapt-2.0"]) assert.ok(standards.some(item=>item.standardId===id));
});
