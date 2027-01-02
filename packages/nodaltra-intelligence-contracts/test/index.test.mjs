import test from "node:test";
import assert from "node:assert/strict";
import {
  validateServiceIntelligenceProfile,
  validateAgentDecisionContext,
  evaluateDecisionGate
} from "../src/index.mjs";

const profile = () => ({
  schemaVersion: 1,
  serviceId: "agro_storage",
  version: 1,
  lifecycleStatus: "research_pending",
  category: "storage",
  description: "Almacenamiento de cosecha para productores participantes.",
  providerRoles: ["warehouse_operator"],
  beneficiaryRoles: ["producer"],
  participantRoles: ["producer", "warehouse_operator"],
  economicActivityCodes: ["storage_agricultural_products"],
  productScope: ["maize_grain"],
  jurisdictionScope: { countryCodes: ["MX"], stateCodes: ["MX-QUE"], municipalityCodes: [], crossBorder: false },
  legalRuleRefs: [{ ruleId: "storage_authorization", jurisdictionCode: "MX-QUE", ruleVersion: 1 }],
  knowledgeSourceRefs: ["dof_source_001"],
  variables: [{
    variableId: "storage_capacity_t",
    description: "Capacidad útil de almacenamiento.",
    type: "quantitative",
    unit: "tonne",
    sourceMethod: "verified_facility_measurement",
    frequency: "on_change",
    validRange: { minimum: 0, maximum: 5000 },
    missingDataPolicy: "block",
    criticality: "critical",
    economicRelevance: true,
    regulatoryRelevance: true
  }, {
    variableId: "grain_condition",
    description: "Condición observada del grano al recibirlo.",
    type: "qualitative",
    unit: null,
    sourceMethod: "documented_inspection",
    frequency: "each_receipt",
    missingDataPolicy: "request_information",
    criticality: "high",
    economicRelevance: true,
    regulatoryRelevance: true
  }],
  pathwayRefs: ["intake", "storage", "release"],
  constraints: ["No aceptar producto sin identificación de lote."],
  actionLevels: ["L0", "L1", "L2"],
  approvalRequirements: [{ role: "operations_manager", actionLevel: "L3", reason: "La recepción crea un compromiso de custodia." }],
  successMetrics: ["loss_rate_pct", "turnaround_hours"],
  terminationConditions: ["Servicio suspendido por incumplimiento normativo."]
});

const context = (overrides = {}) => ({
  schemaVersion: 1,
  contextId: "decision_case_001",
  tenantId: "11111111-1111-4111-8111-111111111111",
  actorId: "22222222-2222-4222-8222-222222222222",
  service: { serviceId: "agro_storage", serviceVersion: 1, jurisdictionCode: "MX-QUE", operationDate: "2026-12-30" },
  objective: { objectiveCode: "reduce_postharvest_loss", description: "Reducir pérdidas poscosecha sin incumplir condiciones de almacenamiento.", metric: "loss_rate_pct", direction: "minimize", targetValue: 1.5, unit: "%", horizonDays: 90 },
  facts: [{ key: "storage_capacity_t", value: 800, unit: "tonne", classification: "documented", sourceIds: ["law_source"], observedAt: "2026-12-29T12:00:00Z" }],
  sources: [{
    sourceId: "law_source",
    authority: "Autoridad oficial",
    authorityTier: "A1_PRIMARY_LEGAL",
    canonicalUrl: "https://example.gob.mx/source",
    sha256: "a".repeat(64),
    sourceStatus: "verified",
    freshness: "fresh",
    publishedAt: "2026-01-01",
    effectiveFrom: "2026-01-01",
    effectiveTo: null,
    retrievedAt: "2026-12-30T12:00:00Z"
  }],
  legalAssessment: {
    status: "ALLOW",
    evaluatedAt: "2026-12-30T12:00:00Z",
    rulesetVersion: "mx-agro-2026.12",
    ruleRefs: [{ ruleId: "storage_authorization", version: 1, status: "approved", sourceIds: ["law_source"] }],
    missingFacts: [],
    blockingIssues: [],
    conditionsOutstanding: [],
    professionalReviewRequired: false
  },
  economicAssessment: {
    status: "complete",
    currencyCode: "MXN",
    calculationVersion: "agro-costs-v1",
    scenarios: [
      { scenarioId: "conservative", label: "Conservador", values: [{ metric: "net_benefit", value: 15000, unit: "MXN" }], assumptions: ["80% de utilización."] },
      { scenarioId: "central", label: "Central", values: [{ metric: "net_benefit", value: 22000, unit: "MXN" }], assumptions: ["90% de utilización."] },
      { scenarioId: "favorable", label: "Favorable", values: [{ metric: "net_benefit", value: 28000, unit: "MXN" }], assumptions: ["95% de utilización."] }
    ],
    missingInputs: [],
    assumptions: ["Los costes incluyen manejo y mantenimiento."]
  },
  requiredApprovals: [],
  allowedActionLevels: ["L0", "L1", "L2"],
  ...overrides
});

test("validates and normalizes a service profile with separate quantitative and qualitative variables", () => {
  const result = validateServiceIntelligenceProfile(profile());
  assert.equal(result.serviceId, "agro_storage");
  assert.equal(result.variables.length, 2);
  assert.equal(result.variables[0].unit, "tonne");
  assert.equal(result.variables[1].unit, null);
});

test("rejects a quantitative variable without an explicit unit", () => {
  const input = profile();
  input.variables[0].unit = null;
  assert.throws(() => validateServiceIntelligenceProfile(input), { code: "VARIABLE_UNIT_REQUIRED" });
});

test("rejects duplicate variables and unknown profile fields", () => {
  const duplicated = profile();
  duplicated.variables.push({ ...duplicated.variables[0] });
  assert.throws(() => validateServiceIntelligenceProfile(duplicated), { code: "DUPLICATE_VARIABLE" });
  const withUnknown = profile();
  withUnknown.autogeneratedLegalConclusion = true;
  assert.throws(() => validateServiceIntelligenceProfile(withUnknown), { code: "UNKNOWN_FIELD" });
});

test("a complete, sourced and allowed context is ready only for a human decision", () => {
  const result = evaluateDecisionGate(context());
  assert.equal(result.status, "ready_for_human_decision");
  assert.equal(result.canRecommend, true);
  assert.equal(result.canPrepare, true);
  assert.equal(result.canExecute, false);
});

test("BLOCK always dominates complete economics and all other positive signals", () => {
  const input = context();
  input.legalAssessment.status = "BLOCK";
  input.legalAssessment.blockingIssues = ["Permiso obligatorio no acreditado."];
  const result = evaluateDecisionGate(input);
  assert.equal(result.status, "blocked");
  assert.equal(result.canRecommend, false);
  assert.equal(result.canExecute, false);
});

test("UNKNOWN never becomes authorization", () => {
  const input = context();
  input.legalAssessment.status = "UNKNOWN";
  const result = evaluateDecisionGate(input);
  assert.equal(result.status, "review_required");
  assert.equal(result.canRecommend, false);
  assert.equal(result.canExecute, false);
});

test("stale primary legal evidence forces review even when upstream says ALLOW", () => {
  const input = context();
  input.sources[0].freshness = "stale";
  const result = evaluateDecisionGate(input);
  assert.equal(result.status, "review_required");
  assert.equal(result.canRecommend, false);
});

test("a source not effective on the operation date forces review", () => {
  const input = context();
  input.sources[0].effectiveFrom = "2027-01-01";
  const result = evaluateDecisionGate(input);
  assert.equal(result.status, "review_required");
});

test("partial economic analysis requests missing information instead of a recommendation", () => {
  const input = context();
  input.economicAssessment.status = "partial";
  input.economicAssessment.missingInputs = ["storage_energy_cost"];
  const result = evaluateDecisionGate(input);
  assert.equal(result.status, "needs_information");
  assert.equal(result.canRecommend, false);
  assert.equal(result.canExecute, false);
});

test("a pending approval blocks execution and is surfaced by role", () => {
  const input = context();
  input.requiredApprovals = [{ role: "legal_reviewer", reason: "Revisar autorización específica.", status: "pending" }];
  const result = evaluateDecisionGate(input);
  assert.equal(result.status, "awaiting_human_approval");
  assert.deepEqual(result.requiredHumanRoles, ["legal_reviewer"]);
  assert.equal(result.canExecute, false);
});

test("facts and legal rules cannot reference sources outside the evidence snapshot", () => {
  const input = context();
  input.legalAssessment.ruleRefs[0].sourceIds = ["missing_source"];
  assert.throws(() => validateAgentDecisionContext(input), { code: "UNKNOWN_RULE_SOURCE" });
});

test("rejects malformed tenant identifiers and implicit non-date operation dates", () => {
  const input = context();
  input.tenantId = "tenant-from-client";
  assert.throws(() => validateAgentDecisionContext(input), { code: "INVALID_IDENTIFIER" });
  const badDate = context();
  badDate.service.operationDate = "2026-02-31";
  assert.throws(() => validateAgentDecisionContext(badDate), { code: "INVALID_DATE" });
});

test("rejects non-boolean governance switches", () => {
  const badProfile = profile();
  badProfile.jurisdictionScope.crossBorder = "yes";
  assert.throws(() => validateServiceIntelligenceProfile(badProfile), { code: "INVALID_BOOLEAN" });
  const badContext = context();
  badContext.legalAssessment.professionalReviewRequired = "no";
  assert.throws(() => validateAgentDecisionContext(badContext), { code: "INVALID_BOOLEAN" });
});

test("a draft or rejected legal rule cannot support a positive legal outcome", () => {
  const input = context();
  input.legalAssessment.ruleRefs[0].status = "draft";
  const result = evaluateDecisionGate(input);
  assert.equal(result.status, "review_required");
  assert.equal(result.canRecommend, false);
});

test("evidence timestamps require a real calendar date and explicit timezone", () => {
  const impossibleDate = context();
  impossibleDate.facts[0].observedAt = "2026-02-31T12:00:00Z";
  assert.throws(() => validateAgentDecisionContext(impossibleDate), { code: "INVALID_DATE" });
  const localTime = context();
  localTime.facts[0].observedAt = "2026-12-29T12:00:00";
  assert.throws(() => validateAgentDecisionContext(localTime), { code: "INVALID_DATETIME" });
});
