import test from "node:test";
import assert from "node:assert/strict";
import { normalizeFlowEventRow } from "../src/flow-observability.mjs";

const now = new Date("2026-12-27T09:05:00.000Z");
const base = {
  event_id: "b7b6ea63-16a8-4aca-b253-b0a9bf2f60de",
  event_type: "order.accept",
  aggregate_type: "order",
  aggregate_version: "3",
  occurred_at: new Date("2026-12-27T09:00:00.000Z"),
  outbox_exists: true,
  delivery_attempts: 0,
  available_at: new Date("2026-12-27T09:00:00.000Z"),
  locked_until: null,
  published_at: null,
  dead_lettered_at: null,
  consumer_acknowledgements: 0
};

test("classifies an event waiting in the outbox", () => {
  assert.equal(normalizeFlowEventRow(base, now).deliveryStatus, "pending");
});

test("classifies a live outbox lease before classifying a retry", () => {
  const dto = normalizeFlowEventRow({
    ...base,
    delivery_attempts: 2,
    locked_until: new Date("2026-12-27T09:06:00.000Z"),
    available_at: new Date("2026-12-27T09:00:00.000Z")
  }, now);
  assert.equal(dto.deliveryStatus, "delivering");
  assert.equal(dto.lockedUntil, "2026-12-27T09:06:00.000Z");
});

test("classifies a scheduled retry from its future available_at", () => {
  const dto = normalizeFlowEventRow({
    ...base,
    delivery_attempts: 2,
    available_at: new Date("2026-12-27T09:15:00.000Z")
  }, now);
  assert.equal(dto.deliveryStatus, "retry_scheduled");
  assert.equal(dto.attempts, 2);
});

test("classifies published delivery and preserves consumer acknowledgements", () => {
  const dto = normalizeFlowEventRow({
    ...base,
    published_at: new Date("2026-12-27T09:00:04.000Z"),
    consumer_acknowledgements: 1
  }, now);
  assert.equal(dto.deliveryStatus, "published");
  assert.equal(dto.consumerAcknowledgements, 1);
  assert.equal(dto.publishedAt, "2026-12-27T09:00:04.000Z");
});

test("classifies dead-letter state ahead of retry markers", () => {
  const dto = normalizeFlowEventRow({
    ...base,
    delivery_attempts: 12,
    dead_lettered_at: new Date("2026-12-27T09:01:00.000Z"),
    available_at: new Date("2026-12-27T09:15:00.000Z")
  }, now);
  assert.equal(dto.deliveryStatus, "dead_lettered");
});

test("marks missing outbox observations without guessing a delivery state", () => {
  assert.equal(normalizeFlowEventRow({ ...base, outbox_exists: false }, now).deliveryStatus, "no_outbox");
});

test("returns only the privacy-safe flow contract, never actor IDs or event payloads", () => {
  const dto = normalizeFlowEventRow({
    ...base,
    actor_id: "private-user-id",
    aggregate_id: "private-aggregate-id",
    request_id: "private-request-id",
    payload: { customerEmail: "private@example.invalid" }
  }, now);
  assert.deepEqual(Object.keys(dto), [
    "eventId", "eventType", "aggregateType", "aggregateVersion", "occurredAt",
    "deliveryStatus", "attempts", "availableAt", "lockedUntil", "publishedAt",
    "deadLetteredAt", "consumerAcknowledgements"
  ]);
  assert.equal("actorId" in dto, false);
  assert.equal("payload" in dto, false);
});
