import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { normalizeSniimReviewedQuote, validateSniimCsvHeaders } from "../scripts/sniim-reviewed-quote.mjs";
import { parseReviewedSniimCsv } from "../scripts/import-sniim-reviewed-quotes.mjs";

const reviewer = "11111111-1111-4111-8111-111111111111";
const input = {
  reviewerAttestation: "true",
  observedOn: "2026-12-31",
  publishedAt: "2026-12-31T13:00:00Z",
  marketCode: "QRO_ABASTO",
  marketName: "Mercado de Abasto de Querétaro",
  stateCode: "MX-QRO",
  productCode: "tomate_saladette",
  productName: "Tomate saladette",
  productCategory: "frutas_hortalizas",
  origin: "Michoacán",
  qualityGrade: "Primera",
  presentation: "caja",
  presentationQuantity: "30",
  presentationUnit: "kg",
  priceMin: "1900",
  priceMax: "2400",
  priceMode: "2300",
  sourceUrl: "https://www.economia-sniim.gob.mx/Nuevo/Consultas/MercadosNacionales/PreciosDeMercado/",
  sourceRecordId: "SNIIM-QRO-20261231-TOMATE",
  reviewedAt: "2027-01-01T11:00:00-06:00"
};

test("normaliza cotización SNIIM a MXN/kg sin perder presentación y unidad original", () => {
  const mapped = normalizeSniimReviewedQuote(input, {
    sourceSha256: "a".repeat(64), reviewerActorId: reviewer
  });
  assert.equal(mapped.source_code, "SNIIM_REVIEWED_CAPTURE");
  assert.equal(mapped.normalized_min_per_kg, 63.333333);
  assert.equal(mapped.normalized_max_per_kg, 80);
  assert.equal(mapped.normalized_mode_per_kg, 76.666667);
  assert.equal(mapped.presentation, "caja");
  assert.equal(mapped.presentation_quantity, 30);
  assert.equal(mapped.presentation_unit, "kg");
  assert.equal(mapped.review_status, "human_reviewed");
  assert.equal(mapped.reviewed_by_hash, createHash("sha256").update(reviewer).digest("hex"));
  assert.equal(JSON.stringify(mapped).includes(reviewer), false);
});

test("no normaliza unidades que no son masa y no inventa equivalentes por kilogramo", () => {
  const mapped = normalizeSniimReviewedQuote({ ...input, presentationUnit: "pieza" }, {
    sourceSha256: "b".repeat(64), reviewerActorId: reviewer
  });
  assert.equal(mapped.normalized_mode_per_kg, null);
  assert.match(mapped.normalization_method, /not_normalized/);
});

test("requiere atestación humana, rango válido y URL oficial de SNIIM", () => {
  assert.throws(() => normalizeSniimReviewedQuote({ ...input, reviewerAttestation: "false" }, {
    sourceSha256: "a".repeat(64), reviewerActorId: reviewer
  }), { code: "SNIIM_REVIEW_REQUIRED" });
  assert.throws(() => normalizeSniimReviewedQuote({ ...input, priceMode: "3000" }, {
    sourceSha256: "a".repeat(64), reviewerActorId: reviewer
  }), { code: "INVALID_SNIIM_PRICE_RANGE" });
  assert.throws(() => normalizeSniimReviewedQuote({ ...input, sourceUrl: "https://evil.example/quote" }, {
    sourceSha256: "a".repeat(64), reviewerActorId: reviewer
  }), { code: "INVALID_SNIIM_SOURCE_URL" });
});

test("valida encabezados de captura y archivo completo con SHA-256", async () => {
  const headers = Object.keys(input);
  assert.equal(validateSniimCsvHeaders(headers).length, 20);
  const quote = value => /[",\r\n]/.test(String(value)) ? '"' + String(value).replaceAll('"','""') + '"' : String(value);
  const csv = [headers.map(quote).join(","), Object.values(input).map(quote).join(",")].join("\n");
  const buffer = Buffer.from(csv);
  const parsed = await parseReviewedSniimCsv(buffer, { reviewerActorId: reviewer });
  assert.equal(parsed.rowsSeen, 1);
  assert.equal(parsed.rowsLoaded, 1);
  assert.equal(parsed.sourceSha256, createHash("sha256").update(buffer).digest("hex"));
});
