export type FlowSourceSystem = "nodaltra-core" | "nodaltra-agro" | "nodaltra-economic-network" | "accountant" | "economic-acquisition";
export type FlowOutcome = "succeeded" | "waiting" | "review_required" | "rejected" | "failed" | "blocked" | "skipped";
export type FlowDeliveryStatus = "published" | "pending" | "delivering" | "retry_scheduled" | "dead_lettered" | "no_outbox";
export interface FlowEventV1 {
  schemaVersion: 1;
  eventId: string;
  flowRunId: string;
  sourceSystem: FlowSourceSystem;
  flowKey: string;
  stageKey: string;
  eventType?: string;
  outcome: FlowOutcome;
  sequence: number;
  occurredAt: string;
  deliveryStatus?: FlowDeliveryStatus;
  attempts?: number;
  consumerAcknowledgements?: number;
}
