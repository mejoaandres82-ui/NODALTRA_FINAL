import { normalizeFlowEvent } from "../../../packages/nodaltra-flow-contract/src/index.mjs";
export { normalizeFlowEvent };

export function normalizeFlowEventRow(row,now=new Date()){
  if(!row||typeof row.event_id!=="string"||typeof row.event_type!=="string"||typeof row.aggregate_type!=="string"||row.occurred_at==null)throw new TypeError("Invalid domain event row");
  const attemptsValue=Number(row.delivery_attempts??0),acksValue=Number(row.consumer_acknowledgements??0);
  const attempts=Number.isSafeInteger(attemptsValue)&&attemptsValue>=0?attemptsValue:0;
  const consumerAcknowledgements=Number.isSafeInteger(acksValue)&&acksValue>=0?acksValue:0;
  const nowMs=now instanceof Date?now.getTime():Number(now);
  const lockedUntil=row.locked_until==null?null:new Date(row.locked_until);
  const availableAt=row.available_at==null?null:new Date(row.available_at);
  const lockedUntilIso=lockedUntil&&Number.isFinite(lockedUntil.getTime())?lockedUntil.toISOString():null;
  const availableAtIso=availableAt&&Number.isFinite(availableAt.getTime())?availableAt.toISOString():null;
  const leaseActive=lockedUntil&&Number.isFinite(lockedUntil.getTime())&&lockedUntil.getTime()>nowMs;
  const retry=attempts>0&&availableAt&&Number.isFinite(availableAt.getTime())&&availableAt.getTime()>nowMs;
  const iso=value=>value==null?null:(value instanceof Date?value:new Date(value)).toISOString();
  let deliveryStatus="no_outbox";
  if(row.dead_lettered_at)deliveryStatus="dead_lettered";
  else if(row.published_at)deliveryStatus="published";
  else if(leaseActive)deliveryStatus="delivering";
  else if(retry)deliveryStatus="retry_scheduled";
  else if(row.outbox_exists===true||row.outbox_exists==="t")deliveryStatus="pending";
  return {
    eventId:row.event_id,
    eventType:row.event_type,
    aggregateType:row.aggregate_type,
    aggregateVersion:Number(row.aggregate_version??0),
    occurredAt:iso(row.occurred_at),
    deliveryStatus,
    attempts,
    availableAt:availableAtIso,
    lockedUntil:lockedUntilIso,
    publishedAt:iso(row.published_at),
    deadLetteredAt:iso(row.dead_lettered_at),
    consumerAcknowledgements
  };
}
