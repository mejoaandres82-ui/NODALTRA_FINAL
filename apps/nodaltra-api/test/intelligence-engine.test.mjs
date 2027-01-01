import test from "node:test";
import assert from "node:assert/strict";
import {
  resolveAgroLotDecisionContext
} from "../src/intelligence.mjs";
import {
  buildAgroLotDecisionContext,
  calculateAgroSaleEconomics,
  allocateAgroLotCostsToSaleQuantity,
  routeSpecialists,
  createSpecialistTask,
  validateSpecialistResult,
  validateServiceOpportunityCandidate,
  transitionServiceLifecycle,
  measureForecastAccuracy,
  createM26OperationAssessmentRequest,
  validateM26OperationAssessment,
  requestM26OperationAssessment,
  toM25DecisionCaseDraft,
  buildDecisionPathway
} from "../../../packages/nodaltra-intelligence-engine/src/index.mjs";
import {
  getProductionPathwayBlueprints,
  calculateMaizeGrainYieldAt14Pct,
  calculateFao56ReferenceEt0,
  calculateMaizeStandardCropEtc,
  evaluateMaizeProductionPathway,
  evaluateBovineProductionPathway
} from "../../../packages/nodaltra-intelligence-engine/src/production-pathways.mjs";

const TENANT = "tenant-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ACTOR = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const LOCATION = "location-cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const LOT = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const LEGAL_ENTITY = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";

function lotFixture() {
  return {
    productionLotId: LOT,
    productionUnitId: "ffffffff-ffff-4fff-8fff-ffffffffffff",
    productionCycleId: null,
    lotCode: "MAIZ-QRO-2026-001",
    productCategory: "crop",
    productCode: "MAIZ-BLANCO",
    productName: "Maíz blanco",
    speciesName: null,
    varietyOrBreed: null,
    producedOn: "2026-10-01",
    quantityProduced: "12000.000",
    quantityAvailable: "9500.000",
    quantityReserved: "500.000",
    quantitySold: "1800.000",
    quantityLost: "200.000",
    quantityUnit: "kg",
    currency: "MXN",
    harvestOn: "2026-10-10",
    bestBefore: null,
    qualityStatus: "pending",
    status: "active",
    stateCode: "MX-QRO",
    municipalityName: "El Marqués",
    productionUnitName: "Unidad productiva norte",
    productionUnitType: "farm",
    productionUnitVerificationStatus: "pending",
    productiveArea: "12.500",
    areaUnit: "ha",
    cycleType: "crop",
    cycleProductName: "Maíz blanco",
    cycleSpeciesName: null,
    cycleVarietyOrBreed: null,
    cycleProductionSystem: "conventional",
    cycleStartsOn: "2026-06-01",
    cycleExpectedEndsOn: "2026-10-31",
    cyclePlannedQuantity: "13000.000",
    cycleActualQuantity: "12000.000",
    cycleQuantityUnit: "kg",
    cycleAreaPlanted: "12.000",
    cycleAreaHarvested: "11.500",
    cycleStatus: "completed"
  };
}

function economicFixture(overrides = {}) {
  return {
    schemaVersion: 1,
    currencyCode: "MXN",
    commercialQuantity: { value: "10.000000", unit: "kg" },
    product: {
      productCode: "MAIZ-BLANCO",
      presentation: "grain_bulk",
      qualityGrade: "grade_2",
      geographyCode: "MX-QRO"
    },
    productionCosts: [{
      costId: "cost-001",
      recordBasis: "actual",
      evidenceStatus: "documented",
      allocationStatus: "direct",
      sourceRef: "agro-cost-ledger:cost-001",
      evidenceRefs: ["invoice:folio-001"],
      amountMinor: "100000",
      currencyCode: "MXN"
    }],
    alternatives: [{
      alternativeId: "buyer-offer-001",
      label: "Oferta documentada del comprador A",
      alternativeType: "sell_now",
      price: {
        basis: "buyer_offer",
        amountMinorPerUnit: "15000",
        currencyCode: "MXN",
        unit: "kg",
        productCode: "MAIZ-BLANCO",
        presentation: "grain_bulk",
        qualityGrade: "grade_2",
        geographyCode: "MX-QRO",
        observedAt: "2026-06-30T12:00:00.000Z",
        sourceRef: "buyer-offer-evidence-001",
        sourceSha256: "cd".repeat(32),
        sourceStatus: "verified",
        freshness: "fresh",
        evidenceStatus: "documented",
        counterpartyStatus: "verified",
        paymentReliability: "verified_history",
        commercialStatus: "open"
      },
      commissionBps: 500,
      expectedLossBps: 0,
      storageCostMinor: "0",
      logisticsCostMinor: "0",
      financingCostMinor: "0",
      otherCostMinor: "0"
    }],
    ...overrides
  };
}

test("construye un contexto de lote reproducible y fail-closed", async () => {
  const input = {
    tenantId: TENANT, actorId: ACTOR, locationId: LOCATION,
    permissions: ["operations.read"],
    retrievedAt: "2026-07-01T12:00:00.000Z",
    operationDate: "2026-07-01",
    lot: lotFixture(),
    quality: { count: 2, latestStatus: "pending", latestCheckedAt: "2026-06-30T10:00:00.000Z" },
    traceability: { count: 4, latestEventType: "stored", latestOccurredAt: "2026-06-30T11:00:00.000Z", latestEventHash: "ab".repeat(32) }
  };
  const result = await buildAgroLotDecisionContext(input);
  const repeat = await buildAgroLotDecisionContext(input);
  assert.equal(result.snapshotHash, repeat.snapshotHash);
  assert.equal(result.decisionId, repeat.decisionId);
  assert.match(result.context.tenantId, /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
  assert.notEqual(result.context.tenantId, TENANT);
  assert.equal(result.scope.tenantContextUuid, result.context.tenantId);
  assert.match(result.scope.locationContextUuid, /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
  assert.match(result.scope.tenantReferenceHash, /^[a-f0-9]{64}$/);
  assert.notEqual(result.scope.tenantReferenceHash, TENANT);
  assert.match(result.context.actorId, /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
  assert.notEqual(result.context.actorId, ACTOR);
  assert.equal(result.context.legalAssessment.status, "UNKNOWN");

  assert.ok(result.context.facts.some(fact => fact.key === "lot.product_name" && fact.classification === "declared"));
  assert.ok(result.context.facts.some(fact => fact.key === "quality.check_count" && fact.classification === "observed"));
  assert.ok(result.context.facts.some(fact => fact.key === "production_cycle.actual_quantity" && fact.value === "12000.000" && fact.classification === "declared"));
  assert.ok(result.context.facts.some(fact => fact.key === "production_unit.verification_status" && fact.value === "pending"));
});

test("un contexto no afirma autorización ni convierte precio indicativo en oferta", async () => {
  const result = await buildAgroLotDecisionContext({
    tenantId: TENANT, actorId: ACTOR, locationId: LOCATION,
    permissions: ["operations.read"], retrievedAt: "2026-07-01T12:00:00.000Z",
    lot: lotFixture(), quality: {}, traceability: {}
  });
  assert.equal(result.context.legalAssessment.professionalReviewRequired, true);
  assert.match(result.context.economicAssessment.assumptions[0], /no se trata como oferta/i);
  assert.match(result.notices.join(" "), /no certifican por sí mismos/i);
});

test("prorratea el costo del lote original sobre el volumen todavía disponible", () => {
  const allocated=allocateAgroLotCostsToSaleQuantity({
    producedQuantity:"1000.000000",saleQuantity:"250.000000",
    productionCosts:[{
      costId:"cost-harvest-001",amountMinor:"100000",recordBasis:"actual",
      evidenceStatus:"documented",allocationStatus:"direct",
      sourceRef:"invoice:harvest-001",evidenceRefs:["invoice:harvest-001"],currencyCode:"MXN"
    }]
  });
  assert.equal(allocated[0].amountMinor,"25000");
  assert.equal(allocated[0].allocationBasisQuantity,"1000.000000");
  assert.equal(allocated[0].allocationSaleQuantity,"250.000000");
  assert.throws(()=>allocateAgroLotCostsToSaleQuantity({
    producedQuantity:"100",saleQuantity:"101",productionCosts:[]
  }),{code:"INVALID_COST_ALLOCATION_QUANTITY"});
});

test("calcula net proceeds, margen y break-even con unidades menores enteras", () => {
  const result = calculateAgroSaleEconomics(economicFixture());
  assert.equal(result.status, "complete");
  assert.equal(result.recommendationReady, true);
  assert.equal(result.documentedProductionCostMinor, "100000");
  assert.equal(result.alternatives[0].grossRevenueMinor, "150000");
  assert.equal(result.alternatives[0].commissionMinor, "7500");
  assert.equal(result.alternatives[0].netProceedsMinor, "142500");
  assert.equal(result.alternatives[0].netMarginMinor, "42500");
  assert.equal(result.alternatives[0].breakEvenPriceMinorPerUnit, "10527");
  assert.equal(result.economicLeaderAlternativeId, "buyer-offer-001");
});

test("una referencia publicada nunca se trata como oferta firme ni habilita recomendación", () => {
  const input = economicFixture();
  input.alternatives[0].price.basis = "published_reference";
  const result = calculateAgroSaleEconomics(input);
  assert.equal(result.status, "partial");
  assert.equal(result.recommendationReady, false);
  assert.equal(result.economicLeaderAlternativeId, null);
  assert.ok(result.missingInputs.includes("fresh_verified_documented_firm_buyer_offer_or_realized_price"));
});

test("precios con unidad o características no equivalentes no se comparan", () => {
  const input = economicFixture();
  input.alternatives[0].price.unit = "ton";
  input.alternatives[0].price.qualityGrade = "grade_1";
  const result = calculateAgroSaleEconomics(input);
  assert.equal(result.alternatives[0].comparable, false);
  assert.ok(result.alternatives[0].mismatches.includes("unit"));
  assert.ok(result.alternatives[0].mismatches.includes("qualityGrade_mismatch"));
  assert.equal(result.recommendationReady, false);
});

test("rechaza costos duplicados y monedas distintas", () => {
  const duplicate = economicFixture();
  duplicate.productionCosts.push({ ...duplicate.productionCosts[0] });
  assert.throws(() => calculateAgroSaleEconomics(duplicate), { code: "DUPLICATE_COST" });
  const currencyMismatch = economicFixture();
  currencyMismatch.productionCosts[0].currencyCode = "USD";
  assert.throws(() => calculateAgroSaleEconomics(currencyMismatch), { code: "CURRENCY_MISMATCH" });
});

test("orquestador selecciona especialistas por intención y limita a cuatro", () => {
  const route = routeSpecialists({ intent: "sell_lot", maxSpecialists: 3 });
  assert.deepEqual(route.selectedSpecialists, ["inventory_availability", "quality_traceability", "cost_intelligence"]);
  assert.equal(route.mode, "scoped_contract_routing_only");
  assert.throws(() => routeSpecialists({ intent: "unknown" }), { code: "UNSUPPORTED_SPECIALIST_INTENT" });
  assert.throws(() => routeSpecialists({ intent: "sell_lot", maxSpecialists: 5 }), { code: "INVALID_INTEGER" });
});

test("el ciclo de servicio bloquea piloto sin revisiones y activación sin service owner", () => {
  assert.throws(() => transitionServiceLifecycle({
    currentStatus: "legal_review_pending", nextStatus: "approved_for_pilot",
    actorRole: "analyst", evidenceRefs: ["case-1"], approvals: { economic: "approved", legal: "pending" }
  }), { code: "SERVICE_REVIEWS_REQUIRED" });
  assert.throws(() => transitionServiceLifecycle({
    currentStatus: "pilot_validated", nextStatus: "enabled",
    actorRole: "analyst", evidenceRefs: ["pilot-1"], approvals: { human: "approved" }
  }), { code: "SERVICE_OWNER_APPROVAL_REQUIRED" });
  const enabled = transitionServiceLifecycle({
    currentStatus: "pilot_validated", nextStatus: "enabled",
    actorRole: "service_owner", evidenceRefs: ["pilot-1", "approval-1"], approvals: { human: "approved" }
  });
  assert.equal(enabled.activationPermitted, true);
});

test("mide precisión de pronóstico fuera de muestra sin entrenar modelos", () => {
  const metrics = measureForecastAccuracy({
    modelVersion: "yield-forecast/1.2.0",
    mode: "temporal_holdout",
    unit: "t",
    minimumSampleSize: 3,
    samples: [
      { actual: "10", predicted: "12", unit: "t" },
      { actual: "20", predicted: "18", unit: "t" },
      { actual: "0", predicted: "1", unit: "t" }
    ]
  });
  assert.equal(metrics.sampleCount, 3);
  assert.equal(metrics.mae, "1.666667");
  assert.equal(metrics.bias, "0.333333");
  assert.equal(metrics.wapePct, "16.666667");
  assert.equal(metrics.validationStatus, "out_of_sample_metrics_available");
  assert.equal(metrics.modelTrainingPerformed, false);
});

test("adaptador M26 no inventa resultado cuando el evaluador operativo no existe", async () => {
  const missing = createM26OperationAssessmentRequest({
    correlationId: "11111111-1111-4111-8111-111111111111",
    authenticatedScope: {
      tenantContextUuid: "11111111-1111-5111-8111-111111111111",
      actorContextUuid: "22222222-2222-5222-8222-222222222222",
      legalEntityId: LEGAL_ENTITY
    },
    operation: { operationType: "agro_lot_sale", operationDate: "2026-07-01" }
  });
  assert.equal(missing.status, "needs_information");
  assert.ok(missing.missingFields.includes("activityCode"));
  const unavailable = await requestM26OperationAssessment({ request: { schemaVersion: 1 }, transport: null });
  assert.equal(unavailable.status, "not_configured");
});

test("un resultado M26 positivo con regla no aprobada se degrada a revisión", () => {
  const assessment = validateM26OperationAssessment({
    status: "ALLOW", operationDate: "2026-07-01", rulesetVersion: "m26-test/1",
    ruleRefs: [{ ruleId: "sale_rule", version: 1, status: "draft" }],
    sources: [{ sourceId: "law-source", sourceStatus: "verified", freshness: "fresh" }],
    missingFacts: [], conditionsOutstanding: [], professionalReviewRequired: false
  }, "2026-07-01");
  assert.equal(assessment.status, "REVIEW_REQUIRED");
  assert.equal(assessment.authorizationGranted, false);
});

test("el adaptador M25 se limita al create contract real y pide legal_entity_id", async () => {
  const context = await buildAgroLotDecisionContext({
    tenantId: TENANT, actorId: ACTOR, locationId: LOCATION,
    permissions: ["operations.read"], retrievedAt: "2026-07-01T12:00:00.000Z",
    lot: lotFixture(), quality: {}, traceability: {}
  });
  const missing = toM25DecisionCaseDraft({
    decisionContext: context.context, snapshotHash: context.snapshotHash,
    question: "¿Conviene vender el lote MAIZ-QRO-2026-001?"
  });
  assert.equal(missing.status, "needs_information");
  assert.ok(missing.missingFields.includes("legal_entity_id"));
  const mapped = toM25DecisionCaseDraft({
    legalEntityId: LEGAL_ENTITY,
    decisionContext: context.context,
    snapshotHash: context.snapshotHash,
    question: "¿Conviene vender el lote MAIZ-QRO-2026-001?",
    operationRef: "agro_lot:" + LOT
  });
  assert.equal(mapped.status, "ready_for_m25_adapter");
  assert.equal(mapped.createPayload.legal_entity_id, LEGAL_ENTITY);
  assert.ok(mapped.createPayload.source_refs.includes("agro_lot:" + LOT));
  assert.equal(mapped.createPayload.question, "¿Conviene vender el lote MAIZ-QRO-2026-001?");
});

test("construye pathway de bloqueos, faltantes y aprobación humana", () => {
  const pathway = buildDecisionPathway({
    decisionGate: { status: "blocked" },
    missingInformation: ["Verificar la actividad registrada."],
    approvals: ["legal_reviewer"]
  });
  assert.equal(pathway.length, 3);
  assert.equal(pathway[0].status, "blocked");
  assert.equal(pathway[1].status, "missing_information");
  assert.equal(pathway[2].status, "approval_required");
});

test("el resolver de lotes aplica filtros tenant/location en cada consulta", async () => {
  const calls = [];
  const fakeClient = {
    async query(sql, params) {
      calls.push({ sql, params });
      if (sql.includes("FROM nodaltra_business_model_profiles")) {
        assert.match(sql, /WHERE tenant_id=\$1/);
        return { rows: [{
          industryCode: "crop_producer",
          organizationStructure: "single_location",
          profileRevision: "3",
          schemaVersion: 1,
          profileJson: {
            schemaVersion: 1, industryCode: "crop_producer",
            organizationStructure: "single_location",
            enabledModules: ["agro_production"], settings: {}
          }
        }] };
      }
      if (sql.includes("FROM nodaltra_agro_lots l")) {
        assert.match(sql, /WHERE l\.tenant_id=\$1 AND l\.location_id=\$2 AND l\.production_lot_id=\$3::uuid/);
        return { rows: [{
          ...lotFixture(),
          stateCode: "MX-QRO", municipalityCode:"22-014",
          attributes:{presentation:"grain_bulk",qualityGrade:"grade_2"},
          productionUnitName: "Unidad productiva norte"
        }] };
      }
      if (sql.includes("FROM nodaltra_agro_quality_checks")) {
        return { rows: [{ count: 1, latestStatus: "passed", latestCheckedAt: "2026-06-30T10:00:00.000Z" }] };
      }
      if (sql.includes("FROM nodaltra_agro_traceability_events")) {
        return { rows: [{ count: 2, latestEventType: "stored", latestOccurredAt: "2026-06-30T11:00:00.000Z", latestEventHash: "ab".repeat(32) }] };
      }
      if (sql.includes("FROM public.nodaltra_agro_cost_allocations_v2 a")) {
        const error=new Error("relation nodaltra_agro_cost_allocations does not exist");error.code="42P01";throw error;
      }
      if (sql.includes("FROM public.nodaltra_agro_cost_entries")) {
        return { rows: [{
          costEntryId:"cost-verified-001",costCode:"fertilizer",description:"Fertilizante",
          recordBasis:"actual",captureEvidenceStatus:"declared",allocationStatus:"direct",
          amountMinor:"125000",currency:"MXN",occurredOn:"2026-06-15",sourceRef:"invoice:QRO-001",
          evidenceRefs:["invoice:QRO-001"],reviewStatus:"verified",reviewEvidenceRefs:["reviewed:QRO-001"]
        }] };
      }
      if (sql.includes("FROM public.nodaltra_agro_public_demand")) {
        assert.match(sql,/lower\(product_name\)=lower\(\$2\)/);
        return { rows: [{
          publicRef:"demand-public-001",productCategory:"crop",productName:"Maíz blanco",
          quantityOpen:"1000",quantityUnit:"kg",targetPriceMinor:"1500",currency:"MXN",
          destinationStateCode:"MX-QRO",destinationMunicipalityName:"El Marqués",
          deliveryFrom:"2027-01-15",deliveryUntil:"2027-01-31"
        }] };
      }
      if (sql.includes("FROM public.nodaltra_agro_supply_offers")) {
        return { rows: [{
          supplyOfferId:"offer-001",status:"published",quantityAvailable:"5000",quantityUnit:"kg",
          priceMinor:"2000",currency:"MXN",updatedAt:"2026-06-30T12:00:00.000Z",
          deliveryFrom:null,deliveryUntil:null
        }] };
      }
      if (sql.includes("FROM public.nodaltra_agro_ref_market_quotes")) {
        return { rows: [{
          sourceCode:"SNIIM_REVIEWED_CAPTURE",observedOn:"2026-06-30",marketCode:"QRO",
          marketName:"Mercado de Abasto",productCode:"maiz_blanco",productName:"Maíz blanco",
          origin:"Querétaro",qualityGrade:"Primera",presentation:"saco",presentationQuantity:"50",
          presentationUnit:"kg",normalizedModePerKg:"8.50",currencyCode:"MXN",
          sourceUrl:"https://www.economia-sniim.gob.mx/Nuevo/",sourceSha256:"a".repeat(64),
          sourceRecordId:"SNIIM-001",reviewedAt:"2026-06-30T12:00:00.000Z",
          reviewedByHash:"b".repeat(64),reviewStatus:"human_reviewed"
        }] };
      }
      if (sql.includes("FROM public.nodaltra_agro_ref_crop_production")) {
        return { rows: [{
          agriculturalYear:2025,cropCode:"001",cropName:"Maíz blanco",varietyName:"Blanco",
          cycleName:"Primavera-Verano",modalityName:"Temporal",productionVolume:"9500",
          productionUnit:"Toneladas",averageRuralPriceMxn:"6500",priceUnit:"MXN/Toneladas",
          sourceSha256:"c".repeat(64),sourceUrl:"https://nube.agricultura.gob.mx/datosAbiertos/Agricola.php"
        }] };
      }
      throw new Error("Unexpected SQL in lot resolver");
    }
  };
  const result = await resolveAgroLotDecisionContext(fakeClient, {
    tenantId: TENANT, locationId: LOCATION, actorId: ACTOR,
    permissions: ["operations.read","operations.manage","agro.economics.read"], lotId: LOT
  });
  assert.equal(calls.length, 10);
  assert.equal(calls[0].params[0], TENANT);
  for (const call of calls.slice(1,6)) {
    assert.equal(call.params[0], TENANT);
    assert.equal(call.params[1], LOCATION);
  }
  assert.deepEqual(calls[6].params,[TENANT,LOCATION,LOT]);
  assert.deepEqual(calls[7].params,["MX-QRO","Maíz blanco","crop","kg","MXN"]);
  assert.deepEqual(calls[8].params,["MX-QRO","Maíz blanco","MXN"]);
  assert.deepEqual(calls[9].params,["MX-QRO","22-014","Maíz blanco"]);
  assert.equal(result.economicDetail.costLedgerVisible,true);
  assert.equal(result.economicDetail.costLedgerAvailable,true);
  assert.equal(result.economicDetail.ownOffersVisible,true);
  assert.equal(result.economicDetail.costEntries.length,1);
  const readOnlyResult = await resolveAgroLotDecisionContext({
    async query(sql,params) {
      if (sql.includes("FROM public.nodaltra_agro_cost_entries")) throw new Error("read-only actor must not query private costs");
      if (sql.includes("FROM public.nodaltra_agro_supply_offers")) throw new Error("read-only actor must not query private seller offers");
      return fakeClient.query(sql,params);
    }
  }, {
    tenantId:TENANT,locationId:LOCATION,actorId:ACTOR,
    permissions:["operations.read"],lotId:LOT
  });
  assert.equal(readOnlyResult.economicDetail.costLedgerVisible,false);
  assert.equal(readOnlyResult.economicDetail.costLedgerAvailable,null);
  assert.equal(readOnlyResult.economicDetail.ownOffersVisible,false);
  assert.equal(readOnlyResult.economicDetail.ownAskingPrices.length,0);
  assert.equal(readOnlyResult.economicDetail.costEntries.length,0);
  assert.ok(readOnlyResult.context.economicAssessment.missingInputs.includes("cost_ledger_permission_required"));
  const migrationPending = await resolveAgroLotDecisionContext({
    async query(sql,params) {
      if (sql.includes("FROM public.nodaltra_agro_cost_allocations_v2 a") || sql.includes("FROM public.nodaltra_agro_cost_entries") || sql.includes("FROM public.nodaltra_agro_ref_crop_production")) {
        const error=new Error("relation does not exist");error.code="42P01";throw error;
      }
      if (sql.includes("FROM public.nodaltra_agro_ref_market_quotes")) {
        const error=new Error("column review_status does not exist");error.code="42703";throw error;
      }
      return fakeClient.query(sql,params);
    }
  }, {
    tenantId:TENANT,locationId:LOCATION,actorId:ACTOR,
    permissions:["operations.read","operations.manage","agro.economics.read"],lotId:LOT
  });
  assert.equal(migrationPending.economicDetail.costLedgerVisible,true);
  assert.equal(migrationPending.economicDetail.costLedgerAvailable,false);
  assert.equal(migrationPending.economicDetail.marketReferenceAvailable,false);
  assert.equal(migrationPending.economicDetail.historicalReferenceAvailable,false);
  assert.ok(migrationPending.context.economicAssessment.missingInputs.includes("cost_ledger_migration_pending"));
  assert.match(result.context.tenantId, /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
  assert.equal(result.scope.tenantContextUuid, result.context.tenantId);
  assert.match(result.scope.locationContextUuid, /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
  assert.equal(result.organization.industryCode, "crop_producer");
  assert.equal(result.scope.membershipReferenceHash, null);
  assert.equal(result.operation.lotId, LOT);
  assert.equal(result.context.legalAssessment.status, "UNKNOWN");
  assert.equal(result.economicDetail.costEntries.length,1);
  assert.equal(result.economicDetail.costEntries[0].reviewStatus,"verified");
  assert.equal(result.economicDetail.costEntries[0].evidenceStatus,"documented");
  assert.equal(result.economicDetail.sniimReferences[0].verified,true);
  assert.equal(result.economicDetail.siapHistorical[0].agriculturalYear,2025);
  assert.equal(result.economicDetail.publicDemandSignals[0].targetPriceMinor,"1500");
  assert.equal(result.economicDetail.publicDemandSignals[0].status,"buyer_target_not_offer");
  assert.equal(result.economicDetail.calculation.recommendationReady,false);
  assert.ok(result.context.economicAssessment.missingInputs.includes("commission_and_deductions"));
  assert.ok(result.context.economicAssessment.missingInputs.includes("approved_product_crosswalk_between_lot_and_sniim"));
  assert.equal(result.context.economicAssessment.status, "insufficient");
  assert.equal(result.economicDetail.calculation.alternatives.length,0);
  assert.equal(result.decisionGate.status, "review_required");
  assert.equal(result.decisionGate.canRecommend, false);
  assert.equal(result.decisionGate.canExecute, false);
  assert.ok(result.pathway.some(step => step.status === "blocked_by_integration"));
  await assert.rejects(
    () => resolveAgroLotDecisionContext(fakeClient, {
      tenantId: TENANT, locationId: LOCATION, actorId: ACTOR,
      permissions: ["operations.read"]
    }),
    { code: "LOT_LOCATOR_REQUIRED" }
  );
});



test("cualquier cambio del ledger de costos invalida el snapshot integral de Phase II",async()=>{
 const base={tenantId:TENANT,actorId:ACTOR,locationId:LOCATION,permissions:["operations.read","agro.economics.read"],
  retrievedAt:"2026-07-01T12:00:00.000Z",operationDate:"2026-07-01",lot:lotFixture(),quality:{},traceability:{},
  economics:{costLedgerVisible:true,costLedgerAvailable:true,costLedgerFormat:"append_only_v1",
   lotCostContext:{version:"nodaltra-agro-lot-cost-context/v1",status:"complete",coverageStatus:"complete",costScope:"full_economic",
    allocationCount:1,parentAllocationCount:0,parentCostAllocations:[],coverageAvailable:true,
    material:{version:"v1",allocations:[{allocationId:"allocation-001",requestSha256:"a".repeat(64),amountMinor:"125000"}],coverage:{requestSha256:"b".repeat(64)}}}}};
 const first=await buildAgroLotDecisionContext(base);
 const changed=structuredClone(base);
 changed.economics.lotCostContext.material.allocations[0].requestSha256="c".repeat(64);
 const second=await buildAgroLotDecisionContext(changed);
 assert.match(first.snapshotHash,/^[a-f0-9]{64}$/);
 assert.notEqual(first.snapshotHash,second.snapshotHash);
 const firstSource=first.context.sources.find(source=>source.sourceId==="agro_lot_cost_context");
 const secondSource=second.context.sources.find(source=>source.sourceId==="agro_lot_cost_context");
 assert.notEqual(firstSource.sha256,secondSource.sha256);
 assert.ok(first.context.facts.some(fact=>fact.key==="economic.lot_cost_context_sha256"&&fact.value===firstSource.sha256));
});

test("el resolver integra ledger append-only, coverage y costos parentales al contexto tenant-scoped",async()=>{
 const makeClient=(allocationSha256,includeParent,legacyAmount="8000")=>{
  const calls=[];
  const direct={costEntryId:"11111111-1111-4111-8111-111111111111",entrySha256:"1".repeat(64),entryType:"cost",domain:"crop",
   costCode:"fertilizer",recordBasis:"actual",recognitionBasis:"consumed_input",occurredOn:"2026-06-15",sourceAmountMinor:"125000",
   currency:"MXN",captureEvidenceStatus:"verified",evidence:[{type:"invoice",reference:"QRO-INV-001"}],sourceType:"manual",sourceComponent:"primary",
   allocationId:"22222222-2222-4222-8222-222222222222",allocationSha256, targetType:"production_lot",targetId:LOT,
   allocatedAmountMinor:"125000",allocationMethod:"direct",driverValue:null,driverUnit:null,allocationPeriodStart:null,allocationPeriodEnd:null,
   reversedAllocationMinor:"0",netAllocatedMinor:"125000",reversedSourceMinor:"0"};
  const direct2={...direct,allocationId:"77777777-7777-4777-8777-777777777777",allocationSha256:"8".repeat(64),allocatedAmountMinor:"25000",netAllocatedMinor:"25000"};
  const legacyCost={costEntryId:"66666666-6666-4666-8666-666666666666",costCode:"labor",description:"Jornal de cosecha",recordBasis:"actual",
   captureEvidenceStatus:"declared",allocationStatus:"direct",allocationMethod:"direct_invoice",allocationNote:null,amountMinor:"8000",currency:"MXN",
   occurredOn:"2026-06-14",sourceRef:"invoice:QRO-LEGACY-001",evidenceRefs:["invoice:QRO-LEGACY-001"],capturedBy:ACTOR,
   reviewStatus:"verified",reviewEvidenceRefs:["review:QRO-LEGACY-001"],reviewedAt:"2026-06-16T12:00:00.000Z",reviewedBy:"11111111-1111-4111-8111-111111111111"};
  const parent={...direct,costEntryId:"33333333-3333-4333-8333-333333333333",entrySha256:"4".repeat(64),
   allocationId:"44444444-4444-4444-8444-444444444444",allocationSha256:"5".repeat(64),targetType:"production_unit",
   targetId:"ffffffff-ffff-4fff-8fff-ffffffffffff",allocatedAmountMinor:"20000",allocationMethod:"productive_area",
   driverValue:"12.500000",driverUnit:"ha",netAllocatedMinor:"20000"};
  return {calls,async query(sql,params=[]){
   calls.push({sql,params});
   if(sql.includes("FROM nodaltra_business_model_profiles"))return {rows:[{industryCode:"crop_producer",organizationStructure:"single_location",profileRevision:"3",schemaVersion:1,
    profileJson:{schemaVersion:1,industryCode:"crop_producer",organizationStructure:"single_location",enabledModules:["agro_production"],settings:{}}}]};
   if(sql.includes("FROM nodaltra_agro_lots l"))return {rows:[{...lotFixture(),stateCode:"MX-QRO",municipalityCode:"22-014",
    attributes:{presentation:"grain_bulk",qualityGrade:"grade_2"},productionUnitName:"Unidad productiva norte"}]};
   if(sql.includes("FROM nodaltra_agro_quality_checks"))return {rows:[{count:1,latestStatus:"passed",latestCheckedAt:"2026-06-30T10:00:00.000Z"}]};
   if(sql.includes("FROM nodaltra_agro_traceability_events"))return {rows:[{count:2,latestEventType:"stored",latestOccurredAt:"2026-06-30T11:00:00.000Z",latestEventHash:"ab".repeat(32)}]};
   if(sql.includes("FROM public.nodaltra_agro_cost_allocations_v2 a")){
    assert.match(sql,/WHERE a\.tenant_id=\$1 AND a\.location_id=\$2/);
    assert.deepEqual(params,[TENANT,LOCATION,LOT,null,"ffffffff-ffff-4fff-8fff-ffffffffffff"]);
    return {rows:includeParent?[direct,direct2,parent]:[direct,direct2]};
   }
   if(sql.includes("FROM public.nodaltra_agro_cost_coverage_attestations")){
    assert.deepEqual(params,[TENANT,LOCATION,LOT]);
    return {rows:[{attestationId:"55555555-5555-4555-8555-555555555555",requestSha256:"6".repeat(64),coverageStatus:"complete",
     costScope:"full_economic",periodStart:"2026-01-01",periodEnd:"2026-12-31",includedCostCodes:["fertilizer","labor"],excludedCostCodes:[],createdAt:"2026-12-20T12:00:00.000Z"}]};
   }
   if(sql.includes("FROM public.nodaltra_agro_public_demand"))return {rows:[]};
   if(sql.includes("FROM public.nodaltra_agro_ref_market_quotes"))return {rows:[],schemaAvailable:true};
   if(sql.includes("FROM public.nodaltra_agro_ref_crop_production"))return {rows:[],schemaAvailable:true};
   if(sql.includes("FROM public.nodaltra_agro_supply_offers"))throw new Error("agro.economics.read must not expose seller offer administration");
   if(sql.includes("FROM public.nodaltra_agro_cost_entries ce")){
    assert.deepEqual(params,[TENANT,LOCATION,LOT]);
    return {rows:[{...legacyCost,amountMinor:legacyAmount}]};
   }
   throw new Error("Unexpected SQL in append-only cost context test");
  }};
 };
 const firstClient=makeClient("a".repeat(64),true);
 const first=await resolveAgroLotDecisionContext(firstClient,{tenantId:TENANT,locationId:LOCATION,actorId:ACTOR,permissions:["operations.read","agro.economics.read"],lotId:LOT});
 assert.equal(first.economicDetail.costLedgerVisible,true);
 assert.equal(first.economicDetail.ownOffersVisible,false);
 assert.equal(first.economicDetail.costLedgerAvailable,true);
 assert.equal(first.economicDetail.costEntries.length,2);
 const legacyEntry=first.economicDetail.costEntries.find(row=>row.description==="Jornal de cosecha");
 const v2Entry=first.economicDetail.costEntries.find(row=>row.costId==="11111111-1111-4111-8111-111111111111");
 assert.equal(legacyEntry.amountMinor,"8000");
 assert.equal(legacyEntry.evidenceStatus,"documented");
 assert.equal(v2Entry.amountMinor,"150000");
 assert.equal(v2Entry.allocationCount,2);
 assert.equal(first.economicDetail.lotCostContext.versionedLedgerAvailable,true);
 assert.equal(first.economicDetail.lotCostContext.legacyLedgerAvailable,true);
 assert.equal(first.economicDetail.lotCostContext.versionedLedgerAvailable,true);
 assert.equal(first.economicDetail.lotCostContext.legacyReadComplete,true);
 assert.equal(first.economicDetail.parentCostAllocations.length,1);
 assert.equal(first.economicDetail.lotCostContext.status,"incomplete");
 assert.match(first.economicDetail.lotCostContext.sha256,/^[a-f0-9]{64}$/);
 assert.ok(first.context.economicAssessment.missingInputs.includes("parent_cost_allocations_require_lot_distribution"));
 assert.equal(first.context.economicAssessment.scenarios.length,0);
 assert.equal(first.decisionGate.canRecommend,false);
 assert.equal(firstClient.calls.some(call=>call.sql.includes("nodaltra_agro_cost_coverage_attestations")),true);
 const second=await resolveAgroLotDecisionContext(makeClient("b".repeat(64),false),{tenantId:TENANT,locationId:LOCATION,actorId:ACTOR,permissions:["operations.read","agro.economics.read"],lotId:LOT});
 const third=await resolveAgroLotDecisionContext(makeClient("b".repeat(64),false,"9000"),{tenantId:TENANT,locationId:LOCATION,actorId:ACTOR,permissions:["operations.read","agro.economics.read"],lotId:LOT});
 assert.equal(second.economicDetail.lotCostContext.status,"complete");
 assert.equal(second.economicDetail.parentCostAllocations.length,0);
 assert.notEqual(first.snapshotHash,second.snapshotHash);
 assert.notEqual(first.economicDetail.lotCostContext.sha256,second.economicDetail.lotCostContext.sha256);
 assert.notEqual(second.snapshotHash,third.snapshotHash,"a legacy amount change also invalidates the full V2 snapshot");
});

test("el ledger legado invalida el snapshot aunque la cobertura v2 aún no exista",async()=>{
 const makeLegacyClient=amountMinor=>({
  async query(sql,params=[]){
   if(sql.includes("FROM nodaltra_business_model_profiles"))return {rows:[{industryCode:"crop_producer",organizationStructure:"single_location",profileRevision:"3",schemaVersion:1,
    profileJson:{schemaVersion:1,industryCode:"crop_producer",organizationStructure:"single_location",enabledModules:["agro_production"],settings:{}}}]};
   if(sql.includes("FROM nodaltra_agro_lots l"))return {rows:[{...lotFixture(),stateCode:"MX-QRO",municipalityCode:"22-014",
    attributes:{presentation:"grain_bulk",qualityGrade:"grade_2"},productionUnitName:"Unidad productiva norte"}]};
   if(sql.includes("FROM nodaltra_agro_quality_checks"))return {rows:[{count:0}]};
   if(sql.includes("FROM nodaltra_agro_traceability_events"))return {rows:[{count:0}]};
   if(sql.includes("FROM public.nodaltra_agro_cost_allocations_v2 a")){const error=new Error("relation missing");error.code="42P01";throw error;}
   if(sql.includes("FROM public.nodaltra_agro_cost_entries ce")){
    assert.deepEqual(params,[TENANT,LOCATION,LOT]);
    return {rows:[{costEntryId:"cost-legacy-001",costCode:"fertilizer",description:"Fertilizante",recordBasis:"actual",
     captureEvidenceStatus:"declared",allocationStatus:"direct",allocationMethod:"direct_invoice",allocationNote:null,
     amountMinor,currency:"MXN",occurredOn:"2026-06-15",sourceRef:"invoice:QRO-001",evidenceRefs:["invoice:QRO-001"],
     reviewStatus:"verified",reviewEvidenceRefs:["reviewed:QRO-001"],reviewedAt:"2026-06-16T12:00:00.000Z"}]};
   }
   if(sql.includes("FROM public.nodaltra_agro_supply_offers"))return {rows:[]};
   if(sql.includes("FROM public.nodaltra_agro_public_demand"))return {rows:[]};
   if(sql.includes("FROM public.nodaltra_agro_ref_market_quotes"))return {rows:[]};
   if(sql.includes("FROM public.nodaltra_agro_ref_crop_production"))return {rows:[]};
   throw new Error("Unexpected SQL in legacy cost context test");
  }
 });
 const permissions=["operations.read","operations.manage","agro.economics.read"];
 const first=await resolveAgroLotDecisionContext(makeLegacyClient("125000"),{tenantId:TENANT,locationId:LOCATION,actorId:ACTOR,permissions,lotId:LOT});
 const second=await resolveAgroLotDecisionContext(makeLegacyClient("145000"),{tenantId:TENANT,locationId:LOCATION,actorId:ACTOR,permissions,lotId:LOT});
 assert.equal(first.economicDetail.costLedgerAvailable,true);
 assert.equal(first.economicDetail.lotCostContext.versionedLedgerAvailable,false);
 assert.equal(first.economicDetail.lotCostContext.legacyLedgerAvailable,true);
 assert.equal(first.economicDetail.lotCostContext.status,"legacy_schema");
 assert.equal(first.economicDetail.lotCostContext.coverageStatus,"missing");
 assert.match(first.economicDetail.lotCostContext.sha256,/^[a-f0-9]{64}$/);
 assert.notEqual(first.economicDetail.lotCostContext.sha256,second.economicDetail.lotCostContext.sha256);
 assert.notEqual(first.snapshotHash,second.snapshotHash);
 assert.equal(first.context.economicAssessment.scenarios.length,0);
 assert.equal(first.decisionGate.canRecommend,false);
 assert.ok(first.context.economicAssessment.missingInputs.includes("complete_full_economic_cost_coverage_attestation_required"));
});

test("bloquea costos excluidos o fuera del periodo declarado aunque la cobertura esté marcada completa",async()=>{
 const base={tenantId:TENANT,actorId:ACTOR,locationId:LOCATION,permissions:["operations.read","agro.economics.read"],
  retrievedAt:"2026-07-01T12:00:00.000Z",operationDate:"2026-07-01",lot:lotFixture(),quality:{},traceability:{},
  economics:{costLedgerVisible:true,costLedgerAvailable:true,costLedgerFormat:"append_only_v1",productionCosts:[{
   costId:"cost-attested-001",costCode:"fertilizer",recordBasis:"actual",evidenceStatus:"documented",allocationStatus:"direct",
   amountMinor:"100000",currencyCode:"MXN",occurredOn:"2026-06-15",sourceRef:"invoice:QRO-001",evidenceRefs:["invoice:QRO-001"]}],
   lotCostContext:{version:"nodaltra-agro-lot-cost-context/v1",status:"complete",coverageStatus:"complete",costScope:"full_economic",
    allocationCount:1,parentAllocationCount:0,parentCostAllocations:[],coverageAvailable:true,
    material:{version:"v1",allocationReadComplete:true,allocations:[{allocationId:"allocation-001",requestSha256:"a".repeat(64)}],
     coverage:{requestSha256:"b".repeat(64),periodStart:"2026-01-01",periodEnd:"2026-12-31",includedCostCodes:["seed"],excludedCostCodes:["fertilizer"]}}}}};
 const excluded=await buildAgroLotDecisionContext(base);
 assert.ok(excluded.context.economicAssessment.missingInputs.includes("attestation_excludes_actual_costs_allocated_to_lot"));
 assert.equal(excluded.context.economicAssessment.scenarios.length,0);
 const outside=structuredClone(base);
 outside.economics.lotCostContext.material.coverage.includedCostCodes=["fertilizer"];
 outside.economics.lotCostContext.material.coverage.excludedCostCodes=[];
 outside.economics.productionCosts[0].occurredOn="2025-12-31";
 const outsideResult=await buildAgroLotDecisionContext(outside);
 assert.ok(outsideResult.context.economicAssessment.missingInputs.includes("actual_costs_outside_attested_period"));
 assert.equal(outsideResult.context.economicAssessment.scenarios.length,0);
 const unclassified=structuredClone(base);
 unclassified.economics.lotCostContext.material.coverage.excludedCostCodes=[];
 const unclassifiedResult=await buildAgroLotDecisionContext(unclassified);
 assert.ok(unclassifiedResult.context.economicAssessment.missingInputs.includes("actual_cost_codes_not_classified_by_coverage_attestation"));
 assert.equal(unclassifiedResult.context.economicAssessment.scenarios.length,0);
});

test("moneda de costo distinta bloquea cálculo Phase II sin lanzar error ni asumir tipo de cambio",async()=>{
 const input={tenantId:TENANT,actorId:ACTOR,locationId:LOCATION,permissions:["operations.read","agro.economics.read"],
  retrievedAt:"2026-07-01T12:00:00.000Z",lot:lotFixture(),quality:{},traceability:{},
  economics:{costLedgerVisible:true,costLedgerAvailable:true,productionCosts:[{costId:"cost-usd-001",costCode:"fuel",
   recordBasis:"actual",evidenceStatus:"documented",allocationStatus:"direct",amountMinor:"10000",currencyCode:"USD",
   occurredOn:"2026-06-15",sourceRef:"invoice:USD-001",evidenceRefs:["invoice:USD-001"]}]}};
 const result=await buildAgroLotDecisionContext(input);
 assert.ok(result.context.economicAssessment.missingInputs.includes("mixed_production_cost_currencies_require_explicit_fx_reconciliation"));
 assert.equal(result.context.economicAssessment.scenarios.length,0);
 assert.equal(result.decisionGate.canRecommend,false);
});

test("ausencia de costos no se representa como un costo unitario igual a cero",()=>{
  const input=economicFixture();
  input.productionCosts=[];
  const result=calculateAgroSaleEconomics(input);
  assert.equal(result.status,"insufficient");
  assert.equal(result.documentedProductionCostMinor,null);
  assert.equal(result.knownProductionCostMinor,null);
  assert.equal(result.unitCostMinorPerCommercialUnit,null);
  assert.equal(result.recommendationReady,false);
});

test("el cálculo económico no supone comisión, merma, almacenamiento, logística ni financiamiento en cero",()=>{
  const input=economicFixture();
  delete input.alternatives[0].commissionBps;
  delete input.alternatives[0].expectedLossBps;
  delete input.alternatives[0].storageCostMinor;
  delete input.alternatives[0].logisticsCostMinor;
  delete input.alternatives[0].financingCostMinor;
  const result=calculateAgroSaleEconomics(input);
  assert.equal(result.recommendationReady,false);
  assert.equal(result.alternatives[0].netProceedsMinor,null);
  assert.equal(result.alternatives[0].netMarginMinor,null);
  assert.ok(result.alternatives[0].missingCostComponents.includes("logistics_cost_or_documented_zero"));
  assert.ok(result.missingInputs.includes("commission_and_deductions"));
  assert.ok(result.missingInputs.includes("payment_terms_and_financing_cost"));
});

test("una contraparte no verificada o sin historial/garantía de pago no habilita recomendación", () => {
  const input = economicFixture();
  input.alternatives[0].price.paymentReliability = "unknown";
  const result = calculateAgroSaleEconomics(input);
  assert.equal(result.recommendationReady, false);
  assert.ok(result.alternatives[0].warnings.some(warning => /confiabilidad de pago/i.test(warning)));
  assert.ok(result.missingInputs.includes("verified_counterparty_and_payment_reliability_evidence"));
});

test("tenant contract UUID is stable without replacing los IDs reales de NODALTRA", async () => {
  const input = {
    tenantId: "tenant-11111111-1111-4111-8111-111111111111",
    locationId: "location-22222222-2222-4222-8222-222222222222",
    actorId: ACTOR,
    permissions: ["operations.read"],
    retrievedAt: "2026-07-01T12:00:00.000Z",
    lot: lotFixture()
  };
  const first = await buildAgroLotDecisionContext(input);
  const second = await buildAgroLotDecisionContext(input);
  assert.equal(first.context.tenantId, second.context.tenantId);
  assert.match(first.scope.tenantContextUuid, /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
  assert.match(first.scope.locationContextUuid, /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
  assert.match(first.scope.tenantReferenceHash, /^[a-f0-9]{64}$/);
  assert.notEqual(first.context.tenantId, input.tenantId);
  assert.notEqual(first.context.actorId, ACTOR);
  await assert.rejects(
    () => buildAgroLotDecisionContext({ ...input, tenantId: "tenant with spaces" }),
    { code: "INVALID_SCOPE_ID" }
  );
});

test("M26 positivo exige regla aprobada y fuente oficial verificada vinculada", () => {
  const missingEvidence = validateM26OperationAssessment({
    status: "ALLOW", operationDate: "2026-07-01", rulesetVersion: "m26-test/1",
    ruleRefs: [{ ruleId: "sale_rule", version: 1, status: "approved", sourceIds: ["official-source-1"] }],
    sources: [], missingFacts: [], conditionsOutstanding: [], professionalReviewRequired: false
  }, "2026-07-01");
  assert.equal(missingEvidence.status, "UNKNOWN");
  assert.equal(missingEvidence.authorizationGranted, false);

  const verified = validateM26OperationAssessment({
    status: "ALLOW", operationDate: "2026-07-01", rulesetVersion: "m26-test/1",
    ruleRefs: [{ ruleId: "sale_rule", version: 1, status: "approved", sourceIds: ["official-source-1"] }],
    sources: [{
      sourceId: "official-source-1",
      canonicalUrl: "https://www.dof.gob.mx/nota_detalle.php",
      sha256: "ef".repeat(32),
      sourceStatus: "verified", freshness: "fresh"
    }],
    missingFacts: [], conditionsOutstanding: [], professionalReviewRequired: false
  }, "2026-07-01");
  assert.equal(verified.status, "ALLOW");
  assert.equal(verified.authorizationGranted, false);
});

test("el resolver rechaza lectura sin operations.read antes de consultar la base", async () => {
  let queries = 0;
  const fakeClient = { async query() { queries++; return { rows: [] }; } };
  await assert.rejects(
    () => resolveAgroLotDecisionContext(fakeClient, {
      tenantId: TENANT, locationId: LOCATION, actorId: ACTOR,
      permissions: ["b2b.read"], lotId: LOT
    }),
    { code: "PERMISSION_DENIED" }
  );
  assert.equal(queries, 0);
});

test("las tareas y resultados de especialistas no pueden escalar permisos ni contexto", () => {
  const task = createSpecialistTask({
    specialistId: "inventory_availability",
    contextId: "ctx_example_lot",
    factRefs: ["lot.quantity_available", "lot.quality_status"],
    evidenceRefs: ["agro_lot_snapshot"],
    authorizedPermissions: ["operations.read"],
    maxToolCalls: 1,
    maxRetries: 1
  });
  assert.deepEqual(task.allowedTools, ["operations.read"]);
  assert.equal(task.executionEnabled, false);
  const result = validateSpecialistResult({
    schemaVersion: 1,
    specialistId: "inventory_availability",
    contextId: "ctx_example_lot",
    status: "complete",
    actionLevel: "L1",
    summary: "El ledger registra 9,500 kg disponibles; falta verificar físicamente el lote.",
    findings: [{
      code: "AVAILABLE_QUANTITY_FROM_LEDGER",
      statement: "La disponibilidad indicada procede del ledger y no de un conteo físico.",
      factRefs: ["lot.quantity_available"],
      evidenceRefs: ["agro_lot_snapshot"],
      severity: "medium"
    }],
    usedTools: ["operations.read"],
    missingInformation: ["Conteo físico de existencias."],
    limitations: ["No existe verificación física independiente."],
    generatedAt: "2026-07-01T12:00:00.000Z"
  }, task);
  assert.equal(result.status, "complete");
  assert.deepEqual(result.executableActions, []);
  assert.throws(() => validateSpecialistResult({
    schemaVersion: 1, specialistId: "inventory_availability", contextId: "ctx_example_lot",
    status: "complete", actionLevel: "L1", summary: "Hallazgo",
    findings: [{
      code: "OUT_OF_SCOPE", statement: "Acceso ajeno.",
      factRefs: ["other_tenant.private_margin"], evidenceRefs: [], severity: "high"
    }],
    usedTools: ["operations.read"], generatedAt: "2026-07-01T12:00:00.000Z"
  }, task), { code: "SPECIALIST_EVIDENCE_OUT_OF_SCOPE" });
  assert.throws(() => validateSpecialistResult({
    schemaVersion: 1, specialistId: "inventory_availability", contextId: "ctx_example_lot",
    status: "complete", actionLevel: "L2", summary: "Preparar una venta",
    findings: [{
      code: "ACTION", statement: "Crear oferta.",
      factRefs: ["lot.quantity_available"], evidenceRefs: [], severity: "high"
    }],
    usedTools: [], generatedAt: "2026-07-01T12:00:00.000Z"
  }, task), { code: "INVALID_ENUM" });
  assert.throws(() => validateSpecialistResult({
    schemaVersion: 1, specialistId: "inventory_availability", contextId: "ctx_example_lot",
    status: "complete", actionLevel: "L1", summary: "Hallazgo",
    findings: [{
      code: "ACTION", statement: "Aprobar norma.",
      factRefs: ["lot.quantity_available"], evidenceRefs: [], severity: "high"
    }],
    usedTools: ["m26.rule.approve"], generatedAt: "2026-07-01T12:00:00.000Z"
  }, task), { code: "SPECIALIST_TOOL_PERMISSION_ESCALATION" });
});

test("descubrimiento de servicios conserva señales y nunca valida mercado ni activa candidato", () => {
  const candidate = validateServiceOpportunityCandidate({
    schemaVersion: 1,
    serviceId: "shared_cold_storage",
    lifecycleStatus: "candidate",
    problemCategory: "storage_constraint",
    problemStatement: "Productores de la región reportan falta recurrente de almacenamiento refrigerado.",
    targetSegments: ["productores de hortalizas"],
    providers: ["operadores de cámaras frigoríficas"],
    beneficiaries: ["productores", "compradores"],
    participatingActors: ["productores", "transportistas", "operadores de frío"],
    demandEvidence: [
      {
        evidenceRef: "signal-001", signalType: "producer_request", classification: "DECLARED",
        occurredAt: "2026-06-01T10:00:00.000Z", organizationRefHash: "aa".repeat(32), freshness: "fresh"
      },
      {
        evidenceRef: "signal-002", signalType: "storage_constraint", classification: "OBSERVED",
        occurredAt: "2026-06-02T10:00:00.000Z", organizationRefHash: "aa".repeat(32), freshness: "fresh"
      }
    ],
    demandSummary: { observationWindowDays: 30 },
    economicModel: {
      currencyCode: "MXN", revenueModel: "service_fee", evidenceStatus: "documented",
      expectedRevenueMinor: "500000", variableCostMinor: "100000",
      fixedCostMinor: "200000", capitalRequiredMinor: "1000000",
      customerAcquisitionCostMinor: "25000"
    },
    operationalFeasibility: { status: "requires_review", evidenceRefs: [] },
    legalReview: { status: "pending", ruleRefs: [], sourceRefs: [] },
    riskProfile: ["Disponibilidad eléctrica y costo de refrigeración."],
    successMetrics: ["Merma evitada por tonelada almacenada."],
    terminationConditions: ["No alcanzar ocupación mínima validada en el piloto."]
  });
  assert.equal(candidate.demandAssessment.distinctOrganizationCount, 1);
  assert.equal(candidate.demandAssessment.status, "single_organization_signal_only");
  assert.equal(candidate.demandAssessment.marketValidated, false);
  assert.equal(candidate.economicAssessment.readiness, "ready_for_human_economic_review");
  assert.equal(candidate.legalAssessment.readiness, "review_required");
  assert.equal(candidate.pilotApprovalPermitted, false);
  assert.equal(candidate.activationPermitted, false);
  assert.ok(candidate.missingInputs.includes("operational_feasibility_evidence"));
  assert.throws(() => validateServiceOpportunityCandidate({
    schemaVersion: 1, serviceId: "bad_candidate", lifecycleStatus: "enabled"
  }), { code: "SERVICE_CANDIDATE_CANNOT_SELF_ADVANCE" });
});

test("normaliza los campos DATE de PostgreSQL al snapshot y a los hechos ISO date", async () => {
  const input = {
    tenantId: TENANT, actorId: ACTOR, locationId: LOCATION,
    permissions: ["operations.read"], retrievedAt: "2026-07-01T12:00:00.000Z",
    lot: { ...lotFixture(), producedOn: new Date("2026-10-01T00:00:00.000Z"), harvestOn: new Date("2026-10-10T00:00:00.000Z") }
  };
  const result = await buildAgroLotDecisionContext(input);
  const producedOn = result.context.facts.find(fact => fact.key === "lot.produced_on");
  const harvestOn = result.context.facts.find(fact => fact.key === "lot.harvest_on");
  assert.equal(producedOn.value, "2026-10-01");
  assert.equal(harvestOn.value, "2026-10-10");
});


function productionBaselineFixture() {
  const blueprints = getProductionPathwayBlueprints();
  const crop = blueprints.crop_production;
  const livestock = blueprints.livestock_operations;
  const systems = [
    { ...crop.system },
    ...(crop.supportingSystems || []).map(system => ({ ...system, connectionStatus: "connected" })),
    { ...livestock.system }
  ];
  const pathways = [
    ...crop.pathways.map(pathway => ({ ...pathway, metrics:pathway.metrics.map(metric=>({...metric})), controlPoints:pathway.controlPoints.map(control=>({...control})) })),
    ...livestock.pathways.map(pathway => ({ ...pathway, metrics:pathway.metrics.map(metric=>({...metric})), controlPoints:pathway.controlPoints.map(control=>({...control})) }))
  ];
  return {
    schemaVersion:1,
    baselineId:"qro_crop_livestock_baseline",
    version:1,
    tenantId:TENANT,
    locationId:LOCATION,
    ownerActorId:ACTOR,
    status:"approved",
    jurisdiction:{countryCode:"MX",stateCode:"MX-QUE",municipalityCode:"MX-QUE-014"},
    businessProfile:{industryCode:"agriculture",organizationType:"producer",activityCodes:["crop_production","livestock_production"]},
    systems,
    pathways,
    weatherSites:[{
      siteId:"qro_maize_field",
      displayName:"Parcela de maíz — Querétaro",
      latitude:20.5888,
      longitude:-100.3899,
      elevationMeters:1820,
      providerIds:["nasa_power_daily","met_norway_locationforecast"],
      externalDisclosureAcknowledged:true,
      confirmedByActorId:ACTOR,
      confirmedAt:"2026-12-01T11:30:00Z"
    }],
    monitoringPolicy:{
      minimumObservationWindowDays:7,
      minimumObservationsPerCriticalPathway:2,
      freshnessSloMinutes:1440,
      minimumDataCompletenessPercent:90,
      minimumSourceAvailabilityPercent:95,
      requireOwnerOutcomeReview:true
    },
    monitoringConsent:{
      status:"granted",
      grantedByActorId:ACTOR,
      grantedAt:"2026-12-01T12:00:00Z",
      purposeCodes:["operational_monitoring"],
      revokedAt:null,
      revocationReason:null
    },
    dataPolicy:{
      permittedPurposes:["operational_monitoring"],
      permittedDataClasses:["operational_metric","geospatial_location","inventory_availability","quality_summary","product_specification"],
      retentionPolicyRef:"qro_production_retention_v1",
      modelTrainingAllowed:false,
      crossTenantSharingAllowed:false
    },
    createdAt:"2026-12-01T11:00:00Z",
    approvedAt:"2026-12-01T12:00:00Z",
    approvedByActorId:"cccccccc-cccc-4ccc-8ccc-cccccccccccc"
  };
}

function productionObservation({id,pathwayId,systemId,observedAt,metrics,evidenceRefs=[]}) {
  return {
    schemaVersion:1,
    observationId:id,
    baselineId:"qro_crop_livestock_baseline",
    baselineVersion:1,
    tenantId:TENANT,
    systemId,
    pathwayId,
    sourceRef:systemId,
    observedAt,
    recordedAt:observedAt,
    healthStatus:"healthy",
    dataCompletenessPercent:100,
    sourceAvailabilityPercent:100,
    metrics,
    anomalies:[],
    evidenceRefs
  };
}

function reading(metricId,value,unit,observedAt,evidenceRefs,classification="observed") {
  return {metricId,value,unit,classification,observedAt,evidenceRefs};
}

test("maize measured pathway calculates sample density, grain yield at 14% moisture and FAO56 standard ETc", () => {
  const baseline=productionBaselineFixture();
  const stageAt="2026-12-20T08:00:00Z";
  const sampleAt="2026-12-20T09:00:00Z";
  const harvestAt="2026-12-21T09:00:00Z";
  const climateAt="2026-12-20T12:00:00Z";
  const observations=[
    productionObservation({
      id:"crop_stage_001",pathwayId:"crop_cycle_monitoring",systemId:"nodaltra_agro_production",
      observedAt:stageAt,
      metrics:[reading("maize_phenological_stage","R1","stage_code",stageAt,["field_scout_001"])]
    }),
    productionObservation({
      id:"crop_sample_001",pathwayId:"crop_cycle_monitoring",systemId:"nodaltra_agro_production",
      observedAt:sampleAt,
      metrics:[
        reading("maize_stand_count_plants",84,"plants",sampleAt,["sample:stand_001"]),
        reading("maize_stand_sample_area_m2",10,"m2",sampleAt,["sample:stand_001"])
      ]
    }),
    productionObservation({
      id:"crop_harvest_sample_001",pathwayId:"maize_harvest_sampling",systemId:"nodaltra_agro_production",
      observedAt:harvestAt,
      metrics:[
        reading("maize_grain_mass_kg",8.6,"kg",harvestAt,["harvest_sample:harvest_001"]),
        reading("maize_harvest_sample_area_m2",10,"m2",harvestAt,["harvest_sample:harvest_001"]),
        reading("maize_grain_moisture_pct",14,"% wet basis",harvestAt,["harvest_sample:harvest_001"])
      ]
    }),
    productionObservation({
      id:"crop_climate_day_001",pathwayId:"crop_water_demand",systemId:"nodaltra_agro_production",
      observedAt:climateAt,
      metrics:[
        reading("maize_reference_et0_mm_day",4,"mm/day",climateAt,["climate_day:2026-12-20","source:FAO56_PM_ET0"]),
        reading("maize_crop_coefficient_kc",0.8,"dimensionless",climateAt,["climate_day:2026-12-20","source:FAO56_KC_ETC","kc_profile:maize_qro_r1"],"documented"),
        reading("maize_kc_stage_code","R1","stage_code",climateAt,["climate_day:2026-12-20","kc_profile:maize_qro_r1"],"documented")
      ]
    })
  ];
  const result=evaluateMaizeProductionPathway({baseline,observations});
  assert.equal(result.specialtyId,"crop_production");
  assert.equal(result.status,"complete");
  assert.equal(result.predictionEnabled,false);
  assert.equal(result.runtimeGrantable,false);
  assert.deepEqual(result.executableActions,[]);
  const density=result.calculations.find(item=>item.metricId==="maize_stand_density_plants_ha");
  assert.equal(density.value,84000);
  assert.equal(density.unit,"plants/ha");
  const yieldResult=result.calculations.find(item=>item.metricId==="maize_grain_yield_kg_ha_at_14pct");
  assert.equal(yieldResult.value,8600);
  assert.equal(yieldResult.unit,"kg/ha at 14% moisture");
  const etc=result.calculations.find(item=>item.metricId==="maize_standard_crop_evapotranspiration_mm_day");
  assert.equal(etc.value,3.2);
  assert.equal(etc.unit,"mm/day");
  assert.equal(etc.interpretation.includes("no es ET real"),true);
});

test("maize samples cannot be combined across identifiers or replace missing Kc evidence with a default", () => {
  const baseline=productionBaselineFixture();
  const at="2026-12-20T09:00:00Z";
  const observations=[
    productionObservation({
      id:"stand_count_sample",pathwayId:"crop_cycle_monitoring",systemId:"nodaltra_agro_production",observedAt:at,
      metrics:[reading("maize_stand_count_plants",84,"plants",at,["sample:count_A"])]
    }),
    productionObservation({
      id:"stand_area_sample",pathwayId:"crop_cycle_monitoring",systemId:"nodaltra_agro_production",observedAt:at,
      metrics:[reading("maize_stand_sample_area_m2",10,"m2",at,["sample:area_B"])]
    }),
    productionObservation({
      id:"climate_without_kc_source",pathwayId:"crop_water_demand",systemId:"nodaltra_agro_production",observedAt:at,
      metrics:[
        reading("maize_reference_et0_mm_day",4,"mm/day",at,["climate_day:2026-12-20"]),
        reading("maize_crop_coefficient_kc",0.8,"dimensionless",at,["climate_day:2026-12-20"],"documented"),
        reading("maize_kc_stage_code","R1","stage_code",at,["climate_day:2026-12-20"],"documented")
      ]
    })
  ];
  const result=evaluateMaizeProductionPathway({baseline,observations});
  assert.equal(result.status,"insufficient");
  assert.equal(result.predictionEnabled,false);
  assert.equal(result.calculations.some(item=>item.metricId==="maize_stand_density_plants_ha"),false);
  assert.equal(result.calculations.some(item=>item.metricId==="maize_standard_crop_evapotranspiration_mm_day"),false);
  assert.ok(result.missingInformation.some(item=>item.includes("sample:")));
  assert.ok(result.missingInformation.some(item=>item.includes("climate_day:")));
});

test("maize method calculations reject incomplete meteorology and nonphysical sample inputs", () => {
  const yieldResult=calculateMaizeGrainYieldAt14Pct({grainMassKg:8.6,sampleAreaM2:10,grainMoisturePct:14});
  assert.equal(yieldResult.value,8600);
  assert.equal(yieldResult.targetMoisturePct,14);
  assert.throws(
    ()=>calculateMaizeGrainYieldAt14Pct({grainMassKg:8.6,sampleAreaM2:0,grainMoisturePct:14}),
    {code:"INVALID_PRODUCTION_MEASUREMENT"}
  );
  assert.throws(
    ()=>calculateFao56ReferenceEt0({meanTemperatureC:20}),
    {code:"INVALID_PRODUCTION_MEASUREMENT"}
  );
  const et0=calculateFao56ReferenceEt0({
    netRadiationMjM2Day:12,soilHeatFluxMjM2Day:0,meanTemperatureC:20,windSpeed2mMps:2,
    saturationVaporPressureKpa:2.34,actualVaporPressureKpa:1.5,
    slopeSaturationVaporPressureCurveKpaC:0.145,psychrometricConstantKpaC:0.066
  });
  assert.ok(Number.isFinite(et0.value)&&et0.value>0);
  assert.equal(calculateMaizeStandardCropEtc({referenceEt0MmDay:4,cropCoefficientKc:0.8}).value,3.2);
});

test("bovine pathway calculates ADG, dry-matter intake, F:G and mortality only for one matched cohort and period", () => {
  const baseline=productionBaselineFixture();
  const period="period:bovine_qro_001_december";
  const cohort="cohort:QRO-COHORTE-001";
  const weightAt="2026-12-31T08:00:00Z";
  const feedAt="2026-12-31T09:00:00Z";
  const weights=[
    reading("bovine_growth_cohort_id","QRO-COHORTE-001","cohort_ref",weightAt,[period,cohort]),
    reading("bovine_start_weight_kg",320,"kg live weight","2026-12-01T08:00:00Z",[period,cohort]),
    reading("bovine_end_weight_kg",380,"kg live weight",weightAt,[period,cohort]),
    reading("bovine_start_scale_id","scale-001","scale_ref","2026-12-01T08:00:00Z",[period,cohort]),
    reading("bovine_end_scale_id","scale-001","scale_ref",weightAt,[period,cohort]),
    reading("bovine_start_weighing_protocol","pre_feed","protocol_code","2026-12-01T08:00:00Z",[period,cohort]),
    reading("bovine_end_weighing_protocol","pre_feed","protocol_code",weightAt,[period,cohort])
  ];
  const feed=[
    reading("bovine_feed_cohort_id","QRO-COHORTE-001","cohort_ref",feedAt,[period,cohort]),
    reading("bovine_feed_offered_kg_as_fed",12000,"kg as-fed",feedAt,[period,cohort]),
    reading("bovine_feed_refused_kg_as_fed",1200,"kg as-fed",feedAt,[period,cohort]),
    reading("bovine_feed_dry_matter_fraction",0.88,"fraction",feedAt,[period,cohort,"feed_analysis:dm_001"],"documented"),
    reading("bovine_animal_days",600,"animal_days",feedAt,[period,cohort]),
    reading("bovine_deaths_count",1,"head",feedAt,[period,cohort])
  ];
  const observations=[
    productionObservation({
      id:"bovine_weights_001",pathwayId:"livestock_cycle_monitoring",systemId:"nodaltra_agro_livestock",
      observedAt:weightAt,metrics:weights
    }),
    productionObservation({
      id:"bovine_feed_001",pathwayId:"livestock_feed_efficiency",systemId:"nodaltra_agro_livestock",
      observedAt:feedAt,metrics:feed
    })
  ];
  const result=evaluateBovineProductionPathway({baseline,observations});
  assert.equal(result.status,"complete");
  assert.equal(result.predictionEnabled,false);
  assert.equal(result.runtimeGrantable,false);
  assert.deepEqual(result.executableActions,[]);
  assert.equal(result.calculations.find(item=>item.metricId==="bovine_average_daily_gain_kg_day").value,2);
  assert.equal(result.calculations.find(item=>item.metricId==="bovine_dry_matter_intake_kg_head_day").value,15.84);
  assert.equal(result.calculations.find(item=>item.metricId==="bovine_feed_to_gain_kg_dm_per_kg_gain").value,7.92);
  assert.ok(Math.abs(result.calculations.find(item=>item.metricId==="bovine_mortality_per_1000_animal_days").value-(1000/600))<1e-12);
});

test("bovine pathway with mismatched scale, weighing protocol or period abstains from ADG and feed-to-gain", () => {
  const baseline=productionBaselineFixture();
  const period="period:bovine_qro_001_december";
  const cohort="cohort:QRO-COHORTE-001";
  const at="2026-12-31T08:00:00Z";
  const observations=[
    productionObservation({
      id:"bovine_incomparable_weights",pathwayId:"livestock_cycle_monitoring",systemId:"nodaltra_agro_livestock",
      observedAt:at,metrics:[
        reading("bovine_growth_cohort_id","QRO-COHORTE-001","cohort_ref",at,[period,cohort]),
        reading("bovine_start_weight_kg",320,"kg live weight","2026-12-01T08:00:00Z",[period,cohort]),
        reading("bovine_end_weight_kg",380,"kg live weight",at,[period,cohort]),
        reading("bovine_start_scale_id","scale-001","scale_ref","2026-12-01T08:00:00Z",[period,cohort]),
        reading("bovine_end_scale_id","scale-002","scale_ref",at,[period,cohort]),
        reading("bovine_start_weighing_protocol","pre_feed","protocol_code","2026-12-01T08:00:00Z",[period,cohort]),
        reading("bovine_end_weighing_protocol","as_fed","protocol_code",at,[period,cohort])
      ]
    }),
    productionObservation({
      id:"bovine_feed_different_period",pathwayId:"livestock_feed_efficiency",systemId:"nodaltra_agro_livestock",
      observedAt:at,metrics:[
        reading("bovine_feed_cohort_id","QRO-COHORTE-001","cohort_ref",at,["period:bovine_qro_001_other",cohort]),
        reading("bovine_feed_offered_kg_as_fed",12000,"kg as-fed",at,["period:bovine_qro_001_other",cohort]),
        reading("bovine_feed_refused_kg_as_fed",1200,"kg as-fed",at,["period:bovine_qro_001_other",cohort]),
        reading("bovine_feed_dry_matter_fraction",0.88,"fraction",at,["period:bovine_qro_001_other",cohort],"documented"),
        reading("bovine_animal_days",600,"animal_days",at,["period:bovine_qro_001_other",cohort]),
        reading("bovine_deaths_count",1,"head",at,["period:bovine_qro_001_other",cohort])
      ]
    })
  ];
  const result=evaluateBovineProductionPathway({baseline,observations});
  assert.equal(result.predictionEnabled,false);
  assert.equal(result.calculations.some(item=>item.metricId==="bovine_average_daily_gain_kg_day"),false);
  assert.equal(result.calculations.some(item=>item.metricId==="bovine_feed_to_gain_kg_dm_per_kg_gain"),false);
  assert.ok(result.missingInformation.some(item=>item.includes("báscula")));
  assert.ok(result.missingInformation.some(item=>item.includes("periodo")));
});


test("maize ETc abstains when documented Kc stage differs from observed field phenology", () => {
  const baseline=productionBaselineFixture();
  const stageAt="2026-12-20T08:00:00Z";
  const climateAt="2026-12-20T12:00:00Z";
  const observations=[
    productionObservation({
      id:"observed_maize_stage",pathwayId:"crop_cycle_monitoring",systemId:"nodaltra_agro_production",
      observedAt:stageAt,
      metrics:[reading("maize_phenological_stage","R1","stage_code",stageAt,["field_scout_001"])]
    }),
    productionObservation({
      id:"documented_kc_different_stage",pathwayId:"crop_water_demand",systemId:"nodaltra_agro_production",
      observedAt:climateAt,
      metrics:[
        reading("maize_reference_et0_mm_day",4,"mm/day",climateAt,["climate_day:2026-12-20","source:FAO56_PM_ET0"]),
        reading("maize_crop_coefficient_kc",0.8,"dimensionless",climateAt,["climate_day:2026-12-20","source:INIFAP_KC_TABLE","kc_profile:maize_qro_r2"],"documented"),
        reading("maize_kc_stage_code","R2","stage_code",climateAt,["climate_day:2026-12-20","kc_profile:maize_qro_r2"],"documented")
      ]
    })
  ];
  const result=evaluateMaizeProductionPathway({baseline,observations});
  assert.equal(result.calculations.some(item=>item.metricId==="maize_standard_crop_evapotranspiration_mm_day"),false);
  assert.ok(result.missingInformation.some(item=>item.includes("etapa fenológica observada coincidente")));
});


test("maize historical ETc uses the latest field stage at or before its climate day, not a later current stage", () => {
  const baseline=productionBaselineFixture();
  const earlierStageAt="2026-12-20T08:00:00Z";
  const laterStageAt="2026-12-21T08:00:00Z";
  const climateAt="2026-12-20T23:59:59Z";
  const observations=[
    productionObservation({
      id:"historical_stage_r1",pathwayId:"crop_cycle_monitoring",systemId:"nodaltra_agro_production",
      observedAt:earlierStageAt,
      metrics:[reading("maize_phenological_stage","R1","stage_code",earlierStageAt,["field_scout:2026-12-20"])]
    }),
    productionObservation({
      id:"current_stage_r2",pathwayId:"crop_cycle_monitoring",systemId:"nodaltra_agro_production",
      observedAt:laterStageAt,
      metrics:[reading("maize_phenological_stage","R2","stage_code",laterStageAt,["field_scout:2026-12-21"])]
    }),
    productionObservation({
      id:"historical_weather",pathwayId:"crop_water_demand",systemId:"nodaltra_public_meteorology",
      observedAt:climateAt,
      metrics:[
        reading("maize_reference_et0_mm_day",4,"mm/day",climateAt,[
          "climate_day:2026-12-20","source:nasa_power_daily"
        ],"derived"),
        reading("maize_crop_coefficient_kc",0.8,"dimensionless",climateAt,[
          "climate_day:2026-12-20","source:INIFAP_KC_TABLE","kc_profile:maize_qro_r1"
        ],"documented"),
        reading("maize_kc_stage_code","R1","stage_code",climateAt,[
          "climate_day:2026-12-20","kc_profile:maize_qro_r1"
        ],"documented")
      ]
    })
  ];
  observations[2].temporalKind="modelled";
  observations[2].validAt=climateAt;
  observations[2].sourceRef="nasa_power_daily";
  const result=evaluateMaizeProductionPathway({baseline,observations});
  const etc=result.calculations.find(item=>item.metricId==="maize_standard_crop_evapotranspiration_mm_day");
  assert.ok(etc);
  assert.equal(etc.value,3.2);
  assert.equal(etc.fieldObservedStageCode,"R1");
  assert.equal(result.calculations.find(item=>item.metricId==="maize_phenological_stage").value,"R2");
  assert.ok(etc.evidenceRefs.includes("field_scout:2026-12-20"));
});

test("production pathways ignore degraded observations and sources below owner baseline quality thresholds", () => {
  const baseline=productionBaselineFixture();
  const at="2026-12-31T08:00:00Z";
  const degraded=productionObservation({
    id:"degraded_stage",pathwayId:"crop_cycle_monitoring",systemId:"nodaltra_agro_production",
    observedAt:at,
    metrics:[reading("maize_phenological_stage","R1","stage_code",at,["field_scout_001"])]
  });
  degraded.healthStatus="degraded";
  const incomplete=productionObservation({
    id:"incomplete_stage",pathwayId:"crop_cycle_monitoring",systemId:"nodaltra_agro_production",
    observedAt:at,
    metrics:[reading("maize_phenological_stage","R2","stage_code",at,["field_scout_002"])]
  });
  incomplete.dataCompletenessPercent=50;
  const unavailable=productionObservation({
    id:"unavailable_source_stage",pathwayId:"crop_cycle_monitoring",systemId:"nodaltra_agro_production",
    observedAt:at,
    metrics:[reading("maize_phenological_stage","R3","stage_code",at,["field_scout_003"])]
  });
  unavailable.sourceAvailabilityPercent=70;
  const result=evaluateMaizeProductionPathway({baseline,observations:[degraded,incomplete,unavailable]});
  assert.equal(result.status,"insufficient");
  assert.equal(result.calculations.length,0);
  assert.ok(result.missingInformation.some(item=>item.includes("Etapa fenológica")));
});
