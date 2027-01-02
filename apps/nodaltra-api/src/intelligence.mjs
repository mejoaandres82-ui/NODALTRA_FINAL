import { Hono } from "hono";
import { createPgPool, withTransaction } from "./db.mjs";
import { requireUser } from "./auth.mjs";
import { AuthorizationError, authorizeScope } from "./authorization.mjs";
import { HttpInputError, scopeHeaders } from "./http.mjs";
import { assertBusinessModelModule } from "../../../packages/nodaltra-business-models/src/index.mjs";
import { buildAgroLotDecisionContext } from "../../../packages/nodaltra-intelligence-engine/src/index.mjs";

const api = new Hono();
const poolFor = env => createPgPool(env);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SCOPE_ID = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/;

function fail(code, message, status = 400) {
  throw new HttpInputError(code, message, status);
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
    "l.state_code AS \"stateCode\",l.municipality_name AS \"municipalityName\"," +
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

  return buildAgroLotDecisionContext({
    tenantId, locationId, actorId,
    permissions: Array.isArray(permissions) ? permissions : [],
    organization: { ...organization, tenantName, locationName },
    participant: { membershipId },
    lot,
    quality: qualityResult.rows?.[0] || { count: 0 },
    traceability: traceabilityResult.rows?.[0] || { count: 0 }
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
