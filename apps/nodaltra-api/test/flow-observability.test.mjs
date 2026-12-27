import test from "node:test";
import assert from "node:assert/strict";
import { normalizeFlowEventRow } from "../src/flow-observability.mjs";

const base = {
  event_id: "b7b6ea63-16a8-4aca-b253-b0a9bf2f60de",
  event_type: "order.accept",
  aggregate_type: "order",
  aggregate_version: "3",
  occurred_at: new Date("2026-12-27T09:00:00.000Z"),
  outbox_exists: true,
  delivery_attempts: 0,
  published_at: null,
  dead_lettered_at: null,
  consumer_acknowledgements: 0
};

test("classifies an event waiting in the outbox", () => {
  assert.equal(normalizeFlowEventRow(base).deliveryStatus, "pending");
});

test("classifies published delivery and preserves consumer acknowledgements", () => {
  const dto = normalizeFlowEventRow({
    ...base,
    published_at: new Date("2026-12-27T09:00:04.000Z"),
    consumer_acknowledgements: 1
  });
  assert.equal(dto.deliveryStatus, "published");
  assert.equal(dto.consumerAcknowledgements, 1);
  assert.equal(dto.publishedAt, "2026-12-27T09:00:04.000Z");
});

test("classifies scheduled retry and dead-letter states", () => {
  assert.equal(normalizeFlowEventRow({ ...base, delivery_attempts: 2 }).deliveryStatus, "retry_scheduled");
  assert.equal(normalizeFlowEventRow({
    ...base,
    delivery_attempts: 12,
    dead_lettered_at: new Date("2026-12-27T09:01:00.000Z")
  }).deliveryStatus, "dead_lettered");
});

test("marks missing outbox observations without guessing a delivery state", () => {
  assert.equal(normalizeFlowEventRow({ ...base, outbox_exists: false }).deliveryStatus, "no_outbox");
});

test("returns only the privacy-safe flow contract, never actor IDs or event payloads", () => {
  const dto = normalizeFlowEventRow({
    ...base,
    actor_id: "private-user-id",
    aggregate_id: "private-aggregate-id",
    request_id: "private-request-id",
    payload: { customerEmail: "private@example.invalid" }
  });
  assert.deepEqual(Object.keys(dto), [
    "eventId", "eventType", "aggregateType", "aggregateVersion", "occurredAt",
    "deliveryStatus", "attempts", "publishedAt", "deadLetteredAt", "consumerAcknowledgements"
  ]);
  assert.equal("actorId" in dto, false);
  assert.equal("payload" in dto, false);
});
