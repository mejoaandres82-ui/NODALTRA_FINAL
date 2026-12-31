import test from "node:test";
import assert from "node:assert/strict";
import {
  AGENT_SPECIALIST_PROFILES,
  getSpecialistAgentCatalog,
  getSpecialistAgentProfile,
  validateSpecialistAgentBaselineBinding,
  validateSpecialistAgentCatalog,
  validateSpecialistAgentGrant,
  validateSpecialistAgentRuntimeRequest
} from "../src/agent-specialist-registry.mjs";

const inventoryProfile = AGENT_SPECIALIST_PROFILES.find(item => item.agentId === "inventory_availability");
const mapping = inventoryProfile.toolMappings[0];

const grant = {
  schemaVersion:1,grantId:"inventory_read",version:1,tenantId:"tenant-qro",
  baselineId:"producer_baseline",baselineVersion:3,
  agentId:inventoryProfile.agentId,serviceId:inventoryProfile.serviceId,serviceVersion:inventoryProfile.serviceVersion,
  status:"pending",issuedByActorId:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  approvedByActorId:null,approvedAt:null,validFrom:"2026-12-30T12:00:00Z",expiresAt:"2027-01-30T12:00:00Z",
  scope:{systemIds:[mapping.systemId],pathwayIds:[mapping.pathwayId],resourceTypes:[mapping.resourceType],dataClasses:[mapping.dataClass]},
  purposeCodes:[mapping.purposeCode],toolCodes:[mapping.toolCode],allowedActionLevels:[mapping.actionLevel],
  actionGrants:[{actionCode:mapping.actionCode,toolCode:mapping.toolCode,actionLevel:mapping.actionLevel,purposeCode:mapping.purposeCode,resourceTypes:[mapping.resourceType]}],
  requiredHumanRoles:[],
  limits:{maxToolCallsPerRun:2,maxCallsPerHour:10,maxRecordsPerRead:10,maxResultBytes:4096},
  sharingPolicy:{crossTenantAccess:false,externalDisclosure:false,modelTraining:false},
  revokedAt:null,revocationReason:null
};

const baseline = {
  tenantId:"tenant-qro",locationId:"location-qro",baselineId:"producer_baseline",version:3,status:"approved",
  monitoringConsent:{status:"granted",purposeCodes:[mapping.purposeCode]},
  dataPolicy:{permittedDataClasses:[mapping.dataClass],permittedPurposes:[mapping.purposeCode]},
  systems:[{systemId:mapping.systemId,systemType:mapping.systemType,accessMode:"read_only",dataClasses:[mapping.dataClass]}],
  pathways:[{pathwayId:mapping.pathwayId,systemRefs:[mapping.systemId],dataClasses:[mapping.dataClass]}]
};

test("specialist registry contains unique, validated profiles with explicit process contracts", () => {
  assert.equal(validateSpecialistAgentCatalog(),true);
  assert.equal(new Set(AGENT_SPECIALIST_PROFILES.map(item=>item.agentId)).size,AGENT_SPECIALIST_PROFILES.length);
  assert.equal(AGENT_SPECIALIST_PROFILES.length,10);
  for (const item of AGENT_SPECIALIST_PROFILES) {
    assert.ok(item.processes.length >= 1);
    assert.ok(item.humanApprovalRequiredFor.length >= 1);
    assert.equal(item.boundaries.businessSideEffects,false);
    assert.equal(item.boundaries.crossTenantAccess,false);
    assert.equal(item.boundaries.externalDisclosure,false);
    assert.equal(item.boundaries.modelTraining,false);
  }
});

test("catalog returns detached copies and never mutates the server-authored profiles", () => {
  const result = getSpecialistAgentCatalog();
  result[0].displayName = "tampered";
  assert.notEqual(getSpecialistAgentProfile(AGENT_SPECIALIST_PROFILES[0].agentId).displayName,"tampered");
  assert.equal(getSpecialistAgentProfile("unknown_agent"),null);
});

test("only the one exact L1 inventory tool mapping is currently grantable", () => {
  const grantable = AGENT_SPECIALIST_PROFILES.filter(item=>item.grantable);
  assert.deepEqual(grantable.map(item=>item.agentId),["inventory_availability"]);
  assert.equal(validateSpecialistAgentGrant(grant),true);
  assert.equal(validateSpecialistAgentBaselineBinding(grant,baseline),true);
  assert.equal(validateSpecialistAgentRuntimeRequest({
    agentId:grant.agentId,serviceId:grant.serviceId,serviceVersion:grant.serviceVersion,
    request:{
      systemId:mapping.systemId,pathwayId:mapping.pathwayId,resourceType:mapping.resourceType,
      dataClass:mapping.dataClass,purposeCode:mapping.purposeCode,toolCode:mapping.toolCode,
      actionCode:mapping.actionCode,actionLevel:mapping.actionLevel
    }
  }),true);
});

test("catalog-only specialties cannot be granted or executed even if a user invents a tool name", () => {
  const candidate = AGENT_SPECIALIST_PROFILES.find(item=>item.agentId==="crop_production");
  assert.equal(candidate.grantable,false);
  assert.throws(()=>validateSpecialistAgentGrant({...grant,agentId:candidate.agentId,serviceId:candidate.serviceId}),{code:"AGENT_PROFILE_NOT_GRANTABLE"});
  assert.throws(()=>validateSpecialistAgentRuntimeRequest({
    agentId:candidate.agentId,serviceId:candidate.serviceId,serviceVersion:candidate.serviceVersion,
    request:{toolCode:"made_up_tool"}
  }),{code:"AGENT_PROFILE_NOT_EXECUTABLE"});
});

test("inventory grants reject expanded system, pathway, data, purpose, tool and action scopes", () => {
  const mutations = [
    {...grant,scope:{...grant.scope,systemIds:["nodaltra_agro_inventory","other_system"]}},
    {...grant,scope:{...grant.scope,pathwayIds:["inventory_to_sale","other_pathway"]}},
    {...grant,scope:{...grant.scope,dataClasses:["inventory_availability","financial_summary"]}},
    {...grant,purposeCodes:["operational_monitoring","commercial_analysis"]},
    {...grant,toolCodes:["get_agro_lot_decision_context","other_tool"]},
    {...grant,allowedActionLevels:["L1","L3"]}
  ];
  for (const candidate of mutations) {
    assert.throws(()=>validateSpecialistAgentGrant(candidate),{code:"AGENT_GRANT_EXCEEDS_REGISTERED_PROFILE"});
  }
  assert.throws(()=>validateSpecialistAgentBaselineBinding(grant,{
    ...baseline,systems:[{...baseline.systems[0],systemType:"erp"}]
  }),{code:"AGENT_PROFILE_BASELINE_MISMATCH"});
  assert.throws(()=>validateSpecialistAgentBaselineBinding(grant,{
    ...baseline,pathways:[{...baseline.pathways[0],systemRefs:["other_system"]}]
  }),{code:"AGENT_PROFILE_BASELINE_MISMATCH"});
});

test("runtime refuses a system/pathway/resource/class/purpose/tool/action mismatch", () => {
  for (const field of ["systemId","pathwayId","resourceType","dataClass","purposeCode","toolCode","actionCode","actionLevel"]) {
    const request = {
      systemId:mapping.systemId,pathwayId:mapping.pathwayId,resourceType:mapping.resourceType,
      dataClass:mapping.dataClass,purposeCode:mapping.purposeCode,toolCode:mapping.toolCode,
      actionCode:mapping.actionCode,actionLevel:mapping.actionLevel
    };
    request[field] = field === "actionLevel" ? "L3" : "not_registered";
    assert.throws(()=>validateSpecialistAgentRuntimeRequest({
      agentId:grant.agentId,serviceId:grant.serviceId,serviceVersion:grant.serviceVersion,request
    }),{code:"AGENT_RUNTIME_REQUEST_NOT_REGISTERED"});
  }
});
