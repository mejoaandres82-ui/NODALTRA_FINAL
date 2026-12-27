import { normalizeFlowEvent } from "../../../packages/nodaltra-flow-contract/src/index.mjs";

export function mapAcquisitionFlowRow(row){
  return normalizeFlowEvent({
    schemaVersion:1,
    eventId:row.event_id,
    flowRunId:row.flow_run_id,
    sourceSystem:"economic-acquisition",
    flowKey:row.flow_key,
    stageKey:row.stage_key,
    eventType:row.stage_key,
    outcome:row.outcome,
    sequence:Number(row.sequence),
    occurredAt:row.occurred_at
  });
}
