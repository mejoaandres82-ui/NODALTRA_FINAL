import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { createAgroWorkspaceState, calculateAgroWorkspace, applyAgroWorkspaceAction, DEMO_BUYERS } from "../public/demo-model.js";

test("workspace starts with an end-to-end crop and livestock scenario", () => {
  const state = createAgroWorkspaceState(), view = calculateAgroWorkspace(state);
  assert.equal(state.farm.parcels.length, 3);
  assert.equal(view.expectedTonnes, 183.6);
  assert.equal(view.availableTonnes, 103.78);
  assert.equal(view.productAvailableTonnes, 91.98);
  assert.equal(view.waterRisk, "attention");
  assert.equal(view.dailyFeedKg, 357);
  assert.equal(DEMO_BUYERS.length, 3);
});
test("field activity changes the shared activity log and the economic cost base", () => {
  const state = createAgroWorkspaceState(), before = calculateAgroWorkspace(state);
  const next = applyAgroWorkspaceAction(state, {type:"task",taskType:"Fertilización",parcel:"Parcela Norte",hectares:8,laborHours:3,cost:1350,note:"Aplicación localizada"});
  assert.equal(next.tasks.length,state.tasks.length+1);
  assert.equal(next.events[0].type,"Bitácora");
  assert.equal(calculateAgroWorkspace(next).totalCosts,before.totalCosts+1350);
  assert.equal(state.tasks.length,3);
});
test("harvest creates an available lot, records losses and updates trace", () => {
  const state=createAgroWorkspaceState();
  const next=applyAgroWorkspaceAction(state,{type:"harvest",date:"2026-12-27",tonnes:20,lossPercent:5,qualityPercent:94,quality:"Primera",lossCause:"Daño por granizo"});
  assert.equal(next.lots.length,state.lots.length+1);
  assert.equal(next.lots[0].produced,20);
  assert.equal(next.lots[0].lost,1);
  assert.equal(next.lots[0].available,19);
  assert.equal(next.losses[0].cause,"Daño por granizo");
  assert.equal(next.events[0].type,"Merma");
  assert.equal(next.events[1].type,"Cosecha");
  assert.equal(calculateAgroWorkspace(next).availableTonnes,122.78);
});
test("irrigation updates the water signal and appends a trace event", () => {
  const state=createAgroWorkspaceState(),before=calculateAgroWorkspace(state);
  const next=applyAgroWorkspaceAction(state,{type:"irrigation",millimetres:12});
  assert.equal(next.climate.soilMoisture,40.6);
  assert.notEqual(calculateAgroWorkspace(next).waterRisk,before.waterRisk);
  assert.equal(next.events[0].type,"Agua");
});
test("sanitary observations are captured without automated treatment decisions", () => {
  const state=createAgroWorkspaceState();
  const next=applyAgroWorkspaceAction(state,{type:"issue",issueType:"Plaga",severity:"Alta",parcel:"Parcela Sur",response:"Solicitar validación técnica"});
  assert.equal(next.issues[0].severity,"Alta");
  assert.equal(next.issues[0].action,"Solicitar validación técnica");
  assert.equal(next.events[0].type,"Sanidad");
});
test("market drafts, lot reservations and deliveries form one connected local flow", () => {
  let state=createAgroWorkspaceState();
  state=applyAgroWorkspaceAction(state,{type:"offer",tonnes:25,price:5250});
  assert.equal(state.offers[0].status,"Borrador local");
  assert.match(state.events[0].detail,/no enviado/);
  const lot=state.lots[0],oldAvailable=lot.available;
  state=applyAgroWorkspaceAction(state,{type:"reserve",lotId:lot.id,quantity:12});
  assert.equal(state.lots[0].available,oldAvailable-12);
  assert.equal(state.lots[0].reserved,30);
  state=applyAgroWorkspaceAction(state,{type:"shipment",destination:"Centro de acopio"});
  state=applyAgroWorkspaceAction(state,{type:"delivered",note:"Recepción simulada"});
  assert.equal(state.shipment.dispatched,true);
  assert.equal(state.shipment.delivered,true);
  assert.equal(state.shipment.status,"Entrega simulada");
  assert.equal(state.lots.reduce((sum,item)=>sum+item.reserved,0),0);
  assert.equal(state.lots.reduce((sum,item)=>sum+item.sold,0),42);
  assert.equal(state.events[0].type,"Logística");
});
test("a lot cannot be reserved above the current available volume", () => {
  const state=createAgroWorkspaceState();
  assert.throws(()=>applyAgroWorkspaceAction(state,{type:"reserve",lotId:state.lots[0].id,quantity:state.lots[0].available+0.1}),/supera el saldo disponible/);
});
test("the workspace has module tabs and no external calls or persistent storage", async () => {
  const root=new URL("../public/",import.meta.url);
  const [html,script]=await Promise.all([readFile(fileURLToPath(new URL("demo.html",root)),"utf8"),readFile(fileURLToPath(new URL("demo.js",root)),"utf8")]);
  for(const tab of ["overview","farm","cycle","fieldlog","inputs","water","health","livestock","harvest","lots","market","logistics","economy","trace","guide"]){
    assert.match(html,new RegExp('data-tab="'+tab+'"'));
    assert.match(script,new RegExp(tab+"Page|function "+tab));
  }
  assert.match(html,/DEMO · DATOS SIMULADOS/);
  assert.match(html,/aria-label="Módulos de operación"/);
  assert.doesNotMatch(script,/\bfetch\s*\(/);
  assert.doesNotMatch(script,/\blocalStorage\b/);
  assert.doesNotMatch(script,/\bsessionStorage\b/);
  assert.match(script,/function renderInventory/);
  assert.match(script,/calculateAgroWorkspace/);
});
test("dispatch requires reserved stock and delivery cannot be recorded before dispatch", () => {
  const state = createAgroWorkspaceState();
  for (const lot of state.lots) lot.reserved = 0;
  assert.throws(() => applyAgroWorkspaceAction(state, {type:"shipment"}), /reserva el volumen/);
  assert.throws(() => applyAgroWorkspaceAction(state, {type:"delivered"}), /Primero registra el despacho/);
});
