export const PRODUCER_EVIDENCE_SCHEMA_VERSION = 1;

export const ISSUE_DOMAINS = Object.freeze([
  "production", "commercial", "financial", "water_climate", "plant_health",
  "animal_health", "logistics", "security", "labor_social", "regulatory",
  "institutional", "other"
]);

export const PRODUCER_ISSUE_CODES = Object.freeze([
  "input_cost_high", "price_below_cost", "buyer_unavailable",
  "buyer_concentration", "payment_delayed", "delivery_rejected",
  "quality_deduction_disputed", "storage_unavailable", "packaging_shortage",
  "forage_shortage", "water_unavailable", "transport_unavailable",
  "credit_unavailable", "insurance_claim_disputed", "production_loss",
  "equipment_unavailable", "technical_assistance_missing",
  "sanitary_movement_restricted", "insecurity_or_extortion",
  "labor_unavailable", "market_requirement_unmet", "other"
]);

export class ProducerEvidenceError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "ProducerEvidenceError";
    this.code = code;
  }
}

const enums = {
  domain: new Set(ISSUE_DOMAINS),
  issueCode: new Set(PRODUCER_ISSUE_CODES),
  participantRole: new Set([
    "farmer", "livestock_producer", "dairy_producer", "poultry_producer",
    "swine_producer", "beekeeper", "worker", "buyer", "supplier", "carrier",
    "cooperative_member", "organization_representative", "other", "not_disclosed"
  ]),
  scale: new Set(["subsistence", "micro", "small", "small_medium", "medium", "large", "unknown"]),
  productionSector: new Set(["crop", "livestock", "mixed_agro", "apiculture", "aquaculture", "agroindustry", "logistics", "other", "unknown"]),
  productionStage: new Set(["inputs", "land_preparation", "planting", "production", "harvest", "storage", "transport", "marketing", "delivery", "payment", "post_sale", "multiple", "unknown"]),
  requestedSupport: new Set(["information", "technical_assistance", "find_buyer", "find_supplier", "find_transport", "payment_follow_up", "financial_guidance", "institutional_guidance", "report_problem", "other", "not_specified"]),
  privacyMode: new Set(["restricted", "tenant_only"]),
  captureChannel: new Set(["field_portal", "assisted_interview", "phone", "whatsapp", "organization_meeting", "other"]),
  impactKind: new Set(["money", "quantity", "time", "animals", "area", "other"]),
  impactCertainty: new Set(["declared", "estimated", "documented", "unknown"]),
  evidenceType: new Set(["direct_testimony", "multiple_testimonies", "organization_statement", "journalistic_report", "public_document", "official_dataset", "field_observation", "sensor_observation", "calculated_indicator", "third_party"]),
  verificationStatus: new Set(["reported", "corroborated", "contradicted", "insufficient"]),
  confidence: new Set(["high", "medium", "low"])
};

function fail(code, message) {
  throw new ProducerEvidenceError(code, message);
}

function object(value, field) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    fail("INVALID_OBJECT", field + " debe ser un objeto.");
  }
  return value;
}

function exactKeys(value, allowed, field) {
  const extra = Object.keys(value).filter(key => !allowed.includes(key));
  if (extra.length) fail("UNKNOWN_FIELD", field + " contiene campos no permitidos: " + extra.join(", ") + ".");
}

function text(value, field, max, optional = false) {
  if (optional && (value === undefined || value === null || value === "")) return undefined;
  if (typeof value !== "string" || !value.trim() || value.trim().length > max) {
    fail("INVALID_TEXT", field + " debe ser texto no vacío de hasta " + max + " caracteres.");
  }
  return value.trim();
}

function optionalText(value, field, max) {
  return text(value, field, max, true);
}

function enumValue(value, choices, field, optional = false) {
  if (optional && value === undefined) return undefined;
  if (!choices.has(value)) fail("INVALID_ENUM", field + " contiene un valor no permitido.");
  return value;
}

function isoDateTime(value, field) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T/.test(value) || !Number.isFinite(Date.parse(value))) {
    fail("INVALID_DATETIME", field + " debe ser una fecha y hora ISO 8601.");
  }
  try {
    isoDate(value.slice(0, 10), field);
  } catch {
    fail("INVALID_DATETIME", field + " debe contener una fecha real y una hora ISO 8601.");
  }
  return new Date(value).toISOString();
}

function isoDate(value, field) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value + "T00:00:00Z")) || new Date(value + "T00:00:00Z").toISOString().slice(0, 10) !== value) {
    fail("INVALID_DATE", field + " debe usar una fecha real en formato YYYY-MM-DD.");
  }
  return value;
}

function stateCode(value) {
  if (typeof value !== "string" || !/^MX-[A-Z]{3}$/.test(value)) {
    fail("INVALID_STATE_CODE", "stateCode debe usar la clave MX-XXX.");
  }
  return value;
}

function decimal(value, field) {
  if (typeof value !== "string" || !/^-?(?:0|[1-9]\d*)(?:\.\d{1,6})?$/.test(value)) {
    fail("INVALID_DECIMAL", field + " debe ser una cadena decimal sin separadores ni notación exponencial.");
  }
  return value;
}

function currencyCode(value, field) {
  if (typeof value !== "string" || !/^[A-Z]{3}$/.test(value)) {
    fail("INVALID_CURRENCY", field + " debe usar un código de moneda de tres letras en mayúsculas.");
  }
  return value;
}

function normalizeImpact(value) {
  if (value === undefined) return undefined;
  object(value, "impact");
  exactKeys(value, ["kind", "value", "unit", "currencyCode", "certainty", "period"], "impact");
  const result = {
    kind: enumValue(value.kind, enums.impactKind, "impact.kind"),
    certainty: enumValue(value.certainty, enums.impactCertainty, "impact.certainty")
  };
  if (value.value !== undefined) result.value = decimal(value.value, "impact.value");
  if (value.unit !== undefined) result.unit = text(value.unit, "impact.unit", 40);
  if (value.currencyCode !== undefined) result.currencyCode = currencyCode(value.currencyCode, "impact.currencyCode");
  if (value.period !== undefined) result.period = text(value.period, "impact.period", 120);
  if (result.kind === "money" && (!result.currencyCode || !result.unit)) {
    fail("INCOMPLETE_MONEY_IMPACT", "Un impacto monetario requiere currencyCode y unit.");
  }
  return result;
}

export function normalizeProducerSignal(input) {
  object(input, "producerSignal");
  exactKeys(input, [
    "schemaVersion", "issueCode", "domain", "summary", "narrative", "reportedAt",
    "geography", "reporterContext", "productionStage", "impact", "attemptedActions",
    "requestedSupport", "consent", "privacyMode", "safetySensitive", "captureChannel",
    "relatedOperationRef"
  ], "producerSignal");

  if (input.schemaVersion !== PRODUCER_EVIDENCE_SCHEMA_VERSION) {
    fail("UNSUPPORTED_SCHEMA_VERSION", "Versión de Producer Signal no compatible.");
  }
  object(input.geography, "geography");
  exactKeys(input.geography, ["stateCode", "municipality"], "geography");
  object(input.reporterContext, "reporterContext");
  exactKeys(input.reporterContext, ["participantRole", "scale", "productionSector", "product"], "reporterContext");
  object(input.consent, "consent");
  exactKeys(input.consent, ["storeReport", "contactForFollowUp", "useInAnonymizedResearch", "publishAnonymizedSummary"], "consent");

  const issueCode = text(input.issueCode, "issueCode", 64);
  if (!enums.issueCode.has(issueCode)) fail("UNKNOWN_ISSUE_CODE", "issueCode no pertenece al catálogo versionado.");

  if (input.consent.storeReport !== true) {
    fail("CONSENT_REQUIRED", "Se requiere consentimiento explícito para guardar el reporte.");
  }
  for (const key of ["contactForFollowUp", "useInAnonymizedResearch", "publishAnonymizedSummary"]) {
    if (typeof input.consent[key] !== "boolean") {
      fail("INVALID_CONSENT", "El consentimiento " + key + " debe ser booleano.");
    }
  }

  const privacyMode = enumValue(input.privacyMode, enums.privacyMode, "privacyMode");
  const domain = enumValue(input.domain, enums.domain, "domain");
  const safetySensitive = input.safetySensitive;
  if (typeof safetySensitive !== "boolean") fail("INVALID_SAFETY_FLAG", "safetySensitive debe ser booleano.");
  if ((safetySensitive || issueCode === "insecurity_or_extortion" || domain === "security") && (!safetySensitive || privacyMode !== "restricted")) {
    fail("SAFETY_PRIVACY_REQUIRED", "Un reporte de seguridad debe marcarse como sensible y usar privacidad restricted.");
  }
  if (safetySensitive && privacyMode !== "restricted") {
    fail("SAFETY_PRIVACY_REQUIRED", "Un reporte sensible para la seguridad debe usar privacidad restricted.");
  }
  if (safetySensitive && input.consent.publishAnonymizedSummary === true) {
    fail("SAFETY_PUBLICATION_FORBIDDEN", "Un reporte sensible para la seguridad no puede publicarse como resumen anónimo.");
  }
  if (input.consent.publishAnonymizedSummary === true && input.consent.useInAnonymizedResearch !== true) {
    fail("ANONYMIZED_RESEARCH_CONSENT_REQUIRED", "El análisis o la publicación anónima requieren consentimiento específico.");
  }

  const attemptedActions = input.attemptedActions ?? [];
  if (!Array.isArray(attemptedActions) || attemptedActions.length > 12) {
    fail("INVALID_ATTEMPTED_ACTIONS", "attemptedActions debe contener hasta 12 elementos.");
  }

  const output = {
    schemaVersion: PRODUCER_EVIDENCE_SCHEMA_VERSION,
    issueCode,
    domain,
    summary: text(input.summary, "summary", 240),
    narrative: text(input.narrative, "narrative", 6000),
    reportedAt: isoDateTime(input.reportedAt, "reportedAt"),
    geography: {
      stateCode: stateCode(input.geography.stateCode),
      municipality: text(input.geography.municipality, "geography.municipality", 120)
    },
    reporterContext: {
      participantRole: enumValue(input.reporterContext.participantRole, enums.participantRole, "reporterContext.participantRole"),
      scale: enumValue(input.reporterContext.scale, enums.scale, "reporterContext.scale"),
      productionSector: enumValue(input.reporterContext.productionSector, enums.productionSector, "reporterContext.productionSector")
    },
    productionStage: enumValue(input.productionStage, enums.productionStage, "productionStage"),
    consent: {
      storeReport: true,
      contactForFollowUp: input.consent.contactForFollowUp,
      useInAnonymizedResearch: input.consent.useInAnonymizedResearch,
      publishAnonymizedSummary: input.consent.publishAnonymizedSummary
    },
    privacyMode,
    safetySensitive,
    captureChannel: enumValue(input.captureChannel, enums.captureChannel, "captureChannel"),
    attemptedActions: attemptedActions.map((item, index) => text(item, "attemptedActions[" + index + "]", 300))
  };

  if (input.reporterContext.product !== undefined) {
    output.reporterContext.product = text(input.reporterContext.product, "reporterContext.product", 120);
  }
  const impact = normalizeImpact(input.impact);
  if (impact) output.impact = impact;
  const requestedSupport = enumValue(input.requestedSupport, enums.requestedSupport, "requestedSupport", true);
  if (requestedSupport !== undefined) output.requestedSupport = requestedSupport;
  const relatedOperationRef = optionalText(input.relatedOperationRef, "relatedOperationRef", 160);
  if (relatedOperationRef) output.relatedOperationRef = relatedOperationRef;
  return output;
}

function normalizeSource(value, evidenceType) {
  object(value, "source");
  exactKeys(value, ["publisher", "title", "url", "publishedAt", "eventDate", "sourceIdentifier"], "source");
  const result = {
    publisher: text(value.publisher, "source.publisher", 180),
    title: text(value.title, "source.title", 300)
  };
  const url = optionalText(value.url, "source.url", 2048);
  if (url) {
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      fail("INVALID_SOURCE_URL", "source.url debe ser una URL válida.");
    }
    if (!["https:", "http:"].includes(parsed.protocol)) {
      fail("INVALID_SOURCE_URL", "source.url debe utilizar HTTP o HTTPS.");
    }
    result.url = parsed.toString();
  }
  const publishedAt = value.publishedAt === undefined ? undefined : isoDateTime(value.publishedAt, "source.publishedAt");
  if (publishedAt) result.publishedAt = publishedAt;
  const eventDate = value.eventDate === undefined ? undefined : isoDate(value.eventDate, "source.eventDate");
  if (eventDate) result.eventDate = eventDate;
  const sourceIdentifier = optionalText(value.sourceIdentifier, "source.sourceIdentifier", 180);
  if (sourceIdentifier) result.sourceIdentifier = sourceIdentifier;

  if (["journalistic_report", "public_document", "official_dataset"].includes(evidenceType) && (!result.url || !result.publishedAt)) {
    fail("PUBLIC_SOURCE_METADATA_REQUIRED", "Un reportaje, documento público o dataset debe conservar URL y fecha de publicación.");
  }
  return result;
}

function countWords(value) {
  const matches = value.trim().match(/\S+/gu);
  return matches ? matches.length : 0;
}

export function normalizeEvidenceItem(input) {
  object(input, "evidenceItem");
  exactKeys(input, [
    "schemaVersion", "evidenceType", "source", "claim", "verificationStatus",
    "confidence", "retrievedAt", "excerpt", "independentSourceRefs", "limitations"
  ], "evidenceItem");
  if (input.schemaVersion !== PRODUCER_EVIDENCE_SCHEMA_VERSION) {
    fail("UNSUPPORTED_SCHEMA_VERSION", "Versión de Evidence Item no compatible.");
  }

  const evidenceType = enumValue(input.evidenceType, enums.evidenceType, "evidenceType");
  object(input.claim, "claim");
  exactKeys(input.claim, [
    "domain", "issueCode", "summary", "stateCode", "municipality",
    "product", "participantRole", "impactValue", "impactUnit", "currencyCode"
  ], "claim");

  const claim = {
    domain: enumValue(input.claim.domain, enums.domain, "claim.domain"),
    summary: text(input.claim.summary, "claim.summary", 1500)
  };
  if (input.claim.issueCode !== undefined) claim.issueCode = text(input.claim.issueCode, "claim.issueCode", 64);
  if (input.claim.stateCode !== undefined) claim.stateCode = stateCode(input.claim.stateCode);
  if (input.claim.municipality !== undefined) claim.municipality = text(input.claim.municipality, "claim.municipality", 120);
  if (input.claim.product !== undefined) claim.product = text(input.claim.product, "claim.product", 120);
  if (input.claim.participantRole !== undefined) claim.participantRole = text(input.claim.participantRole, "claim.participantRole", 80);
  if (input.claim.impactValue !== undefined) claim.impactValue = decimal(input.claim.impactValue, "claim.impactValue");
  if (input.claim.impactUnit !== undefined) claim.impactUnit = text(input.claim.impactUnit, "claim.impactUnit", 40);
  if (input.claim.currencyCode !== undefined) claim.currencyCode = currencyCode(input.claim.currencyCode, "claim.currencyCode");

  const excerpt = optionalText(input.excerpt, "excerpt", 300);
  if (excerpt && countWords(excerpt) > 25) {
    fail("EXCERPT_TOO_LONG", "excerpt no puede superar 25 palabras por fuente.");
  }

  const independentSourceRefs = input.independentSourceRefs ?? [];
  if (!Array.isArray(independentSourceRefs) || independentSourceRefs.length > 20) {
    fail("INVALID_SOURCE_REFS", "independentSourceRefs debe contener hasta 20 referencias.");
  }

  const output = {
    schemaVersion: PRODUCER_EVIDENCE_SCHEMA_VERSION,
    evidenceType,
    source: normalizeSource(input.source, evidenceType),
    claim,
    verificationStatus: enumValue(input.verificationStatus, enums.verificationStatus, "verificationStatus"),
    confidence: enumValue(input.confidence, enums.confidence, "confidence"),
    retrievedAt: isoDateTime(input.retrievedAt, "retrievedAt"),
    independentSourceRefs: [...new Set(independentSourceRefs.map((ref, index) => text(ref, "independentSourceRefs[" + index + "]", 300)))]
  };
  if (excerpt) output.excerpt = excerpt;
  const limitations = optionalText(input.limitations, "limitations", 1500);
  if (limitations) output.limitations = limitations;
  return output;
}
