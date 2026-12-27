import test from "node:test";
import assert from "node:assert/strict";
import {normalizeFlowEvent} from "../../../packages/nodaltra-flow-contract/src/index.mjs";

const base={
 eventId:"b7b6ea63-16a8-4aca-b253-b0a9bf2f60de",
 flowRunId:"f7b6ea63-16a8-4aca-b253-b0a9bf2f60de",
 flowKey:"document_intake",
 stageKey:"document_registered",
 outcome:"review_required",
 sequence:1,
 occurredAt:"2026-12-27T09:00:00.000Z"
};

test("shared contract accepts all five vertical sources without leaking identifying fields",()=>{
 for(const sourceSystem of ["nodaltra-core","nodaltra-agro","nodaltra-economic-network","accountant","economic-acquisition"]){
  const dto=normalizeFlowEvent({...base,sourceSystem});
  assert.equal(dto.sourceSystem,sourceSystem);
  assert.equal("actorId" in dto,false);
  assert.equal("tenantId" in dto,false);
  assert.equal("payload" in dto,false);
 }
});

test("shared contract rejects source database identifiers and raw payloads",()=>{
 assert.throws(()=>normalizeFlowEvent({...base,eventId:"source-row-1",flowRunId:"lead-123",sourceSystem:"accountant"}),/pseudonymous UUIDs/);
 assert.throws(()=>normalizeFlowEvent({...base,sourceSystem:"accountant",outcome:"maybe"}),/outcome/);
 assert.throws(()=>normalizeFlowEvent({...base,sourceSystem:"unknown"}),/source or stage/);
});

test("shared contract preserves real delivery metadata only when valid",()=>{
 const dto=normalizeFlowEvent({...base,sourceSystem:"nodaltra-core",deliveryStatus:"delivering",attempts:2,consumerAcknowledgements:0});
 assert.equal(dto.deliveryStatus,"delivering");
 assert.equal(dto.attempts,2);
});
