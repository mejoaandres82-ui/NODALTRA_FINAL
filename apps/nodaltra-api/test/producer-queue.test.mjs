import test from "node:test";
import assert from "node:assert/strict";
import {
  nextFieldIntakeStatuses,
  nextProducerSignalStatuses
} from "../src/producer-queue.mjs";

test("guided producer requests advance one step at a time", () => {
  assert.deepEqual(nextFieldIntakeStatuses("received"), ["reviewed"]);
  assert.deepEqual(nextFieldIntakeStatuses("reviewed"), ["contacted"]);
  assert.deepEqual(nextFieldIntakeStatuses("contacted"), ["completed"]);
  assert.deepEqual(nextFieldIntakeStatuses("completed"), []);
});

test("producer reports can be referred or closed after review", () => {
  assert.deepEqual(nextProducerSignalStatuses("received"), ["reviewed"]);
  assert.deepEqual(nextProducerSignalStatuses("reviewed"), ["referred", "closed"]);
  assert.deepEqual(nextProducerSignalStatuses("referred"), ["closed"]);
  assert.deepEqual(nextProducerSignalStatuses("closed"), []);
});

test("unknown states fail closed and do not expose transitions", () => {
  assert.deepEqual(nextFieldIntakeStatuses("unknown"), []);
  assert.deepEqual(nextProducerSignalStatuses("unknown"), []);
});
