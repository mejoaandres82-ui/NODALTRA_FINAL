import {
  validateAgentDecisionContext,
  evaluateDecisionGate
} from "../../nodaltra-intelligence-contracts/src/index.mjs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CODE = /^[a-z][a-z0-9_.-]{1,63}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const BPS = 10000n;
const QUANTITY_SCALE = 1000000n;
const ECONOMIC_VERSION = "nodaltra-agro-sale/1.0.0";

function fail(code, message) {
  throw Object.assign(new TypeError(message), { code });
}
function record(value, field) {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail("INVALID_OBJECT", field + " debe ser un objeto.");
  return value;
}
function text(value, field, max = 240) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > max) fail("INVALID_TEXT", field + " debe ser texto no vacío.");
  return value.trim();
}
function oneOf(value, allowed, field) {
  if (!(allowed instanceof Set) || !allowed.has(value)) fail("INVALID_ENUM", field + " contiene un valor no permitido.");
  return value;
}
function uuid(value, field) {
  if (typeof value !== "string" || !UUID.test(value)) fail("INVALID_UUID", field + " debe ser UUID.");
  return value;
}
function dateOnly(value, field) {
  if (typeof value !== "string" || !DATE.test(value)) fail("INVALID_DATE", field + " debe usar YYYY-MM-DD.");
  const d = new Date(value + "T00:00:00.000Z");
  if (!Number.isFinite(d.getTime()) || d.toISOString().slice(0, 10) !== value) fail("INVALID_DATE", field + " no es fecha real.");
  return value;
}
function dateTime(value, field) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T/.test(value) || !/(?:Z|[+-]\d{2}:\d{2})$/.test(value) || !Number.isFinite(Date.parse(value))) {
    fail("INVALID_DATETIME", field + " requiere ISO 8601 con zona horaria.");
  }
  dateOnly(value.slice(0, 10), field);
  return value;
}
function integer(value, field, min = 0, max = 10000) {
  if (!Number.isInteger(value) || value < min || value > max) fail("INVALID_INTEGER", field + " fuera de rango.");
  return value;
}
function amountMinor(value, field) {
  if (typeof value !== "string" || !/^(?:0|[1-9][0-9]*)$/.test(value)) fail("INVALID_MINOR_AMOUNT", field + " debe ser entero en unidades menores, como texto.");
  return BigInt(value);
}
function decimalMicros(value, field) {
  if (typeof value !== "string" || !/^(?:0|[1-9][0-9]*)(?:\.[0-9]{1,6})?$/.test(value)) {
    fail("INVALID_QUANTITY", field + " debe ser decimal no negativo con hasta seis posiciones.");
  }
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole) * QUANTITY_SCALE + BigInt((fraction + "000000").slice(0, 6));
}
function divRoundHalfUp(numerator, denominator) {
  if (denominator <= 0n) fail("INVALID_DENOMINATOR", "El divisor debe ser positivo.");
  return (numerator + denominator / 2n) / denominator;
}
function divCeil(numerator, denominator) {
  if (denominator <= 0n) fail("INVALID_DENOMINATOR", "El divisor debe ser positivo.");
  return (numerator + denominator - 1n) / denominator;
}
function formatScaled(value, scale = QUANTITY_SCALE) {
  const negative = value < 0n;
  const abs = negative ? -value : value;
  const whole = abs / scale;
  const fraction = String(abs % scale).padStart(String(scale).length - 1, "0").replace(/0+$/, "");
  return (negative ? "-" : "") + String(whole) + (fraction ? "." + fraction : "");
}
function canonicalJson(value) {
  if (Array.isArray(value)) return "[" + value.map(canonicalJson).join(",") + "]";
  if (value && typeof value === "object") {
    return "{" + Object.keys(value).filter(key => value[key] !== undefined).sort()
      .map(key => JSON.stringify(key) + ":" + canonicalJson(value[key])).join(",") + "}";
  }
  return JSON.stringify(value);
}
async function sha256Hex(value) {
  const bytes = new TextEncoder().encode(typeof value === "string" ? value : canonicalJson(value));
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}
function scopeIdentifier(value, field) {
  if (typeof value !== "string" || value.length < 1 || value.length > 128
    || !/^[a-zA-Z0-9][a-zA-Z0-9._:-]*$/.test(value)) {
    fail("INVALID_SCOPE_ID", field + " no tiene el formato de identificador de scope de NODALTRA.");
  }
  return value;
}
async function contractScopeUuid(reference, domain) {
  // PR #134 uses UUID contract fields; NODALTRA's tenant/location IDs are
  // opaque text and actor/member IDs are internal identities. Derive stable,
  // domain-separated pseudonymous UUIDs for model context only. Never use them
  // for SQL auth, API authorization, or database lookup.
  const hex = (await sha256Hex("nodaltra:agent-context:" + domain + ":v1:" + reference)).slice(0, 32).split("");
  hex[12] = "5";
  hex[16] = (parseInt(hex[16], 16) & 0x3 | 0x8).toString(16);
  const value = hex.join("");
  return value.slice(0, 8) + "-" + value.slice(8, 12) + "-" + value.slice(12, 16) + "-" + value.slice(16, 20) + "-" + value.slice(20);
}
function normalizeTemporal(value) {
  if (value instanceof Date) return value.toISOString();
  return value == null ? null : String(value);
}
function normalizeDate(value) {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return value == null ? null : String(value);
}
function mexicoCalendarDate(value) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Mexico_City", year: "numeric", month: "2-digit", day: "2-digit"
  }).formatToParts(new Date(value));
  const part = type => parts.find(item => item.type === type)?.value;
  return part("year") + "-" + part("month") + "-" + part("day");
}
function addFact(facts, key, value, unit, classification, sourceId, observedAt) {
  if (value === undefined || value === null || value === "") return;
  if (!CODE.test(key)) fail("INVALID_FACT_KEY", "Clave de hecho no válida: " + key);
  const normalizedValue = value instanceof Date ? value.toISOString().slice(0, 10) : value;
  facts.push({
    key, value: typeof normalizedValue === "number" || typeof normalizedValue === "boolean" ? normalizedValue : String(normalizedValue),
    unit: unit || null, classification, sourceIds: [sourceId], observedAt
  });
}

/**
 * Construye el contexto exclusivamente con filas que el caller ya leyó dentro de
 * un transaction scope autorizado. Los hechos del formulario/registro no se
 * reinterpretan como mediciones físicas verificadas.
 */
/**
 * Distributes whole-lot cost over the quantity currently evaluated for sale.
 * Cost is attributed by original produced quantity, without unit conversion.
 */
export function allocateAgroLotCostsToSaleQuantity({ productionCosts = [], producedQuantity, saleQuantity } = {}) {
  if (!Array.isArray(productionCosts) || productionCosts.length > 500) {
    fail("INVALID_PRODUCTION_COSTS", "productionCosts debe ser un arreglo de hasta 500 registros.");
  }
  const produced = decimalMicros(String(producedQuantity ?? ""), "producedQuantity");
  const sale = decimalMicros(String(saleQuantity ?? ""), "saleQuantity");
  if (produced <= 0n || sale <= 0n || sale > produced) {
    fail("INVALID_COST_ALLOCATION_QUANTITY", "La cantidad de venta debe ser positiva y no superar la producción original.");
  }
  return productionCosts.map((item, index) => {
    record(item, "productionCosts[" + index + "]");
    const amount = amountMinor(item.amountMinor, "productionCosts.amountMinor");
    return {
      ...item,
      amountMinor: divRoundHalfUp(amount * sale, produced).toString(),
      allocationBasisQuantity: String(producedQuantity),
      allocationSaleQuantity: String(saleQuantity)
    };
  });
}

export async function buildAgroLotDecisionContext(input) {
  record(input, "input");
  const tenantRef = scopeIdentifier(input.tenantId, "tenantId");
  const actorRef = uuid(input.actorId, "actorId");
  const locationRef = scopeIdentifier(input.locationId, "locationId");
  const tenantId = await contractScopeUuid(tenantRef, "tenant");
  const actorId = await contractScopeUuid(actorRef, "actor");
  const locationContextId = await contractScopeUuid(locationRef, "location");
  const organization = record(input.organization || {}, "organization");
  const participant = record(input.participant || {}, "participant");
  const membershipRefHash = participant.membershipId
    ? await sha256Hex("nodaltra:agent-context:membership:v1:" + text(participant.membershipId, "participant.membershipId", 128))
    : null;
  const lot = record(input.lot, "lot");
  uuid(lot.productionLotId, "lot.productionLotId");
  const retrievedAt = dateTime(input.retrievedAt || new Date().toISOString(), "retrievedAt");
  const operationDate = dateOnly(input.operationDate || mexicoCalendarDate(retrievedAt), "operationDate");
  const quality = record(input.quality || {}, "quality");
  const traceability = record(input.traceability || {}, "traceability");
  const economicsInput = record(input.economics || {}, "economics");
  const productionCosts = Array.isArray(economicsInput.productionCosts) ? economicsInput.productionCosts : [];
  const ownOffers = Array.isArray(economicsInput.ownOffers) ? economicsInput.ownOffers : [];
  const marketQuotes = Array.isArray(economicsInput.marketQuotes) ? economicsInput.marketQuotes : [];
  const publicDemandSignals = Array.isArray(economicsInput.publicDemandSignals) ? economicsInput.publicDemandSignals : [];
  const costLedgerVisible = economicsInput.costLedgerVisible !== false;
  const ownOffersVisible = economicsInput.ownOffersVisible !== false;
  const costLedgerAvailable = economicsInput.costLedgerAvailable ?? null;
  const costLedgerFormat = typeof economicsInput.costLedgerFormat === "string" ? economicsInput.costLedgerFormat : "unavailable";
  const marketReferenceAvailable = economicsInput.marketReferenceAvailable !== false;
  const historicalReferenceAvailable = economicsInput.historicalReferenceAvailable !== false;
  const siapHistorical = Array.isArray(economicsInput.siapHistorical) ? economicsInput.siapHistorical : [];
  const lotCostContextInput = economicsInput.lotCostContext && typeof economicsInput.lotCostContext === "object"
    ? record(economicsInput.lotCostContext, "economics.lotCostContext") : {};
  const lotCostContextMaterial = lotCostContextInput.material && typeof lotCostContextInput.material === "object"
    ? lotCostContextInput.material : null;
  const lotCostContextVersion = typeof lotCostContextInput.version === "string" ? lotCostContextInput.version : null;
  const lotCostContextStatus = typeof lotCostContextInput.status === "string" ? lotCostContextInput.status : "unavailable";
  const lotCostContextSha256 = lotCostContextMaterial ? await sha256Hex(lotCostContextMaterial) : null;
  const costCoverageStatus = typeof lotCostContextInput.coverageStatus === "string" ? lotCostContextInput.coverageStatus : "missing";
  const costCoverageScope = typeof lotCostContextInput.costScope === "string" ? lotCostContextInput.costScope : null;
  const costCoverageMaterial = lotCostContextMaterial?.coverage && typeof lotCostContextMaterial.coverage === "object" ? lotCostContextMaterial.coverage : {};
  const costCoveragePeriodStart = typeof costCoverageMaterial.periodStart === "string" ? costCoverageMaterial.periodStart : null;
  const costCoveragePeriodEnd = typeof costCoverageMaterial.periodEnd === "string" ? costCoverageMaterial.periodEnd : null;
  const includedCostCodes = Array.isArray(costCoverageMaterial.includedCostCodes) ? costCoverageMaterial.includedCostCodes : [];
  const excludedCostCodes = Array.isArray(costCoverageMaterial.excludedCostCodes) ? costCoverageMaterial.excludedCostCodes : [];
  const excludedCapturedCostCount = productionCosts.filter(row=>row.recordBasis === "actual" && excludedCostCodes.includes(row.costCode)).length;
  const unclassifiedCapturedCostCount = productionCosts.filter(row=>row.recordBasis === "actual" && !includedCostCodes.includes(row.costCode) && !excludedCostCodes.includes(row.costCode)).length;
  const outOfCoverageCostCount = productionCosts.filter(row=>row.occurredOn && ((costCoveragePeriodStart && row.occurredOn < costCoveragePeriodStart) || (costCoveragePeriodEnd && row.occurredOn > costCoveragePeriodEnd))).length;
  const allocationReadComplete = lotCostContextMaterial?.allocationReadComplete !== false;
  const versionedLedgerAvailable = lotCostContextInput.versionedLedgerAvailable !== false;
  const legacyLedgerAvailable = lotCostContextInput.legacyLedgerAvailable !== false;
  const legacyReadComplete = lotCostContextInput.legacyReadComplete !== false;
  const mixedProductionCostCurrencies = productionCosts.some(row=>row.currencyCode !== (lot.currency || "MXN"));
  const parentCostAllocations = Array.isArray(lotCostContextInput.parentCostAllocations) ? lotCostContextInput.parentCostAllocations : [];
  const parentCostAllocationCount = Number.isInteger(lotCostContextInput.parentAllocationCount)
    ? lotCostContextInput.parentAllocationCount : parentCostAllocations.length;
  const fullEconomicCostCoverageReady = costLedgerVisible && costLedgerAvailable !== false
    && lotCostContextStatus === "complete" && costCoverageStatus === "complete"
    && costCoverageScope === "full_economic" && parentCostAllocationCount === 0
    && excludedCapturedCostCount === 0 && unclassifiedCapturedCostCount === 0 && outOfCoverageCostCount === 0
    && versionedLedgerAvailable && allocationReadComplete && legacyLedgerAvailable && legacyReadComplete
    && !mixedProductionCostCurrencies && Boolean(lotCostContextSha256);
  const costEvidenceHash = await sha256Hex(productionCosts.map(row=>({
    costId:row.costId,costCode:row.costCode,amountMinor:row.amountMinor,currencyCode:row.currencyCode,
    recordBasis:row.recordBasis,evidenceStatus:row.evidenceStatus,reviewStatus:row.reviewStatus,
    allocationStatus:row.allocationStatus,occurredOn:row.occurredOn,sourceRef:row.sourceRef,
    evidenceRefs:row.evidenceRefs
  })));
  const economicEvidenceHash = await sha256Hex({
    lotCostContextVersion,lotCostContextStatus,lotCostContextSha256,costCoverageStatus,costCoverageScope,parentCostAllocationCount,
    versionedLedgerAvailable,allocationReadComplete,legacyLedgerAvailable,legacyReadComplete,
    productionCosts:productionCosts.map(row=>({
      costId:row.costId,costCode:row.costCode,amountMinor:row.amountMinor,currencyCode:row.currencyCode,
      recordBasis:row.recordBasis,evidenceStatus:row.evidenceStatus,reviewStatus:row.reviewStatus,
      allocationStatus:row.allocationStatus,occurredOn:row.occurredOn,sourceRef:row.sourceRef,
      evidenceRefs:row.evidenceRefs
    })),
    ownOffers:ownOffers.map(row=>({
      supplyOfferId:row.supplyOfferId,status:row.status,quantityAvailable:row.quantityAvailable,
      quantityUnit:row.quantityUnit,priceMinor:row.priceMinor,currency:row.currency,
      updatedAt:row.updatedAt,deliveryFrom:row.deliveryFrom,deliveryUntil:row.deliveryUntil
    })),
    marketQuotes:marketQuotes.map(row=>({
      sourceRecordId:row.sourceRecordId,observedOn:row.observedOn,sourceSha256:row.sourceSha256,
      reviewStatus:row.reviewStatus,reviewedAt:row.reviewedAt,productCode:row.productCode,
      normalizedModePerKg:row.normalizedModePerKg,origin:row.origin,qualityGrade:row.qualityGrade,
      presentation:row.presentation
    })),
    publicDemandSignals:publicDemandSignals.map(row=>({
      publicRef:row.publicRef,productCategory:row.productCategory,productName:row.productName,
      quantityOpen:row.quantityOpen,quantityUnit:row.quantityUnit,targetPriceMinor:row.targetPriceMinor,
      currency:row.currency,destinationStateCode:row.destinationStateCode,
      destinationMunicipalityName:row.destinationMunicipalityName,
      deliveryFrom:row.deliveryFrom,deliveryUntil:row.deliveryUntil
    })),
    siapHistorical:siapHistorical.map(row=>({
      agriculturalYear:row.agriculturalYear,sourceSha256:row.sourceSha256,cropCode:row.cropCode,
      productionVolume:row.productionVolume,productionUnit:row.productionUnit,
      averageRuralPriceMxn:row.averageRuralPriceMxn,priceUnit:row.priceUnit
    }))
  });
  const stateCode = typeof lot.stateCode === "string" && /^MX-[A-Z]{3}$/.test(lot.stateCode) ? lot.stateCode : "MX-UNK";
  const snapshot = {
    tenantRef, tenantContractId: tenantId, actorRef, actorContractId: actorId,
    locationRef, locationContractId: locationContextId, operationDate,
    organization: {
      tenantName: organization.tenantName || null,
      locationName: organization.locationName || null,
      industryCode: organization.industryCode || null,
      organizationStructure: organization.organizationStructure || null,
      profileRevision: organization.profileRevision || null,
      enabledModules: Array.isArray(organization.enabledModules) ? [...organization.enabledModules].sort() : []
    },
    participant: {
      membershipId: participant.membershipId || null,
      permissions: Array.isArray(input.permissions) ? [...input.permissions].sort() : []
    },
    lot: {
      productionLotId: lot.productionLotId, lotCode: lot.lotCode, productCode: lot.productCode,
      productName: lot.productName, productCategory: lot.productCategory, speciesName: lot.speciesName,
      varietyOrBreed: lot.varietyOrBreed || null,
      quantityProduced: lot.quantityProduced, quantityAvailable: lot.quantityAvailable,
      quantityReserved: lot.quantityReserved, quantitySold: lot.quantitySold, quantityLost: lot.quantityLost,
      quantityUnit: lot.quantityUnit, currency: lot.currency,
      producedOn: normalizeDate(lot.producedOn), harvestOn: normalizeDate(lot.harvestOn),
      bestBefore: normalizeDate(lot.bestBefore), qualityStatus: lot.qualityStatus, status: lot.status,
      stateCode, municipalityCode:lot.municipalityCode||null, municipalityName: lot.municipalityName,
      commercialPresentation:typeof lot.attributes?.presentation==="string"?lot.attributes.presentation:null,
      qualityGrade:typeof lot.attributes?.qualityGrade==="string"?lot.attributes.qualityGrade:null,
      productionUnitName: lot.productionUnitName, productionUnitType: lot.productionUnitType,
      productionUnitVerificationStatus: lot.productionUnitVerificationStatus || null,
      productiveArea: lot.productiveArea || null, areaUnit: lot.areaUnit || null,
      cycleType: lot.cycleType, cycleProductName: lot.cycleProductName, cycleSpeciesName: lot.cycleSpeciesName,
      cycleVarietyOrBreed: lot.cycleVarietyOrBreed || null, cycleProductionSystem: lot.cycleProductionSystem || null,
      cycleStartsOn: normalizeDate(lot.cycleStartsOn), cycleExpectedEndsOn: normalizeDate(lot.cycleExpectedEndsOn),
      cyclePlannedQuantity: lot.cyclePlannedQuantity || null, cycleActualQuantity: lot.cycleActualQuantity || null,
      cycleQuantityUnit: lot.cycleQuantityUnit || null, cycleAreaPlanted: lot.cycleAreaPlanted || null,
      cycleAreaHarvested: lot.cycleAreaHarvested || null, cycleStatus: lot.cycleStatus || null
    },
    quality: { count: Number(quality.count || 0), latestStatus: quality.latestStatus || null, latestCheckedAt: normalizeTemporal(quality.latestCheckedAt) },
    traceability: { count: Number(traceability.count || 0), latestEventType: traceability.latestEventType || null, latestOccurredAt: normalizeTemporal(traceability.latestOccurredAt), latestEventHash: traceability.latestEventHash || null },
    economics: { evidenceHash:economicEvidenceHash,lotCostContextVersion,lotCostContextStatus,lotCostContextSha256,costCoverageStatus,costCoverageScope,parentCostAllocationCount,costEntryCount:productionCosts.length,ownOfferCount:ownOffers.length,marketQuoteCount:marketQuotes.length,siapHistoricalCount:siapHistorical.length }
  };
  const snapshotHash = await sha256Hex(snapshot);
  const contextId = "ctx_" + snapshotHash.slice(0, 32);
  const sourceId = "agro_lot_snapshot";
  const scopeSourceId = "authenticated_scope";
  const scopeSnapshotHash = await sha256Hex({
    tenantRef, locationRef, actorId, membershipId: participant.membershipId || null,
    tenantName: organization.tenantName || null,
    locationName: organization.locationName || null,
    industryCode: organization.industryCode || null,
    organizationStructure: organization.organizationStructure || null,
    profileRevision: organization.profileRevision || null,
    enabledModules: Array.isArray(organization.enabledModules) ? [...organization.enabledModules].sort() : [],
    permissions: Array.isArray(input.permissions) ? [...input.permissions].sort() : []
  });
  const tenantReferenceHash = await sha256Hex("nodaltra:agent-context:tenant-reference:v1:" + tenantRef);
  const locationReferenceHash = await sha256Hex("nodaltra:agent-context:location-reference:v1:" + locationRef);
  const actorReferenceHash = await sha256Hex("nodaltra:agent-context:actor-reference:v1:" + actorRef);
  const facts = [];
  addFact(facts, "tenant.scope_reference_hash", tenantReferenceHash, null, "observed", scopeSourceId, retrievedAt);
  addFact(facts, "location.scope_reference_hash", locationReferenceHash, null, "observed", scopeSourceId, retrievedAt);
  addFact(facts, "participant.actor_reference_hash", actorReferenceHash, null, "observed", scopeSourceId, retrievedAt);
  addFact(facts, "participant.membership_reference_hash", membershipRefHash, null, "observed", scopeSourceId, retrievedAt);
  addFact(facts, "organization.name", organization.tenantName, null, "declared", scopeSourceId, retrievedAt);
  addFact(facts, "location.name", organization.locationName, null, "declared", scopeSourceId, retrievedAt);
  addFact(facts, "organization.industry_code", organization.industryCode, null, "declared", sourceId, retrievedAt);
  addFact(facts, "organization.structure", organization.organizationStructure, null, "declared", sourceId, retrievedAt);
  addFact(facts, "organization.profile_revision", organization.profileRevision, null, "observed", sourceId, retrievedAt);
  for (const moduleCode of (Array.isArray(organization.enabledModules) ? organization.enabledModules : [])) {
    addFact(facts, "organization.module_" + String(moduleCode).replace(/[^a-zA-Z0-9]/g, "_"), true, null, "declared", sourceId, retrievedAt);
  }
  for (const permission of (Array.isArray(input.permissions) ? input.permissions : [])) {
    addFact(facts, "participant.permission_" + String(permission).replace(/[^a-zA-Z0-9]/g, "_"), true, null, "observed", scopeSourceId, retrievedAt);
  }
  addFact(facts, "lot.code", lot.lotCode, null, "declared", sourceId, retrievedAt);
  addFact(facts, "lot.product_name", lot.productName, null, "declared", sourceId, retrievedAt);
  addFact(facts, "lot.product_category", lot.productCategory, null, "declared", sourceId, retrievedAt);
  addFact(facts, "lot.product_code", lot.productCode, null, "declared", sourceId, retrievedAt);
  addFact(facts, "lot.species_name", lot.speciesName, null, "declared", sourceId, retrievedAt);
  addFact(facts, "lot.quantity_produced", lot.quantityProduced, lot.quantityUnit, "derived", sourceId, retrievedAt);
  addFact(facts, "lot.quantity_available", lot.quantityAvailable, lot.quantityUnit, "derived", sourceId, retrievedAt);
  addFact(facts, "lot.quantity_reserved", lot.quantityReserved, lot.quantityUnit, "derived", sourceId, retrievedAt);
  addFact(facts, "lot.quantity_sold", lot.quantitySold, lot.quantityUnit, "derived", sourceId, retrievedAt);
  addFact(facts, "lot.quantity_lost", lot.quantityLost, lot.quantityUnit, "derived", sourceId, retrievedAt);
  addFact(facts, "lot.quality_status", lot.qualityStatus, null, "derived", sourceId, retrievedAt);
  addFact(facts, "lot.status", lot.status, null, "derived", sourceId, retrievedAt);
  addFact(facts, "lot.harvest_on", lot.harvestOn, null, "declared", sourceId, retrievedAt);
  addFact(facts, "lot.best_before", lot.bestBefore, null, "declared", sourceId, retrievedAt);
  addFact(facts, "lot.state_code", stateCode, null, "declared", sourceId, retrievedAt);
  addFact(facts, "lot.municipality", lot.municipalityName, null, "declared", sourceId, retrievedAt);
  addFact(facts,"lot.municipality_code",lot.municipalityCode,null,"declared",sourceId,retrievedAt);
  addFact(facts,"lot.commercial_presentation",typeof lot.attributes?.presentation==="string"?lot.attributes.presentation:null,null,"declared",sourceId,retrievedAt);
  addFact(facts,"lot.quality_grade",typeof lot.attributes?.qualityGrade==="string"?lot.attributes.qualityGrade:null,null,"declared",sourceId,retrievedAt);
  addFact(facts, "lot.produced_on", lot.producedOn, null, "declared", sourceId, retrievedAt);
  addFact(facts, "lot.variety_or_breed", lot.varietyOrBreed, null, "declared", sourceId, retrievedAt);
  addFact(facts, "production_unit.name", lot.productionUnitName, null, "declared", sourceId, retrievedAt);
  addFact(facts, "production_unit.type", lot.productionUnitType, null, "declared", sourceId, retrievedAt);
  addFact(facts, "production_unit.verification_status", lot.productionUnitVerificationStatus, null, "observed", sourceId, retrievedAt);
  addFact(facts, "production_unit.productive_area", lot.productiveArea, lot.areaUnit, "declared", sourceId, retrievedAt);
  addFact(facts, "production_cycle.type", lot.cycleType, null, "declared", sourceId, retrievedAt);
  addFact(facts, "production_cycle.product", lot.cycleProductName, null, "declared", sourceId, retrievedAt);
  addFact(facts, "production_cycle.species", lot.cycleSpeciesName, null, "declared", sourceId, retrievedAt);
  addFact(facts, "production_cycle.variety_or_breed", lot.cycleVarietyOrBreed, null, "declared", sourceId, retrievedAt);
  addFact(facts, "production_cycle.production_system", lot.cycleProductionSystem, null, "declared", sourceId, retrievedAt);
  addFact(facts, "production_cycle.starts_on", lot.cycleStartsOn, null, "declared", sourceId, retrievedAt);
  addFact(facts, "production_cycle.expected_ends_on", lot.cycleExpectedEndsOn, null, "declared", sourceId, retrievedAt);
  addFact(facts, "production_cycle.planned_quantity", lot.cyclePlannedQuantity, lot.cycleQuantityUnit, "declared", sourceId, retrievedAt);
  addFact(facts, "production_cycle.actual_quantity", lot.cycleActualQuantity, lot.cycleQuantityUnit, "declared", sourceId, retrievedAt);
  addFact(facts, "production_cycle.area_planted", lot.cycleAreaPlanted, lot.areaUnit, "declared", sourceId, retrievedAt);
  addFact(facts, "production_cycle.area_harvested", lot.cycleAreaHarvested, lot.areaUnit, "declared", sourceId, retrievedAt);
  addFact(facts, "production_cycle.status", lot.cycleStatus, null, "observed", sourceId, retrievedAt);
  addFact(facts, "quality.check_count", Number(quality.count || 0), "checks", "observed", sourceId, retrievedAt);
  addFact(facts, "quality.latest_status", quality.latestStatus, null, "observed", sourceId, retrievedAt);
  addFact(facts, "traceability.event_count", Number(traceability.count || 0), "events", "observed", sourceId, retrievedAt);
  addFact(facts, "economic.cost_entry_count", productionCosts.length, "entries", "observed", productionCosts.length?"agro_cost_ledger":sourceId, retrievedAt);
  const lotCostContextSourceId = lotCostContextSha256 ? "agro_lot_cost_context" : productionCosts.length ? "agro_cost_ledger" : sourceId;
  addFact(facts, "economic.lot_cost_context_status", lotCostContextStatus, null, "observed", lotCostContextSourceId, retrievedAt);
  addFact(facts, "economic.lot_cost_context_sha256", lotCostContextSha256, null, "observed", lotCostContextSourceId, retrievedAt);
  addFact(facts, "economic.cost_coverage_status", costCoverageStatus, null, "declared", lotCostContextSourceId, retrievedAt);
  addFact(facts, "economic.excluded_captured_cost_count", excludedCapturedCostCount, "entries", "derived", lotCostContextSourceId, retrievedAt);
  addFact(facts, "economic.out_of_coverage_cost_count", outOfCoverageCostCount, "entries", "derived", lotCostContextSourceId, retrievedAt);
  addFact(facts, "economic.parent_cost_allocation_count", parentCostAllocationCount, "allocations", "observed", lotCostContextSourceId, retrievedAt);
  for (const [index,cost] of productionCosts.entries()) {
    const classification=cost.evidenceStatus==="documented"?"documented":cost.evidenceStatus==="disputed"?"contradicted":"declared";
    addFact(facts,"economic.cost_"+index+"_amount_minor",cost.amountMinor,cost.currencyCode,classification,"agro_cost_ledger",retrievedAt);
    addFact(facts,"economic.cost_"+index+"_review_status",cost.reviewStatus||"pending_review",null,"observed","agro_cost_ledger",retrievedAt);
  }
  addFact(facts,"economic.sniim_reference_count",marketQuotes.length,"quotes",marketQuotes.length?"observed":"declared",marketQuotes.length?"sniim_reviewed_market_reference":sourceId,retrievedAt);
  addFact(facts,"economic.public_demand_signal_count",publicDemandSignals.length,"requests",publicDemandSignals.length?"observed":"declared",publicDemandSignals.length?"nodaltra_public_buyer_demand":sourceId,retrievedAt);
  addFact(facts,"economic.siap_historical_rows",siapHistorical.length,"rows",siapHistorical.length?"observed":"declared",siapHistorical.length?"siap_municipal_historical_context":sourceId,retrievedAt);
  addFact(facts, "traceability.latest_event", traceability.latestEventType, null, "observed", sourceId, retrievedAt);

  const productAttributes = lot.attributes && typeof lot.attributes === "object" && !Array.isArray(lot.attributes) ? lot.attributes : {};
  const saleAlternatives = [];
  for (const quote of marketQuotes) {
    if (lot.quantityUnit !== "kg" || !quote.priceMinor || quote.currencyCode !== (lot.currency || "MXN")) continue;
    saleAlternatives.push({
      alternativeId:"sniim:"+String(quote.sourceRecordId||quote.productCode).slice(0,64),
      label:"Referencia mayorista SNIIM · "+String(quote.marketName||"mercado"),
      alternativeType:"public_market_reference",
      price:{basis:"market_quote",amountMinorPerUnit:quote.priceMinor,currencyCode:quote.currencyCode,unit:"kg",
        productCode:"SNIIM:"+String(quote.productCode),presentation:quote.presentation,qualityGrade:quote.qualityGrade,
        geographyCode:stateCode,observedAt:new Date(String(quote.observedOn)+"T12:00:00.000Z").toISOString(),
        sourceRef:quote.sourceRef,sourceSha256:quote.sourceSha256,sourceStatus:quote.verified?"verified":"pending_review",
        freshness:quote.freshness,evidenceStatus:quote.verified?"documented":"declared",
        counterpartyStatus:"unknown",paymentReliability:"unknown",commercialStatus:"open"}
    });
  }
  for (const offer of ownOffers) {
    if (offer.currency !== (lot.currency||"MXN") || offer.quantityUnit !== lot.quantityUnit) continue;
    const updatedAt = normalizeTemporal(offer.updatedAt) || retrievedAt;
    const age = Math.floor((Date.parse(retrievedAt)-Date.parse(updatedAt))/86400000);
    saleAlternatives.push({
      alternativeId:"seller-asking:"+String(offer.supplyOfferId).slice(0,48),
      label:"Precio solicitado por el propio vendedor",alternativeType:"seller_asking_reference",
      price:{basis:"seller_asking",amountMinorPerUnit:String(offer.priceMinor),currencyCode:offer.currency,
        unit:offer.quantityUnit,productCode:lot.productCode||"",presentation:productAttributes.presentation||"",
        qualityGrade:productAttributes.qualityGrade||"",geographyCode:stateCode,
        observedAt:new Date(updatedAt).toISOString(),sourceRef:offer.sourceRef,sourceSha256:offer.sourceSha256,
        sourceStatus:"pending_review",freshness:age<0?"unavailable":age<=3?"fresh":age<=7?"aging":"stale",
        evidenceStatus:"declared",counterpartyStatus:"unknown",paymentReliability:"unknown",
        commercialStatus:offer.status==="published"?"open":"withdrawn"}
    });
  }
  let saleEconomics = null;
  const availableQuantity = Number(lot.quantityAvailable);
  const allocatedProductionCosts = Number.isFinite(availableQuantity)&&availableQuantity>0&&lot.quantityProduced!=null
    ? allocateAgroLotCostsToSaleQuantity({
        productionCosts,
        producedQuantity:lot.quantityProduced,
        saleQuantity:lot.quantityAvailable
      })
    : [];
  if (Number.isFinite(availableQuantity) && availableQuantity > 0 && lot.quantityUnit && !mixedProductionCostCurrencies) {
    saleEconomics = calculateAgroSaleEconomics({
      schemaVersion:1,currencyCode:lot.currency||"MXN",
      commercialQuantity:{value:String(lot.quantityAvailable),unit:lot.quantityUnit},
      product:{productCode:lot.productCode||"",presentation:productAttributes.presentation||"",
        qualityGrade:productAttributes.qualityGrade||"",geographyCode:stateCode},
      productionCosts:allocatedProductionCosts,alternatives:saleAlternatives.filter(alternative=>
        alternative.price.basis!=="seller_asking" &&
        alternative.price.crosswalkApproved===true &&
        Boolean(lot.productCode) &&
        alternative.price.productCode===lot.productCode &&
        alternative.price.unit===lot.quantityUnit &&
        alternative.price.currencyCode===(lot.currency||"MXN") &&
        alternative.price.presentation===productAttributes.presentation &&
        alternative.price.qualityGrade===productAttributes.qualityGrade &&
        alternative.price.geographyCode===stateCode
      )
    });
  if (saleEconomics && !fullEconomicCostCoverageReady) {
    const coverageBlockers = [
      "complete_full_economic_cost_coverage_attestation_required",
      ...(parentCostAllocationCount > 0 ? ["parent_cost_allocations_require_lot_distribution"] : []),
      ...(excludedCapturedCostCount > 0 ? ["attestation_excludes_actual_costs_allocated_to_lot"] : []),
      ...(unclassifiedCapturedCostCount > 0 ? ["actual_cost_codes_not_classified_by_coverage_attestation"] : []),
      ...(outOfCoverageCostCount > 0 ? ["actual_costs_outside_attested_period"] : []),
      ...(mixedProductionCostCurrencies ? ["mixed_production_cost_currencies_require_explicit_fx_reconciliation"] : []),
      ...(!allocationReadComplete ? ["cost_allocation_read_limit_exceeded"] : []),
      ...(!legacyLedgerAvailable ? ["legacy_cost_ledger_not_readable"] : []),
      ...(!legacyReadComplete ? ["legacy_cost_ledger_read_limit_exceeded"] : [])
    ];
    saleEconomics = {
      ...saleEconomics,
      status: saleEconomics.status === "insufficient" ? "insufficient" : "partial",
      recommendationReady: false,
      economicLeaderAlternativeId: null,
      unitCostMinorPerCommercialUnit: null,
      missingInputs: [...new Set([...(saleEconomics.missingInputs || []), ...coverageBlockers])],
      alternatives: (saleEconomics.alternatives || []).map(alternative => ({
        ...alternative,
        netProceedsMinor: null,
        netMarginMinor: null,
        breakEvenPriceMinorPerUnit: null,
        warnings: [...(alternative.warnings || []), "Se ocultan net proceeds, margen y punto de equilibrio hasta contar con cobertura económica completa y asignaciones directas al lote."]
      })),
      assumptions: [...(saleEconomics.assumptions || []), "La recomendación económica permanece bloqueada hasta tener una atestación full_economic completa y ningún costo parental pendiente."]
    };
  }
  }
  const missingLegalFacts = [
    "legal_entity_id", "registered_activity_code", "seller_legal_role",
    "counterparty_role_and_identity", "operation_destination", "transport_modality",
    "custody_and_delivery_conditions", "contract_type", "payment_structure",
    "m26_operation_specific_evaluator"
  ];
  if (stateCode === "MX-UNK") missingLegalFacts.push("operation_state_jurisdiction");
  const missingEconomicInputs = saleEconomics?.missingInputs?.length
    ? [...saleEconomics.missingInputs]
    : [
        "actual_costs_allocated_to_lot", "equivalent_price_observation_or_buyer_offer",
        "commission_and_deductions", "logistics_cost", "payment_terms_and_financing",
        "quality_rejection_and_collection_evidence"
      ];
  if (!lot.productCode) missingEconomicInputs.push("lot_product_code_and_curated_product_crosswalk");
  if (marketQuotes.length && !(saleEconomics?.alternatives||[]).some(item=>item.comparable)) {
    missingEconomicInputs.push("approved_product_crosswalk_between_lot_and_sniim");
  }
  if (!productAttributes.presentation) missingEconomicInputs.push("lot_commercial_presentation");
  if (!productAttributes.qualityGrade) missingEconomicInputs.push("lot_verified_quality_grade");
  if (!costLedgerVisible) missingEconomicInputs.push("cost_ledger_permission_required");
  else if (costLedgerAvailable === false) missingEconomicInputs.push("cost_ledger_migration_pending");
  if (!marketReferenceAvailable) missingEconomicInputs.push("market_reference_migration_pending");
  else if (!marketQuotes.length) missingEconomicInputs.push("matched_current_wholesale_market_reference");
  if (!historicalReferenceAvailable) missingEconomicInputs.push("siap_reference_migration_pending");
  if (!(saleEconomics?.alternatives||[]).some(item=>item.comparable)) {
    missingEconomicInputs.push("commission_and_deductions");
    missingEconomicInputs.push("verified_loss_rate_or_zero_attestation");
    missingEconomicInputs.push("storage_cost_or_documented_zero");
    missingEconomicInputs.push("logistics_cost_or_documented_zero");
    missingEconomicInputs.push("payment_terms_and_financing_cost");
    missingEconomicInputs.push("other_selling_costs_or_documented_zero");
  }
  if (publicDemandSignals.length) missingEconomicInputs.push("public_buyer_target_is_not_a_firm_offer");
  if (costLedgerVisible && !fullEconomicCostCoverageReady) missingEconomicInputs.push("complete_full_economic_cost_coverage_attestation_required");
  if (parentCostAllocationCount > 0) missingEconomicInputs.push("parent_cost_allocations_require_lot_distribution");
  if (excludedCapturedCostCount > 0) missingEconomicInputs.push("attestation_excludes_actual_costs_allocated_to_lot");
  if (unclassifiedCapturedCostCount > 0) missingEconomicInputs.push("actual_cost_codes_not_classified_by_coverage_attestation");
  if (outOfCoverageCostCount > 0) missingEconomicInputs.push("actual_costs_outside_attested_period");
  if (!allocationReadComplete) missingEconomicInputs.push("cost_allocation_read_limit_exceeded");
  if (!versionedLedgerAvailable) missingEconomicInputs.push("append_only_cost_allocation_ledger_required");
  if (!legacyLedgerAvailable) missingEconomicInputs.push("legacy_cost_ledger_not_readable");
  if (!legacyReadComplete) missingEconomicInputs.push("legacy_cost_ledger_read_limit_exceeded");
  if (mixedProductionCostCurrencies) missingEconomicInputs.push("mixed_production_cost_currencies_require_explicit_fx_reconciliation");
  if (lotCostContextStatus === "legacy_schema") missingEconomicInputs.push("append_only_lot_cost_allocation_ledger_required");
  const permissions = new Set(Array.isArray(input.permissions) ? input.permissions : []);
  const allowedActionLevels = ["L0"];
  if (permissions.has("operations.read")) allowedActionLevels.push("L1");

  const contextInput = {
    schemaVersion: 1,
    contextId, tenantId, actorId,
    service: {
      serviceId: "agro_lot_sale_decision", serviceVersion: 1,
      jurisdictionCode: stateCode, operationDate
    },
    objective: {
      objectiveCode: "maximize_net_proceeds",
      description: "Evaluar si conviene vender el lote y comparar el resultado económico neto de alternativas verificables.",
      metric: "net_proceeds_minor", direction: "maximize", targetValue: null,
      unit: lot.currency || "MXN"
    },
    facts,
    sources: [
      {
        sourceId: scopeSourceId, authority: "NODALTRA authenticated session and authorized tenant/location membership",
        authorityTier: "D_OPERATIONAL",
        canonicalUrl: "https://nodaltra.internal/sources/authenticated-scope/v1",
        sha256: scopeSnapshotHash, sourceStatus: "verified", freshness: "fresh",
        publishedAt: null, effectiveFrom: null, effectiveTo: null, retrievedAt
      },
      {
        sourceId, authority: "NODALTRA operational Agro lot ledger",
        authorityTier: "D_OPERATIONAL",
        canonicalUrl: "https://nodaltra.internal/sources/agro-lot-ledger/v1",
        sha256: snapshotHash, sourceStatus: "verified", freshness: "fresh",
        publishedAt: null, effectiveFrom: null, effectiveTo: null, retrievedAt
      },
      ...(lotCostContextSha256 ? [{
        sourceId:"agro_lot_cost_context",authority:"NODALTRA tenant/location-scoped append-only lot and parent-cost allocation context",
        authorityTier:"D_OPERATIONAL",canonicalUrl:"https://nodaltra.internal/sources/agro-lot-cost-context/v1",
        sha256:lotCostContextSha256,sourceStatus:"verified",freshness:"fresh",
        publishedAt:null,effectiveFrom:null,effectiveTo:null,retrievedAt
      }] : []),
      ...(productionCosts.length ? [{
        sourceId:"agro_cost_ledger",authority:"NODALTRA tenant/location-scoped lot cost ledger",
        authorityTier:"D_OPERATIONAL",canonicalUrl:"https://nodaltra.internal/sources/agro-lot-cost-ledger/v1",
        sha256:costEvidenceHash,sourceStatus:"verified",freshness:"fresh",
        publishedAt:null,effectiveFrom:null,effectiveTo:null,retrievedAt
      }] : []),
      ...(marketQuotes.length ? [{
        sourceId:"sniim_reviewed_market_reference",authority:"Sistema Nacional de Información e Integración de Mercados · Secretaría de Economía",
        authorityTier:"A2_OFFICIAL_AUTHORITY",canonicalUrl:"https://www.economia-sniim.gob.mx/Nuevo/",
        sha256:await sha256Hex(marketQuotes.map(q=>q.sourceSha256)),sourceStatus:"verified",
        freshness:marketQuotes.every(q=>q.freshness==="fresh")?"fresh":marketQuotes.some(q=>q.freshness==="stale"||q.freshness==="unavailable")?"stale":"aging",
        sourceStatus:marketQuotes.every(q=>q.verified)?"verified":"pending_review",
        publishedAt:null,effectiveFrom:null,effectiveTo:null,retrievedAt
      }] : []),
      ...(siapHistorical.length ? [{
        sourceId:"siap_municipal_historical_context",authority:"Servicio de Información Agroalimentaria y Pesquera · Secretaría de Agricultura",
        authorityTier:"A2_OFFICIAL_AUTHORITY",canonicalUrl:"https://nube.agricultura.gob.mx/datosAbiertos/Agricola.php",
        sha256:await sha256Hex(siapHistorical.map(row=>row.sourceSha256)),sourceStatus:"verified",freshness:"stale",
        publishedAt:null,effectiveFrom:null,effectiveTo:null,retrievedAt
      }] : []),
      ...(publicDemandSignals.length ? [{
        sourceId:"nodaltra_public_buyer_demand",authority:"NODALTRA public anonymized buyer-demand projection",
        authorityTier:"D_OPERATIONAL",canonicalUrl:"https://nodaltra.internal/sources/public-buyer-demand/v1",
        sha256:await sha256Hex(publicDemandSignals),sourceStatus:"verified",freshness:"fresh",
        publishedAt:null,effectiveFrom:null,effectiveTo:null,retrievedAt
      }] : [])
    ],
    legalAssessment: {
      status: "UNKNOWN", evaluatedAt: retrievedAt,
      rulesetVersion: "m26-operation-adapter-not-configured/v1",
      ruleRefs: [], missingFacts: missingLegalFacts, blockingIssues: [],
      conditionsOutstanding: ["No existe todavía un endpoint M26 de evaluación de operaciones Agro; no se interpretó una norma."],
      professionalReviewRequired: true
    },
    economicAssessment: {
      status: saleEconomics?.status || "insufficient", currencyCode: lot.currency || null,
      calculationVersion: saleEconomics?.calculationVersion || ECONOMIC_VERSION,
      scenarios: fullEconomicCostCoverageReady && saleEconomics?.recommendationReady === true ? (saleEconomics?.alternatives || []).filter(alternative=>alternative.comparable).map(alternative=>({
        scenarioId:alternative.alternativeId,label:alternative.label,
        values:[
          ...(Number.isSafeInteger(Number(alternative.grossRevenueMinor))?[{metric:"gross_revenue_before_deductions",value:Number(alternative.grossRevenueMinor)/100,unit:lot.currency||"MXN"}]:[]),
          ...(alternative.netProceedsMinor!==null&&Number.isSafeInteger(Number(alternative.netProceedsMinor))?[{metric:"net_proceeds",value:Number(alternative.netProceedsMinor)/100,unit:lot.currency||"MXN"}]:[]),
          ...(alternative.netMarginMinor!==null&&Number.isSafeInteger(Number(alternative.netMarginMinor))?[{metric:"net_margin",value:Number(alternative.netMarginMinor)/100,unit:lot.currency||"MXN"}]:[])
        ],assumptions:[...alternative.warnings]
      })) : [],
      missingInputs:missingEconomicInputs,
      assumptions:[
        "El precio indicativo no se trata como oferta de compra.",
        "SNIIM aporta referencias mayoristas fechadas; no demuestra una compra ni el precio pagado al productor.",
        "SIAP aporta producción y precio medio rural histórico por municipio y año.",
        "Los costos capturados requieren revisión independiente con evidencia documental.",
        ...(costLedgerFormat === "versioned_v2_plus_legacy_v1" ? ["V2 conserva asignaciones; el ledger legacy sigue disponible para sus lotes históricos."] : ["El ledger legacy aporta evidencia, pero no habilita decisiones de costo completo."]),
        "El hash de costos se incluye en el snapshot; cambios de costos o cobertura invalidan la decisión previa.",
        ...(!fullEconomicCostCoverageReady ? ["Sin cobertura completa y costos parentales distribuidos, no hay margen ni equilibrio."] : []),
        "Sin los seis costos de venta explícitos no se calcula neto, margen ni punto de equilibrio.",
        ...(!costLedgerVisible?["Los costos privados requieren el permiso agro.economics.read."]:[]),
        ...(costLedgerVisible&&costLedgerAvailable===false?["La migración 051 está pendiente; costos privados no disponibles."]:[]),
        ...(!marketReferenceAvailable?["La migración 048 está pendiente; referencias SNIIM no disponibles."]:[]),
        ...(!historicalReferenceAvailable?["La migración 047 está pendiente; referencias SIAP no disponibles."]:[])
      ]
    },
    requiredApprovals: [],
    allowedActionLevels
  };
  const decisionContext = validateAgentDecisionContext(contextInput);
  // PR #134 normalizes an omitted horizonDays to null, then its gate revalidates
  // and rejects null. Evaluate the original input once to preserve the contract.
  const decisionGate = evaluateDecisionGate(contextInput);
  const pathway = [
    { step: 1, action: "Confirmar la entidad legal y actividad registrada del vendedor.", owner: "organization_owner", status: "missing_information" },
    { step: 2, action: "Completar contraparte, destino, transporte, custodia y condiciones de pago.", owner: "seller_and_buyer", status: "missing_information" },
    { step: 3, action: "Obtener evaluación de aplicabilidad operativa desde M26 con reglas aprobadas.", owner: "accountant_os_m26", status: "blocked_by_integration" },
    { step: 4, action: "Incorporar costos reales asignados al lote, cobertura full_economic y evidencia documental.", owner: "agro_cost_ledger", status: !productionCosts.length ? "missing_information" : parentCostAllocationCount>0 ? "blocked_by_dependency" : !fullEconomicCostCoverageReady ? "awaiting_independent_review" : Number(saleEconomics?.documentedProductionCostMinor||0)>0 && Number(saleEconomics?.declaredProductionCostMinor||0)===0 && Number(saleEconomics?.excludedCostCount||0)===0 ? "evidence_recorded" : "awaiting_independent_review" },
    { step: 5, action: "Comparar una oferta firme o una cotización equivalente por producto, calidad, presentación, unidad, geografía y fecha.", owner: "market_and_buyer_intelligence", status: saleEconomics?.recommendationReady === true ? "buyer_offer_available" : marketQuotes.length||publicDemandSignals.length||ownOffers.length ? "reference_available_not_firm" : "missing_information" },
    { step: 6, action: "Reevaluar la decisión y, si es material, preparar el expediente canónico de M25.", owner: "authorized_reviewer", status: "pending" }
  ];
  return {
    decisionId: contextId, status: decisionGate.status, context: decisionContext,
    scope: {
      tenantContextUuid: tenantId, locationContextUuid: locationContextId,
      tenantReferenceHash, locationReferenceHash,
      membershipReferenceHash: membershipRefHash
    },
    organization: {
      name: organization.tenantName || null,
      industryCode: organization.industryCode || null,
      organizationStructure: organization.organizationStructure || null,
      enabledModules: Array.isArray(organization.enabledModules) ? [...organization.enabledModules].sort() : []
    },
    participant: { authorizedPermissions: Array.isArray(input.permissions) ? [...input.permissions].sort() : [] },
    snapshotHash, decisionGate, pathway,
    economicDetail: {
      calculation:saleEconomics,
      costLedgerVisible,
      costLedgerAvailable,
      lotCostContext: { version:lotCostContextVersion,status:lotCostContextStatus,sha256:lotCostContextSha256,coverageStatus:costCoverageStatus,costScope:costCoverageScope,coveragePeriodStart:costCoveragePeriodStart,coveragePeriodEnd:costCoveragePeriodEnd,includedCostCodes,excludedCostCodes,excludedCapturedCostCount,unclassifiedCapturedCostCount,outOfCoverageCostCount,versionedLedgerAvailable,allocationReadComplete,legacyLedgerAvailable,legacyReadComplete,allocationCount:lotCostContextInput.allocationCount??productionCosts.length,parentAllocationCount:parentCostAllocationCount,coverageAvailable:lotCostContextInput.coverageAvailable??false },
      parentCostAllocations,
      ownOffersVisible,
      marketReferenceAvailable,
      historicalReferenceAvailable,
      costEntries:productionCosts.map(cost=>({costId:cost.costId,costCode:cost.costCode,description:cost.description,recordBasis:cost.recordBasis,evidenceStatus:cost.evidenceStatus,reviewStatus:cost.reviewStatus,allocationStatus:cost.allocationStatus,allocationCount:cost.allocationCount??1,amountMinor:cost.amountMinor,currencyCode:cost.currencyCode,occurredOn:cost.occurredOn,sourceRef:cost.sourceRef,evidenceReferenceCount:(cost.evidenceRefs||[]).length})),
      sniimReferences:marketQuotes.map(quote=>({observedOn:quote.observedOn,productName:quote.productName,marketName:quote.marketName,origin:quote.origin,qualityGrade:quote.qualityGrade,presentation:quote.presentation,presentationQuantity:quote.presentationQuantity,presentationUnit:quote.presentationUnit,normalizedModePerKg:quote.normalizedModePerKg,currencyCode:quote.currencyCode,verified:quote.verified,freshness:quote.freshness,sourceRef:quote.sourceRef})),
      publicDemandSignals:publicDemandSignals.map(demand=>({publicRef:demand.publicRef,productName:demand.productName,quantityOpen:demand.quantityOpen,quantityUnit:demand.quantityUnit,targetPriceMinor:demand.targetPriceMinor,currency:demand.currency,destinationStateCode:demand.destinationStateCode,destinationMunicipalityName:demand.destinationMunicipalityName,deliveryFrom:demand.deliveryFrom,deliveryUntil:demand.deliveryUntil,visibility:"public_anonymized",status:"buyer_target_not_offer"})),
      ownAskingPrices:ownOffers.map(offer=>({status:offer.status,quantityAvailable:offer.quantityAvailable,quantityUnit:offer.quantityUnit,priceMinor:offer.priceMinor,currency:offer.currency,updatedAt:offer.updatedAt})),
      siapHistorical:siapHistorical.map(row=>({agriculturalYear:row.agriculturalYear,cropName:row.cropName,varietyName:row.varietyName,productionVolume:row.productionVolume,productionUnit:row.productionUnit,averageRuralPriceMxn:row.averageRuralPriceMxn,priceUnit:row.priceUnit}))
    },
    operation: {
      type: "agro_lot_sale", lotId: lot.productionLotId, lotCode: lot.lotCode || null,
      productName: lot.productName || null, productCategory: lot.productCategory || null,
      quantityAvailable: lot.quantityAvailable ?? null, quantityUnit: lot.quantityUnit || null
    },
    notices: [
      "Los datos del lote describen el ledger de NODALTRA; no certifican por sí mismos la existencia física.",
      "El resultado legal permanece UNKNOWN hasta que M26 evalúe la operación concreta.",
      "No existe costo unitario completo ni precio neto reproducible sin el ledger de costos y una cotización comparable."
    ]
  };
}

const PRICE_BASES = new Set(["buyer_offer", "market_quote", "published_reference", "seller_asking", "contracted", "invoiced", "collected"]);
const COST_BASES = new Set(["actual", "estimated", "budget", "forecast"]);
const COST_EVIDENCE = new Set(["documented", "declared", "disputed"]);
const ALLOCATIONS = new Set(["direct", "allocated", "unallocated"]);
const PRICE_SOURCE_STATUS = new Set(["verified", "pending_review", "rejected", "unavailable"]);
const PRICE_FRESHNESS = new Set(["fresh", "aging", "stale", "unavailable"]);
const COUNTERPARTY_STATUS = new Set(["verified", "unverified", "unknown"]);
const PAYMENT_RELIABILITY = new Set(["verified_history", "guarantee_or_collateral", "reported_only", "unknown"]);
const COMMERCIAL_STATUS = new Set(["open", "contracted", "invoiced", "collected", "expired", "withdrawn"]);

function addMinor(left, right) { return left + right; }
function toSafeMinor(value) {
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) return value.toString();
  return value.toString();
}

/**
 * Calcula economía de venta a partir de registros ya normalizados.
 * No consulta fuentes ni convierte una referencia de mercado en oferta.
 */
export function calculateAgroSaleEconomics(input) {
  record(input, "economicInput");
  if (input.schemaVersion !== 1) fail("UNSUPPORTED_SCHEMA_VERSION", "Solo se admite economicInput v1.");
  const currencyCode = text(input.currencyCode, "currencyCode", 3);
  if (!/^[A-Z]{3}$/.test(currencyCode)) fail("INVALID_CURRENCY", "currencyCode debe usar ISO 4217.");
  const quantity = record(input.commercialQuantity, "commercialQuantity");
  const quantityMicros = decimalMicros(quantity.value, "commercialQuantity.value");
  if (quantityMicros <= 0n) fail("INVALID_QUANTITY", "La cantidad comercial debe ser positiva.");
  const quantityUnit = text(quantity.unit, "commercialQuantity.unit", 40);
  const product = record(input.product, "product");
  const costs = Array.isArray(input.productionCosts) ? input.productionCosts : [];
  if (costs.length > 500) fail("TOO_MANY_COSTS", "Máximo 500 costos por cálculo.");
  const ids = new Set();
  let documentedCosts = 0n, declaredCosts = 0n;
  let excludedCostCount = 0, missingCostEvidence = false, unallocatedCostCount = 0;
  for (const item of costs) {
    record(item, "productionCosts[]");
    const costId = text(item.costId, "costId", 120);
    if (ids.has(costId)) fail("DUPLICATE_COST", "Un costo no puede sumarse dos veces: " + costId);
    ids.add(costId);
    if (!COST_BASES.has(item.recordBasis) || !COST_EVIDENCE.has(item.evidenceStatus) || !ALLOCATIONS.has(item.allocationStatus)) {
      fail("INVALID_COST_CLASSIFICATION", "El costo requiere recordBasis, evidenceStatus y allocationStatus válidos.");
    }
    text(item.sourceRef, "productionCosts.sourceRef", 240);
    if (item.evidenceStatus === "documented" && (!Array.isArray(item.evidenceRefs) || item.evidenceRefs.length === 0 || item.evidenceRefs.length > 20)) {
      fail("DOCUMENTED_COST_EVIDENCE_REQUIRED", "Un costo documentado requiere referencias de evidencia.");
    }
    if (Array.isArray(item.evidenceRefs) && item.evidenceRefs.some(ref => typeof ref !== "string" || !ref.trim() || ref.length > 240)) {
      fail("INVALID_COST_EVIDENCE_REFERENCE", "Cada referencia de evidencia de costo debe ser texto no vacío.");
    }
    const amount = amountMinor(item.amountMinor, "productionCosts.amountMinor");
    if (item.currencyCode !== currencyCode) fail("CURRENCY_MISMATCH", "No se suman costos en monedas distintas.");
    if (item.allocationStatus === "unallocated") {
      unallocatedCostCount++;
      excludedCostCount++;
      continue;
    }
    if (item.recordBasis !== "actual" || item.evidenceStatus === "disputed") {
      excludedCostCount++;
      missingCostEvidence = true;
      continue;
    }
    if (item.evidenceStatus === "documented") documentedCosts = addMinor(documentedCosts, amount);
    else {
      declaredCosts = addMinor(declaredCosts, amount);
      missingCostEvidence = true;
    }
  }
  const knownProductionCosts = documentedCosts + declaredCosts;
  const alternatives = Array.isArray(input.alternatives) ? input.alternatives : [];
  if (alternatives.length > 12) fail("TOO_MANY_ALTERNATIVES", "Máximo 12 alternativas por cálculo.");
  const alternativeIds = new Set();
  const evaluated = alternatives.map(item => {
    record(item, "alternative");
    const alternativeId = text(item.alternativeId, "alternativeId", 80);
    if (alternativeIds.has(alternativeId)) fail("DUPLICATE_ALTERNATIVE", "alternativeId debe ser único.");
    alternativeIds.add(alternativeId);
    const price = record(item.price, "alternative.price");
    if (!PRICE_BASES.has(price.basis)) fail("INVALID_PRICE_BASIS", "La base del precio no está reconocida.");
    const priceMinor = amountMinor(price.amountMinorPerUnit, "price.amountMinorPerUnit");
    if (priceMinor <= 0n) fail("INVALID_PRICE", "El precio unitario debe ser positivo.");
    if (price.currencyCode !== currencyCode) fail("CURRENCY_MISMATCH", "La cotización usa otra moneda.");
    const priceUnit = text(price.unit, "price.unit", 40);
    const observedAt = dateTime(price.observedAt, "price.observedAt");
    const sourceRef = text(price.sourceRef, "price.sourceRef", 240);
    const sourceSha256 = text(price.sourceSha256, "price.sourceSha256", 64).toLowerCase();
    if (!/^[a-f0-9]{64}$/.test(sourceSha256)) fail("INVALID_PRICE_SOURCE_HASH", "La fuente de precio requiere un SHA-256 válido.");
    const sourceStatus = oneOf(price.sourceStatus, PRICE_SOURCE_STATUS, "price.sourceStatus");
    const freshness = oneOf(price.freshness, PRICE_FRESHNESS, "price.freshness");
    const evidenceStatus = oneOf(price.evidenceStatus, COST_EVIDENCE, "price.evidenceStatus");
    const counterpartyStatus = oneOf(price.counterpartyStatus, COUNTERPARTY_STATUS, "price.counterpartyStatus");
    const paymentReliability = oneOf(price.paymentReliability, PAYMENT_RELIABILITY, "price.paymentReliability");
    const commercialStatus = oneOf(price.commercialStatus, COMMERCIAL_STATUS, "price.commercialStatus");
    const feeBps = item.commissionBps == null ? null : integer(item.commissionBps, "commissionBps");
    const lossBps = item.expectedLossBps == null ? null : integer(item.expectedLossBps, "expectedLossBps");
    const storageMinor = item.storageCostMinor == null ? null : amountMinor(item.storageCostMinor, "storageCostMinor");
    const logisticsMinor = item.logisticsCostMinor == null ? null : amountMinor(item.logisticsCostMinor, "logisticsCostMinor");
    const financingMinor = item.financingCostMinor == null ? null : amountMinor(item.financingCostMinor, "financingCostMinor");
    const otherMinor = item.otherCostMinor == null ? null : amountMinor(item.otherCostMinor, "otherCostMinor");
    const missingCostComponents = [];
    if (feeBps === null) missingCostComponents.push("commission_and_deductions");
    if (lossBps === null) missingCostComponents.push("verified_loss_rate_or_zero_attestation");
    if (storageMinor === null) missingCostComponents.push("storage_cost_or_documented_zero");
    if (logisticsMinor === null) missingCostComponents.push("logistics_cost_or_documented_zero");
    if (financingMinor === null) missingCostComponents.push("payment_terms_and_financing_cost");
    if (otherMinor === null) missingCostComponents.push("other_selling_costs_or_documented_zero");
    const comparableFields = [
      ["productCode", product.productCode, price.productCode],
      ["presentation", product.presentation, price.presentation],
      ["qualityGrade", product.qualityGrade, price.qualityGrade],
      ["geographyCode", product.geographyCode, price.geographyCode]
    ];
    const mismatches = [];
    if (priceUnit !== quantityUnit) mismatches.push("unit");
    for (const [field, expected, actual] of comparableFields) {
      if (typeof expected !== "string" || !expected || typeof actual !== "string" || !actual) mismatches.push(field + "_missing");
      else if (expected !== actual) mismatches.push(field + "_mismatch");
    }
    const comparable = mismatches.length === 0;
    const netQuantityMicros = lossBps === null ? null : divRoundHalfUp(quantityMicros * (BPS - BigInt(lossBps)), BPS);
    const grossMinor = divRoundHalfUp(priceMinor * (netQuantityMicros ?? quantityMicros), QUANTITY_SCALE);
    const commissionMinor = feeBps === null ? null : divRoundHalfUp(grossMinor * BigInt(feeBps), BPS);
    const sellingCosts = [storageMinor,logisticsMinor,financingMinor,otherMinor].some(value=>value===null)
      ? null : storageMinor + logisticsMinor + financingMinor + otherMinor;
    const netProceeds = commissionMinor===null||sellingCosts===null||lossBps===null
      ? null : grossMinor - commissionMinor - sellingCosts;
    const totalCost = knownProductionCosts;
    const netMargin = netProceeds===null ? null : netProceeds - totalCost;
    const breakEvenNumerator = sellingCosts===null||feeBps===null ? null : (totalCost + sellingCosts) * QUANTITY_SCALE * BPS;
    const breakEvenDenominator = netQuantityMicros===null||feeBps===null ? null : netQuantityMicros * (BPS - BigInt(feeBps));
    const breakEvenPrice = breakEvenNumerator!==null&&breakEvenDenominator>0n
      ? divCeil(breakEvenNumerator,breakEvenDenominator) : null;
    const statusMatchesBasis = {
      buyer_offer: commercialStatus === "open",
      contracted: ["contracted", "invoiced", "collected"].includes(commercialStatus),
      invoiced: ["invoiced", "collected"].includes(commercialStatus),
      collected: commercialStatus === "collected"
    }[price.basis] === true;
    const counterpartyReliable = counterpartyStatus === "verified"
      && ["verified_history", "guarantee_or_collateral"].includes(paymentReliability);
    const priceIsFirm = ["buyer_offer", "contracted", "invoiced", "collected"].includes(price.basis)
      && sourceStatus === "verified" && freshness === "fresh" && evidenceStatus === "documented"
      && counterpartyReliable && statusMatchesBasis;
    const warnings = [];
    if (!["buyer_offer", "contracted", "invoiced", "collected"].includes(price.basis)) warnings.push("La base del precio no es una oferta firme ni un precio contratado/realizado.");
    if (sourceStatus !== "verified" || freshness !== "fresh" || evidenceStatus !== "documented") warnings.push("La fuente o evidencia de precio no cumple verificación/frescura/documentación para considerarse firme.");
    if (!counterpartyReliable) warnings.push("La contraparte o su confiabilidad de pago no tiene evidencia suficiente.");
    if (!statusMatchesBasis) warnings.push("El estado comercial no coincide con la base de precio declarada.");
    if (lossBps !== null && lossBps > 0) warnings.push("La merma esperada es un supuesto de entrada; requiere evidencia y no representa una medición.");
    if (missingCostComponents.length) warnings.push("Faltan costos de venta explícitos; se omiten neto y punto de equilibrio.");
    if (!comparable) warnings.push("No comparable: " + mismatches.slice(0,5).join(", "));
    return {
      alternativeId, label: text(item.label, "alternative.label", 160),
      alternativeType: text(item.alternativeType, "alternative.alternativeType", 40),
      priceBasis: price.basis, sourceRef, sourceSha256, sourceStatus, freshness, evidenceStatus,
      counterpartyStatus, paymentReliability, commercialStatus, observedAt, comparable, mismatches,
      grossRevenueMinor: toSafeMinor(grossMinor), commissionMinor: commissionMinor===null?null:toSafeMinor(commissionMinor),
      commissionBps:feeBps,expectedLossBps:lossBps,missingCostComponents,
      storageCostMinor:storageMinor===null?null:toSafeMinor(storageMinor),logisticsCostMinor:logisticsMinor===null?null:toSafeMinor(logisticsMinor),
      financingCostMinor:financingMinor===null?null:toSafeMinor(financingMinor),otherCostMinor:otherMinor===null?null:toSafeMinor(otherMinor),
      netQuantity:netQuantityMicros===null?null:formatScaled(netQuantityMicros), quantityUnit,
      netProceedsMinor:netProceeds===null?null:toSafeMinor(netProceeds), productionCostMinor:toSafeMinor(totalCost),
      netMarginMinor:netMargin===null?null:toSafeMinor(netMargin),
      breakEvenPriceMinorPerUnit: breakEvenPrice === null ? null : toSafeMinor(breakEvenPrice),
      firmPriceEvidence: priceIsFirm, warnings,
      _netMargin: netMargin, _comparable: comparable, _firm: priceIsFirm
    };
  });
  const missingInputs = [];
  if (documentedCosts === 0n) missingInputs.push("documented_actual_costs_allocated_to_lot");
  if (declaredCosts > 0n) missingInputs.push("documentary_support_for_declared_costs");
  if (unallocatedCostCount > 0) missingInputs.push("allocation_driver_for_overhead");
  if (alternatives.length === 0) missingInputs.push("price_alternative_with_source_reference");
  if (evaluated.some(item => !item.comparable)) missingInputs.push("equivalent_product_presentation_quality_unit_and_geography");
  if (evaluated.some(item => !item._firm)) {
    missingInputs.push("fresh_verified_documented_firm_buyer_offer_or_realized_price");
    missingInputs.push("verified_counterparty_and_payment_reliability_evidence");
  }
  for (const component of new Set(evaluated.flatMap(item=>item.missingCostComponents))) missingInputs.push(component);
  const allCostsDocumented = costs.length > 0 && documentedCosts > 0n && declaredCosts === 0n && excludedCostCount === 0;
  const allPricesComparableAndFirm = evaluated.length > 0 && evaluated.every(item => item._comparable && item._firm && item.missingCostComponents.length===0);
  const status = !documentedCosts && !declaredCosts || !evaluated.length
    ? "insufficient"
    : allCostsDocumented && allPricesComparableAndFirm ? "complete" : "partial";
  const comparableResults = evaluated.filter(item => item._comparable && item._netMargin!==null).sort((a, b) => {
    if (a._netMargin === b._netMargin) return a.alternativeId.localeCompare(b.alternativeId);
    return a._netMargin > b._netMargin ? -1 : 1;
  });
  const best = status === "complete" ? comparableResults[0] : null;
  return {
    schemaVersion: 1, calculationVersion: ECONOMIC_VERSION, status, currencyCode,
    commercialQuantity: { value: text(quantity.value, "commercialQuantity.value", 60), unit: quantityUnit },
    documentedProductionCostMinor: documentedCosts>0n?toSafeMinor(documentedCosts):null,
    declaredProductionCostMinor: declaredCosts>0n?toSafeMinor(declaredCosts):null,
    knownProductionCostMinor: knownProductionCosts>0n?toSafeMinor(knownProductionCosts):null,
    costEntryCount: costs.length, excludedCostCount, unallocatedCostCount,
    unitCostMinorPerCommercialUnit: knownProductionCosts>0n&&quantityMicros>0n
      ? toSafeMinor(divRoundHalfUp(knownProductionCosts * QUANTITY_SCALE, quantityMicros)) : null,
    alternatives: evaluated.map(({ _netMargin, _comparable, _firm, ...publicItem }) => publicItem),
    economicLeaderAlternativeId: best?.alternativeId || null,
    recommendationReady: Boolean(best),
    missingInputs,
    assumptions: [
      "Se incluyen únicamente costos actualizados con recordBasis actual y asignación directa/asignada.",
      "Los costos declarados se muestran separados de los documentados; los disputados, estimados, presupuestados, pronosticados y no asignados se excluyen.",
      "No se generan distribuciones futuras ni probabilidades; cada alternativa usa exactamente la cotización/supuesto recibido.",
      "Una referencia de mercado publicada no equivale a una oferta de compra ni garantiza el precio al productor."
    ]
  };
}

export const SPECIALIST_CATALOG = Object.freeze([
  { id: "agricultural_production", scope: ["crop_cycle", "yield", "production_loss", "inputs"], tools: ["agro.production.read"], actionLevel: "L0-L1", abstainWhen: ["missing_crop_or_cycle", "unsupported_agronomic_claim"] },
  { id: "livestock", scope: ["herd", "species", "weight", "feed", "health_events", "livestock_traceability"], tools: ["agro.livestock.read"], actionLevel: "L0-L1", abstainWhen: ["missing_species", "veterinary_diagnosis_requested"] },
  { id: "inventory_availability", scope: ["physical_lot", "available_quantity", "reserved_quantity", "lot_status"], tools: ["operations.read"], actionLevel: "L0-L1", abstainWhen: ["inventory_ledger_unavailable", "physical_count_not_verified"] },
  { id: "quality_traceability", scope: ["quality_checks", "lot_events", "evidence", "custody"], tools: ["agro.traceability.read"], actionLevel: "L0-L1", abstainWhen: ["missing_evidence", "certificate_not_verified"] },
  { id: "cost_intelligence", scope: ["cost_ledger", "cost_allocation", "unit_economics"], tools: ["agro.costs.read"], actionLevel: "L0-L1", abstainWhen: ["unallocated_costs", "missing_cost_period"] },
  { id: "market_price_intelligence", scope: ["price_quote", "market_reference", "geography", "quality_comparability"], tools: ["agro.reference.read"], actionLevel: "L0-L1", abstainWhen: ["non_comparable_unit", "stale_price_source"] },
  { id: "commercial_negotiation", scope: ["buyer_offer", "seller_terms", "commercial_risk", "negotiation_scenarios"], tools: ["b2b.read"], actionLevel: "L0-L2", abstainWhen: ["unverified_counterparty", "no_authorized_price"] },
  { id: "buyer_demand", scope: ["public_demand", "buyer_requirements", "demand_freshness"], tools: ["agro.public_demand.read"], actionLevel: "L0-L1", abstainWhen: ["anonymous_demand_misrepresented_as_verified_buyer"] },
  { id: "supplier_intelligence", scope: ["supplier_quotes", "input_availability", "supplier_performance"], tools: ["procurement.read"], actionLevel: "L0-L1", abstainWhen: ["quote_expired", "no_supplier_evidence"] },
  { id: "logistics_intelligence", scope: ["carrier_quote", "capacity", "route", "delivery_events"], tools: ["logistics.read"], actionLevel: "L0-L1", abstainWhen: ["no_capacity_confirmation", "unknown_delivery_cost"] },
  { id: "climate_production_risk", scope: ["weather", "et0", "climate_hazard", "forecast"], tools: ["agro.climate.read"], actionLevel: "L0-L1", abstainWhen: ["forecast_stale", "source_resolution_incompatible"] },
  { id: "economic_decision", scope: ["scenario_comparison", "net_proceeds", "liquidity"], tools: ["agro.economics.calculate"], actionLevel: "L0-L1", abstainWhen: ["missing_cost_or_quote", "legal_gate_not_satisfied"] },
  { id: "regulatory_compliance", scope: ["m26_assessment", "approved_rule_refs", "required_evidence"], tools: ["m26.operation.assess.read"], actionLevel: "L0-L1", abstainWhen: ["m26_unavailable", "rule_not_approved", "legal_source_stale"] },
  { id: "service_discovery", scope: ["recurring_problem", "demand_evidence", "service_economics"], tools: ["service.discovery.read"], actionLevel: "L0-L1", abstainWhen: ["single_unvalidated_signal", "no_service_owner_approval"] },
  { id: "central_orchestrator", scope: ["specialist_selection", "evidence_reconciliation", "decision_gate"], tools: [], actionLevel: "L0-L1", abstainWhen: ["permission_escalation", "unresolved_material_conflict"] }
]);

const SPECIALIST_ROUTES = Object.freeze({
  sell_lot: ["inventory_availability", "quality_traceability", "cost_intelligence", "market_price_intelligence"],
  production: ["agricultural_production", "climate_production_risk", "cost_intelligence"],
  livestock: ["livestock", "inventory_availability", "cost_intelligence", "quality_traceability"],
  transport: ["logistics_intelligence", "inventory_availability", "commercial_negotiation"],
  procurement: ["supplier_intelligence", "cost_intelligence", "logistics_intelligence"],
  service_opportunity: ["service_discovery", "economic_decision", "regulatory_compliance"]
});

export const SPECIALIST_CATALOG_VERSION = 1;

export function routeSpecialists({ intent, maxSpecialists = 4, availableSpecialistIds = null } = {}) {
  if (!Object.hasOwn(SPECIALIST_ROUTES, intent)) fail("UNSUPPORTED_SPECIALIST_INTENT", "La intención no tiene una ruta especializada aprobada.");
  integer(maxSpecialists, "maxSpecialists", 1, 4);
  const allowed = availableSpecialistIds === null ? null : new Set(availableSpecialistIds);
  const selected = SPECIALIST_ROUTES[intent].filter(id => !allowed || allowed.has(id)).slice(0, maxSpecialists);
  return {
    catalogVersion: SPECIALIST_CATALOG_VERSION,
    orchestrator: "central_orchestrator", intent,
    selectedSpecialists: selected,
    unconfiguredSpecialists: SPECIALIST_ROUTES[intent].filter(id => !selected.includes(id)),
    maxSpecialists,
    mode: "scoped_contract_routing_only",
    note: "El catálogo define contratos y permisos; no afirma que existan runtimes LLM independientes para cada especialista."
  };
}

/**
 * Creates a scoped task envelope for one specialist. Permission names are
 * compared exactly; no permission is inherited from another specialist.
 */
export function createSpecialistTask(input) {
  record(input, "specialistTask");
  const specialistId = text(input.specialistId, "specialistId", 80);
  const specialist = SPECIALIST_CATALOG.find(item => item.id === specialistId);
  if (!specialist) fail("UNKNOWN_SPECIALIST", "El especialista no está registrado.");
  const contextId = text(input.contextId, "contextId", 180);
  if (!Array.isArray(input.factRefs) || input.factRefs.length > 250) {
    fail("INVALID_SPECIALIST_FACT_REFS", "factRefs debe ser un arreglo acotado.");
  }
  const factRefs = [...new Set(input.factRefs.map(ref => text(ref, "factRef", 100)))];
  const evidenceRefs = Array.isArray(input.evidenceRefs)
    ? [...new Set(input.evidenceRefs.map(ref => text(ref, "evidenceRef", 240)))]
    : [];
  if (evidenceRefs.length > 250) fail("TOO_MANY_SPECIALIST_EVIDENCE_REFS", "Máximo 250 referencias de evidencia.");
  if (!Array.isArray(input.authorizedPermissions)) fail("INVALID_SPECIALIST_PERMISSIONS", "authorizedPermissions debe ser un arreglo explícito.");
  const permissions = [...new Set(input.authorizedPermissions.map(value => text(value, "authorizedPermission", 100)))].sort();
  const permissionSet = new Set(permissions);
  const allowedTools = specialist.tools.filter(tool => permissionSet.has(tool));
  const maxToolCalls = integer(input.maxToolCalls ?? 2, "maxToolCalls", 0, 4);
  const maxRetries = integer(input.maxRetries ?? 1, "maxRetries", 0, 1);
  return {
    schemaVersion: 1,
    specialistCatalogVersion: SPECIALIST_CATALOG_VERSION,
    taskId: "task_" + contextId + "_" + specialistId,
    specialistId,
    specialistContractVersion: 1,
    contextId,
    factRefs,
    evidenceRefs,
    allowedTools,
    maxToolCalls,
    maxRetries,
    allowedActionLevels: ["L0", "L1"],
    executionMode: "bounded_scoped_analysis",
    executionEnabled: false
  };
}

/**
 * Validates one specialist result against the task envelope. It cannot expand
 * the task's permissions, context, evidence, or action level.
 */
export function validateSpecialistResult(result, task) {
  record(result, "specialistResult");
  record(task, "specialistTask");
  if (result.schemaVersion !== 1 || task.schemaVersion !== 1
    || result.specialistId !== task.specialistId
    || result.contextId !== task.contextId) {
    fail("SPECIALIST_CONTEXT_MISMATCH", "El resultado no corresponde a la tarea y contexto asignados.");
  }
  const status = oneOf(result.status, new Set(["complete", "partial", "abstained", "failed"]), "specialistResult.status");
  const actionLevel = oneOf(result.actionLevel, new Set(["L0", "L1"]), "specialistResult.actionLevel");
  if (!Array.isArray(task.allowedActionLevels) || !task.allowedActionLevels.includes(actionLevel)) {
    fail("SPECIALIST_ACTION_LEVEL_DENIED", "El resultado solicita un nivel de acción no concedido.");
  }
  const allowedTools = new Set(Array.isArray(task.allowedTools) ? task.allowedTools : []);
  const usedTools = Array.isArray(result.usedTools) ? result.usedTools.map(tool => text(tool, "usedTool", 100)) : [];
  if (usedTools.some(tool => !allowedTools.has(tool))) {
    fail("SPECIALIST_TOOL_PERMISSION_ESCALATION", "El especialista declaró el uso de una herramienta no asignada.");
  }
  if (usedTools.length > Number(task.maxToolCalls ?? 0)) {
    fail("SPECIALIST_TOOL_BUDGET_EXCEEDED", "El resultado excede el máximo de llamadas asignado.");
  }
  const allowedFacts = new Set(Array.isArray(task.factRefs) ? task.factRefs : []);
  const allowedEvidence = new Set(Array.isArray(task.evidenceRefs) ? task.evidenceRefs : []);
  if (!Array.isArray(result.findings) || result.findings.length > 30) {
    fail("INVALID_SPECIALIST_FINDINGS", "findings debe ser un arreglo acotado.");
  }
  const findings = result.findings.map((finding, index) => {
    record(finding, "findings[" + index + "]");
    const factRefs = Array.isArray(finding.factRefs) ? finding.factRefs.map(ref => text(ref, "finding.factRef", 100)) : [];
    const evidenceRefs = Array.isArray(finding.evidenceRefs) ? finding.evidenceRefs.map(ref => text(ref, "finding.evidenceRef", 240)) : [];
    if (!factRefs.length && !evidenceRefs.length) {
      fail("SPECIALIST_FINDING_WITHOUT_EVIDENCE", "Cada hallazgo debe apuntar al menos a un hecho o evidencia autorizados.");
    }
    if (factRefs.some(ref => !allowedFacts.has(ref)) || evidenceRefs.some(ref => !allowedEvidence.has(ref))) {
      fail("SPECIALIST_EVIDENCE_OUT_OF_SCOPE", "Un hallazgo referencia información fuera del contexto asignado.");
    }
    return {
      code: text(finding.code, "finding.code", 80),
      statement: text(finding.statement, "finding.statement", 1200),
      factRefs: [...new Set(factRefs)],
      evidenceRefs: [...new Set(evidenceRefs)],
      severity: oneOf(finding.severity, new Set(["critical", "high", "medium", "low", "informational"]), "finding.severity")
    };
  });
  if (status === "complete" && findings.length === 0) {
    fail("SPECIALIST_EMPTY_COMPLETE_RESULT", "Un resultado complete requiere hallazgos trazables.");
  }
  const generatedAt = dateTime(result.generatedAt, "specialistResult.generatedAt");
  const summary = text(result.summary, "specialistResult.summary", 1600);
  const missingInformation = Array.isArray(result.missingInformation)
    ? result.missingInformation.map(item => text(item, "missingInformation", 300)).slice(0, 50) : [];
  const limitations = Array.isArray(result.limitations)
    ? result.limitations.map(item => text(item, "limitation", 300)).slice(0, 50) : [];
  if (result.actionRequests !== undefined && (!Array.isArray(result.actionRequests) || result.actionRequests.length !== 0)) {
    fail("SPECIALIST_ACTION_EXECUTION_FORBIDDEN", "Los especialistas sólo pueden analizar; no pueden incluir órdenes de ejecución.");
  }
  return {
    schemaVersion: 1,
    specialistCatalogVersion: task.specialistCatalogVersion,
    specialistId: task.specialistId,
    contextId: task.contextId,
    status, actionLevel, summary, findings, usedTools,
    missingInformation, limitations, generatedAt,
    executableActions: []
  };
}

export const SERVICE_CANDIDATE_SCHEMA_VERSION = 1;

/**
 * Validates a service-discovery candidate without treating signals as market
 * validation or reviewer claims as authenticated approvals.
 */
export function validateServiceOpportunityCandidate(input) {
  record(input, "serviceCandidate");
  if (input.schemaVersion !== SERVICE_CANDIDATE_SCHEMA_VERSION) {
    fail("UNSUPPORTED_SERVICE_CANDIDATE_VERSION", "Solo se admite Service Opportunity Candidate v1.");
  }
  const serviceId = text(input.serviceId, "serviceId", 80);
  if (!/^[a-z][a-z0-9._-]{1,79}$/.test(serviceId)) fail("INVALID_SERVICE_ID", "serviceId no cumple el formato canónico.");
  if (input.lifecycleStatus !== "candidate") fail("SERVICE_CANDIDATE_CANNOT_SELF_ADVANCE", "El perfil de descubrimiento debe iniciar como candidate.");
  const problemCategory = oneOf(input.problemCategory, new Set([
    "crop_loss","livestock_loss","inventory_gap","unserved_demand","supplier_issue","logistics_failure",
    "storage_constraint","price_problem","financing_need","quality_traceability_gap","underutilized_capacity","manual_process","other"
  ]), "problemCategory");
  const problemStatement = text(input.problemStatement, "problemStatement", 1200);
  if (problemStatement.length < 20) fail("SERVICE_PROBLEM_TOO_SHORT", "El problema requiere una descripción verificable de al menos 20 caracteres.");
  const textList = (value, field, maxItems = 30) => {
    if (!Array.isArray(value) || value.length < 1 || value.length > maxItems) fail("INVALID_SERVICE_LIST", field + " requiere elementos acotados.");
    return [...new Set(value.map(item => text(item, field + "[]", 160)))];
  };
  const targetSegments = textList(input.targetSegments, "targetSegments", 20);
  const providers = textList(input.providers, "providers", 20);
  const beneficiaries = textList(input.beneficiaries, "beneficiaries", 20);
  const participatingActors = textList(input.participatingActors, "participatingActors", 30);
  const demandEvidence = Array.isArray(input.demandEvidence) ? input.demandEvidence : [];
  if (demandEvidence.length > 500) fail("TOO_MANY_SERVICE_SIGNALS", "Máximo 500 señales por candidato.");
  const evidenceIds = new Set();
  const organizationHashes = new Set();
  const signalTypes = new Set(["producer_request","buyer_demand","loss_event","inventory_gap","supplier_failure","transport_failure","storage_constraint","price_problem","financing_need","quality_gap","manual_process","capacity_signal","other"]);
  const classifications = new Set(["OBSERVED","DECLARED","DOCUMENTED","DERIVED"]);
  const evidence = demandEvidence.map((signal, index) => {
    record(signal, "demandEvidence[" + index + "]");
    const evidenceRef = text(signal.evidenceRef, "evidenceRef", 240);
    if (evidenceIds.has(evidenceRef)) fail("DUPLICATE_SERVICE_EVIDENCE", "Una misma evidencia no puede contarse dos veces.");
    evidenceIds.add(evidenceRef);
    oneOf(signal.signalType, signalTypes, "signalType");
    oneOf(signal.classification, classifications, "classification");
    dateTime(signal.occurredAt, "demandEvidence.occurredAt");
    const organizationRefHash = text(signal.organizationRefHash, "organizationRefHash", 64).toLowerCase();
    if (!/^[a-f0-9]{64}$/.test(organizationRefHash)) fail("INVALID_ORGANIZATION_REFERENCE_HASH", "La referencia de organización debe ser SHA-256; no se admiten datos identificables.");
    organizationHashes.add(organizationRefHash);
    return {
      evidenceRef, signalType: signal.signalType, classification: signal.classification,
      occurredAt: signal.occurredAt, organizationRefHash,
      freshness: oneOf(signal.freshness, new Set(["fresh","aging","stale","unknown"]), "freshness")
    };
  });
  const demandSummary = record(input.demandSummary, "demandSummary");
  const observationWindowDays = integer(demandSummary.observationWindowDays, "observationWindowDays", 0, 3650);
  const economic = record(input.economicModel, "economicModel");
  const currencyCode = text(economic.currencyCode, "economicModel.currencyCode", 3);
  if (!/^[A-Z]{3}$/.test(currencyCode)) fail("INVALID_CURRENCY", "economicModel.currencyCode debe usar ISO 4217.");
  const revenueModel = oneOf(economic.revenueModel, new Set(["commission","transaction_fee","subscription","service_fee","margin","contracted_service","other","unknown"]), "revenueModel");
  const economicEvidenceStatus = oneOf(economic.evidenceStatus, new Set(["documented","declared","estimated","unknown"]), "economicEvidenceStatus");
  const moneyFields = ["expectedRevenueMinor","variableCostMinor","fixedCostMinor","capitalRequiredMinor","customerAcquisitionCostMinor"];
  const missingEconomicInputs = [];
  for (const field of moneyFields) {
    if (economic[field] === undefined) missingEconomicInputs.push(field);
    else amountMinor(economic[field], "economicModel." + field);
  }
  if (economic.revenueModel === "unknown") missingEconomicInputs.push("revenueModel");
  if (economic.evidenceStatus !== "documented") missingEconomicInputs.push("documented_economic_evidence");
  const operational = record(input.operationalFeasibility, "operationalFeasibility");
  const operationalStatus = oneOf(operational.status, new Set(["unknown","requires_review","feasible","infeasible"]), "operationalFeasibility.status");
  const operationalEvidenceRefs = Array.isArray(operational.evidenceRefs)
    ? operational.evidenceRefs.map(ref => text(ref, "operationalEvidenceRef", 240)) : [];
  const legal = record(input.legalReview, "legalReview");
  const legalStatus = oneOf(legal.status, new Set(["unknown","pending","approved","rejected"]), "legalReview.status");
  const ruleRefs = Array.isArray(legal.ruleRefs) ? legal.ruleRefs.map(ref => text(ref, "legalRuleRef", 160)) : [];
  const sourceRefs = Array.isArray(legal.sourceRefs) ? legal.sourceRefs.map(ref => text(ref, "legalSourceRef", 240)) : [];
  if (legalStatus === "approved" && (!ruleRefs.length || !sourceRefs.length || !legal.professionalReviewerRef)) {
    fail("SERVICE_LEGAL_APPROVAL_UNSUPPORTED", "Una revisión legal aprobada requiere regla, fuente y referencia de revisor profesional.");
  }
  const riskProfile = textList(input.riskProfile, "riskProfile", 100);
  const successMetrics = textList(input.successMetrics, "successMetrics", 30);
  const terminationConditions = textList(input.terminationConditions, "terminationConditions", 30);
  const demandEvidenceStatus = evidence.length === 0
    ? "no_demand_evidence"
    : organizationHashes.size === 1
      ? "single_organization_signal_only"
      : "multiple_organization_signals_unvalidated";
  const economicReadiness = missingEconomicInputs.length === 0
    ? "ready_for_human_economic_review"
    : "insufficient_economic_inputs";
  const legalReadiness = legalStatus === "approved"
    ? "professional_review_claim_requires_server_verification"
    : legalStatus === "rejected"
      ? "rejected"
      : "review_required";
  const missingInputs = [...missingEconomicInputs];
  if (!evidence.length) missingInputs.push("independent_demand_evidence");
  if (operationalStatus !== "feasible" || operationalEvidenceRefs.length === 0) missingInputs.push("operational_feasibility_evidence");
  if (legalStatus !== "approved" || !ruleRefs.length || !sourceRefs.length) missingInputs.push("professional_legal_review_and_source_refs");
  return {
    schemaVersion: SERVICE_CANDIDATE_SCHEMA_VERSION, serviceId, lifecycleStatus: "candidate",
    problemCategory, problemStatement, targetSegments, providers, beneficiaries, participatingActors,
    demandEvidence: evidence,
    demandAssessment: {
      signalCount: evidence.length, distinctOrganizationCount: organizationHashes.size,
      observationWindowDays, status: demandEvidenceStatus,
      marketValidated: false
    },
    economicAssessment: { currencyCode, revenueModel, evidenceStatus: economicEvidenceStatus, readiness: economicReadiness, missingInputs: missingEconomicInputs },
    operationalAssessment: { status: operationalStatus, evidenceRefs: operationalEvidenceRefs },
    legalAssessment: { status: legalStatus, readiness: legalReadiness, ruleRefs, sourceRefs },
    riskProfile, successMetrics, terminationConditions,
    missingInputs,
    pilotApprovalPermitted: false,
    activationPermitted: false
  };
}

export const SERVICE_TRANSITIONS = Object.freeze({
  candidate: ["research_pending"],
  research_pending: ["economic_review_pending"],
  economic_review_pending: ["legal_review_pending"],
  legal_review_pending: ["approved_for_pilot"],
  approved_for_pilot: ["pilot_validated"],
  pilot_validated: ["enabled"],
  enabled: ["suspended", "retired"],
  suspended: ["enabled", "retired"],
  retired: []
});

export function transitionServiceLifecycle(input) {
  record(input, "serviceTransition");
  const currentStatus = text(input.currentStatus, "currentStatus", 40);
  const nextStatus = text(input.nextStatus, "nextStatus", 40);
  if (!Object.hasOwn(SERVICE_TRANSITIONS, currentStatus) || !SERVICE_TRANSITIONS[currentStatus].includes(nextStatus)) {
    fail("INVALID_SERVICE_TRANSITION", "La transición de servicio no está permitida.");
  }
  const actorRole = text(input.actorRole, "actorRole", 60);
  const evidenceRefs = Array.isArray(input.evidenceRefs) ? input.evidenceRefs.map(x => text(x, "evidenceRef", 240)) : [];
  if (!evidenceRefs.length) fail("SERVICE_EVIDENCE_REQUIRED", "Cada transición requiere referencias de evidencia.");
  const approvals = record(input.approvals || {}, "approvals");
  if (nextStatus === "approved_for_pilot" && (approvals.economic !== "approved" || approvals.legal !== "approved")) {
    fail("SERVICE_REVIEWS_REQUIRED", "La autorización de piloto requiere revisión económica y legal aprobadas.");
  }
  if (nextStatus === "pilot_validated" && approvals.pilot !== "approved") {
    fail("SERVICE_PILOT_NOT_VALIDATED", "El piloto requiere evidencia y aprobación de validación.");
  }
  if (nextStatus === "enabled" && (actorRole !== "service_owner" || approvals.human !== "approved")) {
    fail("SERVICE_OWNER_APPROVAL_REQUIRED", "Solo service_owner puede habilitar tras aprobación humana explícita.");
  }
  if (["suspended", "retired"].includes(nextStatus) && !["service_owner", "platform_governance"].includes(actorRole)) {
    fail("SERVICE_GOVERNANCE_REQUIRED", "Suspender o retirar requiere gobierno del servicio.");
  }
  if (currentStatus === "suspended" && nextStatus === "enabled" && (approvals.legal !== "approved" || approvals.economic !== "approved" || approvals.human !== "approved")) {
    fail("SERVICE_REVALIDATION_REQUIRED", "Reactivar requiere revalidación legal, económica y aprobación humana.");
  }
  return {
    previousStatus: currentStatus, status: nextStatus,
    audit: { actorRole, evidenceRefs, approvals: structuredClone(approvals), eventType: "service.lifecycle.transition" },
    activationPermitted: nextStatus === "enabled"
  };
}

export function measureForecastAccuracy(input) {
  record(input, "forecastEvaluation");
  const unit = text(input.unit, "unit", 40);
  const modelVersion = text(input.modelVersion, "modelVersion", 100);
  const mode = input.mode;
  if (!["temporal_holdout", "out_of_sample", "in_sample"].includes(mode)) fail("INVALID_EVALUATION_MODE", "mode no reconocido.");
  const minimumSampleSize = integer(input.minimumSampleSize, "minimumSampleSize", 2, 1000000);
  if (!Array.isArray(input.samples) || input.samples.length === 0 || input.samples.length > 100000) fail("INVALID_SAMPLES", "Se requieren muestras acotadas.");
  let absoluteErrorSum = 0n, signedErrorSum = 0n, absoluteActualSum = 0n, percentageErrorSum = 0n, nonZeroActualCount = 0;
  for (const [index, sample] of input.samples.entries()) {
    record(sample, "samples[" + index + "]");
    if (sample.unit !== unit) fail("FORECAST_UNIT_MISMATCH", "No se mezclan unidades en una misma evaluación.");
    const actual = decimalMicros(sample.actual, "samples.actual");
    const predicted = decimalMicros(sample.predicted, "samples.predicted");
    const error = predicted - actual;
    const absolute = error < 0n ? -error : error;
    absoluteErrorSum += absolute;
    signedErrorSum += error;
    absoluteActualSum += actual;
    if (actual !== 0n) {
      percentageErrorSum += divRoundHalfUp(absolute * 100n * QUANTITY_SCALE, actual);
      nonZeroActualCount++;
    }
  }
  const count = BigInt(input.samples.length);
  const mae = divRoundHalfUp(absoluteErrorSum, count);
  const bias = divRoundHalfUp(signedErrorSum, count);
  const wape = absoluteActualSum > 0n ? formatScaled(divRoundHalfUp(absoluteErrorSum * 100n * QUANTITY_SCALE, absoluteActualSum)) : null;
  const mape = nonZeroActualCount > 0 ? formatScaled(divRoundHalfUp(percentageErrorSum, BigInt(nonZeroActualCount))) : null;
  return {
    schemaVersion: 1, modelVersion, mode, unit, sampleCount: input.samples.length,
    minimumSampleSize, mae: formatScaled(mae), bias: formatScaled(bias), wapePct: wape, mapePct: mape,
    zeroActualCount: input.samples.length - nonZeroActualCount,
    validationStatus: mode !== "in_sample" && input.samples.length >= minimumSampleSize ? "out_of_sample_metrics_available" : "descriptive_only",
    modelTrainingPerformed: false,
    note: "Estas métricas evalúan predicciones existentes; no entrenan ni recalibran modelos automáticamente."
  };
}

/**
 * Genera una petición para la futura frontera operativa M26. Requiere datos
 * legales y comerciales explícitos; jamás los completa a partir del LLM.
 */
export function createM26OperationAssessmentRequest(input) {
  record(input, "m26Request");
  const scope = record(input.authenticatedScope, "authenticatedScope");
  // Accept only the pseudonymous UUIDs already emitted by the context engine.
  // Real NODALTRA text scope keys and raw actor/member IDs never enter M26.
  const tenantId = uuid(scope.tenantContextUuid, "authenticatedScope.tenantContextUuid");
  const actorId = uuid(scope.actorContextUuid, "authenticatedScope.actorContextUuid");
  const legalEntityId = scope.legalEntityId && UUID.test(scope.legalEntityId) ? scope.legalEntityId : null;
  const op = record(input.operation || {}, "operation");
  const required = ["operationType", "operationDate", "activityCode", "entityType", "legalFormCode", "productCategory", "originStateCode", "destinationStateCode", "participantRoles", "contractType", "paymentStructure"];
  const missingFields = required.filter(key => op[key] === undefined || op[key] === null || op[key] === "" || (Array.isArray(op[key]) && op[key].length === 0));
  if (!legalEntityId) missingFields.unshift("legalEntityId");
  if (missingFields.length) return { status: "needs_information", request: null, missingFields };
  if (!Array.isArray(op.participantRoles) || op.participantRoles.length < 1 || op.participantRoles.length > 20) {
    return { status: "needs_information", request: null, missingFields: ["participantRoles"] };
  }
  const operationDate = dateOnly(op.operationDate, "operationDate");
  const jurisdictionCode = value => typeof value === "string" && (/^MX-[A-Z]{3}$/.test(value) || /^INTL-[A-Z]{2}$/.test(value));
  if (!jurisdictionCode(op.originStateCode) || !jurisdictionCode(op.destinationStateCode)) {
    return { status: "needs_information", request: null, missingFields: ["originStateCode_or_destinationStateCode"] };
  }
  const participants = op.participantRoles.map(role => text(role, "participantRole", 80));
  const request = {
    schemaVersion: 1, correlationId: uuid(input.correlationId, "correlationId"),
    authenticatedScope: { tenantId, actorId, legalEntityId },
    operation: {
      operationType: text(op.operationType, "operationType", 80),
      operationDate,
      activityCode: text(op.activityCode, "activityCode", 80),
      entityType: text(op.entityType, "entityType", 80),
      legalFormCode: text(op.legalFormCode, "legalFormCode", 80),
      productCategory: text(op.productCategory, "productCategory", 80),
      productCode: op.productCode ? text(op.productCode, "productCode", 100) : null,
      productName: op.productName ? text(op.productName, "productName", 160) : null,
      speciesOrCrop: op.speciesOrCrop ? text(op.speciesOrCrop, "speciesOrCrop", 160) : null,
      presentation: op.presentation ? text(op.presentation, "presentation", 120) : null,
      originStateCode: text(op.originStateCode, "originStateCode", 32),
      destinationStateCode: text(op.destinationStateCode, "destinationStateCode", 32),
      participantRoles: participants,
      custody: op.custody ? text(op.custody, "custody", 160) : null,
      transportModality: op.transportModality ? text(op.transportModality, "transportModality", 100) : null,
      storageConditions: op.storageConditions ? text(op.storageConditions, "storageConditions", 160) : null,
      contractType: text(op.contractType, "contractType", 80),
      paymentStructure: text(op.paymentStructure, "paymentStructure", 100),
      evidenceRefs: Array.isArray(op.evidenceRefs) ? op.evidenceRefs.map(ref => text(ref, "evidenceRef", 240)) : []
    }
  };
  return { status: "ready_for_m26_adapter", request, missingFields: [] };
}

export function validateM26OperationAssessment(input, expectedOperationDate) {
  record(input, "m26Assessment");
  const states = new Set(["ALLOW", "ALLOW_WITH_CONDITIONS", "REVIEW_REQUIRED", "BLOCK", "UNKNOWN"]);
  let status = states.has(input.status) ? input.status : "UNKNOWN";
  const rules = Array.isArray(input.ruleRefs) ? input.ruleRefs : [];
  const sources = Array.isArray(input.sources) ? input.sources : [];
  const issues = [];
  if (["ALLOW", "ALLOW_WITH_CONDITIONS"].includes(status) && (rules.length === 0 || sources.length === 0)) {
    status = "UNKNOWN";
    issues.push("No existe al menos una regla aprobada y evidencia de fuente vinculada que sustente el resultado positivo.");
  }
  const sourceIds = new Set(sources.map(source => source.sourceId).filter(id => typeof id === "string"));
  const rulesHaveLinkedEvidence = rules.every(rule =>
    Array.isArray(rule.sourceIds) && rule.sourceIds.length > 0
      && rule.sourceIds.every(sourceId => sourceIds.has(sourceId))
  );
  if (rules.some(rule => rule.status !== "approved")) {
    status = "REVIEW_REQUIRED";
    issues.push("Una regla M26 no está aprobada.");
  } else if (!rulesHaveLinkedEvidence) {
    status = "UNKNOWN";
    issues.push("No se recuperó evidencia oficial vinculada a todas las reglas evaluadas.");
  }
  if (sources.some(source =>
    source.sourceStatus !== "verified" || source.freshness !== "fresh"
      || typeof source.sha256 !== "string" || !/^[a-f0-9]{64}$/i.test(source.sha256)
      || typeof source.canonicalUrl !== "string" || !/^https:\/\//i.test(source.canonicalUrl)
  )) {
    status = "REVIEW_REQUIRED";
    issues.push("Una fuente legal no está verificada, no tiene hash/URL oficiales o está desactualizada.");
  }
  if (expectedOperationDate && input.operationDate !== expectedOperationDate) {
    status = "REVIEW_REQUIRED";
    issues.push("La evaluación M26 no corresponde a la fecha de operación solicitada.");
  }
  return {
    status, operationDate: input.operationDate || null,
    rulesetVersion: input.rulesetVersion || null,
    ruleRefs: rules, sources, missingFacts: Array.isArray(input.missingFacts) ? input.missingFacts : [],
    conditionsOutstanding: Array.isArray(input.conditionsOutstanding) ? input.conditionsOutstanding : [],
    professionalReviewRequired: input.professionalReviewRequired === true,
    issues, authorizationGranted: false
  };
}

export async function requestM26OperationAssessment({ request, transport } = {}) {
  if (!request || request.schemaVersion !== 1) fail("INVALID_M26_REQUEST", "Se requiere una petición M26 v1.");
  if (!transport || typeof transport.assessOperation !== "function") {
    return { status: "not_configured", assessment: null, note: "M26 todavía no publica un evaluador operativo para lotes Agro." };
  }
  try {
    const response = await transport.assessOperation(request);
    return { status: "completed", assessment: validateM26OperationAssessment(response, request.operation.operationDate) };
  } catch {
    return { status: "unavailable", assessment: null, note: "La consulta M26 falló; la decisión debe permanecer UNKNOWN." };
  }
}

export function toM25DecisionCaseDraft(input) {
  record(input, "m25Input");
  const legalEntityId = input.legalEntityId && UUID.test(input.legalEntityId) ? input.legalEntityId : null;
  const decisionContext = record(input.decisionContext, "decisionContext");
  const snapshotHash = text(input.snapshotHash, "snapshotHash", 64);
  if (!/^[a-f0-9]{64}$/i.test(snapshotHash)) fail("INVALID_SNAPSHOT_HASH", "snapshotHash debe ser SHA-256.");
  const sourceRefs = Array.isArray(decisionContext.sources)
    ? decisionContext.sources.map(source => text(source.sourceId, "sourceId", 120) + ":" + text(source.sha256, "sourceHash", 64))
    : [];
  const operationRef = input.operationRef ? text(input.operationRef, "operationRef", 180) : null;
  if (operationRef) sourceRefs.push(operationRef);
  if (!legalEntityId) {
    return { status: "needs_information", createPayload: null, snapshotHash, missingFields: ["legal_entity_id"], sourceRefs };
  }
  const createPayload = {
    legal_entity_id: legalEntityId,
    decision_type: text(input.decisionType || "agro_lot_sale", "decisionType", 80),
    question: text(input.question, "question", 1000),
    source_refs: [...new Set(sourceRefs)]
  };
  if (input.transactionId) createPayload.transaction_id = uuid(input.transactionId, "transactionId");
  return {
    status: "ready_for_m25_adapter",
    createPayload, snapshotHash, missingFields: [],
    note: "El contrato OpenAPI actual de M25 solo acepta entidad, tipo, pregunta y source_refs en creación; el paquete enriquecido requiere que el servicio M25 habilite la vinculación de hechos, evidencia, reglas, impacto y alternativas."
  };
}

export function buildDecisionPathway({ decisionGate, missingInformation = [], approvals = [] } = {}) {
  record(decisionGate, "decisionGate");
  const steps = [];
  if (decisionGate.status === "blocked") steps.push({ action: "Detener la recomendación y resolver el bloqueo.", status: "blocked" });
  for (const item of missingInformation) steps.push({ action: text(item, "missingInformation", 300), status: "missing_information" });
  if (approvals.length) steps.push({ action: "Enviar a la persona autorizada para decisión humana.", status: "approval_required" });
  if (!steps.length) steps.push({ action: "Preparar una recomendación dentro de los niveles de acción autorizados.", status: "ready_for_review" });
  return steps;
}
