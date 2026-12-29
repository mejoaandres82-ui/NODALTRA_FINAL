import test from "node:test";
import assert from "node:assert/strict";
import { validateOrganization, normalizeScreening } from "../src/screening.mjs";

test("validates producer, buyer, supplier and ally records and normalizes city", () => {
  for (const segment of ["producers", "buyers", "suppliers", "allies"]) {
    const result = validateOrganization({ name:"Organización de prueba", segment });
    assert.equal(result.segment, segment);
    assert.equal(result.city, "Querétaro");
    assert.equal(result.country, "MX");
  }
});
test("rejects restaurant and unknown segments from the active NODALTRA acquisition workflow", () => {
  for (const segment of ["restaurants", "restaurant", "other"]) {
    assert.throws(() => validateOrganization({ name:"Registro fuera de alcance", segment }), /Invalid segment/);
  }
});
test("screening scores are bounded and always require human review", () => {
  const result = normalizeScreening({ score:150, confidence:4, evidence:[] });
  assert.equal(result.score, 100);
  assert.equal(result.confidence, 1);
  assert.equal(result.humanReviewRequired, true);
});
