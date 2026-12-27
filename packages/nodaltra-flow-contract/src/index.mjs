const SOURCES=new Set(["nodaltra-core","nodaltra-agro","nodaltra-economic-network","accountant","economic-acquisition"]);
const OUTCOMES=new Set(["succeeded","waiting","review_required","rejected","failed","blocked","skipped"]);
const DELIVERY=new Set(["published","pending","delivering","retry_scheduled","dead_lettered","no_outbox"]);
const FLOW_KEY=/^[a-z][a-z0-9_.-]{1,79}$/;
const STAGE_KEY=/^[a-z][a-z0-9_.-]{1,119}$/;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function normalizeFlowEvent(value){
  if(!value||typeof value!=="object")throw new TypeError("Flow event must be an object");
  const event={
    schemaVersion:1,
    eventId:String(value.eventId||""),
    flowRunId:String(value.flowRunId||""),
    sourceSystem:String(value.sourceSystem||""),
    flowKey:String(value.flowKey||""),
    stageKey:String(value.stageKey||""),
    eventType:String(value.eventType||value.stageKey||""),
    outcome:String(value.outcome||""),
    sequence:Number(value.sequence),
    occurredAt:value.occurredAt instanceof Date?value.occurredAt.toISOString():String(value.occurredAt||""),
    ...(value.deliveryStatus?{deliveryStatus:value.deliveryStatus}:{}),
    ...(value.attempts!==undefined?{attempts:Number(value.attempts)}:{}),
    ...(value.consumerAcknowledgements!==undefined?{consumerAcknowledgements:Number(value.consumerAcknowledgements)}:{})
  };
  if(!UUID.test(event.eventId)||!UUID.test(event.flowRunId))throw new TypeError("Flow event identifiers must be pseudonymous UUIDs");
  if(!SOURCES.has(event.sourceSystem)||!FLOW_KEY.test(event.flowKey)||!STAGE_KEY.test(event.stageKey))throw new TypeError("Flow event source or stage is invalid");
  if(!OUTCOMES.has(event.outcome)||!Number.isSafeInteger(event.sequence)||event.sequence<1||!Number.isFinite(Date.parse(event.occurredAt)))throw new TypeError("Flow event outcome, sequence or timestamp is invalid");
  if(event.deliveryStatus&&!DELIVERY.has(event.deliveryStatus))throw new TypeError("Flow delivery status is invalid");
  if(event.attempts!==undefined&&(!Number.isSafeInteger(event.attempts)||event.attempts<0))throw new TypeError("Flow delivery attempts are invalid");
  if(event.consumerAcknowledgements!==undefined&&(!Number.isSafeInteger(event.consumerAcknowledgements)||event.consumerAcknowledgements<0))throw new TypeError("Flow consumer acknowledgements are invalid");
  return event;
}
