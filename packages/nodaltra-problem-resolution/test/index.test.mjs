import test from "node:test";
import assert from "node:assert/strict";
import {
  classifyFeedbackLoop,
  evaluateInterventionSignal,
  evaluateMetricChange,
  stableStringify,
  validateCausalModel,
  validateInterventionTransition
} from "../src/index.mjs";

const model = {
  schemaVersion: 1,
  problemCode: "maize.commercialization",
  title: "Comercialización y rentabilidad del maíz",
  summary: "Modelo inicial sujeto a validación con productores.",
  variables: [
    { code: "farm_margin", name: "Margen por hectárea", kind: "state", unit: "MXN/ha", direction: "higher_is_better", signal: "lagging", measurementMethod: "Ingreso neto menos costo total", cadence: "por ciclo" },
    { code: "cash_available", name: "Efectivo disponible", kind: "stock", unit: "MXN", direction: "higher_is_better", signal: "leading", measurementMethod: "Saldo conciliado", cadence: "semanal" },
    { code: "storage_capacity", name: "Capacidad de almacenamiento", kind: "stock", unit: "ton", direction: "higher_is_better", signal: "leading", measurementMethod: "Capacidad físicamente disponible", cadence: "por ciclo" }
  ],
  causalLinks: [
    { code: "storage_to_sale_pressure", from: "storage_capacity", to: "farm_margin", polarity: "positive", delay: "días o semanas", evidenceStatus: "hypothesis", confidence: "low", rationale: "Una mayor capacidad podría reducir ventas forzadas; validar por localidad." },
    { code: "margin_to_cash", from: "farm_margin", to: "cash_available", polarity: "positive", delay: "al liquidar ventas", evidenceStatus: "hypothesis", confidence: "low", rationale: "Un mejor margen puede incrementar el efectivo." }
  ],
  feedbackLoops: [
    { code: "reinforcement_reinvestment", members: ["farm_margin", "cash_available"], dynamics: "reinforcing", valence: "beneficial", evidenceStatus: "hypothesis", confidence: "low", rationale: "Hipótesis de reinversión que requiere seguimiento multicíclo." },
    { code: "harmful_stability", members: ["cash_available", "farm_margin"], dynamics: "balancing", valence: "harmful", evidenceStatus: "hypothesis", confidence: "low", rationale: "La reducción defensiva de inversión puede estabilizar caja a costa de rentabilidad." }
  ]
};

test("validates a causal model and keeps loop dynamics separate from producer impact", () => {
  const normalized = validateCausalModel(model);
  assert.equal(normalized.feedbackLoops[0].dynamics, "reinforcing");
  assert.equal(normalized.feedbackLoops[0].valence, "beneficial");
  assert.equal(normalized.feedbackLoops[1].dynamics, "balancing");
  assert.equal(normalized.feedbackLoops[1].valence, "harmful");
});

test("rejects causal edges that reference undeclared variables", () => {
  const invalid = structuredClone(model);
  invalid.causalLinks[0].to = "missing_variable";
  assert.throws(() => validateCausalModel(invalid), /declared variables/);
});

test("rejects duplicate variable codes", () => {
  const invalid = structuredClone(model);
  invalid.variables[1].code = invalid.variables[0].code;
  assert.throws(() => validateCausalModel(invalid), /unique/);
});

test("detects an improving metric when higher values are better", () => {
  const result = evaluateMetricChange({
    baseline: { value: 1200, unit: "MXN/ha" },
    current: { value: 1850, unit: "MXN/ha" },
    desiredDirection: "higher_is_better",
    tolerance: 25
  });
  assert.equal(result.status, "improving");
  assert.equal(result.delta, 650);
  assert.equal(result.percentChange, (650 / 1200) * 100);
});

test("detects deterioration when lower values are better and the metric increases", () => {
  const result = evaluateMetricChange({
    baseline: { value: 8, unit: "days" },
    current: { value: 13, unit: "days" },
    desiredDirection: "lower_is_better"
  });
  assert.equal(result.status, "deteriorating");
});

test("does not assign a positive or negative valence to contextual variables", () => {
  const result = evaluateMetricChange({
    baseline: { value: 10, unit: "index" },
    current: { value: 11, unit: "index" },
    desiredDirection: "contextual"
  });
  assert.equal(result.status, "changed_unclassified");
});

test("rejects comparisons with incompatible units", () => {
  assert.throws(() => evaluateMetricChange({
    baseline: { value: 12, unit: "MXN" },
    current: { value: 13, unit: "USD" },
    desiredDirection: "higher_is_better"
  }), /units must match/);
});

test("handles zero baselines without division errors", () => {
  const result = evaluateMetricChange({
    baseline: { value: 0, unit: "MXN" },
    current: { value: 500, unit: "MXN" },
    desiredDirection: "higher_is_better"
  });
  assert.equal(result.percentChange, null);
});

test("keeps feedback behavior independent from its practical valence", () => {
  assert.deepEqual(classifyFeedbackLoop({ dynamics: "balancing", valence: "harmful" }), {
    dynamics: "balancing", valence: "harmful"
  });
});

test("does not claim causality from a pre/post intervention signal", () => {
  assert.deepEqual(evaluateInterventionSignal({
    expectedDirection: "increase",
    observedChange: { delta: 500 },
    tolerance: 10
  }), { signal: "favorable_signal", causalAttribution: "not_established" });
});

test("requires a different actor to approve the proposal", () => {
  assert.throws(() => validateInterventionTransition({
    from: "proposed", to: "approved", proposerId: "actor-a", actorId: "actor-a"
  }), /different authorized person/);
  assert.deepEqual(validateInterventionTransition({
    from: "proposed", to: "approved", proposerId: "actor-a", actorId: "actor-b"
  }), { from: "proposed", to: "approved", requiresSeparateApproval: true });
});

test("prevents reopening terminal interventions", () => {
  assert.throws(() => validateInterventionTransition({
    from: "completed", to: "in_progress", proposerId: "actor-a", actorId: "actor-b"
  }), /not allowed/);
});

test("stable serialization is independent of object key insertion order", () => {
  assert.equal(stableStringify({ b: 1, a: { d: 2, c: 3 } }), stableStringify({ a: { c: 3, d: 2 }, b: 1 }));
});
