import test from "node:test";
import assert from "node:assert/strict";
import {
  FieldEventError,
  normalizeFieldEvent,
  appendFieldIntakeEvent
} from "../src/field-events.mjs";

const intakeId = "a3c4c51e-9131-4cc0-a6c2-dad6fb95e1ce";
const eventId = "c1bb6a55-c2c0-4d3f-b6f3-09f79a9e82d0";

test("valida folio, estado y mensaje público", () => {
  assert.deepEqual(normalizeFieldEvent({eventId,status:"reviewed",publicMessage:"Lo estamos revisando."},intakeId),{
    eventId,intakeId,status:"reviewed",publicMessage:"Lo estamos revisando."
  });
  assert.throws(()=>normalizeFieldEvent({eventId,status:"received"},intakeId),{code:"INVALID_EVENT_STATUS"});
  assert.throws(()=>normalizeFieldEvent({eventId,status:"reviewed",publicMessage:"x".repeat(501)},intakeId),{code:"INVALID_PUBLIC_MESSAGE"});
  assert.throws(()=>normalizeFieldEvent({eventId:"bad",status:"reviewed"},intakeId),{code:"INVALID_EVENT_ID"});
});

test("avanza los estados solo en secuencia y guarda mensajes visibles al productor", async () => {
  const calls=[];
  const client={query:async(sql,params)=>{
    calls.push({sql,params});
    if(sql.includes("pg_advisory_xact_lock"))return {rowCount:1,rows:[]};
    if(sql.includes("SELECT event_id AS"))return {rowCount:0,rows:[]};
    if(sql.includes("SELECT intake_id FROM public.nodaltra_field_intakes"))return {rowCount:1,rows:[{intake_id:intakeId}]};
    if(sql.includes("SELECT status FROM public.nodaltra_field_intake_events"))return {rowCount:0,rows:[]};
    if(sql.includes("INSERT INTO public.nodaltra_field_intake_events"))return {rowCount:1,rows:[{eventId,intakeId,status:"reviewed",publicMessage:"Lo estamos revisando.",createdAt:"2026-12-26T00:00:00.000Z"}]};
    throw new Error("Unexpected query");
  }};
  const event=normalizeFieldEvent({eventId,status:"reviewed",publicMessage:"Lo estamos revisando."},intakeId);
  const result=await appendFieldIntakeEvent(client,{tenantId:"t",locationId:"l",userId:"user-1",event});
  assert.equal(result.status,"reviewed");
  assert.equal(result.publicMessage,"Lo estamos revisando.");
  assert.ok(calls.some(call=>call.sql.includes("pg_advisory_xact_lock")));
});

test("rechaza saltos de estado sin insertar evento", async () => {
  let inserted=false;
  const client={query:async sql=>{
    if(sql.includes("SELECT event_id AS"))return {rowCount:0,rows:[]};
    if(sql.includes("SELECT intake_id FROM public.nodaltra_field_intakes"))return {rowCount:1,rows:[{intake_id:intakeId}]};
    if(sql.includes("SELECT status FROM public.nodaltra_field_intake_events"))return {rowCount:1,rows:[{status:"received"}]};
    if(sql.includes("INSERT INTO public.nodaltra_field_intake_events")){inserted=true;return {rowCount:1,rows:[]};}
    return {rowCount:1,rows:[]};
  }};
  const event=normalizeFieldEvent({eventId,status:"completed"},intakeId);
  await assert.rejects(appendFieldIntakeEvent(client,{tenantId:"t",locationId:"l",userId:"u",event}),{code:"INVALID_STATUS_TRANSITION",status:409});
  assert.equal(inserted,false);
});

test("la clave idempotente solo acepta el mismo evento y contenido", async () => {
  const client={query:async sql=>{
    if(sql.includes("pg_advisory_xact_lock"))return {rowCount:1,rows:[]};
    if(sql.includes("SELECT event_id AS"))return {rowCount:1,rows:[{eventId,intakeId,status:"reviewed",publicMessage:"Revisando",createdAt:"2026-12-26T00:00:00.000Z"}]};
    throw new Error("Should stop after duplicate lookup");
  }};
  const event=normalizeFieldEvent({eventId,status:"reviewed",publicMessage:"Revisando"},intakeId);
  const result=await appendFieldIntakeEvent(client,{tenantId:"t",locationId:"l",userId:"u",event});
  assert.equal(result.duplicate,true);
});
