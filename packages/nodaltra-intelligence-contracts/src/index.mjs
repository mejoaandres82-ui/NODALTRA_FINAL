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
  for (const field of ["tenantId","actorId"]) if (typeof input[field] !== "string" || !UUID.test(input[field])) fail("INVALID_IDENTIFIER", field + " debe ser UUID.");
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
    schemaVersion: 1, contextId: input.contextId, tenantId: input.tenantId, actorId: input.actorId,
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
