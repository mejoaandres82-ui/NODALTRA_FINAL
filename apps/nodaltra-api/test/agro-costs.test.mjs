import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeAgroCostEntry,
  normalizeAgroCostAllocation,
  canonicalAgroCostJson,
  hashAgroCostRequest
} from "../src/agro-costs.mjs";

const entry = {
  domain: "crop",
  costCode: "fertilizer",
  recordBasis: "actual",
  recognitionBasis: "consumed_input",
  incurredAt: "2026-12-29T12:00:00Z",
  quantity: "12.5",
  quantityUnit: "kg",
  amountMinor: 150000,
  currency: "MXN",
  sourceType: "manual",
  sourceId: "invoice-001",
  sourceComponent: "line-01",
  evidenceStatus: "documented",
  evidence: [{ type: "invoice", reference: "F-001" }],
  idempotencyKey: "cost-entry-001"
};

test("normalizes an explicit agricultural cost without losing currency, units or basis", () => {
  const result = normalizeAgroCostEntry(entry);
  assert.equal(result.domain, "crop");
  assert.equal(result.costCode, "fertilizer");
  assert.equal(result.amountMinor, "150000");
  assert.equal(result.currency, "MXN");
  assert.equal(result.quantity, "12.5");
  assert.equal(result.quantityUnit, "kg");
  assert.equal(result.evidenceStatus, "documented");
});

test("rejects unknown fields, invalid currency, invalid amounts and future actual costs", () => {
  assert.throws(() => normalizeAgroCostEntry({ ...entry, secretField: "not allowed" }), { code: "UNKNOWN_COST_ENTRY_FIELD" });
  assert.throws(() => normalizeAgroCostEntry({ ...entry, currency: "PESOS" }), { code: "INVALID_CURRENCY" });
  assert.throws(() => normalizeAgroCostEntry({ ...entry, amountMinor: 0 }), { code: "INVALID_AMOUNTMINOR" });
  assert.throws(() => normalizeAgroCostEntry({ ...entry, incurredAt: "2035-01-01T00:00:00Z" }), { code: "FUTURE_COST_DATE" });
});

test("feed records can only be imported as livestock feed consumed inputs", () => {
  assert.equal(normalizeAgroCostEntry({
    ...entry, domain: "livestock", costCode: "feed", sourceType: "feed_record",
    sourceId: "11111111-1111-4111-8111-111111111111", sourceComponent: "direct_uninventoried", recognitionBasis: "consumed_input"
  }).sourceType, "feed_record");
  assert.throws(() => normalizeAgroCostEntry({
    ...entry, domain: "crop", costCode: "fertilizer", sourceType: "feed_record"
  }), { code: "INVALID_FEED_COST_MAPPING" });
});

test("normalizes direct and driver-based allocations while refusing unmeasured overhead splits", () => {
  const direct = normalizeAgroCostAllocation({
    targetType: "production_cycle",
    targetId: "11111111-1111-4111-8111-111111111111",
    allocatedAmountMinor: "50000",
    allocationMethod: "direct",
    idempotencyKey: "allocation-001"
  });
  assert.equal(direct.driverValue, null);
  assert.equal(direct.allocatedAmountMinor, "50000");

  assert.throws(() => normalizeAgroCostAllocation({
    targetType: "production_cycle",
    targetId: "11111111-1111-4111-8111-111111111111",
    allocatedAmountMinor: 50000,
    allocationMethod: "productive_area",
    idempotencyKey: "allocation-002"
  }), { code: "ALLOCATION_DRIVER_REQUIRED" });
});

test("canonical request hashes do not depend on JSON key order", () => {
  const a = { amountMinor: 100, currency: "MXN", nested: { b: 2, a: 1 } };
  const b = { nested: { a: 1, b: 2 }, currency: "MXN", amountMinor: 100 };
  assert.equal(canonicalAgroCostJson(a), canonicalAgroCostJson(b));
  assert.equal(hashAgroCostRequest(a), hashAgroCostRequest(b));
});

test("allows future dates for budget/forecast but not for actual costs", () => {
 const future = "2030-01-01T00:00:00Z";
 assert.equal(normalizeAgroCostEntry({ ...entry, recordBasis: "budget", incurredAt: future }).recordBasis, "budget");
 assert.throws(() => normalizeAgroCostEntry({ ...entry, recordBasis: "actual", incurredAt: future }), { code: "FUTURE_COST_DATE" });
});

test("evidence only accepts typed references and rejects arbitrary secret-like payloads", () => {
  assert.throws(() => normalizeAgroCostEntry({
    ...entry,
    evidence: [{ type: "invoice", reference: "F-001", password: "never store" }]
  }), { code: "UNKNOWN_EVIDENCE_FIELD" });
});

test("capture cannot self-verify evidence or label undocumented cost as documented", () => {
 assert.throws(() => normalizeAgroCostEntry({ ...entry, evidenceStatus: "verified" }), { code: "INVALID_EVIDENCE_STATUS" });
 assert.throws(() => normalizeAgroCostEntry({ ...entry, evidence: [], evidenceStatus: "documented" }), { code: "DOCUMENTED_EVIDENCE_REQUIRED" });
 assert.throws(() => normalizeAgroCostEntry({ ...entry, evidence: [{ type: "password_dump", reference: "REF-001" }] }), { code: "INVALID_EVIDENCE_TYPE" });
});
