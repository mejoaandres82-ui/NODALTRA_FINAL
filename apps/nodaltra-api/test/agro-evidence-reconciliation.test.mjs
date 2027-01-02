import test from "node:test";
import assert from "node:assert/strict";
import { assessAgroEvidence, getInegiStateCode, AGRO_EVIDENCE_POLICY } from "../src/agro-evidence-reconciliation.mjs";

const now = new Date("2027-01-01T18:00:00.000Z");
const hash = "a".repeat(64);
const quote = {
  source_code:"SNIIM_REVIEWED_CAPTURE", source_url:"https://www.economia-sniim.gob.mx/Nuevo/",
  source_sha256:hash, source_record_id:"QRO-01", reviewed_at:"2027-01-01T10:00:00Z",
  reviewed_by_hash:hash, review_status:"human_reviewed", observed_on:"2026-12-31",
  product_code:"tomate", product_name:"Tomate saladette", market_code:"QRO", state_code:"MX-QRO",
  market_name:"Mercado de Abasto de Querétaro", origin:"Michoacán", quality_grade:"Primera",
  presentation:"caja", presentation_quantity:20, presentation_unit:"kg",
  price_min:100, price_max:120, price_mode:110, currency_code:"MXN"
};
const bie = {
  source_code:"INEGI_BIE_API", source_url:"https://www.inegi.org.mx/servicios/api-indicadores/",
  metadata:{sourceSha256:hash}, observation_status:"official", period_start:"2026-12-01",
  period_end:"2026-12-31", indicator_code:"inpc.general", indicator_name:"INPC general",
  value:4.2, unit:"%", geography_code:"MX", variation_basis:"annual_pct"
};

test("fresh reviewed SNIIM evidence scores as current but never authorizes a farm-gate price", () => {
  const result = assessAgroEvidence({ stateCode:"MX-QRO", marketQuotes:[quote], indicators:[bie], now });
  const sniim = result.sources.find(item => item.sourceCode === "SNIIM_REVIEWED_CAPTURE");
  assert.equal(sniim.freshnessStatus, "fresh");
  assert.equal(sniim.qualityScore, 100);
  assert.equal(result.decisionGates.priceRecommendation.status, "reference_only");
  assert.equal(result.decisionGates.priceRecommendation.recommendationAuthorized, false);
});

test("stale market quotes cannot support a current price reference", () => {
  const result = assessAgroEvidence({
    marketQuotes:[{...quote, observed_on:"2026-11-01"}],
    now
  });
  const sniim = result.sources.find(item => item.sourceCode === "SNIIM_REVIEWED_CAPTURE");
  assert.equal(sniim.freshnessStatus, "stale");
  assert.equal(result.decisionGates.priceRecommendation.status, "blocked");
});

test("BIE freshness windows follow period span and status remains semantically explicit", () => {
  const result = assessAgroEvidence({ indicators:[bie], now });
  const source = result.sources.find(item => item.sourceCode === "INEGI_BIE_API");
  assert.equal(source.freshnessStatus, "fresh");
  assert.ok(source.qualityScore >= 85);
  const preliminary = assessAgroEvidence({
    indicators:[{...bie, observation_status:"preliminary"}], now
  });
  assert.ok(preliminary.sources.find(item => item.sourceCode === "INEGI_BIE_API").qualityScore < source.qualityScore);
});

test("SIAP is explicitly historical context and is not presented as current stock or a short-term forecast", () => {
  const result = assessAgroEvidence({
    cropSummary:{total:1200,latestYear:2025,cropClasses:18,priceRows:900,allRowsHaveSourceHash:true},
    now
  });
  const source = result.sources.find(item => item.sourceCode === "SIAP_AGRICOLA_MUNI");
  assert.equal(source.status, "historical_context_available");
  assert.equal(source.freshnessStatus, "historical_context");
  assert.ok(source.prohibitedUse.includes("current_stock"));
  assert.equal(result.decisionGates.productionForecast.status, "historical_context_only");
});

test("DENUE entries never become verified buyers or evidence of purchase intent", () => {
  const result = assessAgroEvidence({
    denueSummary:{total:80,latestRetrievedAt:"2026-12-20T00:00:00Z",municipalities:1,activityClasses:4,allRowsHaveRecordHash:true},
    now
  });
  const source = result.sources.find(item => item.sourceCode === "INEGI_DENUE_API");
  assert.equal(source.status, "current_directory_reference");
  assert.ok(source.prohibitedUse.includes("verified_buyer"));
  assert.equal(result.decisionGates.buyerVerification.buyerConfirmed, false);
  assert.equal(result.decisionGates.buyerVerification.status, "not_verified");
});

test("no numeric SIAP-to-SNIIM reconciliation or no-conflict claim is made without aligned keys", () => {
  const result = assessAgroEvidence({ marketQuotes:[quote], now });
  assert.equal(result.reconciliation.comparability.numericComparisonPerformed, false);
  assert.equal(result.reconciliation.conflictCheck.status, "not_assessed_without_comparable_pairs");
  assert.equal(result.reconciliation.conflictCheck.conflictsDetected, null);
  assert.equal(result.summary.numericCrossSourceComparisons, 0);
});

test("state geography mapping is explicit and policy thresholds are versioned", () => {
  assert.equal(getInegiStateCode("MX-QRO"), "22");
  assert.equal(getInegiStateCode("MX-CHP"), "07");
  assert.equal(getInegiStateCode("MX-UNK"), null);
  assert.equal(AGRO_EVIDENCE_POLICY.version, "agro-evidence-policy-v1");
});
