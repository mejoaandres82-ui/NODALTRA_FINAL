/**
 * Tenant/location-scoped adapter for the reconciled Agro cost ledgers.
 *
 * The 051 ledger from the data-acquisition stack remains the legacy, lot-bound
 * record. The V2 append-only source/allocation ledger lives in explicitly
 * versioned *_v2 relations so the migration never changes the legacy table.
 * Both generations participate in the same Phase II economic fingerprint.
 */
async function optionalQuery(client, sql, params) {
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

function evidenceReferences(value) {
  let items = value;
  if (typeof items === "string") {
    try { items = JSON.parse(items); } catch { items = []; }
  }
  if (!Array.isArray(items)) return [];
  return items.map(item => {
    if (typeof item === "string" && item.trim()) return item.trim().slice(0, 240);
    if (!item || typeof item !== "object") return null;
    return typeof item.reference === "string" && item.reference.trim()
      ? item.reference.trim().slice(0, 240)
      : typeof item.sha256 === "string" && item.sha256.trim()
        ? "sha256:" + item.sha256.trim()
        : null;
  }).filter(Boolean).slice(0, 20);
}

function normalizedEvidenceStatus(status, evidence) {
  if (status === "disputed") return "disputed";
  if (status === "verified" && evidenceReferences(evidence).length > 0) return "documented";
  return "declared";
}

function toDirectCostGroup(rows) {
  const first = rows[0];
  const netAllocatedMinor = rows.reduce((sum, row) => sum + BigInt(String(row.netAllocatedMinor || "0")), 0n);
  if (netAllocatedMinor <= 0n) return null;
  const evidence = first.evidence;
  const evidenceStatus = normalizedEvidenceStatus(first.captureEvidenceStatus, evidence);
  const methods = [...new Set(rows.map(row=>row.allocationMethod).filter(Boolean))].sort();
  const drivers = rows.map(row=>({value:row.driverValue,unit:row.driverUnit}));
  return {
    costId: first.costEntryId,
    costCode: first.costCode,
    description: first.costCode,
    recordBasis: first.recordBasis,
    evidenceStatus,
    reviewStatus: first.captureEvidenceStatus === "verified" && evidenceStatus === "documented"
      ? "verified" : first.captureEvidenceStatus === "disputed" ? "rejected" : "pending_review",
    allocationStatus: methods.length === 1 && methods[0] === "direct" ? "direct" : "allocated",
    allocationMethod: methods.length === 1 ? methods[0] : "mixed",
    allocationDriverValue: drivers.length === 1 ? drivers[0].value : null,
    allocationDriverUnit: drivers.length === 1 ? drivers[0].unit : null,
    allocationCount: rows.length,
    amountMinor: netAllocatedMinor.toString(),
    currencyCode: first.currency,
    occurredOn: first.occurredOn,
    sourceRef: "agro-cost-ledger-v2:" + first.costEntryId,
    evidenceRefs: evidenceStatus === "documented" ? evidenceReferences(evidence) : []
  };
}

function aggregateDirectCosts(rows) {
  const groups = new Map();
  for (const row of rows) {
    if (row.targetType !== "production_lot") continue;
    const list = groups.get(row.costEntryId) || [];
    list.push(row);
    groups.set(row.costEntryId, list);
  }
  return [...groups.values()].map(toDirectCostGroup).filter(Boolean);
}

function toLegacyCost(row) {
  const reviewEvidence = evidenceReferences(row.reviewEvidenceRefs);
  const captureEvidence = evidenceReferences(row.evidenceRefs);
  const evidenceStatus = row.captureEvidenceStatus === "disputed" || row.reviewStatus === "rejected"
    ? "disputed"
    : row.reviewStatus === "verified" && reviewEvidence.length > 0
      ? "documented" : "declared";
  const amountMinor = String(row.amountMinor ?? "0");
  if (!/^[1-9][0-9]*$/.test(amountMinor)) return null;
  return {
    costId: row.costEntryId,
    costCode: row.costCode,
    description: row.description,
    recordBasis: row.recordBasis,
    evidenceStatus,
    reviewStatus: row.reviewStatus || "pending_review",
    allocationStatus: row.allocationStatus,
    allocationMethod: row.allocationMethod,
    allocationNote: row.allocationNote,
    allocationCount: 1,
    amountMinor,
    currencyCode: row.currency,
    occurredOn: row.occurredOn,
    sourceRef: "agro-cost-legacy:" + row.costEntryId,
    evidenceRefs: evidenceStatus === "documented" ? reviewEvidence : [],
    captureEvidenceRefs: captureEvidence
  };
}

function fingerprintRow(row) {
  return {
    costEntryId: row.costEntryId,
    entrySha256: row.entrySha256,
    allocationId: row.allocationId,
    allocationSha256: row.allocationSha256,
    targetType: row.targetType,
    targetId: row.targetId,
    recordBasis: row.recordBasis,
    domain: row.domain,
    costCode: row.costCode,
    recognitionBasis: row.recognitionBasis,
    occurredOn: row.occurredOn,
    sourceAmountMinor: row.sourceAmountMinor,
    currency: row.currency,
    captureEvidenceStatus: row.captureEvidenceStatus,
    sourceType: row.sourceType,
    sourceComponent: row.sourceComponent,
    allocationMethod: row.allocationMethod,
    driverValue: row.driverValue,
    driverUnit: row.driverUnit,
    allocationPeriodStart: row.allocationPeriodStart,
    allocationPeriodEnd: row.allocationPeriodEnd,
    allocatedAmountMinor: row.allocatedAmountMinor,
    reversedAllocationMinor: row.reversedAllocationMinor,
    netAllocatedMinor: row.netAllocatedMinor,
    reversedSourceMinor: row.reversedSourceMinor
  };
}

function fingerprintLegacyCost(row) {
  return {
    costEntryId: row.costEntryId,
    costCode: row.costCode,
    description: row.description,
    recordBasis: row.recordBasis,
    captureEvidenceStatus: row.captureEvidenceStatus,
    allocationStatus: row.allocationStatus,
    allocationMethod: row.allocationMethod,
    allocationNote: row.allocationNote,
    amountMinor: row.amountMinor,
    currency: row.currency,
    occurredOn: row.occurredOn,
    sourceRef: row.sourceRef,
    evidenceRefs: row.evidenceRefs || [],
    reviewStatus: row.reviewStatus || null,
    reviewEvidenceRefs: row.reviewEvidenceRefs || [],
    reviewedAt: row.reviewedAt || null,
    capturedBy: row.capturedBy || null,
    reviewedBy: row.reviewedBy || null
  };
}

export async function readAgroLotAppendOnlyCostContext(client, {
  tenantId, locationId, lot
} = {}) {
  if (!client || typeof client.query !== "function") throw new TypeError("Se requiere un cliente PostgreSQL autorizado.");
  if (typeof tenantId !== "string" || !tenantId || typeof locationId !== "string" || !locationId
    || !lot || typeof lot.productionLotId !== "string") {
    throw new TypeError("El contexto del lote requiere tenant, sucursal y lote autenticados.");
  }

  const ledger = await optionalQuery(client,
    "SELECT ce.cost_entry_id::text AS \"costEntryId\",ce.request_sha256 AS \"entrySha256\"," +
    "ce.entry_type AS \"entryType\",ce.domain,ce.cost_code AS \"costCode\",ce.record_basis AS \"recordBasis\"," +
    "ce.recognition_basis AS \"recognitionBasis\",ce.incurred_at::date::text AS \"occurredOn\"," +
    "ce.amount_minor::text AS \"sourceAmountMinor\",ce.currency,ce.evidence_status AS \"captureEvidenceStatus\"," +
    "ce.evidence,ce.source_type AS \"sourceType\",ce.source_component AS \"sourceComponent\"," +
    "a.allocation_id::text AS \"allocationId\",a.request_sha256 AS \"allocationSha256\"," +
    "a.target_type AS \"targetType\",CASE a.target_type " +
    "WHEN 'production_lot' THEN a.production_lot_id::text " +
    "WHEN 'production_cycle' THEN a.production_cycle_id::text " +
    "WHEN 'production_unit' THEN a.production_unit_id::text ELSE NULL END AS \"targetId\"," +
    "a.allocated_amount_minor::text AS \"allocatedAmountMinor\",a.allocation_method AS \"allocationMethod\"," +
    "a.driver_value::text AS \"driverValue\",a.driver_unit AS \"driverUnit\"," +
    "a.allocation_period_start::text AS \"allocationPeriodStart\",a.allocation_period_end::text AS \"allocationPeriodEnd\"," +
    "COALESCE(ar.reversed_minor,0)::text AS \"reversedAllocationMinor\"," +
    "GREATEST(a.allocated_amount_minor-COALESCE(ar.reversed_minor,0),0)::text AS \"netAllocatedMinor\"," +
    "COALESCE(er.reversed_minor,0)::text AS \"reversedSourceMinor\" " +
    "FROM public.nodaltra_agro_cost_allocations_v2 a " +
    "JOIN public.nodaltra_agro_cost_entries_v2 ce ON ce.tenant_id=a.tenant_id AND ce.location_id=a.location_id AND ce.cost_entry_id=a.cost_entry_id " +
    "LEFT JOIN LATERAL (" +
    " SELECT COALESCE(sum(x.allocated_amount_minor),0)::bigint AS reversed_minor " +
    " FROM public.nodaltra_agro_cost_allocations_v2 x " +
    " WHERE x.tenant_id=a.tenant_id AND x.location_id=a.location_id " +
    " AND x.reversal_of_allocation_id=a.allocation_id AND x.allocation_type='reversal'" +
    ") ar ON true " +
    "LEFT JOIN LATERAL (" +
    " SELECT COALESCE(sum(r.amount_minor),0)::bigint AS reversed_minor " +
    " FROM public.nodaltra_agro_cost_entries_v2 r " +
    " WHERE r.tenant_id=ce.tenant_id AND r.location_id=ce.location_id " +
    " AND r.reversal_of_entry_id=ce.cost_entry_id AND r.entry_type='reversal'" +
    ") er ON true " +
    "WHERE a.tenant_id=$1 AND a.location_id=$2 AND ce.entry_type='cost' AND a.allocation_type='allocation' " +
    "AND ((a.target_type='production_lot' AND a.production_lot_id=$3::uuid) " +
    "OR (a.target_type='production_cycle' AND $4::uuid IS NOT NULL AND a.production_cycle_id=$4::uuid) " +
    "OR (a.target_type='production_unit' AND a.production_unit_id=$5::uuid)) " +
    "ORDER BY ce.incurred_at,a.created_at,a.allocation_id LIMIT 1000",
    [tenantId, locationId, lot.productionLotId, lot.productionCycleId || null, lot.productionUnitId || null]
  );

  const legacy = await optionalQuery(client,
    "SELECT ce.cost_entry_id::text AS \"costEntryId\",ce.cost_code AS \"costCode\",ce.description," +
    "ce.record_basis AS \"recordBasis\",ce.evidence_status AS \"captureEvidenceStatus\"," +
    "ce.allocation_status AS \"allocationStatus\",ce.allocation_method AS \"allocationMethod\"," +
    "ce.allocation_note AS \"allocationNote\",ce.amount_minor::text AS \"amountMinor\",ce.currency," +
    "ce.occurred_on::text AS \"occurredOn\",ce.source_ref AS \"sourceRef\",ce.evidence_refs AS \"evidenceRefs\"," +
    "ce.created_by::text AS \"capturedBy\",review.review_status AS \"reviewStatus\"," +
    "review.evidence_refs AS \"reviewEvidenceRefs\",review.reviewed_at AS \"reviewedAt\"," +
    "review.reviewed_by::text AS \"reviewedBy\" " +
    "FROM public.nodaltra_agro_cost_entries ce " +
    "LEFT JOIN LATERAL (" +
    " SELECT review_status,evidence_refs,reviewed_at,reviewed_by FROM public.nodaltra_agro_cost_reviews r " +
    " WHERE r.tenant_id=ce.tenant_id AND r.location_id=ce.location_id " +
    " AND r.cost_entry_id=ce.cost_entry_id ORDER BY reviewed_at DESC,cost_review_id DESC LIMIT 1" +
    ") review ON true " +
    "WHERE ce.tenant_id=$1 AND ce.location_id=$2 AND ce.production_lot_id=$3 " +
    "ORDER BY ce.occurred_on,ce.created_at,ce.cost_entry_id LIMIT 500",
    [tenantId, locationId, lot.productionLotId]
  );

  const rows = ledger.rows;
  const legacyRows = legacy.rows;
  const legacyCosts = legacyRows.map(toLegacyCost).filter(Boolean);
  const costRows = [...legacyCosts, ...aggregateDirectCosts(rows)];
  const parentAllocations = rows
    .filter(row => row.targetType !== "production_lot" && BigInt(String(row.netAllocatedMinor || "0")) > 0n)
    .map(row => ({
      targetType: row.targetType,
      amountMinor: String(row.netAllocatedMinor),
      currency: row.currency,
      costCode: row.costCode,
      recordBasis: row.recordBasis,
      allocationMethod: row.allocationMethod,
      driverValue: row.driverValue,
      driverUnit: row.driverUnit
    }));

  const coverageResult = ledger.schemaAvailable ? await optionalQuery(client,
    "SELECT attestation_id::text AS \"attestationId\",request_sha256 AS \"requestSha256\"," +
    "coverage_status AS \"coverageStatus\",cost_scope AS \"costScope\"," +
    "period_start::text AS \"periodStart\",period_end::text AS \"periodEnd\"," +
    "included_cost_codes AS \"includedCostCodes\",excluded_cost_codes AS \"excludedCostCodes\"," +
    "created_at AS \"createdAt\" " +
    "FROM public.nodaltra_agro_cost_coverage_attestations " +
    "WHERE tenant_id=$1 AND location_id=$2 AND production_lot_id=$3 " +
    "ORDER BY created_at DESC,attestation_id DESC LIMIT 1",
    [tenantId, locationId, lot.productionLotId]
  ) : { rows: [], schemaAvailable: false };
  const coverage = coverageResult.rows[0] || null;
  const allocationReadComplete = !ledger.schemaAvailable || rows.length < 1000;
  const legacyReadComplete = legacyRows.length < 500 && legacy.schemaAvailable;
  const contextMaterial = {
    allocationReadComplete,
    versionedLedgerAvailable: ledger.schemaAvailable,
    legacyLedgerAvailable: legacy.schemaAvailable,
    legacyReadComplete,
    version: ledger.schemaAvailable ? "nodaltra-agro-lot-cost-context/v2" : "nodaltra-agro-lot-cost-context/legacy-v1",
    ledgerSchema: ledger.schemaAvailable ? "versioned_v2_plus_legacy_v1" : "legacy_v1",
    tenantId, locationId,
    lot: {
      productionLotId: lot.productionLotId,
      productionUnitId: lot.productionUnitId || null,
      productionCycleId: lot.productionCycleId || null,
      quantityProduced: lot.quantityProduced ?? null,
      quantityAvailable: lot.quantityAvailable ?? null,
      quantityLost: lot.quantityLost ?? null,
      quantityUnit: lot.quantityUnit ?? null,
      currency: lot.currency ?? null,
      status: lot.status ?? null,
      harvestOn: lot.harvestOn ?? null
    },
    allocations: rows.map(fingerprintRow),
    legacyCosts: legacyRows.map(fingerprintLegacyCost),
    coverage: coverage ? {
      attestationId: coverage.attestationId,
      requestSha256: coverage.requestSha256,
      coverageStatus: coverage.coverageStatus,
      costScope: coverage.costScope,
      periodStart: coverage.periodStart,
      periodEnd: coverage.periodEnd,
      includedCostCodes: coverage.includedCostCodes || [],
      excludedCostCodes: coverage.excludedCostCodes || []
    } : null,
    coverageSchemaAvailable: coverageResult.schemaAvailable
  };
  return {
    available: ledger.schemaAvailable || legacy.schemaAvailable, schemaVersion: ledger.schemaAvailable ? 2 : legacy.schemaAvailable ? 1 : null,
    truncated: !allocationReadComplete || !legacyReadComplete,
    costRows, parentAllocations, coverageAvailable: coverageResult.schemaAvailable,
    coverage, contextMaterial,
    versionedLedgerAvailable: ledger.schemaAvailable,
    allocationCount: rows.length + legacyRows.length,
    parentAllocationCount: parentAllocations.length,
    legacyLedgerAvailable: legacy.schemaAvailable,
    legacyReadComplete
  };
}
