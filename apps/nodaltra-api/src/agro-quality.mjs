/**
 * Versioned, domain-specific quality contract for Agro B2B matching.
 *
 * This catalog standardizes measurement identifiers and units only. It does
 * not define a universal commercial grade or certify a product. Buyers choose
 * product-specific thresholds; sellers provide dated measurements and method.
 */
const ATTRIBUTE_CATALOG = Object.freeze({
  crop: Object.freeze({
    moisture_pct: { unit: "%", min: 0, max: 100 },
    foreign_matter_pct: { unit: "%", min: 0, max: 100 },
    defective_grain_pct: { unit: "%", min: 0, max: 100 },
    grain_test_weight_kg_hl: { unit: "kg/hL", min: 0, max: 100 },
    diameter_mm: { unit: "mm", min: 0, max: 1000 },
    soluble_solids_brix: { unit: "°Bx", min: 0, max: 100 },
    surface_defect_pct: { unit: "%", min: 0, max: 100 }
  }),
  livestock: Object.freeze({
    live_weight_kg: { unit: "kg", min: 0, max: 3000 },
    age_months: { unit: "months", min: 0, max: 600 },
    body_condition_score_1_5: { unit: "score_1_5", min: 1, max: 5 }
  }),
  dairy: Object.freeze({
    fat_pct: { unit: "%", min: 0, max: 100 },
    protein_pct: { unit: "%", min: 0, max: 100 },
    somatic_cell_count_ml: { unit: "cells/mL", min: 0, max: 10000000 },
    temperature_c: { unit: "°C", min: -50, max: 100 }
  }),
  eggs: Object.freeze({
    egg_weight_g: { unit: "g", min: 0, max: 500 },
    shell_integrity_pct: { unit: "%", min: 0, max: 100 }
  }),
  honey: Object.freeze({
    moisture_pct: { unit: "%", min: 0, max: 100 },
    hydroxymethylfurfural_mg_kg: { unit: "mg/kg", min: 0, max: 1000 },
    diastase_schade: { unit: "Schade", min: 0, max: 1000 }
  }),
  aquaculture: Object.freeze({
    live_weight_g: { unit: "g", min: 0, max: 100000 },
    total_length_cm: { unit: "cm", min: 0, max: 500 }
  }),
  processed: Object.freeze({
    net_weight_g: { unit: "g", min: 0, max: 10000000 },
    moisture_pct: { unit: "%", min: 0, max: 100 },
    foreign_matter_pct: { unit: "%", min: 0, max: 100 }
  }),
  inputs: Object.freeze({
    active_ingredient_pct: { unit: "%", min: 0, max: 100 },
    particle_size_mm: { unit: "mm", min: 0, max: 1000 }
  }),
  feed: Object.freeze({
    moisture_pct: { unit: "%", min: 0, max: 100 },
    crude_protein_pct: { unit: "%", min: 0, max: 100 },
    crude_fiber_pct: { unit: "%", min: 0, max: 100 }
  })
});

const OPERATORS = new Set(["lt", "lte", "gt", "gte", "eq", "between"]);
const EVIDENCE_POLICIES = new Set(["any_measurement", "instrument_or_lab", "lab_or_certificate"]);
const EVIDENCE_TYPES = new Set([
  "producer_declared",
  "operator_measured",
  "instrument_measured",
  "laboratory_test",
  "certificate"
]);

function qualityError(code, message) {
  const error = new TypeError(message);
  error.code = code;
  return error;
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function assertOnlyKeys(value, allowed, context) {
  const unknown = Object.keys(value).filter(key => !allowed.has(key));
  if (unknown.length) {
    throw qualityError("UNKNOWN_QUALITY_FIELD", context + " contiene campos no reconocidos: " + unknown.join(", ") + ".");
  }
}

function attributeDefinition(category, code) {
  const definition = ATTRIBUTE_CATALOG[category]?.[code];
  if (!definition) {
    throw qualityError("UNSUPPORTED_QUALITY_ATTRIBUTE", "El atributo " + String(code) + " no está habilitado para la categoría " + String(category) + ".");
  }
  return definition;
}

function finiteValue(value, definition, field) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < definition.min || value > definition.max) {
    throw qualityError("INVALID_QUALITY_VALUE", field + " debe ser numérico y estar entre " + definition.min + " y " + definition.max + ".");
  }
  return value;
}

function normalizeObservedAt(value) {
  if (typeof value !== "string" || !value.trim()) {
    throw qualityError("QUALITY_OBSERVATION_DATE_REQUIRED", "Cada medición debe incluir observedAt en formato ISO 8601.");
  }
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) {
    throw qualityError("INVALID_QUALITY_OBSERVATION_DATE", "observedAt no es una fecha válida.");
  }
  return date.toISOString();
}

export function normalizeAgroQualityRequirements(input, productCategory) {
  if (input === undefined || input === null || (isRecord(input) && Object.keys(input).length === 0)) {
    return { schemaVersion: 1, attributes: [] };
  }
  if (!isRecord(input)) {
    throw qualityError("INVALID_QUALITY_REQUIREMENTS", "qualityRequirements debe ser un objeto.");
  }
  assertOnlyKeys(input, new Set(["schemaVersion", "attributes"]), "qualityRequirements");
  if (input.schemaVersion !== 1 || !Array.isArray(input.attributes) || input.attributes.length < 1 || input.attributes.length > 24) {
    throw qualityError("INVALID_QUALITY_REQUIREMENTS", "qualityRequirements requiere schemaVersion 1 y entre 1 y 24 atributos.");
  }

  const seen = new Set();
  const attributes = input.attributes.map((item, index) => {
    if (!isRecord(item)) throw qualityError("INVALID_QUALITY_REQUIREMENT", "El requisito " + index + " debe ser un objeto.");
    assertOnlyKeys(item, new Set(["code", "operator", "value", "lower", "upper", "unit", "evidencePolicy", "maxAgeDays"]), "El requisito " + index);
    const code = typeof item.code === "string" ? item.code : "";
    if (seen.has(code)) throw qualityError("DUPLICATE_QUALITY_ATTRIBUTE", "No repitas el atributo " + code + ".");
    seen.add(code);
    const definition = attributeDefinition(productCategory, code);
    if (item.unit !== definition.unit) {
      throw qualityError("QUALITY_UNIT_MISMATCH", "El atributo " + code + " requiere la unidad " + definition.unit + ".");
    }
    if (!OPERATORS.has(item.operator)) {
      throw qualityError("INVALID_QUALITY_OPERATOR", "El operador del atributo " + code + " no es válido.");
    }
    const requirement = {
      code,
      operator: item.operator,
      unit: definition.unit,
      evidencePolicy: item.evidencePolicy ?? "instrument_or_lab"
    };
    if (!EVIDENCE_POLICIES.has(requirement.evidencePolicy)) {
      throw qualityError("INVALID_QUALITY_EVIDENCE_POLICY", "La política de evidencia del atributo " + code + " no es válida.");
    }
    if (item.operator === "between") {
      requirement.lower = finiteValue(item.lower, definition, code + ".lower");
      requirement.upper = finiteValue(item.upper, definition, code + ".upper");
      if (requirement.lower > requirement.upper) {
        throw qualityError("INVALID_QUALITY_RANGE", "El límite inferior de " + code + " no puede superar el superior.");
      }
    } else {
      requirement.value = finiteValue(item.value, definition, code + ".value");
    }
    if (item.maxAgeDays !== undefined) {
      if (!Number.isInteger(item.maxAgeDays) || item.maxAgeDays < 1 || item.maxAgeDays > 3650) {
        throw qualityError("INVALID_QUALITY_MAX_AGE", "maxAgeDays debe ser un entero entre 1 y 3650.");
      }
      requirement.maxAgeDays = item.maxAgeDays;
    }
    return requirement;
  });

  return { schemaVersion: 1, attributes };
}

export function normalizeAgroQualityResults(input, productCategory) {
  if (!isRecord(input) || input.schemaVersion !== 1 || !Array.isArray(input.attributes) || input.attributes.length < 1 || input.attributes.length > 32) {
    throw qualityError("INVALID_QUALITY_RESULTS", "results requiere schemaVersion 1 y entre 1 y 32 mediciones.");
  }
  assertOnlyKeys(input, new Set(["schemaVersion", "attributes"]), "results");
  const seen = new Set();
  const attributes = input.attributes.map((item, index) => {
    if (!isRecord(item)) throw qualityError("INVALID_QUALITY_MEASUREMENT", "La medición " + index + " debe ser un objeto.");
    assertOnlyKeys(item, new Set(["code", "value", "unit", "evidenceType", "method", "evidenceRef", "observedAt"]), "La medición " + index);
    const code = typeof item.code === "string" ? item.code : "";
    if (seen.has(code)) throw qualityError("DUPLICATE_QUALITY_MEASUREMENT", "No repitas la medición " + code + " dentro de un mismo control.");
    seen.add(code);
    const definition = attributeDefinition(productCategory, code);
    if (item.unit !== definition.unit) throw qualityError("QUALITY_UNIT_MISMATCH", "La medición " + code + " requiere la unidad " + definition.unit + ".");
    const value = finiteValue(item.value, definition, code + ".value");
    if (!EVIDENCE_TYPES.has(item.evidenceType)) throw qualityError("INVALID_QUALITY_EVIDENCE_TYPE", "La medición " + code + " debe declarar un tipo de evidencia válido.");
    if (typeof item.method !== "string" || !item.method.trim() || item.method.trim().length > 180) {
      throw qualityError("QUALITY_METHOD_REQUIRED", "La medición " + code + " requiere un método de medición de hasta 180 caracteres.");
    }
    const measurement = {
      code,
      value,
      unit: definition.unit,
      evidenceType: item.evidenceType,
      method: item.method.trim(),
      observedAt: normalizeObservedAt(item.observedAt)
    };
    if (item.evidenceRef !== undefined && item.evidenceRef !== null && item.evidenceRef !== "") {
      if (typeof item.evidenceRef !== "string" || item.evidenceRef.trim().length > 240) {
        throw qualityError("INVALID_QUALITY_EVIDENCE_REF", "evidenceRef debe ser una referencia de hasta 240 caracteres.");
      }
      measurement.evidenceRef = item.evidenceRef.trim();
    }
    if (["laboratory_test", "certificate"].includes(item.evidenceType) && !measurement.evidenceRef) {
      throw qualityError("QUALITY_EVIDENCE_REF_REQUIRED", "Una prueba de laboratorio o certificado requiere su folio o referencia documental.");
    }
    return measurement;
  });
  return { schemaVersion: 1, attributes };
}

function measurementSatisfies(requirement, value) {
  switch (requirement.operator) {
    case "lt": return value < requirement.value;
    case "lte": return value <= requirement.value;
    case "gt": return value > requirement.value;
    case "gte": return value >= requirement.value;
    case "eq": return value === requirement.value;
    case "between": return value >= requirement.lower && value <= requirement.upper;
    default: return false;
  }
}

function evidenceSatisfies(policy, evidenceType) {
  if (policy === "any_measurement") return EVIDENCE_TYPES.has(evidenceType);
  if (policy === "instrument_or_lab") return ["instrument_measured", "laboratory_test", "certificate"].includes(evidenceType);
  return ["laboratory_test", "certificate"].includes(evidenceType);
}

export function evaluateAgroQualityCompatibility(demand, offer, { now = new Date() } = {}) {
  let requirements;
  try {
    requirements = normalizeAgroQualityRequirements(demand?.quality_requirements ?? demand?.qualityRequirements, demand?.product_category ?? demand?.productCategory);
  } catch (error) {
    return { eligible: false, status: "invalid_requirements", reason: error.message, matchedAttributes: [], missingAttributes: [], failedAttributes: [] };
  }
  const checkStatus = offer?.quality_check_status;
  const lotStatus = offer?.lot_quality_status;
  if (checkStatus === "failed" || lotStatus === "rejected") {
    return { eligible: false, status: "incompatible", reason: "El control vigente reporta rechazo de calidad.", matchedAttributes: [], missingAttributes: requirements.attributes.map(x => x.code), failedAttributes: requirements.attributes.map(x => x.code) };
  }
  if (requirements.attributes.length === 0) {
    return { eligible: true, status: "not_requested", reason: "La demanda no especificó requisitos de calidad.", matchedAttributes: [], missingAttributes: [], failedAttributes: [] };
  }
  if (checkStatus !== "passed" || lotStatus !== "verified") {
    return { eligible: false, status: "insufficient_evidence", reason: "El lote no tiene un control de calidad vigente aprobado.", matchedAttributes: [], missingAttributes: requirements.attributes.map(x => x.code), failedAttributes: [] };
  }

  let results;
  try {
    const raw = typeof offer.quality_check_results === "string" ? JSON.parse(offer.quality_check_results) : offer.quality_check_results;
    results = normalizeAgroQualityResults(raw, demand?.product_category ?? demand?.productCategory);
  } catch {
    return { eligible: false, status: "insufficient_evidence", reason: "El último control aprobado no contiene mediciones estructuradas suficientes.", matchedAttributes: [], missingAttributes: requirements.attributes.map(x => x.code), failedAttributes: [] };
  }

  const values = new Map(results.attributes.map(item => [item.code, item]));
  const matchedAttributes = [];
  const missingAttributes = [];
  const failedAttributes = [];
  for (const requirement of requirements.attributes) {
    const measurement = values.get(requirement.code);
    if (!measurement || measurement.unit !== requirement.unit || !evidenceSatisfies(requirement.evidencePolicy, measurement.evidenceType)) {
      missingAttributes.push(requirement.code);
      continue;
    }
    const observedAt = new Date(measurement.observedAt);
    const nowDate = now instanceof Date ? now : new Date(now);
    if (!Number.isFinite(observedAt.getTime()) || !Number.isFinite(nowDate.getTime()) || observedAt.getTime() > nowDate.getTime()) {
      missingAttributes.push(requirement.code);
      continue;
    }
    if (requirement.maxAgeDays !== undefined && nowDate.getTime() - observedAt.getTime() > requirement.maxAgeDays * 86400000) {
      missingAttributes.push(requirement.code);
      continue;
    }
    if (measurementSatisfies(requirement, measurement.value)) matchedAttributes.push(requirement.code);
    else failedAttributes.push(requirement.code);
  }

  if (failedAttributes.length) {
    return { eligible: false, status: "incompatible", reason: "Una o más mediciones no cumplen los límites de la demanda.", matchedAttributes, missingAttributes, failedAttributes };
  }
  if (missingAttributes.length) {
    return { eligible: false, status: "insufficient_evidence", reason: "Faltan mediciones, método, evidencia o vigencia para validar todos los requisitos.", matchedAttributes, missingAttributes, failedAttributes };
  }
  return { eligible: true, status: "compatible", reason: "Todas las mediciones requeridas cumplen los límites y políticas de evidencia.", matchedAttributes, missingAttributes: [], failedAttributes: [] };
}
