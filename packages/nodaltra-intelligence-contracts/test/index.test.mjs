import test from "node:test";
import assert from "node:assert/strict";
import {
  validateServiceIntelligenceProfile,
  validateAgentDecisionContext,
  evaluateDecisionGate,
  validateOperatingSystemBaseline,
  validateOperationalMonitoringObservation,
  evaluateOperatingTrustReadiness,
  validateAgentAuthorizationGrant,
  authorizeAgentOperation,
  validateNetworkInterconnectionConsent,
  evaluateNetworkInterconnectionGate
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
  input.tenantId = "tenant id with spaces";
  assert.throws(() => validateAgentDecisionContext(input), { code: "INVALID_IDENTIFIER" });
  const badDate = context();
  badDate.service.operationDate = "2026-02-31";
  assert.throws(() => validateAgentDecisionContext(badDate), { code: "INVALID_DATE" });
});


test("agent decision context accepts the live NODALTRA tenant reference while keeping actor IDs as UUIDs", () => {
  const input = context({ tenantId: "tenant-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" });
  const normalized = validateAgentDecisionContext(input);
  assert.equal(normalized.tenantId, "tenant-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");
  assert.equal(normalized.actorId, input.actorId);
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


const trustOwnerId = "22222222-2222-4222-8222-222222222222";
const trustManagerId = "44444444-4444-4444-8444-444444444444";
const trustTenantId = "11111111-1111-4111-8111-111111111111";
const trustLocationId = "33333333-3333-4333-8333-333333333333";

const trustBaseline = ({
  tenantId = trustTenantId,
  locationId = trustLocationId,
  ownerActorId = trustOwnerId,
  baselineId = "qro_producer_baseline",
  consentStatus = "granted",
  status = "approved"
} = {}) => ({
  schemaVersion: 1,
  baselineId,
  version: 1,
  tenantId,
  locationId,
  ownerActorId,
  status,
  jurisdiction: { countryCode: "MX", stateCode: "MX-QUE", municipalityCode: "MX-QUE-014" },
  businessProfile: {
    industryCode: "agriculture",
    organizationType: "producer",
    activityCodes: ["crop_production", "wholesale_sale"]
  },
  systems: [{
    systemId: "farm_erp",
    systemType: "erp",
    displayName: "ERP productivo",
    ownerRole: "operations_owner",
    integrationMode: "api_read",
    accessMode: "read_only",
    credentialReference: "vault://qro/erp/readonly",
    sourceRefs: ["erp_api"],
    dataClasses: ["inventory_availability", "operational_metric"],
    criticality: "critical",
    expectedIntervalMinutes: 60,
    connectionStatus: "connected"
  }],
  pathways: [{
    pathwayId: "inventory_to_sale",
    activityCode: "inventory_reconciliation",
    displayName: "Inventario a venta",
    systemRefs: ["farm_erp"],
    participantRoles: ["producer", "warehouse_operator"],
    dataClasses: ["inventory_availability", "operational_metric"],
    criticality: "critical",
    expectedIntervalMinutes: 60,
    metrics: [{
      metricId: "loss_rate_pct",
      description: "Tasa de merma del inventario vendible",
      unit: "%",
      direction: "lower_is_better",
      baselineValue: 12,
      targetValue: 8,
      minimumValue: null,
      maximumValue: null,
      criticality: "high",
      measurementMethod: "weighed_lot_events"
    }],
    controlPoints: [{
      controlId: "lot_reconciliation",
      ownerRole: "operations_owner",
      requirement: "Conciliar volumen físico, disponibilidad y ledger del lote.",
      criticality: "critical"
    }]
  }],
  monitoringPolicy: {
    minimumObservationWindowDays: 7,
    minimumObservationsPerCriticalPathway: 3,
    freshnessSloMinutes: 4320,
    minimumDataCompletenessPercent: 95,
    minimumSourceAvailabilityPercent: 98,
    requireOwnerOutcomeReview: true
  },
  monitoringConsent: {
    status: consentStatus,
    grantedByActorId: consentStatus === "granted" ? ownerActorId : null,
    grantedAt: consentStatus === "granted" ? "2026-12-18T12:00:00Z" : null,
    purposeCodes: ["operational_monitoring", "service_improvement"],
    revokedAt: consentStatus === "revoked" ? "2026-12-29T12:00:00Z" : null,
    revocationReason: consentStatus === "revoked" ? "El propietario retiró el consentimiento." : null
  },
  dataPolicy: {
    permittedPurposes: ["operational_monitoring", "service_improvement"],
    permittedDataClasses: ["inventory_availability", "operational_metric", "product_catalog"],
    retentionPolicyRef: "tenant_ops_retention_v1",
    modelTrainingAllowed: false,
    crossTenantSharingAllowed: false
  },
  createdAt: "2026-12-18T11:00:00Z",
  approvedAt: status === "approved" ? "2026-12-18T12:05:00Z" : null,
  approvedByActorId: status === "approved" ? trustManagerId : null
});

const trustObservation = (observationId, day, baseline = trustBaseline(), overrides = {}) => ({
  schemaVersion: 1,
  observationId,
  baselineId: baseline.baselineId,
  baselineVersion: baseline.version,
  tenantId: baseline.tenantId,
  systemId: "farm_erp",
  pathwayId: "inventory_to_sale",
  sourceRef: "erp_api",
  observedAt: "2026-12-" + day + "T12:00:00Z",
  recordedAt: "2026-12-" + day + "T12:05:00Z",
  healthStatus: "healthy",
  dataCompletenessPercent: 99,
  sourceAvailabilityPercent: 100,
  metrics: [{
    metricId: "loss_rate_pct",
    value: 7.5,
    unit: "%",
    classification: "observed",
    observedAt: "2026-12-" + day + "T12:00:00Z",
    evidenceRefs: ["metric_evidence_" + observationId]
  }],
  anomalies: [],
  evidenceRefs: ["observation_evidence_" + observationId],
  ...overrides
});

const trustObservationSet = (baseline = trustBaseline()) => [
  trustObservation("obs_one", "20", baseline),
  trustObservation("obs_two", "24", baseline),
  trustObservation("obs_three", "28", baseline)
];

const trustOutcomeEvidence = (observationId = "obs_three", observedValue = 7.5) => ({
  metricId: "loss_rate_pct",
  baselineValue: 12,
  observedValue,
  unit: "%",
  observationId,
  evidenceRefs: ["observation_evidence_" + observationId, "metric_evidence_" + observationId],
  assessedByActorId: trustManagerId,
  assessedAt: "2026-12-29T13:00:00Z"
});

const trustOwnerReview = (baseline = trustBaseline(), decision = "confirmed") => ({
  actorId: baseline.ownerActorId,
  decision,
  reviewedAt: "2026-12-30T17:00:00Z",
  evidenceRefs: ["owner_validation_001"]
});

const trustNow = "2026-12-30T18:00:00Z";

test("operating baseline records existing systems and pathways with read-only integration and explicit owner consent", () => {
  const normalized = validateOperatingSystemBaseline(trustBaseline());
  assert.equal(normalized.systems[0].accessMode, "read_only");
  assert.equal(normalized.pathways[0].metrics[0].metricId, "loss_rate_pct");
  assert.equal(normalized.monitoringConsent.status, "granted");
  assert.equal(normalized.dataPolicy.crossTenantSharingAllowed, false);
  assert.equal(normalized.dataPolicy.modelTrainingAllowed, false);
});

test("geospatial site requiere bbox acotado, confirmación del propietario y disclosure explícito a Copernicus", () => {
  const baseline = trustBaseline();
  baseline.systems.push({
    systemId: "copernicus_public_search", systemType: "government_portal", displayName: "Copernicus STAC",
    ownerRole: "operations_owner", integrationMode: "public_api_read", accessMode: "read_only",
    credentialReference: null, sourceRefs: ["copernicus_stac"], dataClasses: ["geospatial_location"],
    criticality: "high", expectedIntervalMinutes: 1440, connectionStatus: "owner_confirmed"
  });
  baseline.monitoringConsent.purposeCodes.push("geospatial_catalog_search");
  baseline.dataPolicy.permittedPurposes.push("geospatial_catalog_search");
  baseline.dataPolicy.permittedDataClasses.push("geospatial_location");
  baseline.geospatialSites = [{
    siteId: "qro_field_01", displayName: "Parcela El Marqués", bbox: [-100.4,20.5,-100.3,20.6],
    providerIds: ["copernicus_stac"], purposeCode: "geospatial_catalog_search",
    externalDisclosureAcknowledged: true, confirmedByActorId: baseline.ownerActorId, confirmedAt: "2026-12-30T12:00:00Z"
  }];
  const normalized = validateOperatingSystemBaseline(baseline);
  assert.deepEqual(normalized.geospatialSites[0].bbox, [-100.4,20.5,-100.3,20.6]);
  assert.equal(normalized.geospatialSites[0].externalDisclosureAcknowledged, true);
});

test("geospatial sites reject missing external disclosure and unregistered Copernicus systems", () => {
  const baseline = trustBaseline();
  baseline.systems.push({
    systemId: "copernicus_public_search", systemType: "government_portal", displayName: "Copernicus STAC",
    ownerRole: "operations_owner", integrationMode: "public_api_read", accessMode: "read_only",
    credentialReference: null, sourceRefs: ["copernicus_stac"], dataClasses: ["geospatial_location"],
    criticality: "high", expectedIntervalMinutes: 1440, connectionStatus: "owner_confirmed"
  });
  baseline.monitoringConsent.purposeCodes.push("geospatial_catalog_search");
  baseline.dataPolicy.permittedPurposes.push("geospatial_catalog_search");
  baseline.dataPolicy.permittedDataClasses.push("geospatial_location");
  baseline.geospatialSites = [{
    siteId: "qro_field_01", displayName: "Parcela El Marqués", bbox: [-100.4,20.5,-100.3,20.6],
    providerIds: ["copernicus_stac"], purposeCode: "geospatial_catalog_search",
    externalDisclosureAcknowledged: false, confirmedByActorId: baseline.ownerActorId, confirmedAt: "2026-12-30T12:00:00Z"
  }];
  assert.throws(() => validateOperatingSystemBaseline(baseline), { code: "GEOSPATIAL_SITE_EXTERNAL_DISCLOSURE_REQUIRED" });
  const unregistered = trustBaseline();
  unregistered.monitoringConsent.purposeCodes.push("geospatial_catalog_search");
  unregistered.dataPolicy.permittedPurposes.push("geospatial_catalog_search");
  unregistered.dataPolicy.permittedDataClasses.push("geospatial_location");
  unregistered.geospatialSites = baseline.geospatialSites.map(site => ({ ...site, externalDisclosureAcknowledged: true }));
  assert.throws(() => validateOperatingSystemBaseline(unregistered), { code: "COPERNICUS_PUBLIC_SYSTEM_REQUIRED" });
});
test("operating baseline rejects write connectors, raw credentials, unconsented monitoring and cross-tenant reuse", () => {
  const writeAccess = trustBaseline();
  writeAccess.systems[0].accessMode = "read_write";
  assert.throws(() => validateOperatingSystemBaseline(writeAccess), { code: "READ_ONLY_BASELINE_REQUIRED" });

  const rawCredential = trustBaseline();
  rawCredential.systems[0].credentialReference = "Bearer secret-token";
  assert.throws(() => validateOperatingSystemBaseline(rawCredential), { code: "CREDENTIAL_REFERENCE_ONLY" });

  const noCredential = trustBaseline();
  noCredential.systems[0].credentialReference = null;
  assert.throws(() => validateOperatingSystemBaseline(noCredential), { code: "CREDENTIAL_REFERENCE_REQUIRED" });

  const crossTenant = trustBaseline();
  crossTenant.dataPolicy.crossTenantSharingAllowed = true;
  assert.throws(() => validateOperatingSystemBaseline(crossTenant), { code: "CROSS_TENANT_SHARING_REQUIRES_BILATERAL_CONSENT" });

  const training = trustBaseline();
  training.dataPolicy.modelTrainingAllowed = true;
  assert.throws(() => validateOperatingSystemBaseline(training), { code: "MODEL_TRAINING_NOT_AUTHORIZED" });

  const unconsented = trustBaseline({ consentStatus: "not_granted" });
  assert.throws(() => validateOperatingSystemBaseline(unconsented), { code: "BASELINE_APPROVAL_AND_CONSENT_REQUIRED" });
});

test("monitoring observations must match the exact owner-approved tenant, system, pathway, source and metric units", () => {
  const baseline = trustBaseline();
  const observation = trustObservation("obs_one", "20", baseline);
  assert.equal(validateOperationalMonitoringObservation(observation, baseline).healthStatus, "healthy");

  const wrongTenant = { ...observation, tenantId: "55555555-5555-4555-8555-555555555555" };
  assert.throws(() => validateOperationalMonitoringObservation(wrongTenant, baseline), { code: "OBSERVATION_TENANT_MISMATCH" });

  const wrongSource = { ...observation, sourceRef: "unregistered_source" };
  assert.throws(() => validateOperationalMonitoringObservation(wrongSource, baseline), { code: "OBSERVATION_SOURCE_NOT_REGISTERED" });

  const wrongUnit = { ...observation, metrics: [{ ...observation.metrics[0], unit: "kg" }] };
  assert.throws(() => validateOperationalMonitoringObservation(wrongUnit, baseline), { code: "OBSERVATION_METRIC_UNIT_MISMATCH" });
});

test("monitoring observations support bounded categorical and text values while preserving numeric-only outcome evaluation", () => {
  const baseline = trustBaseline();
  const pathway = baseline.pathways[0];
  pathway.metrics.push(
    {
      metricId:"maize_phenological_stage",
      description:"Etapa fenológica de maíz observada en campo.",
      unit:"stage_code",
      direction:"observe_only",
      valueType:"category",
      allowedValues:["VE","V1","V2","VT","R1","R2","R3","R4","R5","R6"],
      baselineValue:null,targetValue:null,minimumValue:null,maximumValue:null,
      criticality:"high",measurementMethod:"Field scouting with an identified observer."
    },
    {
      metricId:"bovine_cohort_reference",
      description:"Identificador de cohorte pecuaria.",
      unit:"cohort_ref",
      direction:"observe_only",
      valueType:"text",
      allowedValues:[],
      baselineValue:null,targetValue:null,minimumValue:null,maximumValue:null,
      criticality:"medium",measurementMethod:"Owner-maintained batch or cohort register."
    },
    {
      metricId:"maize_stand_count",
      description:"Número de plantas vivas dentro de una muestra medida.",
      unit:"plants",
      direction:"observe_only",
      valueType:"number",
      allowedValues:[],
      baselineValue:null,targetValue:null,minimumValue:null,maximumValue:null,
      criticality:"medium",measurementMethod:"Count all living plants inside the measured sample area."
    }
  );
  const observation = {
    ...trustObservation("obs_typed","20",baseline),
    metrics:[
      {metricId:"maize_phenological_stage",value:"R1",unit:"stage_code",classification:"observed",observedAt:"2026-12-20T12:00:00Z",evidenceRefs:["field_scout_001"]},
      {metricId:"bovine_cohort_reference",value:"QRO-LOT-2026-08",unit:"cohort_ref",classification:"declared",observedAt:"2026-12-20T12:00:00Z",evidenceRefs:["herd_register_001"]},
      {metricId:"maize_stand_count",value:84,unit:"plants",classification:"observed",observedAt:"2026-12-20T12:00:00Z",evidenceRefs:["sample_001"]}
    ]
  };
  const normalizedBaseline = validateOperatingSystemBaseline(baseline);
  const normalizedObservation = validateOperationalMonitoringObservation(observation,normalizedBaseline);
  assert.equal(normalizedObservation.metrics[0].value,"R1");
  assert.equal(normalizedObservation.metrics[1].value,"QRO-LOT-2026-08");
  assert.equal(normalizedObservation.metrics[2].value,84);

  const invalidCategory = {
    ...observation,
    metrics:[{...observation.metrics[0],value:"R7"}]
  };
  assert.throws(
    () => validateOperationalMonitoringObservation(invalidCategory,normalizedBaseline),
    {code:"OBSERVATION_METRIC_VALUE_NOT_ALLOWED"}
  );
  const invalidText = {
    ...observation,
    metrics:[{...observation.metrics[1],value:""}]
  };
  assert.throws(
    () => validateOperationalMonitoringObservation(invalidText,normalizedBaseline),
    {code:"INVALID_TEXT"}
  );
  const invalidNumeric = {
    ...observation,
    metrics:[{...observation.metrics[2],value:"eighty-four"}]
  };
  assert.throws(
    () => validateOperationalMonitoringObservation(invalidNumeric,normalizedBaseline),
    {code:"INVALID_NUMBER"}
  );
});

test("outcome assessment cannot treat observe-only or categorical readings as target improvements", () => {
  const baseline = trustBaseline();
  baseline.pathways[0].metrics.push({
    metricId:"maize_phenological_stage",
    description:"Etapa fenológica de maíz observada en campo.",
    unit:"stage_code",direction:"observe_only",valueType:"category",
    allowedValues:["VE","V1","VT","R1","R2","R3","R4","R5","R6"],
    baselineValue:null,targetValue:null,minimumValue:null,maximumValue:null,
    criticality:"medium",measurementMethod:"Field scouting."
  });
  const observations = trustObservationSet(baseline);
  observations[2].metrics.push({
    metricId:"maize_phenological_stage",value:"R1",unit:"stage_code",
    classification:"observed",observedAt:"2026-12-28T12:00:00Z",evidenceRefs:["stage_sample_001"]
  });
  assert.throws(
    () => evaluateOperatingTrustReadiness({
      baseline,observations,
      outcomeEvidence:[{
        metricId:"maize_phenological_stage",baselineValue:0,observedValue:1,unit:"stage_code",
        observationId:"obs_three",evidenceRefs:["stage_sample_001"],
        assessedByActorId:trustManagerId,assessedAt:"2026-12-29T13:00:00Z"
      }],
      ownerOutcomeReview:trustOwnerReview(baseline),
      now:trustNow
    }),
    {code:"OUTCOME_METRIC_NOT_COMPARABLE"}
  );
});

test("individual trust requires a sufficient healthy observation window, measured improvement and owner confirmation", () => {
  const baseline = trustBaseline();
  const observations = trustObservationSet(baseline);
  const readiness = evaluateOperatingTrustReadiness({
    baseline,
    observations,
    outcomeEvidence: [trustOutcomeEvidence()],
    ownerOutcomeReview: trustOwnerReview(baseline),
    now: trustNow
  });
  assert.equal(readiness.status, "individual_value_validated");
  assert.equal(readiness.individualValueValidated, true);
  assert.equal(readiness.mayStartInterconnectionReview, true);
  assert.equal(readiness.crossTenantAccessGranted, false);
  assert.deepEqual(readiness.improvedMetricIds, ["loss_rate_pct"]);
});

test("trust readiness stays in read-only monitoring when the observation window is incomplete", () => {
  const baseline = trustBaseline();
  const readiness = evaluateOperatingTrustReadiness({
    baseline,
    observations: trustObservationSet(baseline).slice(0, 2),
    outcomeEvidence: [trustOutcomeEvidence()],
    ownerOutcomeReview: trustOwnerReview(baseline),
    now: trustNow
  });
  assert.equal(readiness.status, "read_only_monitoring");
  assert.equal(readiness.individualValueValidated, false);
  assert.equal(readiness.crossTenantAccessGranted, false);
});


test("a sufficient pathway sample without a critical metric sample is not sufficient monitoring", () => {
  const baseline = trustBaseline();
  const observations = trustObservationSet(baseline).map(observation => ({
    ...observation, metrics: []
  }));
  const readiness = evaluateOperatingTrustReadiness({
    baseline, observations, outcomeEvidence: [],
    now: trustNow
  });
  assert.equal(readiness.status, "read_only_monitoring");
  assert.deepEqual(readiness.missingMetrics, ["inventory_to_sale.loss_rate_pct"]);
});

test("stale monitoring and unresolved critical anomalies block trust readiness", () => {
  const baseline = trustBaseline();
  const observations = trustObservationSet(baseline);
  observations[2] = trustObservation("obs_three", "28", baseline, {
    healthStatus: "degraded",
    anomalies: [{
      code: "stock_reconciliation_failed",
      severity: "critical",
      status: "open",
      summary: "El volumen físico no coincide con el inventario.",
      evidenceRefs: ["anomaly_evidence_001"]
    }]
  });
  const readiness = evaluateOperatingTrustReadiness({
    baseline, observations, outcomeEvidence: [trustOutcomeEvidence()],
    ownerOutcomeReview: trustOwnerReview(baseline), now: trustNow
  });
  assert.equal(readiness.status, "monitoring_degraded");
  assert.equal(readiness.individualValueValidated, false);
  assert.equal(readiness.crossTenantAccessGranted, false);
});


test("fresh ingestion timestamps do not disguise stale source observations", () => {
  const baseline = trustBaseline();
  const observations = [
    trustObservation("old_one", "01", baseline, { recordedAt: "2026-12-28T12:05:00Z" }),
    trustObservation("old_two", "05", baseline, { recordedAt: "2026-12-28T12:05:00Z" }),
    trustObservation("old_three", "10", baseline, { recordedAt: "2026-12-28T12:05:00Z" })
  ];
  const readiness = evaluateOperatingTrustReadiness({
    baseline, observations,
    outcomeEvidence: [trustOutcomeEvidence("old_three")],
    ownerOutcomeReview: trustOwnerReview(baseline),
    now: trustNow
  });
  assert.equal(readiness.status, "monitoring_degraded");
  assert.equal(readiness.degradedPathways.includes("inventory_to_sale"), true);
});

test("a later resolved anomaly closes an earlier immutable critical anomaly observation", () => {
  const baseline = trustBaseline();
  const observations = trustObservationSet(baseline);
  observations[0] = trustObservation("obs_one", "20", baseline, {
    anomalies: [{
      code: "stock_reconciliation_failed",
      severity: "critical",
      status: "open",
      summary: "No coincide el volumen del lote.",
      evidenceRefs: ["anomaly_open_evidence"]
    }]
  });
  observations[2] = trustObservation("obs_three", "28", baseline, {
    anomalies: [{
      code: "stock_reconciliation_failed",
      severity: "critical",
      status: "resolved",
      summary: "La diferencia se corrigió y verificó.",
      evidenceRefs: ["anomaly_resolution_evidence"]
    }]
  });
  const readiness = evaluateOperatingTrustReadiness({
    baseline, observations, outcomeEvidence: [trustOutcomeEvidence()],
    ownerOutcomeReview: trustOwnerReview(baseline), now: trustNow
  });
  assert.equal(readiness.status, "individual_value_validated");
  assert.deepEqual(readiness.openCriticalAnomalies, []);
});

test("monitoring consent cannot authorize purposes outside the owner-approved data policy", () => {
  const baseline = trustBaseline();
  baseline.monitoringConsent.purposeCodes.push("external_marketing");
  assert.throws(() => validateOperatingSystemBaseline(baseline), { code: "CONSENT_PURPOSE_OUTSIDE_DATA_POLICY" });
});

test("owner outcome review is mandatory and a contested result cannot establish trust", () => {
  const baseline = trustBaseline();
  const observations = trustObservationSet(baseline);
  const pending = evaluateOperatingTrustReadiness({
    baseline, observations, outcomeEvidence: [trustOutcomeEvidence()],
    now: trustNow
  });
  assert.equal(pending.status, "owner_review_pending");

  const contested = evaluateOperatingTrustReadiness({
    baseline, observations, outcomeEvidence: [trustOutcomeEvidence()],
    ownerOutcomeReview: trustOwnerReview(baseline, "contested"), now: trustNow
  });
  assert.equal(contested.status, "human_review_required");
  assert.equal(contested.individualValueValidated, false);
});

test("unproven or out-of-scope outcomes never count as individual value improvement", () => {
  const baseline = trustBaseline();
  const observations = trustObservationSet(baseline);
  observations[2].metrics[0].value = 10;
  const noImprovement = evaluateOperatingTrustReadiness({
    baseline, observations, outcomeEvidence: [trustOutcomeEvidence("obs_three", 10)],
    ownerOutcomeReview: trustOwnerReview(baseline), now: trustNow
  });
  assert.equal(noImprovement.status, "value_not_proven");
  assert.equal(noImprovement.individualValueValidated, false);

  const unsupportedObservations = trustObservationSet(baseline);
  const unsupportedOutcome = trustOutcomeEvidence();
  unsupportedOutcome.evidenceRefs = ["unrelated_document"];
  assert.throws(() => evaluateOperatingTrustReadiness({
    baseline, observations: unsupportedObservations, outcomeEvidence: [unsupportedOutcome],
    ownerOutcomeReview: trustOwnerReview(baseline), now: trustNow
  }), { code: "OUTCOME_EVIDENCE_NOT_LINKED" });
});

const trustAgentGrant = (overrides = {}) => ({
  schemaVersion: 1,
  grantId: "producer_monitoring_read",
  version: 1,
  tenantId: trustTenantId,
  baselineId: "producer_operating_baseline",
  baselineVersion: 4,
  agentId: "inventory_availability",
  serviceId: "agro_inventory_monitoring",
  serviceVersion: 1,
  status: "active",
  issuedByActorId: trustOwnerId,
  approvedByActorId: trustManagerId,
  approvedAt: "2026-12-18T12:10:00Z",
  validFrom: "2026-12-18T12:15:00Z",
  expiresAt: "2027-01-18T12:15:00Z",
  scope: {
    systemIds: ["farm_erp"],
    pathwayIds: ["inventory_to_sale"],
    resourceTypes: ["lot_inventory_summary"],
    dataClasses: ["inventory_availability"]
  },
  purposeCodes: ["operational_monitoring"],
  toolCodes: ["get_inventory_snapshot", "prepare_restock_proposal"],
  allowedActionLevels: ["L1", "L2", "L3"],
  actionGrants: [
    { actionCode: "inventory_read", toolCode: "get_inventory_snapshot", actionLevel: "L1", purposeCode: "operational_monitoring", resourceTypes: ["lot_inventory_summary"] },
    { actionCode: "restock_recommend", toolCode: "prepare_restock_proposal", actionLevel: "L2", purposeCode: "operational_monitoring", resourceTypes: ["lot_inventory_summary"] },
    { actionCode: "restock_proposal_stage", toolCode: "prepare_restock_proposal", actionLevel: "L3", purposeCode: "operational_monitoring", resourceTypes: ["lot_inventory_summary"] }
  ],
  requiredHumanRoles: ["inventory_manager"],
  limits: { maxToolCallsPerRun: 4, maxCallsPerHour: 20, maxRecordsPerRead: 50, maxResultBytes: 8192 },
  sharingPolicy: { crossTenantAccess: false, externalDisclosure: false, modelTraining: false },
  revokedAt: null,
  revocationReason: null,
  ...overrides
});

const agentRequest = (overrides = {}) => ({
  grant: trustAgentGrant(),
  authenticatedTenantId: trustTenantId,
  agentId: "inventory_availability",
  serviceId: "agro_inventory_monitoring",
  serviceVersion: 1,
  systemId: "farm_erp",
  pathwayId: "inventory_to_sale",
  resourceType: "lot_inventory_summary",
  dataClass: "inventory_availability",
  purposeCode: "operational_monitoring",
  toolCode: "get_inventory_snapshot",
  actionCode: "inventory_read",
  actionLevel: "L1",
  now: "2026-12-30T18:00:00Z",
  ...overrides
});

test("agent grants allow only the exact tenant-local read action and never authorize a business side effect", () => {
  const grant = validateAgentAuthorizationGrant(trustAgentGrant());
  assert.equal(grant.status, "active");
  const result = authorizeAgentOperation(agentRequest());
  assert.equal(result.decision, "allow");
  assert.equal(result.toolCallPermitted, true);
  assert.equal(result.businessSideEffectPermitted, false);
  assert.equal(result.canExecute, false);
  assert.equal(result.preflightOnly, true);
  assert.equal(result.runtimeEnforcementRequired, true);
});

test("agent grants deny another tenant, unlisted purpose, expired grants and non-delegable actions", () => {
  const wrongTenant = authorizeAgentOperation(agentRequest({
    authenticatedTenantId: "55555555-5555-4555-8555-555555555555"
  }));
  assert.equal(wrongTenant.decision, "deny");
  assert.equal(wrongTenant.reasonCode, "TENANT_SCOPE_MISMATCH");

  const wrongPurpose = authorizeAgentOperation(agentRequest({ purposeCode: "external_marketing" }));
  assert.equal(wrongPurpose.decision, "deny");
  assert.equal(wrongPurpose.reasonCode, "REQUEST_OUTSIDE_GRANT_SCOPE");

  const expired = authorizeAgentOperation(agentRequest({
    now: "2027-02-01T00:00:00Z"
  }));
  assert.equal(expired.decision, "deny");
  assert.equal(expired.reasonCode, "GRANT_EXPIRED");

  const l4Grant = trustAgentGrant({
    allowedActionLevels: ["L4"],
    actionGrants: [{
      actionCode: "publish_offer", toolCode: "prepare_restock_proposal",
      actionLevel: "L4", purposeCode: "operational_monitoring", resourceTypes: ["lot_inventory_summary"]
    }]
  });
  assert.throws(() => validateAgentAuthorizationGrant(l4Grant), { code: "NON_DELEGABLE_ACTION_LEVEL" });
});

test("L3 agent work can stage only a proposal awaiting a human decision", () => {
  const result = authorizeAgentOperation(agentRequest({
    toolCode: "prepare_restock_proposal",
    actionCode: "restock_proposal_stage",
    actionLevel: "L3"
  }));
  assert.equal(result.decision, "allow");
  assert.equal(result.requiresHumanApproval, true);
  assert.equal(result.executionMode, "stage_pending_human_review");
  assert.equal(result.businessSideEffectPermitted, false);
  assert.equal(result.canExecute, false);
});

test("agent authorization requires maker-checker approval and a current approval timestamp", () => {
  const sameActor = trustAgentGrant({ approvedByActorId: trustOwnerId });
  assert.throws(() => validateAgentAuthorizationGrant(sameActor), { code: "GRANT_APPROVAL_SEPARATION_REQUIRED" });

  const futureApproval = authorizeAgentOperation(agentRequest({
    grant: trustAgentGrant({ approvedAt: "2027-01-01T00:00:00Z" })
  }));
  assert.equal(futureApproval.decision, "deny");
  assert.equal(futureApproval.reasonCode, "GRANT_NOT_APPROVED_YET");
});

const trustCounterparty = {
  tenantId: "55555555-5555-4555-8555-555555555555",
  locationId: "88888888-8888-4888-8888-888888888888",
  ownerActorId: "77777777-7777-4777-8777-777777777777",
  baselineId: "buyer_operations_baseline"
};

const trustCounterpartyReadiness = () => {
  const baseline = trustBaseline(trustCounterparty);
  return evaluateOperatingTrustReadiness({
    baseline, observations: trustObservationSet(baseline), outcomeEvidence: [trustOutcomeEvidence()],
    ownerOutcomeReview: trustOwnerReview(baseline), now: trustNow
  });
};

const networkConsent = (overrides = {}) => ({
  schemaVersion: 1,
  consentId: "buyer_producer_inventory_exchange",
  version: 1,
  status: "active",
  initiatorTenantId: trustTenantId,
  counterpartyTenantId: trustCounterparty.tenantId,
  serviceId: "agro_inventory_monitoring",
  serviceVersion: 1,
  purposeCode: "buyer_supply_validation",
  direction: "initiator_to_counterparty",
  resourceTypes: ["product_availability"],
  dataClasses: ["inventory_availability", "product_catalog"],
  fieldAllowlist: ["product_code", "available_quantity", "unit_code"],
  initiatorApproval: {
    decision: "approved", approvedByActorId: trustOwnerId, approvedAt: "2026-12-20T12:00:00Z"
  },
  counterpartyApproval: {
    decision: "approved", approvedByActorId: trustCounterparty.ownerActorId, approvedAt: "2026-12-20T12:30:00Z"
  },
  validFrom: "2026-12-21T00:00:00Z",
  expiresAt: "2027-01-21T00:00:00Z",
  maxRecordsPerExchange: 100,
  createdAt: "2026-12-20T11:00:00Z",
  revokedAt: null,
  revocationReason: null,
  ...overrides
});

const interconnectionRequest = (overrides = {}) => ({
  consent: networkConsent(),
  initiatorTrust: evaluateOperatingTrustReadiness({
    baseline: trustBaseline(),
    observations: trustObservationSet(),
    outcomeEvidence: [trustOutcomeEvidence()],
    ownerOutcomeReview: trustOwnerReview(),
    now: trustNow
  }),
  counterpartyTrust: trustCounterpartyReadiness(),
  request: {
    fromTenantId: trustTenantId,
    toTenantId: trustCounterparty.tenantId,
    serviceId: "agro_inventory_monitoring",
    serviceVersion: 1,
    purposeCode: "buyer_supply_validation",
    resourceType: "product_availability",
    dataClasses: ["inventory_availability"],
    fields: ["available_quantity"]
  },
  now: trustNow,
  ...overrides
});

test("interconnection requires two individually validated organizations and an active bilateral consent", () => {
  const consent = validateNetworkInterconnectionConsent(networkConsent());
  assert.equal(consent.status, "active");
  const result = evaluateNetworkInterconnectionGate(interconnectionRequest());
  assert.equal(result.decision, "allow");
  assert.equal(result.transferPermitted, true);
  assert.equal(result.agentReadAccessGranted, false);
  assert.equal(result.requiresSeparateAgentGrant, true);
  assert.deepEqual(result.allowedFields, ["available_quantity"]);
});

test("interconnection denies before bilateral trust, on expired consent, direction mismatch or field escalation", () => {
  const untrusted = evaluateNetworkInterconnectionGate(interconnectionRequest({
    counterpartyTrust: { tenantId: trustCounterparty.tenantId, status: "read_only_monitoring" }
  }));
  assert.equal(untrusted.decision, "deny");
  assert.equal(untrusted.reasonCode, "COUNTERPARTY_TRUST_NOT_VALIDATED");

  const expired = evaluateNetworkInterconnectionGate(interconnectionRequest({
    now: "2027-02-01T00:00:00Z"
  }));
  assert.equal(expired.decision, "deny");
  assert.equal(expired.reasonCode, "CONSENT_OUTSIDE_VALIDITY");

  const fieldEscalation = evaluateNetworkInterconnectionGate(interconnectionRequest({
    request: { ...interconnectionRequest().request, fields: ["full_ledger_record"] }
  }));
  assert.equal(fieldEscalation.decision, "deny");
  assert.equal(fieldEscalation.reasonCode, "SENSITIVE_FIELD_NOT_SHAREABLE");
});


test("bidirectional consent cannot be used to exchange data with a third organization", () => {
  const result = evaluateNetworkInterconnectionGate(interconnectionRequest({
    consent: networkConsent({ direction: "bidirectional" }),
    request: {
      ...interconnectionRequest().request,
      fromTenantId: "99999999-9999-4999-8999-999999999999",
      toTenantId: trustCounterparty.tenantId
    }
  }));
  assert.equal(result.decision, "deny");
  assert.equal(result.reasonCode, "INTERCONNECTION_DIRECTION_DENIED");
});

test("bilateral field allowlists still reject personal and credential data classes by field name", () => {
  const consent = networkConsent({
    fieldAllowlist: ["producer_email"]
  });
  const request = interconnectionRequest({
    consent,
    request: { ...interconnectionRequest().request, fields: ["producer_email"] }
  });
  const result = evaluateNetworkInterconnectionGate(request);
  assert.equal(result.decision, "deny");
  assert.equal(result.reasonCode, "SENSITIVE_FIELD_NOT_SHAREABLE");
});

test("bilateral consent rejects the same person approving for both organizations", () => {
  const consent = networkConsent({
    counterpartyApproval: {
      decision: "approved", approvedByActorId: trustOwnerId, approvedAt: "2026-12-20T12:30:00Z"
    }
  });
  assert.throws(() => validateNetworkInterconnectionConsent(consent), { code: "BILATERAL_APPROVERS_MUST_DIFFER" });
});

test("operating-system and network contracts accept NODALTRA prefixed tenant and location identifiers", () => {
  const tenantA = "tenant-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const locationA = "location-11111111-1111-4111-8111-111111111111";
  const tenantB = "tenant-bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const locationB = "location-22222222-2222-4222-8222-222222222222";
  const baseline = trustBaseline({ tenantId: tenantA, locationId: locationA });
  assert.equal(validateOperatingSystemBaseline(baseline).tenantId, tenantA);
  const observations = trustObservationSet(baseline);
  assert.equal(validateOperationalMonitoringObservation(observations[0], baseline).tenantId, tenantA);
  const readiness = evaluateOperatingTrustReadiness({
    baseline, observations, outcomeEvidence: [trustOutcomeEvidence()],
    ownerOutcomeReview: trustOwnerReview(baseline), now: trustNow
  });
  assert.equal(readiness.status, "individual_value_validated");
  assert.throws(
    () => validateOperatingSystemBaseline(trustBaseline({ tenantId: "tenant id with spaces" })),
    { code: "INVALID_IDENTIFIER" }
  );
  const grant = validateAgentAuthorizationGrant(trustAgentGrant({ tenantId: tenantA }));
  assert.equal(grant.tenantId, tenantA);
  const consent = networkConsent({ initiatorTenantId: tenantA, counterpartyTenantId: tenantB });
  assert.equal(validateNetworkInterconnectionConsent(consent).initiatorTenantId, tenantA);
  const counterpartyBaseline = trustBaseline({
    tenantId: tenantB, locationId: locationB, ownerActorId: trustManagerId,
    baselineId: "buyer_operations_baseline"
  });
  const counterpartyTrust = evaluateOperatingTrustReadiness({
    baseline: counterpartyBaseline, observations: trustObservationSet(counterpartyBaseline),
    outcomeEvidence: [trustOutcomeEvidence()], ownerOutcomeReview: trustOwnerReview(counterpartyBaseline),
    now: trustNow
  });
  const network = evaluateNetworkInterconnectionGate({
    consent, initiatorTrust: readiness, counterpartyTrust,
    request: {
      fromTenantId: tenantA, toTenantId: tenantB, serviceId: "agro_inventory_monitoring",
      serviceVersion: 1, purposeCode: "buyer_supply_validation", resourceType: "product_availability",
      dataClasses: ["inventory_availability"], fields: ["available_quantity"]
    },
    now: trustNow
  });
  assert.equal(network.decision, "allow");
  assert.equal(network.agentReadAccessGranted, false);
});
