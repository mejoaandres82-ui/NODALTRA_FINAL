import test from "node:test";
import assert from "node:assert/strict";
import {
  AgentGrantRuntimeError,
  executeAuthorizedAgentTool,
  validateGrantBaselineBinding
} from "../src/agent-governance.mjs";

const grant = {
  schemaVersion:1,
  grantId:"inventory_read",
  version:1,
  tenantId:"tenant-qro",
  baselineId:"producer_operating_baseline",
  baselineVersion:4,
  agentId:"inventory_availability",
  serviceId:"agro_inventory_monitoring",
  serviceVersion:1,
  status:"active",
  issuedByActorId:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  approvedByActorId:"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  approvedAt:"2026-12-30T12:00:00Z",
  validFrom:"2026-12-30T12:00:00Z",
  expiresAt:"2027-01-30T12:00:00Z",
  scope:{
    systemIds:["nodaltra_agro_inventory"],
    pathwayIds:["inventory_to_sale"],
    resourceTypes:["lot_inventory_summary"],
    dataClasses:["inventory_availability"]
  },
  purposeCodes:["operational_monitoring"],
  toolCodes:["get_agro_lot_decision_context"],
  allowedActionLevels:["L1"],
  actionGrants:[{
    actionCode:"inventory_read",
    toolCode:"get_agro_lot_decision_context",
    actionLevel:"L1",
    purposeCode:"operational_monitoring",
    resourceTypes:["lot_inventory_summary"]
  }],
  requiredHumanRoles:[],
  limits:{maxToolCallsPerRun:2,maxCallsPerHour:10,maxRecordsPerRead:10,maxResultBytes:4096},
  sharingPolicy:{crossTenantAccess:false,externalDisclosure:false,modelTraining:false},
  revokedAt:null,
  revocationReason:null
};

const baseline = {
  tenantId:"tenant-qro",
  baselineId:"producer_operating_baseline",
  version:4,
  status:"approved",
  monitoringConsent:{status:"granted",purposeCodes:["operational_monitoring"]},
  systems:[{
    systemId:"nodaltra_agro_inventory",
    systemType:"nodaltra_native",
    accessMode:"read_only",
    dataClasses:["inventory_availability"]
  }],
  pathways:[{
    pathwayId:"inventory_to_sale",
    systemRefs:["nodaltra_agro_inventory"],
    dataClasses:["inventory_availability"]
  }],
  dataPolicy:{
    permittedDataClasses:["inventory_availability"],
    permittedPurposes:["operational_monitoring"]
  }
};

const request = {
  systemId:"nodaltra_agro_inventory",
  pathwayId:"inventory_to_sale",
  resourceType:"lot_inventory_summary",
  dataClass:"inventory_availability",
  purposeCode:"operational_monitoring",
  toolCode:"get_agro_lot_decision_context",
  actionCode:"inventory_read",
  actionLevel:"L1",
  now:"2026-12-30T18:00:00Z"
};

test("agent grant must bind to the latest owner-approved baseline and read-only systems", () => {
  assert.equal(validateGrantBaselineBinding(grant,baseline,request),true);
  assert.throws(
    () => validateGrantBaselineBinding(grant,{...baseline,version:5},request),
    { code:"AGENT_BASELINE_NOT_CURRENT" }
  );
  assert.throws(
    () => validateGrantBaselineBinding(grant,{...baseline,status:"suspended"},request),
    { code:"AGENT_BASELINE_NOT_CURRENT" }
  );
  assert.throws(
    () => validateGrantBaselineBinding(grant,{
      ...baseline,systems:[{...baseline.systems[0],accessMode:"write"}]
    },request),
    { code:"AGENT_SYSTEM_OUTSIDE_BASELINE" }
  );
});

test("agent grant denies a purpose, system or data class removed from the approved baseline", () => {
  assert.throws(
    () => validateGrantBaselineBinding(grant,{
      ...baseline,dataPolicy:{...baseline.dataPolicy,permittedPurposes:[]}
    }),
    { code:"AGENT_PURPOSE_OUTSIDE_CONSENT" }
  );
  assert.throws(
    () => validateGrantBaselineBinding(grant,{
      ...baseline,systems:[]
    }),
    { code:"AGENT_SYSTEM_OUTSIDE_BASELINE" }
  );
  assert.throws(
    () => validateGrantBaselineBinding(grant,{
      ...baseline,pathways:[{...baseline.pathways[0],dataClasses:[]}]
    },request),
    { code:"AGENT_TOOL_BASELINE_MISMATCH" }
  );
});

test("runtime executor fails closed on L2/L3 instead of invoking a handler", async () => {
  let queries = 0;
  let executions = 0;
  const client = { query: async () => { queries++; return { rows:[] }; } };
  await assert.rejects(
    () => executeAuthorizedAgentTool(client,{
      authorization:{
        tenantId:"tenant-qro",
        locationId:"location-qro",
        permissions:["agent.grant.execute"]
      },
      actorId:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      runId:"cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      agentId:"inventory_availability",
      serviceId:"agro_inventory_monitoring",
      serviceVersion:1,
      request:{...request,actionLevel:"L3"},
      handler:async () => { executions++; return {result:{},recordCount:1}; }
    }),
    { code:"AGENT_ACTION_LEVEL_NOT_EXECUTABLE" }
  );
  assert.equal(queries,0);
  assert.equal(executions,0);
});

test("runtime executor refuses a private tool call when no active grant is present", async () => {
  const client = { query: async () => ({ rows:[] }) };
  await assert.rejects(
    () => executeAuthorizedAgentTool(client,{
      authorization:{
        tenantId:"tenant-qro",
        locationId:"location-qro",
        permissions:["agent.grant.execute"]
      },
      actorId:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      runId:"cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      agentId:"inventory_availability",
      serviceId:"agro_inventory_monitoring",
      serviceVersion:1,
      request,
      handler:async () => ({result:{private:true},recordCount:1})
    }),
    { code:"AGENT_GRANT_REQUIRED" }
  );
});
