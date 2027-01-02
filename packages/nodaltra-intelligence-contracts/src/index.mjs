const SERVICE_STATUSES = new Set(["candidate","research_pending","legal_review_pending","economic_review_pending","approved_for_pilot","pilot_validated","enabled","suspended","retired"]);
const SERVICE_CATEGORIES = new Set(["production","livestock","inventory","quality","traceability","commercial","procurement","logistics","storage","processing","economic_intelligence","technical_assistance","financial_referral","other"]);
const ACTOR_ROLES = new Set(["producer","buyer","seller","supplier","commercial_agent","intermediary","carrier","warehouse_operator","processor","service_provider","platform_operator","public_authority","professional_reviewer"]);
const VARIABLE_TYPES = new Set(["quantitative","qualitative","categorical","temporal","geospatial","documentary"]);
const VARIABLE_CLASSIFICATIONS = new Set(["observed","declared","documented","derived","forecast","hypothesis","contradicted"]);
const MISSING_POLICIES = new Set(["block","request_information","review","estimate_with_disclosure","not_applicable"]);
const LEGAL_STATUSES = new Set(["ALLOW","ALLOW_WITH_CONDITIONS","REVIEW_REQUIRED","BLOCK","UNKNOWN"]);
const ECONOMIC_STATUSES = new Set(["complete","partial","insufficient","not_applicable"]);
const SOURCE_TIERS = new Set(["A1_PRIMARY_LEGAL","A2_OFFICIAL_AUTHORITY","A3_LICENSED_STANDARD","B1_VENDOR","B2_SECURITY_ADVISORY","C_SECONDARY_SIGNAL","I_INTERNAL_POLICY","S_SCIENTIFIC","D_OPERATIONAL"]);
const SOURCE_STATUSES = new Set(["verified","pending_review","rejected","unavailable"]);
const FRESHNESS = new Set(["fresh","aging","stale","unavailable","not_covered"]);
const ACTION_LEVELS = new Set(["L0","L1","L2","L3","L4","L5"]);
const DIRECTIONS = new Set(["maximize","minimize","target","satisfy","diagnose"]);
const CODE = /^[a-z][a-z0-9_.-]{1,63}$/;
const HASH = /^[a-f0-9]{64}$/i;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function fail(code, message) { throw Object.assign(new TypeError(message), { code }); }
function object(value, field) {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail("INVALID_OBJECT", field + " debe ser un objeto.");
  return value;
}
function exactKeys(value, allowed, field) {
  const unknown = Object.keys(value).filter(key => !allowed.includes(key));
  if (unknown.length) fail("UNKNOWN_FIELD", field + " contiene campos no permitidos: " + unknown.join(", "));
}
function text(value, field, max = 240) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > max) fail("INVALID_TEXT", field + " debe ser texto no vacío de hasta " + max + " caracteres.");
  return value.trim();
}
function code(value, field) {
  if (typeof value !== "string" || !CODE.test(value)) fail("INVALID_CODE", field + " debe ser un identificador estable en minúsculas.");
  return value;
}
function oneOf(value, values, field) {
  if (!values.has(value)) fail("INVALID_ENUM", field + " contiene un valor no permitido.");
  return value;
}
function array(value, field, min = 0, max = 100) {
  if (!Array.isArray(value) || value.length < min || value.length > max) fail("INVALID_LIST", field + " debe contener entre " + min + " y " + max + " elementos.");
  return value;
}
function stringArray(value, field, choices = null, min = 0, max = 100) {
  return array(value, field, min, max).map((item, index) => {
    const normalized = text(item, field + "[" + index + "]", 120);
    return choices ? oneOf(normalized, choices, field + "[" + index + "]") : normalized;
  });
}
function positiveInteger(value, field) {
  if (!Number.isInteger(value) || value < 1) fail("INVALID_INTEGER", field + " debe ser un entero positivo.");
  return value;
}
function booleanValue(value, field) {
  if (typeof value !== "boolean") fail("INVALID_BOOLEAN", field + " debe ser booleano explícito.");
  return value;
}
function date(value, field, optional = false) {
  if (optional && (value === undefined || value === null)) return null;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) fail("INVALID_DATE", field + " debe usar YYYY-MM-DD.");
  const parsed = new Date(value + "T00:00:00.000Z");
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) fail("INVALID_DATE", field + " no es una fecha real.");
  return value;
}
function dateTime(value, field) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T/.test(value) || !/(?:Z|[+-]\d{2}:\d{2})$/.test(value) || !Number.isFinite(Date.parse(value))) {
    fail("INVALID_DATETIME", field + " debe ser fecha-hora ISO 8601 con zona horaria explícita.");
  }
  date(value.slice(0, 10), field + ".date");
  return value;
}

function validateVariable(item, index) {
  const field = "variables[" + index + "]";
  object(item, field);
  exactKeys(item, ["variableId","description","type","unit","sourceMethod","frequency","validRange","missingDataPolicy","criticality","economicRelevance","regulatoryRelevance"], field);
  const type = oneOf(item.type, VARIABLE_TYPES, field + ".type");
  const unit = item.unit === null ? null : text(item.unit, field + ".unit", 64);
  if (type === "quantitative" && !unit) fail("VARIABLE_UNIT_REQUIRED", field + " requiere unidad explícita.");
  let validRange = null;
  if (item.validRange !== undefined && item.validRange !== null) {
    object(item.validRange, field + ".validRange");
    exactKeys(item.validRange, ["minimum","maximum"], field + ".validRange");
    for (const bound of ["minimum","maximum"]) {
      if (item.validRange[bound] !== undefined && (typeof item.validRange[bound] !== "number" || !Number.isFinite(item.validRange[bound]))) fail("INVALID_RANGE", field + ".validRange." + bound + " debe ser numérico finito.");
    }
    if (typeof item.validRange.minimum === "number" && typeof item.validRange.maximum === "number" && item.validRange.minimum > item.validRange.maximum) fail("INVALID_RANGE", field + ".validRange tiene límites invertidos.");
    validRange = item.validRange;
  }
  return {
    variableId: code(item.variableId, field + ".variableId"),
    description: text(item.description, field + ".description", 500),
    type,
    unit,
    sourceMethod: text(item.sourceMethod, field + ".sourceMethod", 160),
    frequency: text(item.frequency, field + ".frequency", 80),
    validRange,
    missingDataPolicy: oneOf(item.missingDataPolicy, MISSING_POLICIES, field + ".missingDataPolicy"),
    criticality: oneOf(item.criticality, new Set(["critical","high","medium","low"]), field + ".criticality"),
    economicRelevance: booleanValue(item.economicRelevance, field + ".economicRelevance"),
    regulatoryRelevance: booleanValue(item.regulatoryRelevance, field + ".regulatoryRelevance")
  };
}

export function validateServiceIntelligenceProfile(input) {
  object(input, "serviceProfile");
  exactKeys(input, ["schemaVersion","serviceId","version","lifecycleStatus","category","description","providerRoles","beneficiaryRoles","participantRoles","economicActivityCodes","productScope","jurisdictionScope","legalRuleRefs","knowledgeSourceRefs","variables","pathwayRefs","constraints","actionLevels","approvalRequirements","successMetrics","terminationConditions"], "serviceProfile");
  if (input.schemaVersion !== 1) fail("UNSUPPORTED_SCHEMA_VERSION", "Solo se admite schemaVersion 1.");
  const variables = array(input.variables, "variables", 1, 120).map(validateVariable);
  const ids = variables.map(item => item.variableId);
  if (new Set(ids).size !== ids.length) fail("DUPLICATE_VARIABLE", "Los variableId deben ser únicos dentro del servicio.");
  object(input.jurisdictionScope, "jurisdictionScope");
  exactKeys(input.jurisdictionScope, ["countryCodes","stateCodes","municipalityCodes","crossBorder"], "jurisdictionScope");
  const countryCodes = stringArray(input.jurisdictionScope.countryCodes, "jurisdictionScope.countryCodes", null, 1, 20);
  if (countryCodes.some(value => !/^[A-Z]{2}$/.test(value))) fail("INVALID_COUNTRY_CODE", "countryCodes debe usar ISO 3166-1 alpha-2.");
  const ruleRefs = array(input.legalRuleRefs, "legalRuleRefs", 0, 100).map((ref, i) => {
    object(ref, "legalRuleRefs[" + i + "]");
    exactKeys(ref, ["ruleId","jurisdictionCode","ruleVersion"], "legalRuleRefs[" + i + "]");
    return { ruleId: code(ref.ruleId, "ruleId"), jurisdictionCode: text(ref.jurisdictionCode, "jurisdictionCode", 32), ruleVersion: positiveInteger(ref.ruleVersion, "ruleVersion") };
  });
  const approvals = array(input.approvalRequirements, "approvalRequirements", 0, 30).map((item, i) => {
    object(item, "approvalRequirements[" + i + "]");
    exactKeys(item, ["role","actionLevel","reason"], "approvalRequirements[" + i + "]");
    return { role: text(item.role, "approval.role", 80), actionLevel: oneOf(item.actionLevel, ACTION_LEVELS, "approval.actionLevel"), reason: text(item.reason, "approval.reason", 500) };
  });
  return {
    schemaVersion: 1,
    serviceId: code(input.serviceId, "serviceId"),
    version: positiveInteger(input.version, "version"),
    lifecycleStatus: oneOf(input.lifecycleStatus, SERVICE_STATUSES, "lifecycleStatus"),
    category: oneOf(input.category, SERVICE_CATEGORIES, "category"),
    description: text(input.description, "description", 1200),
    providerRoles: stringArray(input.providerRoles, "providerRoles", ACTOR_ROLES, 1, 10),
    beneficiaryRoles: stringArray(input.beneficiaryRoles, "beneficiaryRoles", ACTOR_ROLES, 1, 10),
    participantRoles: stringArray(input.participantRoles, "participantRoles", ACTOR_ROLES, 1, 20),
    economicActivityCodes: stringArray(input.economicActivityCodes ?? [], "economicActivityCodes", null, 0, 50),
    productScope: stringArray(input.productScope, "productScope", null, 1, 80),
    jurisdictionScope: {
      countryCodes,
      stateCodes: stringArray(input.jurisdictionScope.stateCodes ?? [], "stateCodes", null, 0, 100),
      municipalityCodes: stringArray(input.jurisdictionScope.municipalityCodes ?? [], "municipalityCodes", null, 0, 500),
      crossBorder: booleanValue(input.jurisdictionScope.crossBorder, "jurisdictionScope.crossBorder")
    },
    legalRuleRefs: ruleRefs,
    knowledgeSourceRefs: stringArray(input.knowledgeSourceRefs, "knowledgeSourceRefs", null, 0, 200),
    variables,
    pathwayRefs: stringArray(input.pathwayRefs, "pathwayRefs", null, 1, 100),
    constraints: stringArray(input.constraints, "constraints", null, 0, 100),
    actionLevels: stringArray(input.actionLevels, "actionLevels", ACTION_LEVELS, 1, 6),
    approvalRequirements: approvals,
    successMetrics: stringArray(input.successMetrics, "successMetrics", null, 1, 50),
    terminationConditions: stringArray(input.terminationConditions, "terminationConditions", null, 1, 50)
  };
}

function validateSource(source, index) {
  const field = "sources[" + index + "]";
  object(source, field);
  exactKeys(source, ["sourceId","authority","authorityTier","canonicalUrl","sha256","sourceStatus","freshness","publishedAt","effectiveFrom","effectiveTo","retrievedAt"], field);
  const canonicalUrl = text(source.canonicalUrl, field + ".canonicalUrl", 1200);
  if (!/^https:\/\//i.test(canonicalUrl)) fail("INVALID_SOURCE_URL", field + ".canonicalUrl debe ser HTTPS.");
  const sha256 = text(source.sha256, field + ".sha256", 64).toLowerCase();
  if (!HASH.test(sha256)) fail("INVALID_SOURCE_HASH", field + ".sha256 debe ser SHA-256 hexadecimal.");
  const effectiveFrom = date(source.effectiveFrom, field + ".effectiveFrom", true);
  const effectiveTo = date(source.effectiveTo, field + ".effectiveTo", true);
  if (effectiveFrom && effectiveTo && effectiveTo < effectiveFrom) fail("INVALID_SOURCE_EFFECTIVE_RANGE", field + " tiene vigencia invertida.");
  return {
    sourceId: code(source.sourceId, field + ".sourceId"),
    authority: text(source.authority, field + ".authority", 200),
    authorityTier: oneOf(source.authorityTier, SOURCE_TIERS, field + ".authorityTier"),
    canonicalUrl,
    sha256,
    sourceStatus: oneOf(source.sourceStatus, SOURCE_STATUSES, field + ".sourceStatus"),
    freshness: oneOf(source.freshness, FRESHNESS, field + ".freshness"),
    publishedAt: source.publishedAt == null ? null : date(source.publishedAt, field + ".publishedAt"),
    effectiveFrom,
    effectiveTo,
    retrievedAt: dateTime(source.retrievedAt, field + ".retrievedAt")
  };
}

export function validateAgentDecisionContext(input) {
  object(input, "decisionContext");
  exactKeys(input, ["schemaVersion","contextId","tenantId","actorId","service","objective","facts","sources","legalAssessment","economicAssessment","requiredApprovals","allowedActionLevels"], "decisionContext");
  if (input.schemaVersion !== 1) fail("UNSUPPORTED_SCHEMA_VERSION", "Solo se admite schemaVersion 1.");
  if (typeof input.contextId !== "string" || !(UUID.test(input.contextId) || CODE.test(input.contextId))) fail("INVALID_IDENTIFIER", "contextId debe ser UUID o código estable.");
  const tenantId = requireTenantRef(input.tenantId, "decisionContext.tenantId");
  const actorId = requireUuid(input.actorId, "decisionContext.actorId");
  object(input.service, "service");
  exactKeys(input.service, ["serviceId","serviceVersion","jurisdictionCode","operationDate"], "service");
  const service = {
    serviceId: code(input.service.serviceId, "service.serviceId"),
    serviceVersion: positiveInteger(input.service.serviceVersion, "service.serviceVersion"),
    jurisdictionCode: text(input.service.jurisdictionCode, "service.jurisdictionCode", 32),
    operationDate: date(input.service.operationDate, "service.operationDate")
  };
  object(input.objective, "objective");
  exactKeys(input.objective, ["objectiveCode","description","metric","direction","targetValue","unit","horizonDays"], "objective");
  const objective = {
    objectiveCode: code(input.objective.objectiveCode, "objective.objectiveCode"),
    description: text(input.objective.description, "objective.description", 800),
    metric: text(input.objective.metric, "objective.metric", 120),
    direction: oneOf(input.objective.direction, DIRECTIONS, "objective.direction"),
    targetValue: input.objective.targetValue === undefined ? null : input.objective.targetValue,
    unit: input.objective.unit == null ? null : text(input.objective.unit, "objective.unit", 64),
    horizonDays: input.objective.horizonDays === undefined ? null : positiveInteger(input.objective.horizonDays, "objective.horizonDays")
  };
  if (objective.targetValue !== null && (typeof objective.targetValue !== "number" || !Number.isFinite(objective.targetValue))) fail("INVALID_TARGET", "objective.targetValue debe ser numérico finito.");
  const sources = array(input.sources, "sources", 0, 200).map(validateSource);
  const sourceIds = new Set(sources.map(source => source.sourceId));
  if (sourceIds.size !== sources.length) fail("DUPLICATE_SOURCE", "sourceId debe ser único dentro del contexto.");
  const facts = array(input.facts, "facts", 0, 300).map((fact, index) => {
    const field = "facts[" + index + "]";
    object(fact, field);
    exactKeys(fact, ["key","value","unit","classification","sourceIds","observedAt"], field);
    const refs = stringArray(fact.sourceIds, field + ".sourceIds", null, 1, 30);
    if (!(typeof fact.value === "string" || typeof fact.value === "boolean" || (typeof fact.value === "number" && Number.isFinite(fact.value)))) fail("INVALID_FACT_VALUE", field + ".value debe ser escalar: texto, número finito o booleano.");
    for (const ref of refs) if (!sourceIds.has(ref)) fail("UNKNOWN_FACT_SOURCE", field + " referencia una fuente inexistente: " + ref);
    return { key: code(fact.key, field + ".key"), value: fact.value, unit: fact.unit == null ? null : text(fact.unit, field + ".unit", 64), classification: oneOf(fact.classification, VARIABLE_CLASSIFICATIONS, field + ".classification"), sourceIds: refs, observedAt: dateTime(fact.observedAt, field + ".observedAt") };
  });
  object(input.legalAssessment, "legalAssessment");
  exactKeys(input.legalAssessment, ["status","evaluatedAt","rulesetVersion","ruleRefs","missingFacts","blockingIssues","conditionsOutstanding","professionalReviewRequired"], "legalAssessment");
  const legalAssessment = {
    status: oneOf(input.legalAssessment.status, LEGAL_STATUSES, "legalAssessment.status"),
    evaluatedAt: dateTime(input.legalAssessment.evaluatedAt, "legalAssessment.evaluatedAt"),
    rulesetVersion: text(input.legalAssessment.rulesetVersion, "legalAssessment.rulesetVersion", 100),
    ruleRefs: array(input.legalAssessment.ruleRefs, "legalAssessment.ruleRefs", 0, 200).map((rule, i) => {
      object(rule, "ruleRefs[" + i + "]");
      exactKeys(rule, ["ruleId","version","status","sourceIds"], "ruleRefs[" + i + "]");
      const refs = stringArray(rule.sourceIds, "ruleRefs.sourceIds", null, 1, 20);
      for (const ref of refs) if (!sourceIds.has(ref)) fail("UNKNOWN_RULE_SOURCE", "Una regla referencia una fuente inexistente: " + ref);
      return { ruleId: code(rule.ruleId, "ruleId"), version: positiveInteger(rule.version, "rule.version"), status: oneOf(rule.status, new Set(["draft","review_pending","approved","rejected"]), "rule.status"), sourceIds: refs };
    }),
    missingFacts: stringArray(input.legalAssessment.missingFacts, "legalAssessment.missingFacts", null, 0, 100),
    blockingIssues: stringArray(input.legalAssessment.blockingIssues, "legalAssessment.blockingIssues", null, 0, 100),
    conditionsOutstanding: stringArray(input.legalAssessment.conditionsOutstanding, "legalAssessment.conditionsOutstanding", null, 0, 100),
    professionalReviewRequired: booleanValue(input.legalAssessment.professionalReviewRequired, "legalAssessment.professionalReviewRequired")
  };
  object(input.economicAssessment, "economicAssessment");
  exactKeys(input.economicAssessment, ["status","currencyCode","calculationVersion","scenarios","missingInputs","assumptions"], "economicAssessment");
  const economicAssessment = {
    status: oneOf(input.economicAssessment.status, ECONOMIC_STATUSES, "economicAssessment.status"),
    currencyCode: input.economicAssessment.currencyCode == null ? null : text(input.economicAssessment.currencyCode, "economicAssessment.currencyCode", 3),
    calculationVersion: text(input.economicAssessment.calculationVersion, "economicAssessment.calculationVersion", 100),
    scenarios: array(input.economicAssessment.scenarios, "scenarios", 0, 10).map((scenario, i) => {
      object(scenario, "scenarios[" + i + "]");
      exactKeys(scenario, ["scenarioId","label","values","assumptions"], "scenario");
      return {
        scenarioId: code(scenario.scenarioId, "scenarioId"),
        label: text(scenario.label, "scenario.label", 100),
        values: array(scenario.values, "scenario.values", 0, 100).map(value => {
          object(value, "scenario.value");
          exactKeys(value, ["metric","value","unit"], "scenario.value");
          if (typeof value.value !== "number" || !Number.isFinite(value.value)) fail("INVALID_SCENARIO_VALUE", "El valor de escenario debe ser numérico finito.");
          return { metric: text(value.metric, "metric", 120), value: value.value, unit: text(value.unit, "unit", 64) };
        }),
        assumptions: stringArray(scenario.assumptions, "scenario.assumptions", null, 0, 50)
      };
    }),
    missingInputs: stringArray(input.economicAssessment.missingInputs, "missingInputs", null, 0, 100),
    assumptions: stringArray(input.economicAssessment.assumptions, "assumptions", null, 0, 100)
  };
  const requiredApprovals = array(input.requiredApprovals, "requiredApprovals", 0, 50).map((approval, i) => {
    object(approval, "requiredApprovals[" + i + "]");
    exactKeys(approval, ["role","reason","status"], "requiredApprovals[" + i + "]");
    return { role: text(approval.role, "approval.role", 80), reason: text(approval.reason, "approval.reason", 500), status: oneOf(approval.status, new Set(["pending","approved","rejected","not_required"]), "approval.status") };
  });
  return {
    schemaVersion: 1, contextId: input.contextId, tenantId, actorId,
    service, objective, facts, sources, legalAssessment, economicAssessment, requiredApprovals,
    allowedActionLevels: stringArray(input.allowedActionLevels, "allowedActionLevels", ACTION_LEVELS, 0, 6)
  };
}

/**
 * Deterministic preflight only. Legal results and economic calculations must come from authoritative systems.
 * This gate never authorizes execution and cannot replace Accountant OS M26/M25.
 */
export function evaluateDecisionGate(input) {
  const context = validateAgentDecisionContext(input);
  const legal = context.legalAssessment;
  const economic = context.economicAssessment;
  const canRecommend = context.allowedActionLevels.includes("L1");
  const canPrepare = context.allowedActionLevels.includes("L2");
  const reasons = [];
  if (legal.status === "BLOCK" || legal.blockingIssues.length > 0) {
    return { status: "blocked", canRecommend: false, canPrepare: false, canExecute: false, reasons: legal.blockingIssues.length ? legal.blockingIssues : ["La evaluación jurídica determinó BLOCK."], requiredHumanRoles: [] };
  }
  if (legal.status === "UNKNOWN") reasons.push("UNKNOWN no equivale a autorización.");
  if (legal.status === "REVIEW_REQUIRED" || legal.professionalReviewRequired) reasons.push("La evaluación requiere revisión profesional o humana.");
  if (legal.missingFacts.length) reasons.push("Faltan hechos jurídicamente relevantes: " + legal.missingFacts.join(", "));
  if (legal.conditionsOutstanding.length) reasons.push("Hay condiciones pendientes: " + legal.conditionsOutstanding.join(", "));
  const unusableRules = legal.ruleRefs.filter(rule => rule.status !== "approved");
  if (unusableRules.length) reasons.push("Hay reglas jurídicas no activas, no verificadas o rechazadas: " + unusableRules.map(rule => rule.ruleId).join(", "));
  if ((legal.status === "ALLOW" || legal.status === "ALLOW_WITH_CONDITIONS") && legal.ruleRefs.length === 0) reasons.push("No hay referencias versionadas de reglas que sustenten el resultado jurídico.");
  const legalSourceIds = new Set(legal.ruleRefs.flatMap(rule => rule.sourceIds));
  for (const source of context.sources) {
    const isLegal = legalSourceIds.has(source.sourceId) || source.authorityTier === "A1_PRIMARY_LEGAL";
    if (!isLegal) continue;
    if (source.sourceStatus !== "verified" || source.freshness !== "fresh") reasons.push("La fuente jurídica " + source.sourceId + " no está verificada o no cumple la política de frescura.");
    if (source.effectiveFrom && context.service.operationDate < source.effectiveFrom) reasons.push("La fuente " + source.sourceId + " aún no estaba vigente en la fecha de operación.");
    if (source.effectiveTo && context.service.operationDate > source.effectiveTo) reasons.push("La fuente " + source.sourceId + " ya no estaba vigente en la fecha de operación.");
  }
  if (economic.status === "partial" || economic.status === "insufficient") {
    reasons.push("El análisis económico está " + economic.status + ".");
    if (economic.missingInputs.length) reasons.push("Faltan variables económicas: " + economic.missingInputs.join(", "));
  }
  if (economic.status === "complete" && economic.scenarios.length === 0) reasons.push("El cálculo se marca completo pero no presenta escenarios.");
  const pending = context.requiredApprovals.filter(item => item.status === "pending");
  const rejected = context.requiredApprovals.filter(item => item.status === "rejected");
  if (pending.length) reasons.push("Existen aprobaciones humanas pendientes.");
  if (rejected.length) reasons.push("Una aprobación requerida fue rechazada.");
  if (rejected.length) return { status: "blocked", canRecommend: false, canPrepare: false, canExecute: false, reasons, requiredHumanRoles: [] };
  const sourceProblem = reasons.some(item => item.includes("fuente jurídica") || item.includes("vigente") || item.includes("reglas jurídicas") || item.includes("referencias versionadas"));
  if (legal.status === "UNKNOWN" || legal.status === "REVIEW_REQUIRED" || legal.professionalReviewRequired || legal.missingFacts.length || sourceProblem) {
    return { status: "review_required", canRecommend: false, canPrepare, canExecute: false, reasons, requiredHumanRoles: pending.map(item => item.role) };
  }
  if (legal.conditionsOutstanding.length || economic.status === "partial" || economic.status === "insufficient" || (economic.status === "complete" && economic.scenarios.length === 0)) {
    return { status: "needs_information", canRecommend: false, canPrepare, canExecute: false, reasons, requiredHumanRoles: pending.map(item => item.role) };
  }
  if (pending.length) return { status: "awaiting_human_approval", canRecommend, canPrepare, canExecute: false, reasons, requiredHumanRoles: pending.map(item => item.role) };
  if (legal.status === "ALLOW" || legal.status === "ALLOW_WITH_CONDITIONS") {
    if (!canRecommend) {
      return { status: "not_authorized", canRecommend: false, canPrepare, canExecute: false, reasons: ["El actor no tiene nivel L1 para recibir recomendaciones de decisión."], requiredHumanRoles: [] };
    }
    return { status: "ready_for_human_decision", canRecommend, canPrepare, canExecute: false, reasons, requiredHumanRoles: [] };
  }
  return { status: "review_required", canRecommend: false, canPrepare, canExecute: false, reasons: reasons.length ? reasons : ["No existe una autorización verificable."], requiredHumanRoles: [] };
}


/**
 * Trust-first operating baseline and monitoring contracts.
 * These contracts describe what may be observed and measured. They do not
 * connect to a customer system, fetch credentials, or execute business actions.
 */
const OPERATING_SYSTEM_TYPES = new Set([
  "nodaltra_native","accounting","inventory","erp","spreadsheet","sensor",
  "government_portal","transport","messaging","manual","other"
]);
const INTEGRATION_MODES = new Set([
  "native_read","oauth_read","api_read","public_api_read","file_ingest","manual_attestation","event_observation"
]);
const SYSTEM_CONNECTION_STATES = new Set([
  "discovered","owner_confirmed","connected","degraded","unavailable","retired"
]);
const CRITICALITY = new Set(["critical","high","medium","low"]);
const OPERATING_DATA_CLASSES = new Set([
  "operational_metric","geospatial_location","product_catalog","inventory_availability","product_specification",
  "quality_summary","commercial_quote","buyer_demand_aggregate","logistics_capacity",
  "delivery_status","financial_summary","personal_data","identity_contact","tax_document",
  "credential_reference","raw_source_document","employee_data","internal_cost_ledger",
  "internal_margin","full_ledger_record"
]);
const SHAREABLE_DATA_CLASSES = new Set([
  "product_catalog","inventory_availability","product_specification","quality_summary",
  "commercial_quote","buyer_demand_aggregate","logistics_capacity","delivery_status"
]);
const NON_SHAREABLE_FIELD_PATTERN = /(?:tenant|actor|member|location|email|phone|mobile|address|rfc|curp|password|secret|token|credential|bank|clabe|account|contact|employee|salary|payroll|margin|cost|ledger|invoice|tax|identity|personal)/i;
const OBSERVATION_HEALTH = new Set(["healthy","degraded","stale","unavailable"]);
const OBSERVATION_CLASSIFICATIONS = new Set(["observed","declared","documented","derived","modelled","forecast"]);
const AGENT_DELEGABLE_ACTION_LEVELS = new Set(["L0","L1","L2","L3"]);
const INTERCONNECTION_DIRECTIONS = new Set([
  "initiator_to_counterparty","counterparty_to_initiator","bidirectional"
]);

export const AGENT_ACTION_LEVEL_SEMANTICS = Object.freeze({
  L0: "Descubrir metadatos, cobertura y estado; no leer registros de negocio.",
  L1: "Leer y analizar datos autorizados dentro de la organización y sucursal.",
  L2: "Preparar cálculos, recomendaciones y borradores; sin efectos externos.",
  L3: "Crear una propuesta pendiente para revisión humana; no ejecutar la operación propuesta.",
  L4: "Ejecución reversible limitada: no delegable mediante los grants v1; requeriría una capacidad específica y aprobación separada.",
  L5: "Acción irreversible o legal/financieramente reservada: nunca delegable al agente; permanece en un flujo humano."
});

function boundedInteger(value, field, minimum, maximum) {
  if (!Number.isInteger(value) || value < minimum || value > maximum) {
    fail("INVALID_INTEGER", field + " debe ser un entero entre " + minimum + " y " + maximum + ".");
  }
  return value;
}
function finiteNumber(value, field) {
  if (typeof value !== "number" || !Number.isFinite(value)) fail("INVALID_NUMBER", field + " debe ser un número finito.");
  return value;
}
function boundedPercent(value, field) {
  const result = finiteNumber(value, field);
  if (result < 0 || result > 100) fail("INVALID_PERCENTAGE", field + " debe estar entre 0 y 100.");
  return result;
}
function uniqueCodes(value, field, choices = null, minimum = 0, maximum = 100) {
  const result = array(value, field, minimum, maximum).map((item, index) => {
    const normalized = code(item, field + "[" + index + "]");
    return choices ? oneOf(normalized, choices, field + "[" + index + "]") : normalized;
  });
  if (new Set(result).size !== result.length) fail("DUPLICATE_VALUE", field + " no admite elementos duplicados.");
  return result;
}
function uniqueTexts(value, field, minimum = 0, maximum = 100, maxLength = 120) {
  const result = stringArray(value, field, null, minimum, maximum).map(item => text(item, field + "[]", maxLength));
  if (new Set(result).size !== result.length) fail("DUPLICATE_VALUE", field + " no admite elementos duplicados.");
  return result;
}
function requireUuid(value, field) {
  if (typeof value !== "string" || !UUID.test(value)) fail("INVALID_IDENTIFIER", field + " debe ser un identificador UUID de contexto.");
  return value;
}
function requireTenantRef(value, field) {
  if (typeof value !== "string" || value.length > 128 || !/^[a-zA-Z0-9][a-zA-Z0-9._:-]*$/.test(value)) {
    fail("INVALID_IDENTIFIER", field + " debe ser un identificador NODALTRA válido de organización.");
  }
  return value;
}
function nullableDateTime(value, field) {
  return value === undefined || value === null ? null : dateTime(value, field);
}

/**
 * Validates the customer-owned operating baseline. NODALTRA tenant/location
 * references are stable text IDs (for example tenant-<uuid> and location-<uuid>).
 * Actor identities remain UUIDs. API scope must always be derived from the
 * authenticated session and existing authorizeScope/RLS boundary.
 */
export function validateOperatingSystemBaseline(input) {
  object(input, "operatingBaseline");
  exactKeys(input, [
    "schemaVersion","baselineId","version","tenantId","locationId","ownerActorId","status",
    "jurisdiction","businessProfile","systems","pathways","weatherSites","geospatialSites","monitoringPolicy","monitoringConsent",
    "dataPolicy","createdAt","approvedAt","approvedByActorId"
  ], "operatingBaseline");
  if (input.schemaVersion !== 1) fail("UNSUPPORTED_SCHEMA_VERSION", "Solo se admite Operating System Baseline v1.");
  const baselineId = code(input.baselineId, "baselineId");
  const version = positiveInteger(input.version, "baseline.version");
  const tenantId = requireTenantRef(input.tenantId, "baseline.tenantId");
  const locationId = requireTenantRef(input.locationId, "baseline.locationId");
  const ownerActorId = requireUuid(input.ownerActorId, "baseline.ownerActorId");
  const status = oneOf(input.status, new Set([
    "draft","owner_review_pending","approved","monitoring","suspended","retired"
  ]), "baseline.status");

  object(input.jurisdiction, "baseline.jurisdiction");
  exactKeys(input.jurisdiction, ["countryCode","stateCode","municipalityCode"], "baseline.jurisdiction");
  const jurisdiction = {
    countryCode: text(input.jurisdiction.countryCode, "jurisdiction.countryCode", 2),
    stateCode: input.jurisdiction.stateCode == null ? null : text(input.jurisdiction.stateCode, "jurisdiction.stateCode", 24),
    municipalityCode: input.jurisdiction.municipalityCode == null ? null : text(input.jurisdiction.municipalityCode, "jurisdiction.municipalityCode", 40)
  };
  if (!/^[A-Z]{2}$/.test(jurisdiction.countryCode)) fail("INVALID_COUNTRY_CODE", "jurisdiction.countryCode debe ser ISO alpha-2.");

  object(input.businessProfile, "baseline.businessProfile");
  exactKeys(input.businessProfile, ["industryCode","organizationType","activityCodes"], "baseline.businessProfile");
  const businessProfile = {
    industryCode: code(input.businessProfile.industryCode, "businessProfile.industryCode"),
    organizationType: code(input.businessProfile.organizationType, "businessProfile.organizationType"),
    activityCodes: uniqueCodes(input.businessProfile.activityCodes, "businessProfile.activityCodes", null, 1, 50)
  };

  const systems = array(input.systems, "baseline.systems", 1, 40).map((system, index) => {
    const field = "systems[" + index + "]";
    object(system, field);
    exactKeys(system, [
      "systemId","systemType","displayName","ownerRole","integrationMode","accessMode",
      "credentialReference","sourceRefs","dataClasses","criticality","expectedIntervalMinutes","connectionStatus"
    ], field);
    const systemId = code(system.systemId, field + ".systemId");
    const integrationMode = oneOf(system.integrationMode, INTEGRATION_MODES, field + ".integrationMode");
    if (system.accessMode !== "read_only") fail("READ_ONLY_BASELINE_REQUIRED", field + " solo admite acceso read_only en v1.");
    const credentialReference = system.credentialReference == null ? null : text(system.credentialReference, field + ".credentialReference", 180);
    if (credentialReference && !/^(vault|secret-ref|credential-ref):\/\/[a-zA-Z0-9._/-]{1,150}$/.test(credentialReference)) {
      fail("CREDENTIAL_REFERENCE_ONLY", field + ".credentialReference debe ser una referencia opaca a un secreto; nunca una credencial.");
    }
    if (["oauth_read","api_read","event_observation"].includes(integrationMode) && !credentialReference) {
      fail("CREDENTIAL_REFERENCE_REQUIRED", field + " requiere una referencia segura para el conector.");
    }
    if (integrationMode === "public_api_read" && credentialReference !== null) {
      fail("PUBLIC_API_MUST_NOT_STORE_CREDENTIALS", field + " usa una API pública y no admite secretos ni credenciales.");
    }
    if (integrationMode === "public_api_read" && (!Array.isArray(system.sourceRefs) || system.sourceRefs.length < 1)) {
      fail("PUBLIC_API_SOURCE_REQUIRED", field + " debe registrar al menos una fuente pública autorizada.");
    }
    return {
      systemId,
      systemType: oneOf(system.systemType, OPERATING_SYSTEM_TYPES, field + ".systemType"),
      displayName: text(system.displayName, field + ".displayName", 120),
      ownerRole: code(system.ownerRole, field + ".ownerRole"),
      integrationMode,
      accessMode: "read_only",
      credentialReference,
      sourceRefs: uniqueCodes(system.sourceRefs, field + ".sourceRefs", null, 0, 30),
      dataClasses: uniqueCodes(system.dataClasses, field + ".dataClasses", OPERATING_DATA_CLASSES, 1, 30),
      criticality: oneOf(system.criticality, CRITICALITY, field + ".criticality"),
      expectedIntervalMinutes: boundedInteger(system.expectedIntervalMinutes, field + ".expectedIntervalMinutes", 1, 10080),
      connectionStatus: oneOf(system.connectionStatus, SYSTEM_CONNECTION_STATES, field + ".connectionStatus")
    };
  });
  if (new Set(systems.map(system => system.systemId)).size !== systems.length) fail("DUPLICATE_SYSTEM", "systemId debe ser único dentro del baseline.");

  const systemById = new Map(systems.map(system => [system.systemId, system]));
  const metricById = new Map();
  const pathways = array(input.pathways, "baseline.pathways", 1, 100).map((pathway, index) => {
    const field = "pathways[" + index + "]";
    object(pathway, field);
    exactKeys(pathway, [
      "pathwayId","activityCode","displayName","systemRefs","participantRoles","dataClasses",
      "criticality","expectedIntervalMinutes","metrics","controlPoints"
    ], field);
    const pathwayId = code(pathway.pathwayId, field + ".pathwayId");
    const systemRefs = uniqueCodes(pathway.systemRefs, field + ".systemRefs", null, 1, 40);
    for (const systemId of systemRefs) if (!systemById.has(systemId)) fail("UNKNOWN_PATHWAY_SYSTEM", field + " referencia un sistema inexistente: " + systemId);
    const dataClasses = uniqueCodes(pathway.dataClasses, field + ".dataClasses", OPERATING_DATA_CLASSES, 1, 30);
    const metrics = array(pathway.metrics, field + ".metrics", 1, 50).map((metric, metricIndex) => {
      const metricField = field + ".metrics[" + metricIndex + "]";
      object(metric, metricField);
      exactKeys(metric, [
        "metricId","description","unit","direction","baselineValue","targetValue",
        "minimumValue","maximumValue","criticality","measurementMethod","valueType","allowedValues"
      ], metricField);
      const metricId = code(metric.metricId, metricField + ".metricId");
      if (metricById.has(metricId)) fail("DUPLICATE_METRIC", "metricId debe ser único en todos los pathways.");
      const direction = oneOf(metric.direction, new Set(["higher_is_better","lower_is_better","within_range","observe_only"]), metricField + ".direction");
      const valueType = metric.valueType == null ? "number" : oneOf(metric.valueType, new Set(["number","category","text","date","boolean"]), metricField + ".valueType");
      const allowedValues = metric.allowedValues == null ? [] : uniqueTexts(metric.allowedValues, metricField + ".allowedValues", 0, 50, 120);
      const baselineValue = metric.baselineValue == null ? null : finiteNumber(metric.baselineValue, metricField + ".baselineValue");
      const targetValue = metric.targetValue == null ? null : finiteNumber(metric.targetValue, metricField + ".targetValue");
      const minimumValue = metric.minimumValue == null ? null : finiteNumber(metric.minimumValue, metricField + ".minimumValue");
      const maximumValue = metric.maximumValue == null ? null : finiteNumber(metric.maximumValue, metricField + ".maximumValue");
      if (valueType === "category" && allowedValues.length < 2) fail("METRIC_CATEGORY_VALUES_REQUIRED", metricField + " requiere allowedValues para una métrica categórica.");
      if (valueType !== "category" && allowedValues.length) fail("UNEXPECTED_METRIC_CATEGORY_VALUES", metricField + " no debe declarar allowedValues si no es categórica.");
      if (direction === "observe_only") {
        if (baselineValue !== null || targetValue !== null || minimumValue !== null || maximumValue !== null) {
          fail("OBSERVE_ONLY_METRIC_HAS_TARGET", metricField + " no puede declarar baselineValue, targetValue ni rangos cuando direction=observe_only.");
        }
      } else {
        if (valueType !== "number") fail("NON_NUMERIC_METRIC_REQUIRES_OBSERVE_ONLY", metricField + " solo admite comparación de objetivos para métricas numéricas.");
        if (baselineValue === null) fail("METRIC_BASELINE_REQUIRED", metricField + " requiere baselineValue para comparar resultados.");
        if (direction === "within_range") {
          if (minimumValue === null || maximumValue === null || minimumValue > maximumValue) fail("METRIC_RANGE_REQUIRED", metricField + " requiere minimumValue y maximumValue válidos.");
        } else if (targetValue === null) fail("METRIC_TARGET_REQUIRED", metricField + " requiere targetValue para evaluar el resultado.");
      }
      const normalized = {
        metricId, description: text(metric.description, metricField + ".description", 400),
        unit: text(metric.unit, metricField + ".unit", 40), direction, valueType, allowedValues,
        baselineValue, targetValue, minimumValue, maximumValue,
        criticality: oneOf(metric.criticality, CRITICALITY, metricField + ".criticality"),
        measurementMethod: text(metric.measurementMethod, metricField + ".measurementMethod", 180)
      };
      metricById.set(metricId, normalized);
      return normalized;
    });
    const controlPoints = array(pathway.controlPoints, field + ".controlPoints", 1, 50).map((control, controlIndex) => {
      const controlField = field + ".controlPoints[" + controlIndex + "]";
      object(control, controlField);
      exactKeys(control, ["controlId","ownerRole","requirement","criticality"], controlField);
      return {
        controlId: code(control.controlId, controlField + ".controlId"),
        ownerRole: code(control.ownerRole, controlField + ".ownerRole"),
        requirement: text(control.requirement, controlField + ".requirement", 500),
        criticality: oneOf(control.criticality, CRITICALITY, controlField + ".criticality")
      };
    });
    if (new Set(controlPoints.map(control => control.controlId)).size !== controlPoints.length) fail("DUPLICATE_CONTROL", field + " contiene controlId repetidos.");
    return {
      pathwayId,
      activityCode: code(pathway.activityCode, field + ".activityCode"),
      displayName: text(pathway.displayName, field + ".displayName", 120),
      systemRefs,
      participantRoles: uniqueCodes(pathway.participantRoles, field + ".participantRoles", null, 1, 30),
      dataClasses,
      criticality: oneOf(pathway.criticality, CRITICALITY, field + ".criticality"),
      expectedIntervalMinutes: boundedInteger(pathway.expectedIntervalMinutes, field + ".expectedIntervalMinutes", 1, 10080),
      metrics,
      controlPoints
    };
  });
  if (new Set(pathways.map(pathway => pathway.pathwayId)).size !== pathways.length) fail("DUPLICATE_PATHWAY", "pathwayId debe ser único.");
  if (!pathways.some(pathway => pathway.criticality === "critical" || pathway.criticality === "high")) {
    fail("CRITICAL_PATHWAY_REQUIRED", "El baseline requiere al menos un pathway crítico o alto.");
  }

  object(input.monitoringPolicy, "baseline.monitoringPolicy");
  exactKeys(input.monitoringPolicy, [
    "minimumObservationWindowDays","minimumObservationsPerCriticalPathway","freshnessSloMinutes",
    "minimumDataCompletenessPercent","minimumSourceAvailabilityPercent","requireOwnerOutcomeReview"
  ], "baseline.monitoringPolicy");
  const monitoringPolicy = {
    minimumObservationWindowDays: boundedInteger(input.monitoringPolicy.minimumObservationWindowDays, "monitoringPolicy.minimumObservationWindowDays", 1, 365),
    minimumObservationsPerCriticalPathway: boundedInteger(input.monitoringPolicy.minimumObservationsPerCriticalPathway, "monitoringPolicy.minimumObservationsPerCriticalPathway", 2, 200),
    freshnessSloMinutes: boundedInteger(input.monitoringPolicy.freshnessSloMinutes, "monitoringPolicy.freshnessSloMinutes", 1, 10080),
    minimumDataCompletenessPercent: boundedPercent(input.monitoringPolicy.minimumDataCompletenessPercent, "monitoringPolicy.minimumDataCompletenessPercent"),
    minimumSourceAvailabilityPercent: boundedPercent(input.monitoringPolicy.minimumSourceAvailabilityPercent, "monitoringPolicy.minimumSourceAvailabilityPercent"),
    requireOwnerOutcomeReview: booleanValue(input.monitoringPolicy.requireOwnerOutcomeReview, "monitoringPolicy.requireOwnerOutcomeReview")
  };

  object(input.monitoringConsent, "baseline.monitoringConsent");
  exactKeys(input.monitoringConsent, ["status","grantedByActorId","grantedAt","purposeCodes","revokedAt","revocationReason"], "baseline.monitoringConsent");
  const consentStatus = oneOf(input.monitoringConsent.status, new Set(["not_granted","granted","revoked"]), "monitoringConsent.status");
  const grantedByActorId = input.monitoringConsent.grantedByActorId == null ? null : requireUuid(input.monitoringConsent.grantedByActorId, "monitoringConsent.grantedByActorId");
  const grantedAt = nullableDateTime(input.monitoringConsent.grantedAt, "monitoringConsent.grantedAt");
  const revokedAt = nullableDateTime(input.monitoringConsent.revokedAt, "monitoringConsent.revokedAt");
  const revocationReason = input.monitoringConsent.revocationReason == null ? null : text(input.monitoringConsent.revocationReason, "monitoringConsent.revocationReason", 500);
  const purposeCodes = uniqueCodes(input.monitoringConsent.purposeCodes, "monitoringConsent.purposeCodes", null, 0, 30);
  if (consentStatus === "granted" && (!grantedByActorId || grantedByActorId !== ownerActorId || !grantedAt || revokedAt)) {
    fail("MONITORING_CONSENT_INVALID", "El monitoreo requiere consentimiento explícito del propietario y no revocado.");
  }
  if (consentStatus === "revoked" && (!revokedAt || !revocationReason)) fail("MONITORING_REVOCATION_REQUIRED", "La revocación requiere fecha y motivo.");
  const monitoringConsent = { status: consentStatus, grantedByActorId, grantedAt, purposeCodes, revokedAt, revocationReason };

  object(input.dataPolicy, "baseline.dataPolicy");
  exactKeys(input.dataPolicy, [
    "permittedPurposes","permittedDataClasses","retentionPolicyRef","modelTrainingAllowed","crossTenantSharingAllowed"
  ], "baseline.dataPolicy");
  const modelTrainingAllowed = booleanValue(input.dataPolicy.modelTrainingAllowed, "dataPolicy.modelTrainingAllowed");
  const crossTenantSharingAllowed = booleanValue(input.dataPolicy.crossTenantSharingAllowed, "dataPolicy.crossTenantSharingAllowed");
  if (modelTrainingAllowed) fail("MODEL_TRAINING_NOT_AUTHORIZED", "El baseline v1 no autoriza reutilizar datos del cliente para entrenamiento.");
  if (crossTenantSharingAllowed) fail("CROSS_TENANT_SHARING_REQUIRES_BILATERAL_CONSENT", "El baseline individual nunca concede intercambio entre organizaciones.");
  const permittedPurposes = uniqueCodes(input.dataPolicy.permittedPurposes, "dataPolicy.permittedPurposes", null, 1, 30);
  if (purposeCodes.some(purpose => !permittedPurposes.includes(purpose))) {
    fail("CONSENT_PURPOSE_OUTSIDE_DATA_POLICY", "El consentimiento del propietario incluye una finalidad no permitida por la política de datos.");
  }
  const permittedDataClasses = uniqueCodes(input.dataPolicy.permittedDataClasses, "dataPolicy.permittedDataClasses", OPERATING_DATA_CLASSES, 1, 50);
  for (const system of systems) {
    for (const dataClass of system.dataClasses) {
      if (!permittedDataClasses.includes(dataClass)) fail("SYSTEM_DATA_CLASS_OUT_OF_SCOPE", system.systemId + " declara una categoría de datos no permitida por dataPolicy: " + dataClass);
    }
  }
  for (const pathway of pathways) {
    for (const dataClass of pathway.dataClasses) {
      if (!permittedDataClasses.includes(dataClass)) fail("PATHWAY_DATA_CLASS_OUT_OF_SCOPE", pathway.pathwayId + " declara una categoría de datos no permitida por dataPolicy: " + dataClass);
    }
  }
  const dataPolicy = {
    permittedPurposes, permittedDataClasses,
    retentionPolicyRef: code(input.dataPolicy.retentionPolicyRef, "dataPolicy.retentionPolicyRef"),
    modelTrainingAllowed: false, crossTenantSharingAllowed: false
  };

  const weatherSites = array(input.weatherSites ?? [], "weatherSites", 0, 20).map((site, index) => {
    const field = "weatherSites[" + index + "]";
    object(site, field);
    exactKeys(site, [
      "siteId","displayName","latitude","longitude","elevationMeters","providerIds",
      "externalDisclosureAcknowledged","confirmedByActorId","confirmedAt"
    ], field);
    const siteId = code(site.siteId, field + ".siteId");
    const providerIds = uniqueCodes(
      site.providerIds, field + ".providerIds",
      new Set(["nasa_power_daily","met_norway_locationforecast"]), 1, 2
    );
    const confirmedByActorId = requireUuid(site.confirmedByActorId, field + ".confirmedByActorId");
    if (confirmedByActorId !== ownerActorId) {
      fail("WEATHER_SITE_OWNER_CONFIRMATION_REQUIRED", field + " debe ser confirmado por el propietario del baseline.");
    }
    if (!booleanValue(site.externalDisclosureAcknowledged, field + ".externalDisclosureAcknowledged")) {
      fail("WEATHER_SITE_EXTERNAL_DISCLOSURE_REQUIRED", field + " requiere autorización explícita para enviar coordenadas a proveedores meteorológicos externos.");
    }
    const publicApiSystems = systems.filter(system =>
      system.integrationMode === "public_api_read" && ["owner_confirmed","connected","degraded"].includes(system.connectionStatus)
    );
    for (const providerId of providerIds) {
      if (!publicApiSystems.some(system => system.sourceRefs.includes(providerId))) {
        fail("WEATHER_PROVIDER_NOT_REGISTERED", field + " autoriza un proveedor que no está registrado en un sistema public_api_read: " + providerId);
      }
    }
    const elevationMeters = finiteNumber(site.elevationMeters, field + ".elevationMeters");
    if (!Number.isInteger(elevationMeters)) {
      fail("WEATHER_SITE_ELEVATION_INTEGER_REQUIRED", field + ".elevationMeters debe ser entero en metros para el pronóstico MET Norway.");
    }
    return {
      siteId,
      displayName: text(site.displayName, field + ".displayName", 120),
      latitude: finiteNumber(site.latitude, field + ".latitude"),
      longitude: finiteNumber(site.longitude, field + ".longitude"),
      elevationMeters,
      providerIds,
      externalDisclosureAcknowledged: true,
      confirmedByActorId,
      confirmedAt: dateTime(site.confirmedAt, field + ".confirmedAt")
    };
  });
  if (new Set(weatherSites.map(site => site.siteId)).size !== weatherSites.length) {
    fail("DUPLICATE_WEATHER_SITE", "siteId debe ser único dentro del baseline.");
  }
  for (const site of weatherSites) {
    if (site.providerIds.includes("nasa_power_daily")
      && !pathways.some(pathway => pathway.pathwayId === "crop_water_demand"
        && pathway.systemRefs.includes("nodaltra_public_meteorology"))) {
      fail("NASA_POWER_CROP_PATHWAY_REQUIRED", "NASA POWER requiere el pathway crop_water_demand vinculado al sistema meteorológico público.");
    }
    if (site.providerIds.includes("met_norway_locationforecast")
      && !pathways.some(pathway => pathway.pathwayId === "meteorological_forecast_monitoring"
        && pathway.systemRefs.includes("nodaltra_public_meteorology"))) {
      fail("MET_NORWAY_FORECAST_PATHWAY_REQUIRED", "MET Norway requiere el pathway meteorological_forecast_monitoring vinculado al sistema meteorológico público.");
    }
  }
  for (const site of weatherSites) {
    if (site.latitude < -90 || site.latitude > 90 || site.longitude < -180 || site.longitude > 180
      || site.elevationMeters < -500 || site.elevationMeters > 6000) {
      fail("WEATHER_SITE_COORDINATES_INVALID", "La latitud, longitud o elevación del sitio está fuera de rango.");
    }
  }
  if (weatherSites.length && !permittedDataClasses.includes("geospatial_location")) {
    fail("WEATHER_SITE_GEOSPATIAL_POLICY_REQUIRED", "Los sitios meteorológicos requieren geospatial_location en permittedDataClasses.");
  }
  if (weatherSites.length && !purposeCodes.includes("operational_monitoring")) {
    fail("WEATHER_SITE_MONITORING_PURPOSE_REQUIRED", "Los sitios meteorológicos requieren consentimiento explícito para operational_monitoring.");
  }
  if (weatherSites.length && !systems.some(system =>
    system.integrationMode === "public_api_read" && system.dataClasses.includes("geospatial_location")
  )) {
    fail("WEATHER_SITE_PUBLIC_API_SYSTEM_REQUIRED", "Debe existir un sistema public_api_read que declare geospatial_location.");
  }

  const geospatialSites = array(input.geospatialSites ?? [], "geospatialSites", 0, 20).map((site, index) => {
    const field = "geospatialSites[" + index + "]";
    object(site, field);
    exactKeys(site, ["siteId","displayName","bbox","providerIds","purposeCode","externalDisclosureAcknowledged","confirmedByActorId","confirmedAt"], field);
    const siteId = code(site.siteId, field + ".siteId");
    const bboxValues = array(site.bbox, field + ".bbox", 4, 4).map((value, bboxIndex) => finiteNumber(value, field + ".bbox[" + bboxIndex + "]"));
    const [west,south,east,north] = bboxValues;
    if (west < -180 || east > 180 || south < -90 || north > 90 || west >= east || south >= north || east-west > 0.5 || north-south > 0.5) {
      fail("GEOSPATIAL_SITE_BBOX_INVALID", field + ".bbox debe ser un bbox WGS84 válido de hasta 0.5 grados por lado.");
    }
    const providerIds = uniqueCodes(site.providerIds, field + ".providerIds", new Set(["copernicus_stac"]), 1, 1);
    const purposeCode = code(site.purposeCode, field + ".purposeCode");
    if (purposeCode !== "geospatial_catalog_search") fail("GEOSPATIAL_SITE_PURPOSE_REQUIRED", field + " requiere geospatial_catalog_search.");
    const confirmedByActorId = requireUuid(site.confirmedByActorId, field + ".confirmedByActorId");
    if (confirmedByActorId !== ownerActorId) fail("GEOSPATIAL_SITE_OWNER_CONFIRMATION_REQUIRED", field + " debe ser confirmado por el propietario.");
    if (!booleanValue(site.externalDisclosureAcknowledged, field + ".externalDisclosureAcknowledged")) {
      fail("GEOSPATIAL_SITE_EXTERNAL_DISCLOSURE_REQUIRED", field + " requiere autorización explícita para enviar el bbox al catálogo Copernicus.");
    }
    const publicSystem = systems.find(system => system.integrationMode === "public_api_read" &&
      ["owner_confirmed","connected"].includes(system.connectionStatus) &&
      system.sourceRefs.includes("copernicus_stac") && system.dataClasses.includes("geospatial_location"));
    if (!publicSystem) fail("COPERNICUS_PUBLIC_SYSTEM_REQUIRED", field + " requiere un sistema Copernicus public_api_read confirmado y de solo lectura.");
    return {
      siteId, displayName:text(site.displayName, field + ".displayName", 120), bbox:bboxValues, providerIds, purposeCode,
      externalDisclosureAcknowledged:true, confirmedByActorId, confirmedAt:dateTime(site.confirmedAt, field + ".confirmedAt")
    };
  });
  if (new Set(geospatialSites.map(site => site.siteId)).size !== geospatialSites.length) {
    fail("DUPLICATE_GEOSPATIAL_SITE", "siteId debe ser único dentro de geospatialSites.");
  }
  if (geospatialSites.length) {
    if (consentStatus !== "granted" || !["approved","monitoring"].includes(status)) {
      fail("GEOSPATIAL_SITE_MONITORING_CONSENT_REQUIRED", "Los sitios Copernicus requieren un baseline aprobado y consentimiento vigente.");
    }
    if (!purposeCodes.includes("geospatial_catalog_search") || !permittedPurposes.includes("geospatial_catalog_search")) {
      fail("GEOSPATIAL_SITE_PURPOSE_NOT_AUTHORIZED", "La finalidad geospatial_catalog_search debe constar tanto en el consentimiento como en la política de datos.");
    }
    if (!permittedDataClasses.includes("geospatial_location")) {
      fail("GEOSPATIAL_SITE_DATA_CLASS_REQUIRED", "Los sitios Copernicus requieren geospatial_location en permittedDataClasses.");
    }
  }

  const createdAt = dateTime(input.createdAt, "baseline.createdAt");
  const approvedAt = nullableDateTime(input.approvedAt, "baseline.approvedAt");
  const approvedByActorId = input.approvedByActorId == null ? null : requireUuid(input.approvedByActorId, "baseline.approvedByActorId");
  if (["approved","monitoring"].includes(status)) {
    if (!approvedAt || !approvedByActorId || monitoringConsent.status !== "granted") {
      fail("BASELINE_APPROVAL_AND_CONSENT_REQUIRED", "Un baseline aprobado requiere aprobación humana y consentimiento de monitoreo vigentes.");
    }
  }
  if (["suspended","retired"].includes(status) && monitoringConsent.status === "granted") {
    fail("MONITORING_MUST_BE_REVOKED_OR_PAUSED", "Un baseline suspendido o retirado no puede conservar consentimiento activo de monitoreo.");
  }

  return {
    schemaVersion: 1, baselineId, version, tenantId, locationId, ownerActorId, status,
    jurisdiction, businessProfile, systems, pathways, weatherSites, geospatialSites, monitoringPolicy, monitoringConsent,
    dataPolicy, createdAt, approvedAt, approvedByActorId
  };
}

export function validateOperationalMonitoringObservation(input, baselineInput) {
  const baseline = validateOperatingSystemBaseline(baselineInput);
  object(input, "monitoringObservation");
  exactKeys(input, [
    "schemaVersion","observationId","baselineId","baselineVersion","tenantId","systemId","pathwayId",
    "sourceRef","observedAt","recordedAt","temporalKind","validAt","healthStatus","dataCompletenessPercent",
    "sourceAvailabilityPercent","metrics","anomalies","evidenceRefs"
  ], "monitoringObservation");
  if (input.schemaVersion !== 1) fail("UNSUPPORTED_SCHEMA_VERSION", "Solo se admite Operational Monitoring Observation v1.");
  const observationId = code(input.observationId, "observationId");
  if (input.baselineId !== baseline.baselineId || input.baselineVersion !== baseline.version) {
    fail("OBSERVATION_BASELINE_MISMATCH", "La observación debe pertenecer a la versión exacta del baseline.");
  }
  if (input.tenantId !== baseline.tenantId) fail("OBSERVATION_TENANT_MISMATCH", "La observación pertenece a otra organización.");
  if (!["approved","monitoring"].includes(baseline.status) || baseline.monitoringConsent.status !== "granted") {
    fail("MONITORING_NOT_AUTHORIZED", "No se puede registrar una observación sin baseline aprobado y consentimiento vigente.");
  }
  const system = baseline.systems.find(item => item.systemId === input.systemId);
  if (!system || !["connected","owner_confirmed","degraded"].includes(system.connectionStatus)) {
    fail("OBSERVATION_SYSTEM_NOT_CONNECTED", "El sistema no está conectado ni confirmado para observación.");
  }
  const pathway = baseline.pathways.find(item => item.pathwayId === input.pathwayId);
  if (!pathway || !pathway.systemRefs.includes(system.systemId)) {
    fail("OBSERVATION_PATHWAY_MISMATCH", "El pathway no pertenece al sistema observado.");
  }
  const sourceRef = code(input.sourceRef, "observation.sourceRef");
  if (sourceRef !== system.systemId && !system.sourceRefs.includes(sourceRef)) {
    fail("OBSERVATION_SOURCE_NOT_REGISTERED", "La fuente de observación no está registrada en el sistema.");
  }
  const observedAt = dateTime(input.observedAt, "observation.observedAt");
  const recordedAt = dateTime(input.recordedAt, "observation.recordedAt");
  if (Date.parse(observedAt) > Date.parse(recordedAt)) fail("OBSERVATION_TIME_ORDER_INVALID", "observedAt no puede ser posterior a recordedAt.");
  const temporalKind = input.temporalKind == null
    ? "observed"
    : oneOf(input.temporalKind, new Set(["observed","modelled","forecast"]), "observation.temporalKind");
  const validAt = input.validAt == null ? null : dateTime(input.validAt, "observation.validAt");
  if (temporalKind !== "observed" && !validAt) {
    fail("OBSERVATION_VALID_TIME_REQUIRED", "Los datos modelados y pronósticos requieren validAt explícito.");
  }
  if (temporalKind === "forecast" && validAt && Date.parse(validAt) < Date.parse(observedAt)) {
    fail("FORECAST_VALID_TIME_BEFORE_ISSUE", "validAt de un pronóstico no puede preceder a su hora de emisión.");
  }
  const healthStatus = oneOf(input.healthStatus, OBSERVATION_HEALTH, "observation.healthStatus");
  const dataCompletenessPercent = boundedPercent(input.dataCompletenessPercent, "observation.dataCompletenessPercent");
  const sourceAvailabilityPercent = boundedPercent(input.sourceAvailabilityPercent, "observation.sourceAvailabilityPercent");
  if (healthStatus === "healthy" && (
    dataCompletenessPercent < baseline.monitoringPolicy.minimumDataCompletenessPercent
    || sourceAvailabilityPercent < baseline.monitoringPolicy.minimumSourceAvailabilityPercent
  )) fail("HEALTH_STATUS_MISMATCH", "Una observación healthy debe satisfacer los SLO de cobertura y disponibilidad.");

  const metrics = array(input.metrics, "observation.metrics", 0, 50).map((metric, index) => {
    const field = "observation.metrics[" + index + "]";
    object(metric, field);
    exactKeys(metric, ["metricId","value","unit","classification","observedAt","evidenceRefs"], field);
    const metricId = code(metric.metricId, field + ".metricId");
    const definition = pathway.metrics.find(item => item.metricId === metricId);
    if (!definition) fail("OBSERVATION_METRIC_NOT_REGISTERED", field + " no está definido en el baseline.");
    let value;
    if (definition.valueType === "number") {
      value = finiteNumber(metric.value, field + ".value");
    } else if (definition.valueType === "category" || definition.valueType === "text") {
      value = text(metric.value, field + ".value", definition.valueType === "category" ? 120 : 180);
      if (definition.valueType === "category" && !definition.allowedValues.includes(value)) {
        fail("OBSERVATION_METRIC_VALUE_NOT_ALLOWED", field + " no pertenece a los valores categóricos autorizados por el baseline.");
      }
    } else if (definition.valueType === "date") {
      value = date(metric.value, field + ".value");
    } else if (definition.valueType === "boolean") {
      value = booleanValue(metric.value, field + ".value");
    } else {
      fail("OBSERVATION_METRIC_TYPE_UNSUPPORTED", field + " utiliza un tipo de dato no soportado.");
    }
    const unit = text(metric.unit, field + ".unit", 40);
    if (unit !== definition.unit) fail("OBSERVATION_METRIC_UNIT_MISMATCH", field + " utiliza una unidad distinta a la del baseline.");
    const metricObservedAt = dateTime(metric.observedAt, field + ".observedAt");
    if (Date.parse(metricObservedAt) > Date.parse(recordedAt)) fail("OBSERVATION_TIME_ORDER_INVALID", field + ".observedAt no puede ser posterior a recordedAt.");
    const classification = oneOf(metric.classification, OBSERVATION_CLASSIFICATIONS, field + ".classification");
    if (temporalKind === "forecast" && classification !== "forecast") {
      fail("FORECAST_CLASSIFICATION_REQUIRED", field + " debe usar classification=forecast.");
    }
    if (temporalKind === "modelled" && !["modelled","derived"].includes(classification)) {
      fail("MODELLED_CLASSIFICATION_REQUIRED", field + " debe usar classification=modelled o derived.");
    }
    if (temporalKind === "observed" && ["modelled","forecast"].includes(classification)) {
      fail("OBSERVATION_TEMPORAL_KIND_MISMATCH", field + " no puede etiquetar un pronóstico o dato modelado como observación.");
    }
    return {
      metricId, value, unit, classification,
      observedAt: metricObservedAt,
      evidenceRefs: uniqueTexts(metric.evidenceRefs, field + ".evidenceRefs", 1, 20, 240)
    };
  });
  if (new Set(metrics.map(metric => metric.metricId)).size !== metrics.length) fail("DUPLICATE_OBSERVATION_METRIC", "Una métrica solo puede aparecer una vez por observación.");
  const anomalies = array(input.anomalies, "observation.anomalies", 0, 100).map((anomaly, index) => {
    const field = "observation.anomalies[" + index + "]";
    object(anomaly, field);
    exactKeys(anomaly, ["code","severity","status","summary","evidenceRefs"], field);
    return {
      code: code(anomaly.code, field + ".code"),
      severity: oneOf(anomaly.severity, CRITICALITY, field + ".severity"),
      status: oneOf(anomaly.status, new Set(["open","acknowledged","resolved"]), field + ".status"),
      summary: text(anomaly.summary, field + ".summary", 500),
      evidenceRefs: uniqueTexts(anomaly.evidenceRefs, field + ".evidenceRefs", 1, 20, 240)
    };
  });
  return {
    schemaVersion: 1, observationId, baselineId: baseline.baselineId, baselineVersion: baseline.version,
    tenantId: baseline.tenantId, systemId: system.systemId, pathwayId: pathway.pathwayId, sourceRef,
    observedAt, recordedAt, temporalKind, validAt, healthStatus, dataCompletenessPercent, sourceAvailabilityPercent,
    metrics, anomalies, evidenceRefs: uniqueTexts(input.evidenceRefs, "observation.evidenceRefs", 1, 50, 240)
  };
}

/**
 * Readiness is evidence-based, not a trust score. The result is tenant-local;
 * interconnection requires the separate bilateral consent gate below.
 */
export function evaluateOperatingTrustReadiness(input) {
  object(input, "trustReadinessInput");
  exactKeys(input, ["baseline","observations","outcomeEvidence","ownerOutcomeReview","now"], "trustReadinessInput");
  const baseline = validateOperatingSystemBaseline(input.baseline);
  const now = dateTime(input.now, "trustReadiness.now");
  const nowMs = Date.parse(now);
  const result = (status, reasons, extras = {}) => ({
    schemaVersion: 1, tenantId: baseline.tenantId, locationId: baseline.locationId,
    baselineId: baseline.baselineId, baselineVersion: baseline.version, status,
    individualValueValidated: status === "individual_value_validated",
    mayStartInterconnectionReview: status === "individual_value_validated",
    crossTenantAccessGranted: false,
    reasons, ...extras
  });
  if (["suspended","retired"].includes(baseline.status) || baseline.monitoringConsent.status === "revoked") {
    return result("suspended", ["El baseline o el consentimiento de monitoreo está suspendido o revocado."]);
  }
  if (!["approved","monitoring"].includes(baseline.status) || baseline.monitoringConsent.status !== "granted") {
    return result("baseline_pending", ["Se requiere baseline aprobado y consentimiento explícito de monitoreo de solo lectura."]);
  }

  const observations = array(input.observations, "trustReadiness.observations", 0, 10000)
    .map(item => validateOperationalMonitoringObservation(item, baseline));
  if (new Set(observations.map(item => item.observationId)).size !== observations.length) {
    fail("DUPLICATE_OBSERVATION", "observationId debe ser único en la ventana evaluada.");
  }
  for (const observation of observations) {
    if (Date.parse(observation.observedAt) > nowMs || Date.parse(observation.recordedAt) > nowMs) {
      fail("FUTURE_MONITORING_OBSERVATION", "Una observación futura no puede demostrar cobertura.");
    }
  }
  const criticalPathways = baseline.pathways.filter(pathway => pathway.criticality === "critical" || pathway.criticality === "high");
  const pathwayCoverage = [];
  const missingPathways = [];
  const missingMetrics = [];
  const staleMetrics = [];
  const degradedPathways = [];
  const openCriticalAnomalies = [];
  for (const pathway of criticalPathways) {
    const rows = observations.filter(item => item.pathwayId === pathway.pathwayId)
      .sort((a, b) => Date.parse(a.observedAt) - Date.parse(b.observedAt));
    const latest = rows[rows.length - 1] || null;
    const spanDays = rows.length < 2 ? 0 : (Date.parse(latest.observedAt) - Date.parse(rows[0].observedAt)) / 86400000;
    const freshnessWindowMs = baseline.monitoringPolicy.freshnessSloMinutes * 60000;
    const stale = !latest
      || (nowMs - Date.parse(latest.observedAt)) > freshnessWindowMs
      || (nowMs - Date.parse(latest.recordedAt)) > freshnessWindowMs;
    const enough = rows.length >= baseline.monitoringPolicy.minimumObservationsPerCriticalPathway
      && spanDays >= baseline.monitoringPolicy.minimumObservationWindowDays;
    if (!enough) missingPathways.push(pathway.pathwayId);
    if (stale || rows.some(item =>
      item.healthStatus !== "healthy"
      || item.dataCompletenessPercent < baseline.monitoringPolicy.minimumDataCompletenessPercent
      || item.sourceAvailabilityPercent < baseline.monitoringPolicy.minimumSourceAvailabilityPercent
    )) degradedPathways.push(pathway.pathwayId);

    const metricCoverage = [];
    for (const metricDefinition of pathway.metrics.filter(metric => metric.criticality === "critical" || metric.criticality === "high")) {
      const samples = rows.flatMap(row => row.metrics
        .filter(metric => metric.metricId === metricDefinition.metricId)
        .map(metric => ({ metric, recordedAt: row.recordedAt })))
        .sort((a, b) => Date.parse(a.metric.observedAt) - Date.parse(b.metric.observedAt));
      const firstSample = samples[0] || null;
      const latestSample = samples[samples.length - 1] || null;
      const metricSpanDays = samples.length < 2 ? 0
        : (Date.parse(latestSample.metric.observedAt) - Date.parse(firstSample.metric.observedAt)) / 86400000;
      const metricEnough = samples.length >= baseline.monitoringPolicy.minimumObservationsPerCriticalPathway
        && metricSpanDays >= baseline.monitoringPolicy.minimumObservationWindowDays;
      const metricStale = !latestSample
        || (nowMs - Date.parse(latestSample.metric.observedAt)) > freshnessWindowMs
        || (nowMs - Date.parse(latestSample.recordedAt)) > freshnessWindowMs;
      if (!metricEnough) missingMetrics.push(pathway.pathwayId + "." + metricDefinition.metricId);
      if (metricStale) staleMetrics.push(pathway.pathwayId + "." + metricDefinition.metricId);
      metricCoverage.push({
        metricId: metricDefinition.metricId,
        observationCount: samples.length,
        observationWindowDays: Math.round(metricSpanDays * 100) / 100,
        latestObservedAt: latestSample?.metric.observedAt || null,
        sufficient: metricEnough,
        stale: metricStale
      });
    }

    const latestAnomalyStates = new Map();
    for (const row of rows) {
      for (const anomaly of row.anomalies) {
        latestAnomalyStates.set(anomaly.code, { anomaly, observationId: row.observationId });
      }
    }
    for (const [anomalyCode, state] of latestAnomalyStates) {
      if (state.anomaly.severity === "critical" && state.anomaly.status !== "resolved") {
        openCriticalAnomalies.push({ pathwayId: pathway.pathwayId, observationId: state.observationId, anomalyCode });
      }
    }
    pathwayCoverage.push({
      pathwayId: pathway.pathwayId, observationCount: rows.length,
      observationWindowDays: Math.round(spanDays * 100) / 100,
      latestRecordedAt: latest?.recordedAt || null,
      sufficient: enough,
      stale,
      metricCoverage,
      healthy: !degradedPathways.includes(pathway.pathwayId) && metricCoverage.every(item => !item.stale)
    });
  }
  if (!observations.length || missingPathways.length || missingMetrics.length) {
    return result("read_only_monitoring", ["La ventana de observación todavía no cubre todos los pathways y métricas críticas con el periodo y la muestra mínimos."], {
      observationCount: observations.length, missingPathways, missingMetrics, pathwayCoverage,
      improvedMetricIds: [], openCriticalAnomalies
    });
  }
  if (degradedPathways.length || staleMetrics.length || openCriticalAnomalies.length) {
    return result("monitoring_degraded", ["Hay fuentes o métricas degradadas/obsoletas, datos incompletos o anomalías críticas abiertas."], {
      observationCount: observations.length, degradedPathways, staleMetrics, pathwayCoverage,
      improvedMetricIds: [], openCriticalAnomalies
    });
  }

  const outcomeEvidence = array(input.outcomeEvidence ?? [], "trustReadiness.outcomeEvidence", 0, 100).map((item, index) => {
    const field = "outcomeEvidence[" + index + "]";
    object(item, field);
    exactKeys(item, [
      "metricId","baselineValue","observedValue","unit","observationId",
      "evidenceRefs","assessedByActorId","assessedAt"
    ], field);
    const metricId = code(item.metricId, field + ".metricId");
    const definition = criticalPathways.flatMap(pathway => pathway.metrics)
      .find(metric => metric.metricId === metricId);
    if (!definition) fail("OUTCOME_METRIC_NOT_REGISTERED", field + " no está definido en un pathway crítico.");
    if (definition.valueType !== "number" || definition.direction === "observe_only") {
      fail("OUTCOME_METRIC_NOT_COMPARABLE", field + " no puede evaluarse como objetivo; es una métrica de observación, no una métrica numérica con meta aprobada.");
    }
    const baselineValue = finiteNumber(item.baselineValue, field + ".baselineValue");
    const observedValue = finiteNumber(item.observedValue, field + ".observedValue");
    if (baselineValue !== definition.baselineValue) fail("OUTCOME_BASELINE_MISMATCH", field + " no coincide con la línea base aprobada.");
    if (text(item.unit, field + ".unit", 40) !== definition.unit) fail("OUTCOME_UNIT_MISMATCH", field + " utiliza una unidad distinta.");
    const observation = observations.find(row => row.observationId === item.observationId);
    if (!observation) fail("OUTCOME_OBSERVATION_NOT_FOUND", field + " debe citar una observación del mismo baseline.");
    const measured = observation.metrics.find(metric => metric.metricId === metricId);
    if (!measured || measured.value !== observedValue || measured.unit !== definition.unit) {
      fail("OUTCOME_VALUE_NOT_SUPPORTED", field + " debe coincidir exactamente con la medición observada y su unidad.");
    }
    const evidenceRefs = uniqueTexts(item.evidenceRefs, field + ".evidenceRefs", 1, 20, 240);
    const permittedEvidence = new Set([...observation.evidenceRefs, ...measured.evidenceRefs]);
    if (evidenceRefs.some(ref => !permittedEvidence.has(ref))) fail("OUTCOME_EVIDENCE_NOT_LINKED", field + " contiene evidencia ajena a la observación.");
    return {
      metricId, baselineValue, observedValue, unit: definition.unit,
      observationId: observation.observationId, evidenceRefs,
      assessedByActorId: requireUuid(item.assessedByActorId, field + ".assessedByActorId"),
      assessedAt: dateTime(item.assessedAt, field + ".assessedAt"),
      meetsTarget: definition.direction === "higher_is_better"
        ? observedValue >= definition.targetValue
        : definition.direction === "lower_is_better"
          ? observedValue <= definition.targetValue
          : observedValue >= definition.minimumValue && observedValue <= definition.maximumValue
    };
  });
  if (outcomeEvidence.some(item => Date.parse(item.assessedAt) > nowMs)) {
    fail("FUTURE_OUTCOME_ASSESSMENT", "La evaluación de resultado no puede tener fecha posterior a now.");
  }
  if (new Set(outcomeEvidence.map(item => item.metricId)).size !== outcomeEvidence.length) {
    fail("DUPLICATE_OUTCOME_METRIC", "Cada métrica solo puede evaluarse una vez por revisión.");
  }
  if (!outcomeEvidence.length) {
    return result("outcome_review_pending", ["El monitoreo es estable, pero todavía no hay evidencia de resultado comparada contra la línea base."], {
      observationCount: observations.length, pathwayCoverage, improvedMetricIds: [], openCriticalAnomalies
    });
  }

  if (baseline.monitoringPolicy.requireOwnerOutcomeReview && !input.ownerOutcomeReview) {
    return result("owner_review_pending", ["Falta la validación explícita del propietario sobre el resultado medido."], {
      observationCount: observations.length, pathwayCoverage,
      improvedMetricIds: outcomeEvidence.filter(item => item.meetsTarget).map(item => item.metricId)
    });
  }
  let ownerOutcomeReview = null;
  if (input.ownerOutcomeReview) {
    object(input.ownerOutcomeReview, "ownerOutcomeReview");
    exactKeys(input.ownerOutcomeReview, ["actorId","decision","reviewedAt","evidenceRefs"], "ownerOutcomeReview");
    const actorId = requireUuid(input.ownerOutcomeReview.actorId, "ownerOutcomeReview.actorId");
    if (actorId !== baseline.ownerActorId) fail("OWNER_ATTESTATION_MISMATCH", "La validación del resultado debe venir del propietario registrado.");
    ownerOutcomeReview = {
      actorId,
      decision: oneOf(input.ownerOutcomeReview.decision, new Set(["confirmed","contested"]), "ownerOutcomeReview.decision"),
      reviewedAt: dateTime(input.ownerOutcomeReview.reviewedAt, "ownerOutcomeReview.reviewedAt"),
      evidenceRefs: uniqueTexts(input.ownerOutcomeReview.evidenceRefs, "ownerOutcomeReview.evidenceRefs", 1, 20, 240)
    };
    if (Date.parse(ownerOutcomeReview.reviewedAt) > nowMs) fail("FUTURE_OWNER_REVIEW", "La validación del propietario no puede estar fechada en el futuro.");
  }
  const improvedMetricIds = outcomeEvidence.filter(item => item.meetsTarget).map(item => item.metricId);
  if (ownerOutcomeReview?.decision === "contested") {
    return result("human_review_required", ["El propietario no confirma la interpretación del resultado; requiere revisión humana."], {
      observationCount: observations.length, pathwayCoverage, improvedMetricIds, ownerOutcomeReview
    });
  }
  if (!improvedMetricIds.length) {
    return result("value_not_proven", ["Las mediciones están sustentadas, pero no demuestran que se alcanzó al menos un objetivo del baseline."], {
      observationCount: observations.length, pathwayCoverage, improvedMetricIds, ownerOutcomeReview
    });
  }
  return result("individual_value_validated", [], {
    observationCount: observations.length, pathwayCoverage, improvedMetricIds, ownerOutcomeReview, openCriticalAnomalies
  });
}

export function validateAgentAuthorizationGrant(input) {
  object(input, "agentAuthorizationGrant");
  exactKeys(input, [
    "schemaVersion","grantId","version","tenantId","baselineId","baselineVersion","agentId","serviceId","serviceVersion","status",
    "issuedByActorId","approvedByActorId","approvedAt","validFrom","expiresAt","scope","purposeCodes",
    "toolCodes","allowedActionLevels","actionGrants","requiredHumanRoles","limits","sharingPolicy",
    "revokedAt","revocationReason"
  ], "agentAuthorizationGrant");
  if (input.schemaVersion !== 1) fail("UNSUPPORTED_SCHEMA_VERSION", "Solo se admite Agent Authorization Grant v1.");
  const baselineId = code(input.baselineId, "grant.baselineId");
  const baselineVersion = positiveInteger(input.baselineVersion, "grant.baselineVersion");
  const status = oneOf(input.status, new Set(["pending","active","suspended","revoked"]), "grant.status");
  const issuedByActorId = requireUuid(input.issuedByActorId, "grant.issuedByActorId");
  const approvedByActorId = input.approvedByActorId == null ? null : requireUuid(input.approvedByActorId, "grant.approvedByActorId");
  const approvedAt = nullableDateTime(input.approvedAt, "grant.approvedAt");
  const validFrom = dateTime(input.validFrom, "grant.validFrom");
  const expiresAt = dateTime(input.expiresAt, "grant.expiresAt");
  if (Date.parse(validFrom) >= Date.parse(expiresAt)) fail("INVALID_GRANT_VALIDITY", "expiresAt debe ser posterior a validFrom.");
  if (status === "active" && (!approvedByActorId || !approvedAt || approvedByActorId === issuedByActorId)) {
    fail("GRANT_APPROVAL_SEPARATION_REQUIRED", "Un grant activo requiere aprobación humana de una identidad distinta a quien lo emitió.");
  }
  if (status !== "active" && status !== "pending" && !approvedByActorId) {
    fail("GRANT_APPROVER_REQUIRED", "La suspensión o revocación debe conservar la identidad del aprobador original.");
  }
  const revokedAt = nullableDateTime(input.revokedAt, "grant.revokedAt");
  const revocationReason = input.revocationReason == null ? null : text(input.revocationReason, "grant.revocationReason", 500);
  if (status === "revoked" && (!revokedAt || !revocationReason)) fail("GRANT_REVOCATION_REQUIRED", "La revocación requiere fecha y motivo.");
  if (status !== "revoked" && (revokedAt || revocationReason)) fail("UNEXPECTED_GRANT_REVOCATION", "Solo un grant revocado puede incluir datos de revocación.");

  object(input.scope, "grant.scope");
  exactKeys(input.scope, ["systemIds","pathwayIds","resourceTypes","dataClasses"], "grant.scope");
  const scope = {
    systemIds: uniqueCodes(input.scope.systemIds, "grant.scope.systemIds", null, 1, 40),
    pathwayIds: uniqueCodes(input.scope.pathwayIds, "grant.scope.pathwayIds", null, 1, 100),
    resourceTypes: uniqueCodes(input.scope.resourceTypes, "grant.scope.resourceTypes", null, 1, 50),
    dataClasses: uniqueCodes(input.scope.dataClasses, "grant.scope.dataClasses", OPERATING_DATA_CLASSES, 1, 50)
  };
  const purposeCodes = uniqueCodes(input.purposeCodes, "grant.purposeCodes", null, 1, 30);
  const toolCodes = uniqueCodes(input.toolCodes, "grant.toolCodes", null, 1, 30);
  const allowedActionLevels = array(input.allowedActionLevels, "grant.allowedActionLevels", 1, 6)
    .map((level, index) => oneOf(level, ACTION_LEVELS, "grant.allowedActionLevels[" + index + "]"));
  if (new Set(allowedActionLevels).size !== allowedActionLevels.length) fail("DUPLICATE_VALUE", "grant.allowedActionLevels no admite duplicados.");
  if (allowedActionLevels.some(level => !AGENT_DELEGABLE_ACTION_LEVELS.has(level))) fail("NON_DELEGABLE_ACTION_LEVEL", "L4 y L5 no se delegan a agentes en el grant v1.");
  const requiredHumanRoles = uniqueCodes(input.requiredHumanRoles, "grant.requiredHumanRoles", null, 0, 20);
  const actionGrants = array(input.actionGrants, "grant.actionGrants", 1, 50).map((item, index) => {
    const field = "grant.actionGrants[" + index + "]";
    object(item, field);
    exactKeys(item, ["actionCode","toolCode","actionLevel","purposeCode","resourceTypes"], field);
    const actionCode = code(item.actionCode, field + ".actionCode");
    const toolCode = code(item.toolCode, field + ".toolCode");
    const actionLevel = oneOf(item.actionLevel, ACTION_LEVELS, field + ".actionLevel");
    if (!AGENT_DELEGABLE_ACTION_LEVELS.has(actionLevel)) fail("NON_DELEGABLE_ACTION_LEVEL", field + " no puede delegar L4 ni L5.");
    const purposeCode = code(item.purposeCode, field + ".purposeCode");
    const resourceTypes = uniqueCodes(item.resourceTypes, field + ".resourceTypes", null, 1, 30);
    if (!toolCodes.includes(toolCode) || !allowedActionLevels.includes(actionLevel)
      || !purposeCodes.includes(purposeCode) || resourceTypes.some(type => !scope.resourceTypes.includes(type))) {
      fail("ACTION_GRANT_OUTSIDE_SCOPE", field + " excede el alcance explícito del grant.");
    }
    return { actionCode, toolCode, actionLevel, purposeCode, resourceTypes };
  });
  const actionKeys = actionGrants.map(item => [item.actionCode,item.toolCode,item.actionLevel,item.purposeCode].join("|"));
  if (new Set(actionKeys).size !== actionKeys.length) fail("DUPLICATE_ACTION_GRANT", "Un action grant no puede repetirse.");
  if (actionGrants.some(item => item.actionLevel === "L3") && requiredHumanRoles.length === 0) {
    fail("L3_APPROVAL_ROLE_REQUIRED", "L3 solo puede crear propuestas pendientes y requiere roles humanos de aprobación.");
  }
  if (actionGrants.some(item => ["L4","L5"].includes(item.actionLevel))) fail("NON_DELEGABLE_ACTION_LEVEL", "L4 y L5 no se delegan a agentes en el grant v1.");

  object(input.limits, "grant.limits");
  exactKeys(input.limits, ["maxToolCallsPerRun","maxCallsPerHour","maxRecordsPerRead","maxResultBytes"], "grant.limits");
  const limits = {
    maxToolCallsPerRun: boundedInteger(input.limits.maxToolCallsPerRun, "grant.limits.maxToolCallsPerRun", 1, 4),
    maxCallsPerHour: boundedInteger(input.limits.maxCallsPerHour, "grant.limits.maxCallsPerHour", 1, 120),
    maxRecordsPerRead: boundedInteger(input.limits.maxRecordsPerRead, "grant.limits.maxRecordsPerRead", 1, 250),
    maxResultBytes: boundedInteger(input.limits.maxResultBytes, "grant.limits.maxResultBytes", 1024, 16384)
  };
  object(input.sharingPolicy, "grant.sharingPolicy");
  exactKeys(input.sharingPolicy, ["crossTenantAccess","externalDisclosure","modelTraining"], "grant.sharingPolicy");
  if (booleanValue(input.sharingPolicy.crossTenantAccess, "grant.sharingPolicy.crossTenantAccess")
    || booleanValue(input.sharingPolicy.externalDisclosure, "grant.sharingPolicy.externalDisclosure")
    || booleanValue(input.sharingPolicy.modelTraining, "grant.sharingPolicy.modelTraining")) {
    fail("AGENT_GRANT_CANNOT_EXPAND_DATA_BOUNDARY", "Un grant de agente no concede acceso entre tenants, divulgación externa ni entrenamiento.");
  }
  return {
    schemaVersion: 1, grantId: code(input.grantId, "grant.grantId"), version: positiveInteger(input.version, "grant.version"),
    tenantId: requireTenantRef(input.tenantId, "grant.tenantId"), baselineId, baselineVersion,
    agentId: code(input.agentId, "grant.agentId"),
    serviceId: code(input.serviceId, "grant.serviceId"), serviceVersion: positiveInteger(input.serviceVersion, "grant.serviceVersion"),
    status, issuedByActorId, approvedByActorId, approvedAt, validFrom, expiresAt, scope, purposeCodes,
    toolCodes, allowedActionLevels, actionGrants, requiredHumanRoles, limits,
    sharingPolicy: { crossTenantAccess: false, externalDisclosure: false, modelTraining: false },
    revokedAt, revocationReason
  };
}

/**
 * Server-side preflight. authenticatedTenantId must come from authorizeScope,
 * never from an agent prompt, tool arguments or browser-provided tenant field.
 */
export function authorizeAgentOperation(input) {
  object(input, "agentAuthorizationRequest");
  exactKeys(input, [
    "grant","authenticatedTenantId","agentId","serviceId","serviceVersion","systemId","pathwayId",
    "resourceType","dataClass","purposeCode","toolCode","actionCode","actionLevel","now"
  ], "agentAuthorizationRequest");
  const grant = validateAgentAuthorizationGrant(input.grant);
  const now = dateTime(input.now, "authorization.now");
  const deny = (reasonCode, reason) => ({
    decision: "deny", reasonCode, reason, preflightOnly: true, runtimeEnforcementRequired: true,
    toolCallPermitted: false, businessSideEffectPermitted: false,
    requiresHumanApproval: false, canExecute: false
  });
  if (grant.status !== "active") return deny("GRANT_NOT_ACTIVE", "El grant no está activo.");
  if (Date.parse(now) < Date.parse(grant.validFrom)) return deny("GRANT_NOT_YET_VALID", "El grant todavía no entra en vigor.");
  if (!grant.approvedAt || Date.parse(now) < Date.parse(grant.approvedAt)) return deny("GRANT_NOT_APPROVED_YET", "La aprobación humana del grant todavía no es efectiva.");
  if (Date.parse(now) >= Date.parse(grant.expiresAt)) return deny("GRANT_EXPIRED", "El grant expiró.");
  if (input.authenticatedTenantId !== grant.tenantId) return deny("TENANT_SCOPE_MISMATCH", "La organización autenticada no coincide con el grant.");
  if (input.agentId !== grant.agentId || input.serviceId !== grant.serviceId || input.serviceVersion !== grant.serviceVersion) {
    return deny("AGENT_OR_SERVICE_MISMATCH", "El agente o la versión del servicio no coinciden con el grant.");
  }
  const request = {
    systemId: code(input.systemId, "request.systemId"),
    pathwayId: code(input.pathwayId, "request.pathwayId"),
    resourceType: code(input.resourceType, "request.resourceType"),
    dataClass: oneOf(input.dataClass, OPERATING_DATA_CLASSES, "request.dataClass"),
    purposeCode: code(input.purposeCode, "request.purposeCode"),
    toolCode: code(input.toolCode, "request.toolCode"),
    actionCode: code(input.actionCode, "request.actionCode"),
    actionLevel: oneOf(input.actionLevel, ACTION_LEVELS, "request.actionLevel")
  };
  if (!AGENT_DELEGABLE_ACTION_LEVELS.has(request.actionLevel)) return deny("NON_DELEGABLE_ACTION_LEVEL", "L4 y L5 no pueden ejecutarse mediante un agente.");
  if (!grant.scope.systemIds.includes(request.systemId) || !grant.scope.pathwayIds.includes(request.pathwayId)
    || !grant.scope.resourceTypes.includes(request.resourceType) || !grant.scope.dataClasses.includes(request.dataClass)
    || !grant.purposeCodes.includes(request.purposeCode) || !grant.toolCodes.includes(request.toolCode)
    || !grant.allowedActionLevels.includes(request.actionLevel)) {
    return deny("REQUEST_OUTSIDE_GRANT_SCOPE", "La solicitud excede el alcance de sistemas, datos, finalidad, herramienta o nivel autorizado.");
  }
  const approvedAction = grant.actionGrants.some(item =>
    item.actionCode === request.actionCode && item.toolCode === request.toolCode
    && item.actionLevel === request.actionLevel && item.purposeCode === request.purposeCode
    && item.resourceTypes.includes(request.resourceType)
  );
  if (!approvedAction) return deny("ACTION_NOT_ALLOWLISTED", "La acción exacta no aparece en el allowlist aprobado.");
  return {
    decision: "allow",
    preflightOnly: true,
    runtimeEnforcementRequired: true,
    reasonCode: "EXACT_GRANT_MATCH",
    reason: "Coinciden el tenant autenticado, el servicio versionado, el recurso, la finalidad, la herramienta y la acción.",
    toolCallPermitted: true,
    businessSideEffectPermitted: false,
    requiresHumanApproval: request.actionLevel === "L3",
    executionMode: request.actionLevel === "L3" ? "stage_pending_human_review" : request.actionLevel === "L2" ? "draft_only" : request.actionLevel === "L1" ? "read_and_analyze" : "metadata_only",
    canExecute: false,
    limits: grant.limits
  };
}

export function validateNetworkInterconnectionConsent(input) {
  object(input, "networkInterconnectionConsent");
  exactKeys(input, [
    "schemaVersion","consentId","version","status","initiatorTenantId","counterpartyTenantId",
    "serviceId","serviceVersion","purposeCode","direction","resourceTypes","dataClasses","fieldAllowlist",
    "initiatorApproval","counterpartyApproval","validFrom","expiresAt","maxRecordsPerExchange",
    "createdAt","revokedAt","revocationReason"
  ], "networkInterconnectionConsent");
  if (input.schemaVersion !== 1) fail("UNSUPPORTED_SCHEMA_VERSION", "Solo se admite Network Interconnection Consent v1.");
  const initiatorTenantId = requireTenantRef(input.initiatorTenantId, "consent.initiatorTenantId");
  const counterpartyTenantId = requireTenantRef(input.counterpartyTenantId, "consent.counterpartyTenantId");
  if (initiatorTenantId === counterpartyTenantId) fail("INTERCONNECTION_PARTICIPANTS_MUST_DIFFER", "La interconexión requiere dos organizaciones distintas.");
  const status = oneOf(input.status, new Set(["pending","active","suspended","revoked"]), "consent.status");
  const approval = (value, field) => {
    object(value, field);
    exactKeys(value, ["decision","approvedByActorId","approvedAt"], field);
    const decision = oneOf(value.decision, new Set(["pending","approved","rejected"]), field + ".decision");
    const approvedByActorId = value.approvedByActorId == null ? null : requireUuid(value.approvedByActorId, field + ".approvedByActorId");
    const approvedAt = nullableDateTime(value.approvedAt, field + ".approvedAt");
    if (decision === "approved" && (!approvedByActorId || !approvedAt)) fail("BILATERAL_APPROVAL_EVIDENCE_REQUIRED", field + " requiere identidad y fecha de aprobación.");
    if (decision !== "approved" && (approvedByActorId || approvedAt)) fail("UNEXPECTED_PARTICIPANT_APPROVAL", field + " no puede contener aprobación si la decisión no es approved.");
    return { decision, approvedByActorId, approvedAt };
  };
  const initiatorApproval = approval(input.initiatorApproval, "consent.initiatorApproval");
  const counterpartyApproval = approval(input.counterpartyApproval, "consent.counterpartyApproval");
  if (status === "active" && (initiatorApproval.decision !== "approved" || counterpartyApproval.decision !== "approved")) {
    fail("BILATERAL_CONSENT_REQUIRED", "Una interconexión activa requiere aprobación explícita de ambas organizaciones.");
  }
  if (initiatorApproval.decision === "approved" && counterpartyApproval.decision === "approved"
    && initiatorApproval.approvedByActorId === counterpartyApproval.approvedByActorId) {
    fail("BILATERAL_APPROVERS_MUST_DIFFER", "La aprobación de cada organización debe provenir de identidades distintas.");
  }
  if (initiatorApproval.decision === "rejected" || counterpartyApproval.decision === "rejected") {
    if (status === "active") fail("REJECTED_CONSENT_CANNOT_ACTIVATE", "Una aprobación rechazada bloquea la interconexión.");
  }
  const validFrom = dateTime(input.validFrom, "consent.validFrom");
  const expiresAt = dateTime(input.expiresAt, "consent.expiresAt");
  if (Date.parse(validFrom) >= Date.parse(expiresAt)) fail("INVALID_CONSENT_VALIDITY", "expiresAt debe ser posterior a validFrom.");
  const dataClasses = uniqueCodes(input.dataClasses, "consent.dataClasses", SHAREABLE_DATA_CLASSES, 1, 20);
  const revokedAt = nullableDateTime(input.revokedAt, "consent.revokedAt");
  const revocationReason = input.revocationReason == null ? null : text(input.revocationReason, "consent.revocationReason", 500);
  if (status === "revoked" && (!revokedAt || !revocationReason)) fail("CONSENT_REVOCATION_REQUIRED", "La revocación requiere fecha y motivo.");
  if (status !== "revoked" && (revokedAt || revocationReason)) fail("UNEXPECTED_CONSENT_REVOCATION", "Solo un consentimiento revocado puede incluir datos de revocación.");
  return {
    schemaVersion: 1,
    consentId: code(input.consentId, "consent.consentId"),
    version: positiveInteger(input.version, "consent.version"),
    status, initiatorTenantId, counterpartyTenantId,
    serviceId: code(input.serviceId, "consent.serviceId"),
    serviceVersion: positiveInteger(input.serviceVersion, "consent.serviceVersion"),
    purposeCode: code(input.purposeCode, "consent.purposeCode"),
    direction: oneOf(input.direction, INTERCONNECTION_DIRECTIONS, "consent.direction"),
    resourceTypes: uniqueCodes(input.resourceTypes, "consent.resourceTypes", null, 1, 40),
    dataClasses,
    fieldAllowlist: uniqueCodes(input.fieldAllowlist, "consent.fieldAllowlist", null, 1, 100),
    initiatorApproval, counterpartyApproval, validFrom, expiresAt,
    maxRecordsPerExchange: boundedInteger(input.maxRecordsPerExchange, "consent.maxRecordsPerExchange", 1, 1000),
    createdAt: dateTime(input.createdAt, "consent.createdAt"), revokedAt, revocationReason
  };
}

/**
 * Bilateral gate for a narrowly scoped projection. It never grants an agent
 * read access; each participating agent still needs its own tenant-local grant.
 */
export function evaluateNetworkInterconnectionGate(input) {
  object(input, "interconnectionRequest");
  exactKeys(input, ["consent","initiatorTrust","counterpartyTrust","request","now"], "interconnectionRequest");
  const consent = validateNetworkInterconnectionConsent(input.consent);
  const now = dateTime(input.now, "interconnection.now");
  const request = object(input.request, "interconnection.request");
  exactKeys(request, [
    "fromTenantId","toTenantId","serviceId","serviceVersion","purposeCode",
    "resourceType","dataClasses","fields"
  ], "interconnection.request");
  const deny = (reasonCode, reason) => ({
    decision: "deny", reasonCode, reason, transferPermitted: false,
    agentReadAccessGranted: false, requiresSeparateAgentGrant: true
  });
  if (input.initiatorTrust?.status !== "individual_value_validated"
    || input.initiatorTrust?.tenantId !== consent.initiatorTenantId) {
    return deny("INITIATOR_TRUST_NOT_VALIDATED", "La organización iniciadora todavía no ha validado el valor individual en su propia operación.");
  }
  if (input.counterpartyTrust?.status !== "individual_value_validated"
    || input.counterpartyTrust?.tenantId !== consent.counterpartyTenantId) {
    return deny("COUNTERPARTY_TRUST_NOT_VALIDATED", "La contraparte todavía no ha validado el valor individual en su propia operación.");
  }
  if (consent.status !== "active") return deny("CONSENT_NOT_ACTIVE", "El consentimiento bilateral no está activo.");
  if (Date.parse(now) < Date.parse(consent.validFrom) || Date.parse(now) >= Date.parse(consent.expiresAt)) {
    return deny("CONSENT_OUTSIDE_VALIDITY", "El consentimiento no está vigente en la fecha de intercambio.");
  }
  const fromTenantId = requireTenantRef(request.fromTenantId, "request.fromTenantId");
  const toTenantId = requireTenantRef(request.toTenantId, "request.toTenantId");
  const participantsMatch = (
    fromTenantId === consent.initiatorTenantId && toTenantId === consent.counterpartyTenantId
  ) || (
    fromTenantId === consent.counterpartyTenantId && toTenantId === consent.initiatorTenantId
  );
  const directionAllowed = participantsMatch && (
    consent.direction === "bidirectional"
    || (consent.direction === "initiator_to_counterparty" && fromTenantId === consent.initiatorTenantId)
    || (consent.direction === "counterparty_to_initiator" && fromTenantId === consent.counterpartyTenantId)
  );
  if (!directionAllowed) return deny("INTERCONNECTION_DIRECTION_DENIED", "El intercambio debe usar exactamente las dos organizaciones y la dirección autorizada.");
  if (request.serviceId !== consent.serviceId || request.serviceVersion !== consent.serviceVersion
    || request.purposeCode !== consent.purposeCode) {
    return deny("INTERCONNECTION_PURPOSE_MISMATCH", "El servicio versionado o la finalidad no coinciden con el consentimiento.");
  }
  const resourceType = code(request.resourceType, "request.resourceType");
  const dataClasses = uniqueCodes(request.dataClasses, "request.dataClasses", SHAREABLE_DATA_CLASSES, 1, 20);
  const fields = uniqueCodes(request.fields, "request.fields", null, 1, 100);
  const sensitiveFields = fields.filter(field => NON_SHAREABLE_FIELD_PATTERN.test(field));
  if (sensitiveFields.length) return deny("SENSITIVE_FIELD_NOT_SHAREABLE", "La proyección contiene campos privados o sensibles no admitidos: " + sensitiveFields.join(", "));
  if (!consent.resourceTypes.includes(resourceType)
    || dataClasses.some(item => !consent.dataClasses.includes(item))
    || fields.some(item => !consent.fieldAllowlist.includes(item))) {
    return deny("INTERCONNECTION_SCOPE_EXCEEDED", "El recurso, clase de datos o campo no está en la allowlist bilateral.");
  }
  return {
    decision: "allow", reasonCode: "BILATERAL_CONSENT_AND_TRUST_VALIDATED",
    reason: "Ambas organizaciones validaron su operación individual y el intercambio coincide con el consentimiento limitado.",
    transferPermitted: true, agentReadAccessGranted: false, requiresSeparateAgentGrant: true,
    consentId: consent.consentId, consentVersion: consent.version,
    maxRecordsPerExchange: consent.maxRecordsPerExchange,
    allowedFields: fields, allowedDataClasses: dataClasses, resourceType
  };
}
