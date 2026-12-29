import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeEvidenceItem,
  normalizeProducerSignal,
  PRODUCER_ISSUE_CODES
} from "../src/index.mjs";

const validSignal = () => ({
  schemaVersion: 1,
  issueCode: "payment_delayed",
  domain: "financial",
  summary: "No he recibido el pago de mi cosecha.",
  narrative: "Entregué mi producto y sigo esperando la liquidación.",
  reportedAt: "2026-12-28T10:30:00-06:00",
  geography: { stateCode: "MX-PUE", municipality: "Tecamachalco" },
  reporterContext: { participantRole: "farmer", scale: "small", productionSector: "crop", product: "maíz" },
  productionStage: "payment",
  impact: { kind: "money", value: "25000.00", unit: "MXN", currencyCode: "MXN", certainty: "declared", period: "diciembre de 2026" },
  attemptedActions: ["Llamé al comprador", "Solicité fecha de pago"],
  requestedSupport: "payment_follow_up",
  consent: { storeReport: true, contactForFollowUp: true, useInAnonymizedResearch: false, publishAnonymizedSummary: false },
  privacyMode: "tenant_only",
  safetySensitive: false,
  captureChannel: "assisted_interview"
});

const validEvidence = () => ({
  schemaVersion: 1,
  evidenceType: "journalistic_report",
  source: {
    publisher: "Medio regional",
    title: "Productores denuncian retrasos de pago",
    url: "https://example.org/reportaje/productores-pago",
    publishedAt: "2026-12-20T12:00:00-06:00",
    eventDate: "2026-12-18",
    sourceIdentifier: "article-123"
  },
  claim: {
    domain: "commercial",
    issueCode: "payment_delayed",
    summary: "Productores reportaron retrasos en liquidaciones de cosecha.",
    stateCode: "MX-PUE",
    municipality: "Tecamachalco",
    product: "maíz",
    participantRole: "farmer"
  },
  verificationStatus: "reported",
  confidence: "medium",
  retrievedAt: "2026-12-28T11:00:00-06:00",
  excerpt: "Entregué mi producto y sigo esperando la liquidación.",
  independentSourceRefs: ["source:interview-1"],
  limitations: "Una fuente periodística; no confirma el estado de todos los pagos."
});

test("normaliza señal privada y conserva contexto geográfico sin identidad personal", () => {
  const normalized = normalizeProducerSignal(validSignal());
  assert.equal(normalized.geography.stateCode, "MX-PUE");
  assert.equal(normalized.reportedAt, "2026-12-28T16:30:00.000Z");
  assert.equal(normalized.impact.value, "25000.00");
  assert.equal("name" in normalized, false);
  assert.equal("phone" in normalized, false);
});

test("permite continuar sin estimar una pérdida económica", () => {
  const input = validSignal();
  delete input.impact;
  const normalized = normalizeProducerSignal(input);
  assert.equal("impact" in normalized, false);
});

test("rechaza guardar un reporte sin consentimiento", () => {
  const input = validSignal();
  input.consent.storeReport = false;
  assert.throws(() => normalizeProducerSignal(input), { code: "CONSENT_REQUIRED" });
});

test("restringe reportes sensibles para seguridad", () => {
  const input = validSignal();
  input.safetySensitive = true;
  input.privacyMode = "tenant_only";
  assert.throws(() => normalizeProducerSignal(input), { code: "SAFETY_PRIVACY_REQUIRED" });
  input.privacyMode = "restricted";
  assert.equal(normalizeProducerSignal(input).privacyMode, "restricted");
});

test("rechaza el modo de almacenamiento agregado mientras no exista una proyección anónima separada", () => {
  const input = validSignal();
  input.privacyMode = "anonymized_aggregate";
  assert.throws(() => normalizeProducerSignal(input), { code: "INVALID_ENUM" });
});

test("un código o dominio de seguridad no puede guardarse como reporte ordinario", () => {
  const input = validSignal();
  input.issueCode = "insecurity_or_extortion";
  input.domain = "security";
  input.safetySensitive = false;
  input.privacyMode = "tenant_only";
  assert.throws(() => normalizeProducerSignal(input), { code: "SAFETY_PRIVACY_REQUIRED" });
});

test("rechaza campos no declarados que podrían introducir PII sin gobernanza", () => {
  const input = validSignal();
  input.phone = "+52...";
  assert.throws(() => normalizeProducerSignal(input), { code: "UNKNOWN_FIELD" });
});

test("rechaza claves estatales no canónicas", () => {
  const input = validSignal();
  input.geography.stateCode = "Puebla";
  assert.throws(() => normalizeProducerSignal(input), { code: "INVALID_STATE_CODE" });
});

test("expone vocabulario inicial de inconformidades sin afirmar prevalencia", () => {
  assert.ok(PRODUCER_ISSUE_CODES.includes("price_below_cost"));
  assert.ok(PRODUCER_ISSUE_CODES.includes("buyer_unavailable"));
  assert.ok(PRODUCER_ISSUE_CODES.includes("forage_shortage"));
});

test("normaliza evidencia pública y separa fecha de publicación y acontecimiento", () => {
  const normalized = normalizeEvidenceItem(validEvidence());
  assert.equal(normalized.source.publishedAt, "2026-12-20T18:00:00.000Z");
  assert.equal(normalized.source.eventDate, "2026-12-18");
  assert.equal(normalized.verificationStatus, "reported");
});

test("requiere URL y fecha de publicación para fuentes periodísticas", () => {
  const input = validEvidence();
  delete input.source.url;
  assert.throws(() => normalizeEvidenceItem(input), { code: "PUBLIC_SOURCE_METADATA_REQUIRED" });
});

test("limita citas periodísticas a 25 palabras", () => {
  const input = validEvidence();
  input.excerpt = Array.from({ length: 26 }, (_, index) => "palabra" + index).join(" ");
  assert.throws(() => normalizeEvidenceItem(input), { code: "EXCERPT_TOO_LONG" });
});

test("rechaza URLs no HTTP(S)", () => {
  const input = validEvidence();
  input.source.url = "javascript:alert(1)";
  assert.throws(() => normalizeEvidenceItem(input), { code: "INVALID_SOURCE_URL" });
});

test("rechaza propiedades no declaradas en la evidencia", () => {
  const input = validEvidence();
  input.claim.personalPhone = "no debe almacenarse";
  assert.throws(() => normalizeEvidenceItem(input), { code: "UNKNOWN_FIELD" });
});

test("no eleva automáticamente una denuncia reportada a hecho corroborado", () => {
  const normalized = normalizeEvidenceItem(validEvidence());
  assert.equal(normalized.verificationStatus, "reported");
});
