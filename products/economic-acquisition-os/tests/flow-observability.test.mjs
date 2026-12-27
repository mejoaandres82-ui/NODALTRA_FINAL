import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { mapAcquisitionFlowRow } from "../src/flow-observability.mjs";

test("maps acquisition workspace stages to the shared privacy-safe contract",()=>{
  const event=mapAcquisitionFlowRow({
    event_id:"b7b6ea63-16a8-4aca-b253-b0a9bf2f60de",
    flow_run_id:"f7b6ea63-16a8-4aca-b253-b0a9bf2f60de",
    flow_key:"lead_qualification",
    stage_key:"ai_screening_completed",
    outcome:"review_required",
    sequence:"4",
    occurred_at:new Date("2026-12-27T09:00:00.000Z"),
    organization_name:"not returned",
    public_email:"not returned"
  });
  assert.equal(event.sourceSystem,"economic-acquisition");
  assert.equal(event.outcome,"review_required");
  assert.equal(event.sequence,4);
  assert.equal("organizationName" in event,false);
  assert.equal("publicEmail" in event,false);
});

test("acquisition mapper rejects raw source IDs",()=>{
  assert.throws(()=>mapAcquisitionFlowRow({
    event_id:"source-id",flow_run_id:"organization-id",
    flow_key:"lead_qualification",stage_key:"organization_created",
    outcome:"waiting",sequence:1,occurred_at:"2026-12-27T09:00:00.000Z"
  }),/pseudonymous UUIDs/);
});


test("fresh schema and upgrade migration both create the acquisition flow projection", async()=>{
  const schema=await readFile(new URL("../sql/schema.sql",import.meta.url),"utf8");
  const migration=await readFile(new URL("../sql/migrations/001_flow_observability.sql",import.meta.url),"utf8");
  for(const sql of [schema,migration]){
    assert.match(sql,/CREATE TABLE IF NOT EXISTS flow_events/);
    assert.match(sql,/CREATE TABLE IF NOT EXISTS flow_run_refs/);
    assert.match(sql,/resolve_acquisition_flow_run/);
    assert.match(sql,/CREATE TRIGGER economic_acquisition_flow_organization/);
    assert.match(sql,/CREATE TRIGGER economic_acquisition_flow_screening/);
    assert.match(sql,/CREATE TRIGGER economic_acquisition_flow_task/);
    assert.match(sql,/CREATE TRIGGER economic_acquisition_flow_discovery/);
    assert.match(sql,/NEW\.segment='restaurants'/);
    assert.doesNotMatch(sql,/md5\('economic-acquisition\|/);
  }
});

test("acquisition flow endpoint is authenticated and excludes restaurant history",async()=>{
  const server=await readFile(new URL("../src/server.mjs",import.meta.url),"utf8");
  const authGate=server.indexOf('url.pathname.startsWith("/api/") && !authorized(req)');
  const flowRoute=server.indexOf('url.pathname === "/api/flows"');
  assert.ok(authGate>=0&&flowRoute>authGate,"flow route must be after the existing ADMIN_TOKEN gate");
  assert.match(server,/JOIN flow_run_refs r ON r\.flow_run_id=e\.flow_run_id/);
  assert.match(server,/organizations o WHERE o\.id=r\.source_ref AND o\.segment='restaurants'/);
  assert.match(server,/discovery_runs d WHERE d\.id=r\.source_ref AND d\.segment='restaurants'/);
});
