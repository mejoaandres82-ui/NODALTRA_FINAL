import test from "node:test";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { readAgroEconomicIntelligence } from "../src/agro-economic-intelligence.mjs";

test("returns economic observations plus bounded source quality and reconciliation evidence", async () => {
  const calls = [];
  const client = {
    async query(sql, params) {
      calls.push({ sql, params });
      if (sql.includes("nodaltra_agro_ref_indicators")) {
        return { rows: [{ source_code:"INEGI_BIE_API",period_start:"2026-11-01",period_end:"2026-11-30",geography_code:"MX-QRO",observation_status:"official",unit:"%",variation_basis:"annual_pct",source_url:"https://www.inegi.org.mx/servicios/api-indicadores/",metadata:{sourceSha256:"a".repeat(64)} }] };
      }
      if (sql.includes("nodaltra_agro_ref_market_quotes")) {
        return { rows: [{ source_code:"SNIIM_REVIEWED_CAPTURE",observed_on:"2026-12-31",product_name:"Jitomate saladette",product_code:"tomate",market_code:"QRO",market_name:"Mercado de Abasto",state_code:"MX-QRO",origin:"Michoacán",quality_grade:"Primera",presentation:"caja",presentation_quantity:20,presentation_unit:"kg",price_min:100,price_max:120,price_mode:110,currency_code:"MXN",source_url:"https://www.economia-sniim.gob.mx/Nuevo/",source_sha256:"b".repeat(64),source_record_id:"QRO-1",reviewed_at:"2027-01-01T10:00:00Z",reviewed_by_hash:"c".repeat(64),review_status:"human_reviewed" }] };
      }
      if (sql.includes("nodaltra_agro_ref_crop_production")) {
        return { rows: [{ total:1200,crop_classes:18,price_rows:900,latest_year:2025,latest_imported_at:"2026-12-31T00:00:00Z",all_rows_have_source_hash:true }] };
      }
      if (sql.includes("nodaltra_agro_ref_establishments")) {
        return { rows: [{ total:80,municipalities:1,activity_classes:4,latest_retrieved_at:"2026-12-20T00:00:00Z",all_rows_have_record_hash:true }] };
      }
      throw new Error("Consulta inesperada");
    }
  };
  const result = await readAgroEconomicIntelligence(client, { stateCode: "MX-QRO", now:new Date("2027-01-01T18:00:00Z") });
  assert.equal(result.ok, true);
  assert.equal(result.asOf.latestOfficialIndicatorPeriod, "2026-11-30");
  assert.equal(result.asOf.latestWholesaleQuoteDate, "2026-12-31");
  assert.equal(result.asOf.latestAgriculturalClosureYear, 2025);
  assert.equal(result.asOf.latestDenueRetrievedAt, "2026-12-20T00:00:00Z");
  assert.equal(result.indicators.length, 1);
  assert.equal(result.marketQuotes.length, 1);
  assert.equal("source_sha256" in result.marketQuotes[0], false);
  assert.equal("reviewed_by_hash" in result.marketQuotes[0], false);
  assert.equal("metadata" in result.indicators[0], false);
  assert.equal(result.referenceCoverage.cropProduction.cropClasses, 18);
  assert.equal(result.referenceCoverage.denueDirectory.activityClasses, 4);
  assert.equal(result.evidenceAssessment.summary.sourcesWithRecords, 4);
  assert.equal(result.evidenceAssessment.decisionGates.priceRecommendation.status, "reference_only");
  assert.equal(result.evidenceAssessment.decisionGates.buyerVerification.buyerConfirmed, false);
  assert.equal(calls.length, 4);
  assert.deepEqual(calls.map(call => call.params), [["MX-QRO"],["MX-QRO"],["MX-QRO"],["22"]]);
  assert.match(calls[0].sql, /nodaltra_agro_ref_indicators/);
  assert.match(calls[1].sql, /review_status/);
  assert.match(calls[2].sql, /nodaltra_agro_ref_crop_production/);
  assert.match(calls[3].sql, /nodaltra_agro_ref_establishments/);
});

test("gracefully reports pending source migrations instead of breaking the economic workspace", async () => {
  const client = {
    async query(sql) {
      if (sql.includes("nodaltra_agro_ref_indicators")) return { rows: [] };
      if (sql.includes("nodaltra_agro_ref_market_quotes")) return { rows: [] };
      const error = new Error("relation does not exist");
      error.code = "42P01";
      throw error;
    }
  };
  const result = await readAgroEconomicIntelligence(client, { stateCode:"MX-QRO" });
  const crop = result.evidenceAssessment.sources.find(item => item.sourceCode === "SIAP_AGRICOLA_MUNI");
  const denue = result.evidenceAssessment.sources.find(item => item.sourceCode === "INEGI_DENUE_API");
  assert.equal(crop.status, "schema_migration_pending");
  assert.equal(denue.status, "schema_migration_pending");
});

test("falls back to legacy SNIIM schema but does not count unreviewed quotes as current evidence", async () => {
  let marketQueries = 0;
  const client = {
    async query(sql) {
      if (sql.includes("nodaltra_agro_ref_indicators")) return { rows: [] };
      if (sql.includes("nodaltra_agro_ref_market_quotes")) {
        marketQueries += 1;
        if (marketQueries === 1) {
          const error = new Error("column source_sha256 does not exist");
          error.code = "42703";
          throw error;
        }
        return { rows: [{ source_code:"SNIIM_QRO",observed_on:"2026-12-31",product_name:"Jitomate" }] };
      }
      if (sql.includes("nodaltra_agro_ref_crop_production")) return { rows: [] };
      if (sql.includes("nodaltra_agro_ref_establishments")) return { rows: [] };
      throw new Error("Consulta inesperada");
    }
  };
  const result = await readAgroEconomicIntelligence(client, { stateCode:"MX-QRO", now:new Date("2027-01-01T18:00:00Z") });
  assert.equal(marketQueries, 2);
  assert.equal(result.marketQuotes.length, 1);
  const sniim = result.evidenceAssessment.sources.find(item => item.sourceCode === "SNIIM_REVIEWED_CAPTURE");
  assert.equal(sniim.freshnessStatus, "unreviewed");
  assert.equal(result.evidenceAssessment.decisionGates.priceRecommendation.status, "blocked");
});

test("rejects malformed state codes before querying", async () => {
  await assert.rejects(
    () => readAgroEconomicIntelligence({ query: async () => ({ rows: [] }) }, { stateCode: "Querétaro" }),
    /MX-XXX/
  );
});

test("authenticated Agro workspace exposes official economic intelligence as a permission-gated tab", async () => {
  const clientPath = fileURLToPath(new URL("../src/client.mjs", import.meta.url));
  const client = await readFile(clientPath, "utf8");
  assert.match(client, /operations\.read[\s\S]{0,180}\["agro-market","◇","Inteligencia económica"\]/);
  assert.match(client, /tabs\.push\(\["agro-market","Mercado"\]\)/);
  assert.match(client, /api\("\/api\/agro\/economic-intelligence\?/);
  assert.match(client, /renderAgroEconomicPage\(data\)/);
  assert.match(client, /data-economic-row/);
  assert.match(client, /evidenceAssessment/);
  assert.match(client, /SNIIM/);
  assert.match(client, /INPP/);
  assert.match(client, /INPC/);
});
