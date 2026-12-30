import test from "node:test";
import assert from "node:assert/strict";
import {
  evaluateAgroQualityCompatibility,
  normalizeAgroQualityRequirements,
  normalizeAgroQualityResults
} from "../src/agro-quality.mjs";

const demand = {
  product_category: "crop",
  quality_requirements: {
    schemaVersion: 1,
    attributes: [
      { code: "moisture_pct", operator: "lte", value: 14, unit: "%", evidencePolicy: "lab_or_certificate", maxAgeDays: 30 },
      { code: "foreign_matter_pct", operator: "lte", value: 2, unit: "%", evidencePolicy: "instrument_or_lab" }
    ]
  }
};

const passedOffer = {
  quality_check_status: "passed",
  lot_quality_status: "verified",
  quality_check_results: {
    schemaVersion: 1,
    attributes: [
      { code: "moisture_pct", value: 12.4, unit: "%", evidenceType: "laboratory_test", method: "Humedad gravimétrica", evidenceRef: "LAB-2026-018", observedAt: "2026-12-29T09:00:00Z" },
      { code: "foreign_matter_pct", value: 1.2, unit: "%", evidenceType: "instrument_measured", method: "Separación y pesaje", observedAt: "2026-12-29T09:10:00Z" }
    ]
  }
};

test("normalizes only quality attributes valid for the declared product category", () => {
  const normalized = normalizeAgroQualityRequirements(demand.quality_requirements, "crop");
  assert.equal(normalized.schemaVersion, 1);
  assert.deepEqual(normalized.attributes.map(x => x.code), ["moisture_pct", "foreign_matter_pct"]);
  assert.throws(() => normalizeAgroQualityRequirements({
    schemaVersion: 1,
    attributes: [{ code: "fat_pct", operator: "gte", value: 3, unit: "%" }]
  }, "crop"), { code: "UNSUPPORTED_QUALITY_ATTRIBUTE" });
});

test("rejects unit mismatches, duplicate attributes and invalid numeric limits", () => {
  assert.throws(() => normalizeAgroQualityRequirements({
    schemaVersion: 1, attributes: [{ code: "moisture_pct", operator: "lte", value: 14, unit: "kg" }]
  }, "crop"), { code: "QUALITY_UNIT_MISMATCH" });
  assert.throws(() => normalizeAgroQualityRequirements({
    schemaVersion: 1,
    attributes: [
      { code: "moisture_pct", operator: "lte", value: 14, unit: "%" },
      { code: "moisture_pct", operator: "gte", value: 8, unit: "%" }
    ]
  }, "crop"), { code: "DUPLICATE_QUALITY_ATTRIBUTE" });
  assert.throws(() => normalizeAgroQualityRequirements({
    schemaVersion: 1, attributes: [{ code: "moisture_pct", operator: "between", lower: 16, upper: 10, unit: "%" }]
  }, "crop"), { code: "INVALID_QUALITY_RANGE" });
});

test("accepts a lot only when all requested attributes meet thresholds and evidence policy", () => {
  const result = evaluateAgroQualityCompatibility(demand, passedOffer, { now: new Date("2026-12-30T12:00:00Z") });
  assert.equal(result.eligible, true);
  assert.equal(result.status, "compatible");
  assert.deepEqual(result.matchedAttributes, ["moisture_pct", "foreign_matter_pct"]);
});

test("rejects an offer when a measured attribute breaches the buyer threshold", () => {
  const offer = structuredClone(passedOffer);
  offer.quality_check_results.attributes[0].value = 15.3;
  const result = evaluateAgroQualityCompatibility(demand, offer, { now: new Date("2026-12-30T12:00:00Z") });
  assert.equal(result.eligible, false);
  assert.equal(result.status, "incompatible");
  assert.deepEqual(result.failedAttributes, ["moisture_pct"]);
});

test("does not infer quality from a generic passed check or a stale/missing measurement", () => {
  const generic = { quality_check_status: "passed", lot_quality_status: "verified", quality_check_results: { capturedIn: "NODALTRA" } };
  const missing = evaluateAgroQualityCompatibility(demand, generic, { now: new Date("2026-12-30T12:00:00Z") });
  assert.equal(missing.eligible, false);
  assert.equal(missing.status, "insufficient_evidence");

  const stale = structuredClone(passedOffer);
  stale.quality_check_results.attributes[0].observedAt = "2026-10-01T12:00:00Z";
  const staleResult = evaluateAgroQualityCompatibility(demand, stale, { now: new Date("2026-12-30T12:00:00Z") });
  assert.equal(staleResult.eligible, false);
  assert.equal(staleResult.status, "insufficient_evidence");
  assert.deepEqual(staleResult.missingAttributes, ["moisture_pct"]);
});

test("does not award an unsupported quality match when the lot is rejected or the control is pending", () => {
  const rejected = evaluateAgroQualityCompatibility(demand, { ...passedOffer, lot_quality_status: "rejected" });
  assert.equal(rejected.status, "incompatible");
  const pending = evaluateAgroQualityCompatibility(demand, { ...passedOffer, quality_check_status: "pending" });
  assert.equal(pending.status, "insufficient_evidence");
});

test("does not invent a quality requirement for legacy demands without quality constraints", () => {
  const result = evaluateAgroQualityCompatibility({ product_category: "crop", quality_requirements: {} }, {});
  assert.equal(result.eligible, true);
  assert.equal(result.status, "not_requested");
});

test("rejects lab or certificate measurements without an evidence reference", () => {
  assert.throws(() => normalizeAgroQualityResults({
    schemaVersion: 1,
    attributes: [{ code: "moisture_pct", value: 12, unit: "%", evidenceType: "laboratory_test", method: "Lab", observedAt: "2026-12-29T09:00:00Z" }]
  }, "crop"), { code: "QUALITY_EVIDENCE_REF_REQUIRED" });
});

test("blocks explicit rejection even when the buyer did not specify quality", () => {
  const result = evaluateAgroQualityCompatibility(
    { product_category: "crop", quality_requirements: {} },
    { quality_check_status: "failed", lot_quality_status: "rejected" }
  );
  assert.equal(result.eligible, false);
  assert.equal(result.status, "incompatible");
});
