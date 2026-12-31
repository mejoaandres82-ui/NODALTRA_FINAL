import test from "node:test";
import assert from "node:assert/strict";
import { renderOperatingSystemWorkspace } from "../src/operating-system-view.mjs";

const baseline={
  schemaVersion:1,baselineId:"producer_inventory_to_sale",version:2,
  tenantId:"tenant-test-1234",locationId:"location-test-1234",ownerActorId:"11111111-1111-4111-8111-111111111111",
  status:"approved",
  jurisdiction:{countryCode:"MX",stateCode:"MX-QUE",municipalityCode:null},
  businessProfile:{industryCode:"agriculture",organizationType:"producer",activityCodes:["crop_production"]},
  systems:[{
    systemId:"farm_spreadsheet",systemType:"spreadsheet",displayName:"Bitácora <inventario>",
    ownerRole:"owner",integrationMode:"manual_attestation",accessMode:"read_only",
    credentialReference:null,sourceRefs:[],dataClasses:["operational_metric"],criticality:"high",
    expectedIntervalMinutes:1440,connectionStatus:"owner_confirmed"
  }],
  pathways:[{
    pathwayId:"primary_pathway",activityCode:"crop_production",displayName:"Producción a inventario",
    systemRefs:["farm_spreadsheet"],participantRoles:["producer","owner"],
    dataClasses:["operational_metric"],criticality:"high",expectedIntervalMinutes:1440,
    metrics:[{
      metricId:"primary_metric",description:"Volumen comercializable",unit:"toneladas",
      direction:"higher_is_better",baselineValue:10,targetValue:12,minimumValue:null,maximumValue:null,
      criticality:"high",measurementMethod:"Conciliación de báscula"
    }],
    controlPoints:[{controlId:"primary_control",ownerRole:"owner",requirement:"Conciliar lote y peso",criticality:"high"}]
  }],
  monitoringPolicy:{
    minimumObservationWindowDays:1,minimumObservationsPerCriticalPathway:2,
    freshnessSloMinutes:10080,minimumDataCompletenessPercent:80,
    minimumSourceAvailabilityPercent:80,requireOwnerOutcomeReview:true
  },
  monitoringConsent:{status:"granted",grantedByActorId:"11111111-1111-4111-8111-111111111111",
    grantedAt:"2026-12-30T10:00:00Z",purposeCodes:["operational_monitoring"],revokedAt:null,revocationReason:null},
  dataPolicy:{permittedPurposes:["operational_monitoring"],permittedDataClasses:["operational_metric"],
    retentionPolicyRef:"nodaltra_default_365d",modelTrainingAllowed:false,crossTenantSharingAllowed:false},
  createdAt:"2026-12-30T09:00:00Z",approvedAt:"2026-12-30T10:00:00Z",
  approvedByActorId:"11111111-1111-4111-8111-111111111111"
};
const observation={
  schemaVersion:1,observationId:"obs_test_123",baselineId:baseline.baselineId,baselineVersion:2,
  tenantId:baseline.tenantId,systemId:"farm_spreadsheet",pathwayId:"primary_pathway",
  sourceRef:"farm_spreadsheet",observedAt:"2026-12-30T11:00:00Z",recordedAt:"2026-12-30T11:01:00Z",
  healthStatus:"degraded",dataCompletenessPercent:80,sourceAvailabilityPercent:80,
  metrics:[{metricId:"primary_metric",value:11,unit:"toneladas",classification:"declared",
    observedAt:"2026-12-30T11:00:00Z",evidenceRefs:["manual_reference_001"]}],
  anomalies:[],evidenceRefs:["manual_reference_001"]
};

test("la consola de propietario expone el mapeo, la aprobación, observaciones y revocación",()=>{
  const html=renderOperatingSystemWorkspace({
    baselines:[{baseline,observations:[observation],readiness:{status:"read_only_monitoring",
      individualValueValidated:false,observationCount:1,reasons:["Falta una muestra y ventana de observación."]}}],
    permissions:["operating_system.baseline.read","operating_system.baseline.manage",
      "operating_system.monitoring.read","operating_system.monitoring.write","operating_system.outcome.review"]
  });
  assert.match(html,/Registrar un proceso operativo/);
  assert.match(html,/Registrar observación inmutable/);
  assert.match(html,/Suspender y revocar consentimiento/);
  assert.match(html,/Bitácora &lt;inventario&gt;/);
  assert.doesNotMatch(html,/<script>/i);
});

test("el operador consulta la evidencia pero no recibe controles de escritura o aprobación",()=>{
  const pending={...baseline,status:"owner_review_pending",
    monitoringConsent:{...baseline.monitoringConsent,status:"not_granted",grantedByActorId:null,grantedAt:null}};
  const html=renderOperatingSystemWorkspace({
    baselines:[{baseline:pending,observations:[],readiness:{status:"baseline_pending",reasons:[]}}],
    permissions:["operating_system.baseline.read","operating_system.monitoring.read"]
  });
  assert.match(html,/Baselines de esta organización/);
  assert.doesNotMatch(html,/operating-baseline-form/);
  assert.doesNotMatch(html,/os-approve-form/);
  assert.doesNotMatch(html,/os-observation-form/);
  assert.doesNotMatch(html,/os-suspend/);
});

test("un usuario de solo lectura no ve el constructor ni acciones de escritura",()=>{
  const html=renderOperatingSystemWorkspace({
    baselines:[{baseline,observations:[observation],readiness:{status:"read_only_monitoring",reasons:[]}}],
    permissions:["operating_system.baseline.read","operating_system.monitoring.read"]
  });
  assert.doesNotMatch(html,/operating-baseline-form/);
  assert.doesNotMatch(html,/os-observation-form/);
  assert.doesNotMatch(html,/os-outcome-form/);
});

test("el gerente puede registrar observaciones pero no aprobar, revocar ni validar resultados",()=>{
  const html=renderOperatingSystemWorkspace({
    baselines:[{baseline,observations:[observation],readiness:{status:"read_only_monitoring",
      individualValueValidated:false,observationCount:1,reasons:["Falta una muestra."]}}],
    permissions:["operating_system.baseline.read","operating_system.monitoring.read","operating_system.monitoring.write"]
  });
  assert.match(html,/os-observation-form/);
  assert.doesNotMatch(html,/os-approve-form/);
  assert.doesNotMatch(html,/os-suspend/);
  assert.doesNotMatch(html,/os-outcome-form/);
  assert.doesNotMatch(html,/operating-baseline-form/);
});

test("la revisión del propietario precarga valor y evidencia de una observación compatible",()=>{
  const html=renderOperatingSystemWorkspace({
    baselines:[{baseline,observations:[observation],readiness:{status:"outcome_review_pending",
      individualValueValidated:false,observationCount:2,reasons:["Falta la revisión del propietario."]}}],
    permissions:["operating_system.baseline.read","operating_system.baseline.manage",
      "operating_system.monitoring.read","operating_system.monitoring.write","operating_system.outcome.review"]
  });
  assert.match(html,/value="11"/);
  assert.match(html,/manual_reference_001/);
  assert.match(html,/Enviar revisión del propietario/);
});
