import test from "node:test";
import assert from "node:assert/strict";
import {
  FIELD_AGENT_TOOLS,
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
});

test("expone únicamente herramientas de dominio declaradas", () => {
  const names=FIELD_AGENT_TOOLS.map(tool=>tool.function.name);
  assert.deepEqual(names,["get_agro_economic_reference","get_livestock_reference","get_public_buyer_demand","get_my_field_requests","suggest_field_flow"]);
  assert.equal(names.includes("execute_sql"),false);
  assert.equal(names.includes("publish_product"),false);
  assert.equal(names.includes("create_payment"),false);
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

test("puede consultar demandas públicas anonimizadas cuando la membresía lo permite", async () => {
  const calls=[];
  const ai={run:async(model,params)=>{
    calls.push(params);
    if(calls.length===1)return {choices:[{message:{content:"",tool_calls:[{id:"demand-1",type:"function",function:{name:"get_public_buyer_demand",arguments:JSON.stringify({stateCode:"MX-QRO",query:"maíz"})}}]}}]};
    return {choices:[{message:{content:"Encontré solicitudes públicas para revisar; no son compromisos de compra."}}]};
  }};
  let executed=0;
  const result=await runFieldAgent({
    ai,
    enabledTools:new Set(["get_public_buyer_demand"]),
    messages:[{role:"user",content:"¿Hay compradores buscando maíz en Querétaro?"}],
    executeTool:async(name,args)=>{
      executed+=1;
      assert.equal(name,"get_public_buyer_demand");
      assert.equal(args.stateCode,"MX-QRO");
      return {visibility:"public_anonymized",demands:[{productName:"Maíz",quantityOpen:"10",stateCode:"MX-QRO"}]};
    }
  });
  assert.equal(executed,1);
  assert.equal(result.provider,"cloudflare_workers_ai");
  assert.match(result.reply,/solicitudes públicas/);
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

test("rechaza llamadas a herramientas que no están en la allowlist de permisos", async () => {
  let executed=0;
  const ai={run:async()=>({choices:[{message:{content:"",tool_calls:[{id:"denied",function:{name:"get_my_field_requests",arguments:"{}"}}]}}]})};
  const result=await runFieldAgent({
    ai,
    enabledTools:new Set(["suggest_field_flow"]),
    messages:[{role:"user",content:"Consulta mis solicitudes"}],
    executeTool:async()=>{executed+=1;return {intakes:[]};}
  });
  assert.equal(executed,0);
  assert.equal(result.provider,"deterministic_fallback");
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
