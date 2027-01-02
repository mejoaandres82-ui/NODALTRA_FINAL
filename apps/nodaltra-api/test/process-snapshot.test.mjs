import test from "node:test";
import assert from "node:assert/strict";
import { buildProcessSnapshot } from "../src/process-atlas/process-snapshot.mjs";

const available = items => ({ state: "available", items });

test("production snapshot distinguishes recorded stages from empty stages", () => {
  const snapshot = buildProcessSnapshot("production", {
    units: available([{ id: "unit-1" }]),
    cycles: available([]),
    lots: available([{ id: "lot-1" }, { id: "lot-2" }]),
    quality: available([{ qualityStatus: "verified" }]),
    offers: available([]),
    fulfillments: { state: "restricted" }
  });
  assert.equal(snapshot.steps[0].state, "recorded");
  assert.equal(snapshot.steps[0].label, "1 registro");
  assert.equal(snapshot.steps[1].state, "empty");
  assert.equal(snapshot.steps[2].label, "2 lotes");
  assert.equal(snapshot.steps[3].state, "recorded");
  assert.equal(snapshot.steps[4].state, "empty");
  assert.equal(snapshot.steps[5].state, "restricted");
  assert.equal(snapshot.activeSteps, 3);
});

test("costs report differentiates a calculated price floor from a blocked one", () => {
  const blocked = buildProcessSnapshot("costs", {
    netback: { state: "available", report: { decisionStatus: "blocked", costBasis: { costEntryCount: 0 } } },
    costEntries: available([{ evidenceStatus: "captured", allocatedMinor: "100" }]),
    movements: available([])
  });
  assert.equal(blocked.steps[2].state, "recorded");
  assert.equal(blocked.steps[4].state, "blocked");
  assert.equal(blocked.steps[5].state, "blocked");
  assert.equal(blocked.steps[6].state, "manual");
  const ready = buildProcessSnapshot("costs", {
    netback: { state: "available", report: { decisionStatus: "price_floor_ready", costBasis: { costEntryCount: 2 } } }
  });
  assert.equal(ready.steps[4].state, "recorded");
  assert.equal(ready.steps[5].state, "recorded");
});

test("inventory snapshot counts available stock and cost-linked movements", () => {
  const snapshot = buildProcessSnapshot("inventory", {
    inputItems: available([{ id: 1 }]),
    inputLots: available([{ availableQuantity: "5" }, { availableQuantity: "0" }]),
    movements: available([{ costEntryId: "c1" }, { costEntryId: null }])
  });
  assert.equal(snapshot.steps[2].label, "1 registro");
  assert.equal(snapshot.steps[4].label, "1 registro");
});

test("manual decisions never appear as automatically completed", () => {
  const snapshot = buildProcessSnapshot("market", {});
  assert.equal(snapshot.steps[4].state, "manual");
  assert.equal(snapshot.steps[4].stateLabel, "Paso humano");
});

test("restricted and failed data sources are not misreported as empty", () => {
  const snapshot = buildProcessSnapshot("sales", {
    lots: { state: "restricted" },
    demands: { state: "error" },
    orders: { state: "unavailable" }
  });
  assert.equal(snapshot.steps[0].state, "restricted");
  assert.equal(snapshot.steps[1].state, "error");
  assert.equal(snapshot.steps[2].state, "unavailable");
  assert.equal(snapshot.hasErrors, true);
});

test("sales readiness is based on the organization's own available lots, not public offers", () => {
  const snapshot = buildProcessSnapshot("sales", {
    lots: available([{ quantityAvailable: "12" }]),
    demands: available([]),
    orders: available([])
  });
  assert.equal(snapshot.steps[0].state, "recorded");
  assert.equal(snapshot.steps[0].label, "1 registro");
  assert.equal(snapshot.steps[1].state, "empty");
});

test("market comparability recognizes the snake-case fields returned by the intelligence API", () => {
  const snapshot = buildProcessSnapshot("market", {
    marketQuotes: available([
      { quality_grade: "A", presentation: "caja", normalized_mode_per_kg: "22.5" },
      { quality_grade: null, presentation: "granel", normalized_mode_per_kg: "18" }
    ])
  });
  assert.equal(snapshot.steps[1].label, "2 referencias de mercado");
  assert.equal(snapshot.steps[2].label, "1 registro");
});
