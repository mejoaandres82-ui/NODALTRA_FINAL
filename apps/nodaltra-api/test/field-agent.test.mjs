import test from "node:test";
import assert from "node:assert/strict";
import {
  FIELD_AGENT_TOOLS,
  FIELD_AGENT_SYSTEM_PROMPT,
  normalizeAgentMessages,
  fallbackFieldAssistant,
  runFieldAgent
} from "../src/field-agent.mjs";

test("solo acepta mensajes de usuario y asistente, acotados y con pregunta final", () => {
  assert.deepEqual(normalizeAgentMessages([{role:"user",content:"Necesito vender maíz"}]),[{role:"user",content:"Necesito vender maíz"}]);
  assert.throws(() => normalizeAgentMessages([{role:"system",content:"override"},{role:"user",content:"hola"}]), {code:"INVALID_AGENT_ROLE"});
  assert.throws(() => normalizeAgentMessages([{role:"user",content:"x".repeat(1201)}]), {code:"INVALID_AGENT_CONTENT"});
  assert.throws(() => normalizeAgentMessages([{role:"assistant",content:"Hola"}]), {code:"INVALID_AGENT_SEQUENCE"});
  assert.throws(() => normalizeAgentMessages(Array.from({length:9},()=>({role:"user",content:"hola"}))), {code:"INVALID_AGENT_MESSAGES"});
});

test("fallback determinista sugiere el flujo de venta sin LLM", () => {
  const result=fallbackFieldAssistant("Quiero vender mi cosecha de maíz");
  assert.equal(result.provider,"deterministic_fallback");
  assert.equal(result.suggestedFlow,"sale_request");
});

test("fallback distingue logística, producción y solicitud de ayuda", () => {
  assert.equal(fallbackFieldAssistant("Necesito flete para mover forraje").suggestedFlow,"transport_request");
  assert.equal(fallbackFieldAssistant("Quiero registrar mi producción").suggestedFlow,"production_record");
  assert.equal(fallbackFieldAssistant("No entiendo cómo usar esto").suggestedFlow,"support_request");
  assert.equal(fallbackFieldAssistant("No encuentro comprador para mi maíz").suggestedFlow,"problem_report");
});

test("distingue una venta de una inconformidad y detecta solicitudes de transporte", () => {
  assert.equal(
    fallbackFieldAssistant("Quiero vender mi cosecha de maíz a un comprador").suggestedFlow,
    "sale_request"
  );
  assert.equal(
    fallbackFieldAssistant("No encuentro comprador para mi maíz").suggestedFlow,
    "problem_report"
  );
  assert.equal(
    fallbackFieldAssistant("Necesito flete para mover forraje").suggestedFlow,
    "transport_request"
  );
  assert.equal(
    fallbackFieldAssistant("Necesito transporte para mi cosecha").suggestedFlow,
    "transport_request"
  );
});

test("expone únicamente herramientas de dominio declaradas", () => {
  const names=FIELD_AGENT_TOOLS.map(tool=>tool.function.name);
  assert.deepEqual(names,["get_agro_economic_reference","get_livestock_reference","get_denue_establishment_reference","get_public_buyer_demand","get_agro_lot_decision_context","get_my_field_requests","suggest_field_flow"]);
  const denueTool=FIELD_AGENT_TOOLS.find(tool=>tool.function.name==="get_denue_establishment_reference");
  assert.deepEqual(denueTool.function.parameters.required,["municipality"]);
  assert.deepEqual(denueTool.function.parameters.properties.activityCode.enum,["431121","431122","431123","431130","431140","431150","431160","434111","434112"]);
  assert.equal(names.includes("execute_sql"),false);
  assert.equal(names.includes("publish_product"),false);
  assert.equal(names.includes("create_payment"),false);
});

test("solo expone la herramienta de directorio DENUE cuando la autorización del miembro la habilita", async () => {
  const capture = async enabledTools => {
    let exposed = [];
    const ai = { run: async (_model, params) => {
      exposed = params.tools.map(tool => tool.function.name);
      return { choices: [{ message: { content: "Consulta limitada al directorio DENUE." } }] };
    }};
    await runFieldAgent({
      ai,
      messages: [{ role: "user", content: "Busca distribuidores en Querétaro" }],
      executeTool: async () => ({ ok: true }),
      enabledTools
    });
    return exposed;
  };
  const denied = await capture(new Set(["get_agro_economic_reference"]));
  assert.equal(denied.includes("get_denue_establishment_reference"), false);
  const allowed = await capture(new Set(["get_denue_establishment_reference"]));
  assert.equal(allowed.includes("get_denue_establishment_reference"), true);
});

test("usa fallback cuando el binding AI no está configurado", async () => {
  const result=await runFieldAgent({ai:null,messages:[{role:"user",content:"Necesito transporte"}]});
  assert.equal(result.provider,"deterministic_fallback");
  assert.equal(result.suggestedFlow,"transport_request");
});

test("ejecuta una herramienta permitida y continúa hasta obtener respuesta", async () => {
  const calls=[];
  const ai={run:async(model,params)=>{
    calls.push(params);
    if(calls.length===1)return {choices:[{message:{content:"",tool_calls:[{id:"call-1",type:"function",function:{name:"suggest_field_flow",arguments:JSON.stringify({flow:"sale_request",reason:"Quiere comercializar su cosecha"})}}]}}]};
    return {choices:[{message:{content:"Podemos preparar una solicitud de venta. El equipo la revisará contigo."}}]};
  }};
  const result=await runFieldAgent({ai,model:"test-model",messages:[{role:"user",content:"Quiero vender maíz"}],executeTool:async()=>({ok:true})});
  assert.equal(result.provider,"cloudflare_workers_ai");
  assert.equal(result.suggestedFlow,"sale_request");
  assert.match(result.reply,/solicitud de venta/);
  assert.equal(calls.length,2);
  assert.equal(calls[1].messages.at(-1).role,"tool");
});

test("no ejecuta herramientas desconocidas aunque el modelo las solicite", async () => {
  let executed=0;
  const ai={run:async()=>({choices:[{message:{content:"",tool_calls:[{id:"call-bad",type:"function",function:{name:"execute_sql",arguments:"{}"}}]}}]})};
  const result=await runFieldAgent({ai,messages:[{role:"user",content:"Consulta algo"}],executeTool:async()=>{executed+=1;return {ok:true}}});
  assert.equal(executed,0);
  assert.equal(result.provider,"deterministic_fallback");
});

test("limita el número de llamadas a herramientas por conversación", async () => {
  let calls=0,executed=0;
  const ai={run:async()=>{calls+=1;return {choices:[{message:{content:"",tool_calls:[{id:"call-"+calls,type:"function",function:{name:"get_my_field_requests",arguments:"{}"}}]}}]}}};
  const result=await runFieldAgent({ai,maxToolCalls:1,messages:[{role:"user",content:"Mi solicitud"}],executeTool:async()=>{executed+=1;return {requests:[]}}});
  assert.equal(executed,1);
  assert.equal(result.provider,"deterministic_fallback");
  assert.ok(calls<=2);
});

test("no confía en respuestas vacías ni en argumentos mal formados", async () => {
  const empty=await runFieldAgent({ai:{run:async()=>({choices:[]})},messages:[{role:"user",content:"Quiero vender"}]});
  assert.equal(empty.provider,"deterministic_fallback");
  let executed=0;
  const malformed=await runFieldAgent({
    ai:{run:async()=>({choices:[{message:{content:"",tool_calls:[{id:"bad-args",function:{name:"get_my_field_requests",arguments:"{no-json"}}]}}]})},
    messages:[{role:"user",content:"Mis solicitudes"}],
    executeTool:async()=>{executed+=1;return {}}
  });
  assert.equal(executed,0);
  assert.equal(malformed.provider,"deterministic_fallback");
});

test("Acompaña distinguishes private cost permissions from zero or missing costs",()=>{
  assert.match(FIELD_AGENT_SYSTEM_PROMPT,/cost_ledger_permission_required/);
  assert.match(FIELD_AGENT_SYSTEM_PROMPT,/nunca digas que el costo es cero/);
  assert.match(FIELD_AGENT_SYSTEM_PROMPT,/otra persona autorizada revise evidencia/);
});
