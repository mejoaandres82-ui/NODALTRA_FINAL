import { Hono } from "hono";
import { createHash } from "node:crypto";
import { createPgPool, withTransaction } from "./db.mjs";
import { requireUser } from "./auth.mjs";
import { AuthorizationError, authorizeScope } from "./authorization.mjs";
import { HttpInputError, scopeHeaders } from "./http.mjs";
import { assertBusinessModelModule } from "../../../packages/nodaltra-business-models/src/index.mjs";
import { buildAgroLotDecisionContext } from "../../../packages/nodaltra-intelligence-engine/src/index.mjs";
import { readAgroLotAppendOnlyCostContext } from "./agro-lot-cost-context.mjs";

const api = new Hono();
const poolFor = env => createPgPool(env);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SCOPE_ID = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/;

function fail(code, message, status = 400) {
  throw new HttpInputError(code, message, status);
}

async function queryOptionalAgroEvidence(client, sql, params) {
  try {
    const result = await client.query(sql, params);
    return { rows: result.rows || [], schemaAvailable: true };
  } catch (error) {
    if (error?.code === "42P01" || error?.code === "42703") {
      return { rows: [], schemaAvailable: false };
    }
    throw error;
  }
}

/**
 * Resolves an agricultural lot only within an already-authorized transaction.
 * Tenant/location/actor values must come from authorizeScope and requireUser,
 * never from request JSON.
 */
export async function resolveAgroLotDecisionContext(client, {
  tenantId, locationId, actorId, permissions, lotId, lotCode,
  membershipId = null, tenantName = null, locationName = null, organization = {}
} = {}) {
  if (!client || typeof client.query !== "function") throw new TypeError("Se requiere un cliente PostgreSQL autorizado.");
  if (typeof tenantId !== "string" || !SCOPE_ID.test(tenantId)
    || typeof locationId !== "string" || !SCOPE_ID.test(locationId)
    || typeof actorId !== "string" || !UUID.test(actorId)) {
    throw new TypeError("El contexto autenticado requiere IDs NODALTRA de tenant/sucursal y actor UUID.");
  }
  if (!Array.isArray(permissions) || !permissions.includes("operations.read")) {
    throw new AuthorizationError("PERMISSION_DENIED", "No tienes permiso para leer el contexto del lote.", 403);
  }
  const profile = await client.query(
    "SELECT industry_code AS \"industryCode\",organization_structure AS \"organizationStructure\"," +
    "revision::text AS \"profileRevision\",schema_version AS \"schemaVersion\",profile_json AS \"profileJson\" " +
    "FROM nodaltra_business_model_profiles WHERE tenant_id=$1",
    [tenantId]
  );
  const profileRow = profile.rows?.[0] || null;
  assertBusinessModelModule(profileRow?.profileJson ?? null, "agro_production");
  organization = profileRow ? {
    industryCode: profileRow.industryCode,
    organizationStructure: profileRow.organizationStructure,
    profileRevision: profileRow.profileRevision,
    enabledModules: profileRow.profileJson?.enabledModules,
    ...organization
  } : organization;
  const byId = typeof lotId === "string" && lotId.length > 0;
  const byCode = typeof lotCode === "string" && lotCode.trim().length > 0;
  if (byId === byCode) fail("LOT_LOCATOR_REQUIRED", "Indica exactamente un ID o folio de lote.");
  if (byId && !UUID.test(lotId)) fail("INVALID_LOT_ID", "El ID de lote no es válido.");
  if (byCode && lotCode.trim().length > 100) fail("INVALID_LOT_CODE", "El folio de lote supera el límite permitido.");

  const selector = byId ? "l.production_lot_id=$3::uuid" : "l.lot_code=$3";
  const selectorValue = byId ? lotId : lotCode.trim();
  const lotResult = await client.query(
    "SELECT l.production_lot_id AS \"productionLotId\",l.production_unit_id AS \"productionUnitId\"," +
    "l.production_cycle_id AS \"productionCycleId\",l.lot_code AS \"lotCode\"," +
    "l.product_category AS \"productCategory\",l.product_code AS \"productCode\",l.product_name AS \"productName\"," +
    "l.species_name AS \"speciesName\",l.variety_or_breed AS \"varietyOrBreed\",l.produced_on AS \"producedOn\"," +
    "l.quantity_produced::text AS \"quantityProduced\"," +
    "l.quantity_available::text AS \"quantityAvailable\",l.quantity_reserved::text AS \"quantityReserved\"," +
    "l.quantity_sold::text AS \"quantitySold\",l.quantity_lost::text AS \"quantityLost\"," +
    "l.quantity_unit AS \"quantityUnit\",l.currency,l.harvest_on AS \"harvestOn\"," +
    "l.best_before AS \"bestBefore\",l.quality_status AS \"qualityStatus\",l.status," +
    "l.state_code AS \"stateCode\",l.municipality_code AS \"municipalityCode\",l.municipality_name AS \"municipalityName\",l.attributes," +
    "u.name AS \"productionUnitName\",u.unit_type AS \"productionUnitType\"," +
    "u.verification_status AS \"productionUnitVerificationStatus\",u.productive_area::text AS \"productiveArea\",u.area_unit AS \"areaUnit\"," +
    "c.cycle_type AS \"cycleType\",c.product_name AS \"cycleProductName\",c.species_name AS \"cycleSpeciesName\"," +
    "c.variety_or_breed AS \"cycleVarietyOrBreed\",c.production_system AS \"cycleProductionSystem\"," +
    "c.starts_on AS \"cycleStartsOn\",c.expected_ends_on AS \"cycleExpectedEndsOn\"," +
    "c.planned_quantity::text AS \"cyclePlannedQuantity\",c.actual_quantity::text AS \"cycleActualQuantity\"," +
    "c.quantity_unit AS \"cycleQuantityUnit\",c.area_planted::text AS \"cycleAreaPlanted\"," +
    "c.area_harvested::text AS \"cycleAreaHarvested\",c.status AS \"cycleStatus\" " +
    "FROM nodaltra_agro_lots l " +
    "JOIN nodaltra_agro_production_units u ON u.tenant_id=l.tenant_id AND u.location_id=l.location_id AND u.production_unit_id=l.production_unit_id " +
    "LEFT JOIN nodaltra_agro_production_cycles c ON c.tenant_id=l.tenant_id AND c.location_id=l.location_id AND c.production_cycle_id=l.production_cycle_id " +
    "WHERE l.tenant_id=$1 AND l.location_id=$2 AND " + selector + " LIMIT 1",
    [tenantId, locationId, selectorValue]
  );
  const lot = lotResult.rows?.[0];
  if (!lot) fail("AGRO_LOT_NOT_FOUND", "No se encontró el lote dentro de la organización y sucursal autorizadas.", 404);

  const qualityResult = await client.query(
    "SELECT count(*)::int AS count," +
    "(SELECT status FROM nodaltra_agro_quality_checks WHERE tenant_id=$1 AND location_id=$2 AND production_lot_id=$3 ORDER BY checked_at DESC,quality_check_id DESC LIMIT 1) AS \"latestStatus\"," +
    "(SELECT checked_at FROM nodaltra_agro_quality_checks WHERE tenant_id=$1 AND location_id=$2 AND production_lot_id=$3 ORDER BY checked_at DESC,quality_check_id DESC LIMIT 1) AS \"latestCheckedAt\" " +
    "FROM nodaltra_agro_quality_checks WHERE tenant_id=$1 AND location_id=$2 AND production_lot_id=$3",
    [tenantId, locationId, lot.productionLotId]
  );
  const traceabilityResult = await client.query(
    "SELECT count(*)::int AS count," +
    "(SELECT event_type FROM nodaltra_agro_traceability_events WHERE tenant_id=$1 AND location_id=$2 AND production_lot_id=$3 ORDER BY sequence DESC LIMIT 1) AS \"latestEventType\"," +
    "(SELECT occurred_at FROM nodaltra_agro_traceability_events WHERE tenant_id=$1 AND location_id=$2 AND production_lot_id=$3 ORDER BY sequence DESC LIMIT 1) AS \"latestOccurredAt\"," +
    "(SELECT event_hash FROM nodaltra_agro_traceability_events WHERE tenant_id=$1 AND location_id=$2 AND production_lot_id=$3 ORDER BY sequence DESC LIMIT 1) AS \"latestEventHash\" " +
    "FROM nodaltra_agro_traceability_events WHERE tenant_id=$1 AND location_id=$2 AND production_lot_id=$3",
    [tenantId, locationId, lot.productionLotId]
  );


  const permissionSet = new Set(Array.isArray(permissions) ? permissions : []);
  const costLedgerVisible = permissionSet.has("agro.economics.read");
  const appendOnlyCostContext = costLedgerVisible
    ? await readAgroLotAppendOnlyCostContext(client, { tenantId, locationId, lot })
    : null;
  const costResult = !costLedgerVisible
    ? { rows: [], schemaAvailable: null }
    : appendOnlyCostContext?.available
      ? { rows: appendOnlyCostContext.costRows, schemaAvailable: true }
      : await queryOptionalAgroEvidence(client,
        "SELECT ce.cost_entry_id::text AS \"costEntryId\",ce.cost_code AS \"costCode\",ce.description,ce.record_basis AS \"recordBasis\"," +
        "ce.evidence_status AS \"captureEvidenceStatus\",ce.allocation_status AS \"allocationStatus\",ce.allocation_method AS \"allocationMethod\",ce.allocation_note AS \"allocationNote\"," +
        "ce.amount_minor::text AS \"amountMinor\",ce.currency,ce.occurred_on::text AS \"occurredOn\",ce.source_ref AS \"sourceRef\",ce.evidence_refs AS \"evidenceRefs\"," +
        "review.review_status AS \"reviewStatus\",review.evidence_refs AS \"reviewEvidenceRefs\",review.reviewed_at AS \"reviewedAt\" " +
        "FROM public.nodaltra_agro_cost_entries ce LEFT JOIN LATERAL (SELECT review_status,evidence_refs,reviewed_at FROM public.nodaltra_agro_cost_reviews r " +
        "WHERE r.tenant_id=ce.tenant_id AND r.location_id=ce.location_id AND r.cost_entry_id=ce.cost_entry_id ORDER BY reviewed_at DESC,cost_review_id DESC LIMIT 1) review ON true " +
        "WHERE ce.tenant_id=$1 AND ce.location_id=$2 AND ce.production_lot_id=$3 ORDER BY ce.occurred_on DESC,ce.created_at DESC LIMIT 500",
        [tenantId,locationId,lot.productionLotId]
      );
  const ownOffersVisible = Array.isArray(permissions) && permissions.includes("operations.manage");
  const ownOfferResult = ownOffersVisible ? await client.query(
    "SELECT supply_offer_id::text AS \"supplyOfferId\",status,quantity_available::text AS \"quantityAvailable\",quantity_unit AS \"quantityUnit\"," +
    "price_minor::text AS \"priceMinor\",currency,updated_at AS \"updatedAt\",delivery_from::text AS \"deliveryFrom\",delivery_until::text AS \"deliveryUntil\" " +
    "FROM public.nodaltra_agro_supply_offers WHERE seller_tenant_id=$1 AND seller_location_id=$2 AND production_lot_id=$3 " +
    "AND status IN ('draft','published','paused') AND quantity_available>0 ORDER BY updated_at DESC LIMIT 20",
    [tenantId,locationId,lot.productionLotId]
  ) : { rows: [] };
  const publicDemandResult = await client.query(
    "SELECT public_ref AS \"publicRef\",product_category AS \"productCategory\",product_name AS \"productName\","+
    "quantity_open::text AS \"quantityOpen\",quantity_unit AS \"quantityUnit\",target_price_minor::text AS \"targetPriceMinor\",currency,"+
    "destination_state_code AS \"destinationStateCode\",destination_municipality_name AS \"destinationMunicipalityName\","+
    "delivery_from::text AS \"deliveryFrom\",delivery_until::text AS \"deliveryUntil\" "+
    "FROM public.nodaltra_agro_public_demand WHERE destination_state_code=$1 AND lower(product_name)=lower($2) "+
    "AND product_category=$3 AND quantity_unit=$4 AND currency=$5 ORDER BY delivery_from NULLS LAST,public_ref LIMIT 15",
    [lot.stateCode,lot.productName,lot.productCategory,lot.quantityUnit,lot.currency]
  );
  const marketResult = await queryOptionalAgroEvidence(client,
    "SELECT DISTINCT ON (q.product_code,q.origin,q.quality_grade,q.presentation) q.source_code,q.observed_on::text AS \"observedOn\"," +
    "q.market_code AS \"marketCode\",q.market_name AS \"marketName\",q.product_code AS \"productCode\",q.product_name AS \"productName\"," +
    "q.origin,q.quality_grade AS \"qualityGrade\",q.presentation,q.presentation_quantity::text AS \"presentationQuantity\",q.presentation_unit AS \"presentationUnit\"," +
    "q.normalized_mode_per_kg::text AS \"normalizedModePerKg\",q.currency_code AS \"currencyCode\",q.source_url AS \"sourceUrl\",q.source_sha256 AS \"sourceSha256\"," +
    "q.source_record_id AS \"sourceRecordId\",q.reviewed_at AS \"reviewedAt\",q.reviewed_by_hash AS \"reviewedByHash\",q.review_status AS \"reviewStatus\" " +
    "FROM public.nodaltra_agro_ref_market_quotes q WHERE q.source_code='SNIIM_REVIEWED_CAPTURE' AND q.state_code=$1 " +
    "AND lower(q.product_name)=lower($2) AND q.currency_code=$3 AND q.review_status='human_reviewed' " +
    "ORDER BY q.product_code,q.origin,q.quality_grade,q.presentation,q.observed_on DESC,q.reviewed_at DESC LIMIT 20",
    [lot.stateCode,lot.productName,lot.currency]
  );
  const siapResult = lot.productCategory==="crop" && lot.municipalityCode
    ? await queryOptionalAgroEvidence(client,
        "SELECT agricultural_year AS \"agriculturalYear\",crop_code AS \"cropCode\",crop_name AS \"cropName\",variety_name AS \"varietyName\"," +
        "cycle_name AS \"cycleName\",modality_name AS \"modalityName\",production_volume::text AS \"productionVolume\",production_unit AS \"productionUnit\"," +
        "average_rural_price_mxn::text AS \"averageRuralPriceMxn\",price_unit AS \"priceUnit\",source_sha256 AS \"sourceSha256\",source_url AS \"sourceUrl\" " +
        "FROM public.nodaltra_agro_ref_crop_production WHERE source_code='SIAP_AGRICOLA_MUNI' AND state_code=$1 " +
        "AND municipality_code=$2 AND lower(crop_name)=lower($3) ORDER BY agricultural_year DESC LIMIT 5",
        [lot.stateCode,lot.municipalityCode,lot.productName]
      )
    : { rows: [], schemaAvailable: null };
  const costRows=appendOnlyCostContext?.available ? (costResult.rows||[]) : (costResult.rows||[]).map(row=>{
    const reviewStatus=row.reviewStatus||"pending_review";
    const references=[...(row.evidenceRefs||[]),...(row.reviewEvidenceRefs||[])];
    const evidenceStatus=reviewStatus==="rejected"
      ? "disputed" : reviewStatus==="verified" ? "documented"
      : row.captureEvidenceStatus==="disputed" ? "disputed" : "declared";
    return {costId:row.costEntryId,recordBasis:row.recordBasis,evidenceStatus,
      allocationStatus:row.allocationStatus,sourceRef:row.sourceRef,
      evidenceRefs:evidenceStatus==="documented"?references:[],
      amountMinor:row.amountMinor,currencyCode:row.currency,
      costCode:row.costCode,description:row.description,occurredOn:row.occurredOn,reviewStatus};
  });
  const costLedgerAvailable = costLedgerVisible ? costResult.schemaAvailable !== false : null;
  const costLedgerFormat = appendOnlyCostContext?.available ? "versioned_v2_plus_legacy_v1" : costLedgerAvailable ? "legacy_reviewed" : costLedgerVisible ? "unavailable" : "not_readable";
  const parentCostAllocations = appendOnlyCostContext?.parentAllocations || [];
  const costCoverage = appendOnlyCostContext?.coverage || null;
  const costCoverageAvailable = appendOnlyCostContext?.available ? appendOnlyCostContext.coverageAvailable : false;
  const lotCostContext = {
    version: appendOnlyCostContext?.available ? "nodaltra-agro-lot-cost-context/v2" : "nodaltra-agro-lot-cost-context/legacy-v1",
    status: !costLedgerVisible ? "not_readable" : !costLedgerAvailable ? "unavailable" : !appendOnlyCostContext?.available ? "legacy_schema" :
      costCoverage?.coverageStatus === "complete" && costCoverage?.costScope === "full_economic" && parentCostAllocations.length === 0 && appendOnlyCostContext?.contextMaterial?.allocationReadComplete !== false && appendOnlyCostContext?.legacyReadComplete === true ? "complete" : "incomplete",
    schema: costLedgerFormat,
    coverageStatus: costCoverage?.coverageStatus || "missing",
    costScope: costCoverage?.costScope || null,
    coverageAvailable: costCoverageAvailable,
    legacyLedgerAvailable: appendOnlyCostContext?.legacyLedgerAvailable === true,
    legacyReadComplete: appendOnlyCostContext?.legacyReadComplete === true,
    allocationReadComplete: appendOnlyCostContext?.contextMaterial?.allocationReadComplete !== false,
    allocationCount: appendOnlyCostContext?.allocationCount ?? costRows.length,
    parentAllocationCount: parentCostAllocations.length,
    parentCostAllocations,
    material: !costLedgerVisible ? null : appendOnlyCostContext?.contextMaterial || {
      version: "nodaltra-agro-lot-cost-context/legacy-v1",tenantId,locationId,
      lot: {productionLotId:lot.productionLotId,productionCycleId:lot.productionCycleId||null,productionUnitId:lot.productionUnitId||null,
        quantityProduced:lot.quantityProduced??null,quantityAvailable:lot.quantityAvailable??null,quantityLost:lot.quantityLost??null,quantityUnit:lot.quantityUnit??null,currency:lot.currency??null},
      costRows: costRows.map(row=>({costId:row.costId,costCode:row.costCode,recordBasis:row.recordBasis,evidenceStatus:row.evidenceStatus,
        reviewStatus:row.reviewStatus,allocationStatus:row.allocationStatus,amountMinor:row.amountMinor,currencyCode:row.currencyCode,occurredOn:row.occurredOn,sourceRef:row.sourceRef})),
      costCoverageStatus: "unavailable"
    }
  };
  const marketReferenceAvailable = marketResult.schemaAvailable !== false;
  const historicalReferenceAvailable = siapResult.schemaAvailable !== false;
  const retrievedAt=new Date().toISOString();
  const ageStatus=value=>{
    const parsed=new Date(value+"T00:00:00.000Z");
    if(Number.isNaN(parsed.getTime()))return "unavailable";
    const age=Math.floor((Date.now()-parsed.getTime())/86400000);
    return age<0?"unavailable":age<=3?"fresh":age<=7?"aging":"stale";
  };
  const marketQuotes=(marketResult.rows||[]).map(row=>{
    const verified=typeof row.sourceSha256==="string"&&/^[a-f0-9]{64}$/.test(row.sourceSha256)
      &&typeof row.reviewedByHash==="string"&&/^[a-f0-9]{64}$/.test(row.reviewedByHash)
      &&row.reviewStatus==="human_reviewed";
    const minor=Number.isFinite(Number(row.normalizedModePerKg))?Math.round(Number(row.normalizedModePerKg)*100):null;
    return {...row,verified,freshness:ageStatus(row.observedOn),
      priceMinor:Number.isSafeInteger(minor)&&minor>0?String(minor):null,
      sourceRef:"SNIIM:"+String(row.sourceRecordId||row.productCode),
      use:"dated_wholesale_reference_only"};
  });
  const ownOffers=(ownOfferResult.rows||[]).map(row=>({...row,
    sourceSha256:createHash("sha256").update(JSON.stringify(row)).digest("hex"),
    sourceRef:"nodaltra_supply_offer:"+row.supplyOfferId,priceBasis:"seller_asking"}));

  return buildAgroLotDecisionContext({
    tenantId, locationId, actorId,
    permissions: Array.isArray(permissions) ? permissions : [],
    organization: { ...organization, tenantName, locationName },
    participant: { membershipId },
    lot,
    quality: qualityResult.rows?.[0] || { count: 0 },
    traceability: traceabilityResult.rows?.[0] || { count: 0 },
    economics: { costLedgerVisible, costLedgerAvailable, costLedgerFormat, lotCostContext, costCoverageAvailable, costCoverage, parentCostAllocations, ownOffersVisible, marketReferenceAvailable, historicalReferenceAvailable, productionCosts: costRows, ownOffers, marketQuotes, publicDemandSignals:publicDemandResult.rows||[], siapHistorical: siapResult.rows||[], retrievedAt }
  });
}

api.get("/lots/:lotId/decision-context", async context => {
  const env = context.env || {};
  const user = await requireUser(context, env);
  const lotId = context.req.param("lotId");
  if (!UUID.test(lotId)) fail("INVALID_LOT_ID", "El ID de lote no es válido.");
  const scope = scopeHeaders(context);
  if (!scope.tenantId || !scope.locationId) {
    throw new AuthorizationError("SCOPE_REQUIRED", "Selecciona una organización y sucursal.", 400);
  }
  const result = await withTransaction(poolFor(env), async client => {
    const authorization = await authorizeScope(client, {
      userId: user.userId, tenantId: scope.tenantId, locationId: scope.locationId
    }, "operations.read");
    return resolveAgroLotDecisionContext(client, {
      tenantId: authorization.tenantId,
      locationId: authorization.locationId,
      actorId: user.userId,
      membershipId: authorization.membershipId,
      tenantName: authorization.tenantName,
      locationName: authorization.locationName,
      permissions: authorization.permissions,
      lotId
    });
  });
  return context.json({ ok: true, ...result });
});

export default api;
