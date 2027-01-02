import { createHash } from "node:crypto";

const MASS_TO_KG = Object.freeze({
  kg: 1, kilogramo: 1, kilogramos: 1,
  g: 0.001, gramo: 0.001, gramos: 0.001,
  t: 1000, ton: 1000, tonelada: 1000, toneladas: 1000
});
const CATEGORIES = new Set(["frutas_hortalizas","granos","pecuario","pesquero","insumos","flores","otros"]);
const fail = (code, message) => { throw Object.assign(new Error(message), { code }); };
const requiredText = (value, label, max = 180) => {
  const result = String(value ?? "").normalize("NFC").trim();
  if (!result || result.length > max) fail("INVALID_SNIIM_FIELD", label + " es obligatorio y debe medir menos de " + max + " caracteres.");
  return result;
};
const nonNegative = (value, label, positive = false) => {
  const result = Number(value);
  if (!Number.isFinite(result) || result < 0 || (positive && result === 0)) {
    fail("INVALID_SNIIM_NUMBER", label + " debe ser numérico y no negativo.");
  }
  return result;
};
function validTimestamp(value, label) {
  const parsed = new Date(value);
  if (typeof value !== "string" || !Number.isFinite(parsed.getTime())) fail("INVALID_SNIIM_DATE", label + " debe ser una fecha ISO válida.");
  return parsed.toISOString();
}

export function normalizeSniimReviewedQuote(input, { sourceSha256, reviewerActorId } = {}) {
  if (!input || typeof input !== "object" || Array.isArray(input)) fail("INVALID_SNIIM_QUOTE", "La cotización debe ser un objeto.");
  if (String(input.reviewerAttestation).toLowerCase() !== "true") fail("SNIIM_REVIEW_REQUIRED", "La fila requiere una atestación humana explícita.");
  if (!/^[a-f0-9]{64}$/i.test(String(sourceSha256 || ""))) fail("INVALID_SOURCE_SHA256", "La ingesta requiere SHA-256 del archivo fuente.");
  if (typeof reviewerActorId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(reviewerActorId)) {
    fail("SNIIM_REVIEWER_REQUIRED", "Se requiere el UUID del actor que revisó la captura.");
  }
  const observedOn = String(input.observedOn || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(observedOn) ||
      new Date(observedOn + "T00:00:00Z").toISOString().slice(0,10) !== observedOn) {
    fail("INVALID_SNIIM_DATE", "observedOn debe ser YYYY-MM-DD.");
  }
  const publishedAt = validTimestamp(input.publishedAt, "publishedAt");
  const reviewedAt = validTimestamp(input.reviewedAt, "reviewedAt");
  const sourceUrl = requiredText(input.sourceUrl, "sourceUrl", 1000);
  let parsedUrl;
  try { parsedUrl = new URL(sourceUrl); } catch { fail("INVALID_SNIIM_SOURCE_URL", "sourceUrl debe ser una URL pública de SNIIM."); }
  if (parsedUrl.protocol !== "https:" ||
      !["www.economia-sniim.gob.mx","economia-sniim.gob.mx"].includes(parsedUrl.hostname)) {
    fail("INVALID_SNIIM_SOURCE_URL", "La procedencia debe pertenecer al dominio HTTPS oficial del SNIIM.");
  }
  const marketCode = requiredText(input.marketCode, "marketCode", 80).toUpperCase();
  const stateCode = requiredText(input.stateCode, "stateCode", 12).toUpperCase();
  if (!/^[A-Z0-9_-]+$/.test(marketCode) || !/^MX-[A-Z]{3}$/.test(stateCode)) {
    fail("INVALID_SNIIM_GEO", "Mercado o clave estatal no válidos.");
  }
  const productCode = requiredText(input.productCode, "productCode", 100).toLowerCase();
  if (!/^[a-z0-9_-]+$/.test(productCode)) fail("INVALID_SNIIM_PRODUCT", "productCode debe ser un identificador normalizado.");
  const category = requiredText(input.productCategory || "frutas_hortalizas", "productCategory", 40).toLowerCase();
  if (!CATEGORIES.has(category)) fail("INVALID_SNIIM_CATEGORY", "productCategory no está en el catálogo admitido.");
  const presentationQuantity = nonNegative(input.presentationQuantity, "presentationQuantity", true);
  const presentationUnit = requiredText(input.presentationUnit, "presentationUnit", 40).toLowerCase();
  const kgFactor = MASS_TO_KG[presentationUnit];
  const priceMin = nonNegative(input.priceMin, "priceMin");
  const priceMax = nonNegative(input.priceMax, "priceMax");
  const priceMode = nonNegative(input.priceMode, "priceMode");
  if (priceMax < priceMin || priceMode < priceMin || priceMode > priceMax) {
    fail("INVALID_SNIIM_PRICE_RANGE", "priceMode debe estar dentro del rango entre priceMin y priceMax.");
  }
  const normalizedQuantityKg = kgFactor ? presentationQuantity * kgFactor : null;
  const normalize = value => normalizedQuantityKg
    ? Math.round((value / normalizedQuantityKg) * 1_000_000) / 1_000_000 : null;
  const sourceRecordId = requiredText(input.sourceRecordId, "sourceRecordId", 140);
  if (!/^[A-Za-z0-9._:-]+$/.test(sourceRecordId)) fail("INVALID_SNIIM_RECORD_ID", "sourceRecordId contiene caracteres no permitidos.");
  return {
    source_code: "SNIIM_REVIEWED_CAPTURE",
    observed_on: observedOn,
    published_at: publishedAt,
    market_code: marketCode,
    market_name: requiredText(input.marketName, "marketName"),
    state_code: stateCode,
    product_code: productCode,
    product_name: requiredText(input.productName, "productName"),
    product_category: category,
    origin: requiredText(input.origin, "origin", 120),
    quality_grade: requiredText(input.qualityGrade, "qualityGrade", 100),
    presentation: requiredText(input.presentation, "presentation", 100),
    presentation_quantity: presentationQuantity,
    presentation_unit: presentationUnit,
    price_min: priceMin,
    price_max: priceMax,
    price_mode: priceMode,
    currency_code: "MXN",
    normalized_min_per_kg: normalize(priceMin),
    normalized_max_per_kg: normalize(priceMax),
    normalized_mode_per_kg: normalize(priceMode),
    normalization_method: kgFactor
      ? "presentation_quantity_to_kg:" + normalizedQuantityKg
      : "not_normalized:unsupported_mass_unit:" + presentationUnit,
    source_url: parsedUrl.toString(),
    notes: "Captura humana revisada; se conserva unidad, presentación, origen, calidad, plaza y fecha. No equivale a precio pagado al productor ni a oferta vinculante.",
    source_sha256: sourceSha256.toLowerCase(),
    source_record_id: sourceRecordId,
    reviewed_at: reviewedAt,
    reviewed_by_hash: createHash("sha256").update(reviewerActorId.toLowerCase()).digest("hex"),
    review_status: "human_reviewed"
  };
}

export function validateSniimCsvHeaders(headers) {
  const required = [
    "observedOn","publishedAt","marketCode","marketName","stateCode","productCode","productName",
    "productCategory","origin","qualityGrade","presentation","presentationQuantity","presentationUnit",
    "priceMin","priceMax","priceMode","sourceUrl","sourceRecordId","reviewedAt","reviewerAttestation"
  ];
  const present = new Set(headers);
  const missing = required.filter(key => !present.has(key));
  if (missing.length) fail("SNIIM_CSV_SCHEMA_MISMATCH", "Faltan columnas requeridas: " + missing.join(", "));
  return required;
}
