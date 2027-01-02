/**
 * Deterministic, read-only evidence quality and cross-source comparability rules.
 * Scores describe evidence integrity/readiness, not statistical confidence or a
 * probability that a commercial decision will succeed.
 */
export const AGRO_EVIDENCE_POLICY = Object.freeze({
  version: "agro-evidence-policy-v1",
  scoring: {
    provenance: 25,
    semanticIntegrity: 25,
    temporalFitness: 25,
    geographicFit: 15,
    completeness: 10
  },
  freshnessWindowsDays: {
    sniim: { fresh: 3, aging: 7 },
    denue: { fresh: 45, aging: 90 },
    bieMonthly: { fresh: 45, aging: 75 },
    bieQuarterly: { fresh: 135, aging: 180 },
    bieAnnual: { fresh: 550, aging: 730 }
  },
  note: "Los umbrales son reglas operativas explícitas y versionadas de NODALTRA; no representan intervalos estadísticos ni confianza predictiva."
});

const DAY_MS = 86_400_000;
const SHA256 = /^[0-9a-f]{64}$/i;
const STATE_INEGI_CODES = Object.freeze({
  "MX-AGS":"01","MX-BCN":"02","MX-BCS":"03","MX-CAM":"04","MX-COA":"05",
  "MX-COL":"06","MX-CHP":"07","MX-CHH":"08","MX-CMX":"09","MX-DUR":"10",
  "MX-GUA":"11","MX-GRO":"12","MX-HID":"13","MX-JAL":"14","MX-MEX":"15",
  "MX-MIC":"16","MX-MOR":"17","MX-NAY":"18","MX-NLE":"19","MX-OAX":"20",
  "MX-PUE":"21","MX-QRO":"22","MX-ROO":"23","MX-SLP":"24","MX-SIN":"25",
  "MX-SON":"26","MX-TAB":"27","MX-TAM":"28","MX-TLA":"29","MX-VER":"30",
  "MX-YUC":"31","MX-ZAC":"32"
});

function numeric(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}
function validSha(value) {
  return typeof value === "string" && SHA256.test(value);
}
function trustedSourceUrl(value, sourceCode) {
  if (typeof value !== "string" || !value.startsWith("https://")) return false;
  const rules = {
    SNIIM_REVIEWED_CAPTURE: /(^|\.)economia-sniim\.gob\.mx$/i,
    INEGI_BIE_API: /(^|\.)inegi\.org\.mx$/i,
    INEGI_DENUE_API: /(^|\.)inegi\.org\.mx$/i,
    SIAP_AGRICOLA_MUNI: /(^|\.)(agricultura\.gob\.mx|gob\.mx)$/i
  };
  try {
    const host = new URL(value).hostname;
    return rules[sourceCode]?.test(host) === true;
  } catch {
    return false;
  }
}
function asDate(value) {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value !== "string" || !value.trim()) return null;
  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(value) ? value + "T00:00:00.000Z" : value;
  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}
function ageDays(value, now) {
  const date = asDate(value);
  if (!date) return null;
  return Math.floor((now.getTime() - date.getTime()) / DAY_MS);
}
function freshness(value, windows, now) {
  const age = ageDays(value, now);
  if (age === null) return { status: "missing_date", ageDays: null, temporalPoints: 0 };
  if (age < 0) return { status: "future_dated", ageDays: age, temporalPoints: 0 };
  if (age <= windows.fresh) return { status: "fresh", ageDays: age, temporalPoints: 25 };
  if (age <= windows.aging) return { status: "aging", ageDays: age, temporalPoints: 16 };
  return { status: "stale", ageDays: age, temporalPoints: 0 };
}
function periodWindows(row) {
  const start = asDate(row.period_start);
  const end = asDate(row.period_end);
  const days = start && end ? Math.floor((end.getTime() - start.getTime()) / DAY_MS) + 1 : 0;
  if (days <= 45) return AGRO_EVIDENCE_POLICY.freshnessWindowsDays.bieMonthly;
  if (days <= 120) return AGRO_EVIDENCE_POLICY.freshnessWindowsDays.bieQuarterly;
  return AGRO_EVIDENCE_POLICY.freshnessWindowsDays.bieAnnual;
}
function scoreLabel(score) {
  if (score >= 85) return "alta_integridad";
  if (score >= 65) return "integridad_intermedia";
  if (score >= 40) return "integridad_limitada";
  return "integridad_insuficiente";
}
function boundedScore(parts) {
  return Math.max(0, Math.min(100, Math.round(
    parts.provenance + parts.semanticIntegrity + parts.temporalFitness +
    parts.geographicFit + parts.completeness
  )));
}
function summarizeRecordQuality(rows, kind, stateCode, now) {
  if (!rows.length) return { count: 0, qualityScore: null, freshnessStatus: "unavailable", freshCount: 0, agingCount: 0, staleCount: 0, futureDatedCount: 0, latestDate: null };
  const scored = rows.map(row => {
    const sourceCode = row.source_code || (kind === "bie" ? "INEGI_BIE_API" : "SNIIM_REVIEWED_CAPTURE");
    const url = row.source_url;
    const hasHash = kind === "sniim"
      ? validSha(row.source_sha256)
      : validSha(row.source_sha256) || validSha(row.metadata?.sourceSha256) ||
        validSha(row.metadata?.source_sha256) || JSON.stringify(row.metadata || {}).match(SHA256);
    const humanReviewed = kind === "sniim" && row.review_status === "human_reviewed" &&
      asDate(row.reviewed_at) !== null && validSha(row.reviewed_by_hash);
    const sourceStatus = kind === "sniim"
      ? (humanReviewed ? "official" : "unreviewed")
      : row.observation_status;
    const windows = kind === "sniim" ? AGRO_EVIDENCE_POLICY.freshnessWindowsDays.sniim : periodWindows(row);
    const rawTime = freshness(kind === "sniim" ? row.observed_on : row.period_end, windows, now);
    const time = kind === "sniim" && !humanReviewed
      ? { ...rawTime, status: "unreviewed", temporalPoints: 0 }
      : rawTime;
    const unitComplete = typeof (kind === "sniim" ? row.presentation_unit : row.unit) === "string" &&
      Boolean((kind === "sniim" ? row.presentation_unit : row.unit).trim());
    const semanticIntegrity = (sourceStatus === "official" ? 15 : sourceStatus === "preliminary" ? 9 : sourceStatus === "estimate" ? 6 : 0) +
      (unitComplete ? 5 : 0) +
      (kind === "sniim"
        ? (row.product_code && row.market_code && row.quality_grade && row.origin ? 5 : 0)
        : (row.indicator_code && row.variation_basis ? 5 : 0));
    const geographyFit = row.state_code === stateCode || row.geography_code === stateCode ||
      row.geography_code === "MX" || row.geography_code === "MX-URBAN" || row.geography_code === "MX-RURAL" ? 15 : 0;
    const complete = kind === "sniim"
      ? [row.observed_on,row.product_name,row.market_name,row.presentation,row.presentation_quantity,row.presentation_unit,row.price_min,row.price_max,row.price_mode,row.currency_code].every(value => value !== null && value !== undefined && value !== "")
      : [row.period_start,row.period_end,row.indicator_code,row.indicator_name,row.value,row.unit,row.geography_code,row.variation_basis].every(value => value !== null && value !== undefined && value !== "");
    const parts = {
      provenance: (trustedSourceUrl(url, sourceCode) ? 10 : 0) + (hasHash ? 10 : 0) + (humanReviewed ? 5 : 0),
      semanticIntegrity,
      temporalFitness: time.temporalPoints,
      geographicFit: geographyFit,
      completeness: complete ? 10 : 0
    };
    const qualityScore = boundedScore(parts);
    return { qualityScore, freshness: time, hasHash, humanReviewed };
  });
  const average = Math.round(scored.reduce((sum, row) => sum + row.qualityScore, 0) / scored.length);
  const counts = {
    freshCount: scored.filter(row => row.freshness.status === "fresh").length,
    agingCount: scored.filter(row => row.freshness.status === "aging").length,
    staleCount: scored.filter(row => row.freshness.status === "stale").length,
    futureDatedCount: scored.filter(row => row.freshness.status === "future_dated").length,
    unreviewedCount: scored.filter(row => row.freshness.status === "unreviewed").length
  };
  const latestDate = rows.reduce((latest, row) => {
    const date = kind === "sniim" ? row.observed_on : row.period_end;
    return !latest || date > latest ? date : latest;
  }, null);
  const freshnessStatus = counts.freshCount > 0 && counts.staleCount + counts.futureDatedCount === 0
    ? (counts.agingCount > 0 ? "mixed_freshness" : "fresh")
    : counts.freshCount > 0 ? "mixed_freshness"
    : counts.agingCount > 0 && counts.staleCount === 0 ? "aging"
    : counts.futureDatedCount > 0 && counts.freshCount + counts.agingCount + counts.staleCount === 0 ? "future_dated"
    : counts.unreviewedCount === rows.length ? "unreviewed"
    : "stale";
  return { count: rows.length, qualityScore: average, freshnessStatus, ...counts, latestDate };
}
function sourceStatus(summary) {
  if (!summary.count) return "unavailable";
  if (summary.freshnessStatus === "fresh") return "current_reference";
  if (summary.freshnessStatus === "aging" || summary.freshnessStatus === "mixed_freshness") return "aging_reference";
  if (summary.freshnessStatus === "unreviewed") return "unreviewed_reference";
  return "stale_reference";
}

/**
 * Creates a reproducible source-quality snapshot for public reference evidence.
 * It deliberately does not treat a directory entry or wholesale quote as a
 * buyer commitment or farm-gate price.
 */
export function assessAgroEvidence({
  stateCode = "MX-QRO",
  indicators = [],
  marketQuotes = [],
  cropSummary = {},
  denueSummary = {},
  now = new Date()
} = {}) {
  const clock = asDate(now);
  if (!clock) throw new TypeError("now debe ser una fecha válida.");
  if (typeof stateCode !== "string" || !/^MX-[A-Z]{3}$/.test(stateCode)) {
    throw new TypeError("stateCode debe usar el formato MX-XXX.");
  }

  const bieRows = indicators.filter(row => row.source_code === "INEGI_BIE_API");
  const bie = summarizeRecordQuality(bieRows, "bie", stateCode, clock);
  const sniim = summarizeRecordQuality(marketQuotes, "sniim", stateCode, clock);

  const cropCount = numeric(cropSummary.total) || 0;
  const cropYear = numeric(cropSummary.latestYear);
  const cropHashCoverage = cropSummary.allRowsHaveSourceHash === true;
  const cropPresent = cropCount > 0 && cropYear !== null;
  const cropAgeYears = cropPresent ? clock.getUTCFullYear() - cropYear : null;
  const cropScore = cropPresent
    ? (10 + (cropHashCoverage ? 10 : 0) + 15 + 12 + 15 + 10)
    : null;

  const denueCount = numeric(denueSummary.total) || 0;
  const denueRetrievedAt = denueSummary.latestRetrievedAt;
  const denueFreshness = freshness(denueRetrievedAt, AGRO_EVIDENCE_POLICY.freshnessWindowsDays.denue, clock);
  const denuePresent = denueCount > 0;
  const denueScore = denuePresent
    ? (10 + (denueSummary.allRowsHaveRecordHash === true ? 10 : 0) + 15 + denueFreshness.temporalPoints + 15 + 10)
    : null;

  const sniimFreshCount = sniim.freshCount;
  const sniimCurrent = sniimFreshCount > 0;
  const sourceAssessments = [
    {
      sourceCode: "SIAP_AGRICOLA_MUNI",
      recordsAvailable: cropCount,
      status: cropPresent ? "historical_context_available" : "unavailable",
      freshnessStatus: cropPresent ? "historical_context" : "unavailable",
      qualityScore: cropScore,
      qualityLabel: cropScore === null ? "sin_datos" : scoreLabel(cropScore),
      latestObservation: cropPresent ? String(cropYear) : null,
      ageYears: cropAgeYears,
      cropClassesAvailable: numeric(cropSummary.cropClasses) || 0,
      priceRowsAvailable: numeric(cropSummary.priceRows) || 0,
      permittedUse: ["historical_supply_context","historical_rural_price_context"],
      prohibitedUse: ["current_stock","current_harvest","current_farm_gate_offer","short_term_forecast"],
      notes: ["Es cierre anual municipal; no es inventario actual ni cotización en tiempo real.","PMR conserva unidad original; no convertir a MXN/kg sin una conversión dimensional explícita."]
    },
    {
      sourceCode: "SNIIM_REVIEWED_CAPTURE",
      recordsAvailable: sniim.count,
      status: sourceStatus(sniim),
      freshnessStatus: sniim.freshnessStatus,
      qualityScore: sniim.qualityScore,
      qualityLabel: sniim.qualityScore === null ? "sin_datos" : scoreLabel(sniim.qualityScore),
      latestObservation: sniim.latestDate,
      freshCount: sniim.freshCount,
      agingCount: sniim.agingCount,
      staleCount: sniim.staleCount,
      permittedUse: ["dated_wholesale_market_reference"],
      prohibitedUse: ["guaranteed_purchase_price","farm_gate_price","current_inventory","binding_offer"],
      notes: ["Solo cotizaciones human_reviewed con procedencia verificable pueden alimentar referencia actual.","La conversión por kg no elimina diferencias de origen, calidad, mercado ni presentación."]
    },
    {
      sourceCode: "INEGI_BIE_API",
      recordsAvailable: bie.count,
      status: sourceStatus(bie),
      freshnessStatus: bie.freshnessStatus,
      qualityScore: bie.qualityScore,
      qualityLabel: bie.qualityScore === null ? "sin_datos" : scoreLabel(bie.qualityScore),
      latestObservation: bie.latestDate,
      freshCount: bie.freshCount,
      agingCount: bie.agingCount,
      staleCount: bie.staleCount,
      permittedUse: ["macro_economic_context"],
      prohibitedUse: ["product_level_price","farm_gate_price","buyer_demand","current_inventory"],
      notes: ["Cada indicador conserva frecuencia, unidad, geografía y estado oficial/preliminar/estimación.","No fusionar INPC, INPP, índices, niveles ni variaciones porcentuales como si fueran una misma métrica."]
    },
    {
      sourceCode: "INEGI_DENUE_API",
      recordsAvailable: denueCount,
      status: denuePresent ? (denueFreshness.status === "fresh" ? "current_directory_reference" : denueFreshness.status === "aging" ? "aging_directory_reference" : "stale_directory_reference") : "unavailable",
      freshnessStatus: denuePresent ? denueFreshness.status : "unavailable",
      qualityScore: denueScore,
      qualityLabel: denueScore === null ? "sin_datos" : scoreLabel(denueScore),
      latestObservation: denueRetrievedAt || null,
      ageDays: denueFreshness.ageDays,
      municipalitiesAvailable: numeric(denueSummary.municipalities) || 0,
      activityClassesAvailable: numeric(denueSummary.activityClasses) || 0,
      permittedUse: ["establishment_directory_discovery"],
      prohibitedUse: ["verified_buyer","purchase_intent","demand","inventory","solvency","contact_consent"],
      notes: ["DENUE clasifica establecimientos; no verifica que compren un producto ni que tengan demanda, inventario o solvencia.","La captura mensual es cobertura de consulta, no garantía de que todos los establecimientos estén activos."]
    }
  ];

  const available = sourceAssessments.filter(item => item.recordsAvailable > 0).length;
  const currentReferences = sourceAssessments.filter(item => ["current_reference","current_directory_reference"].includes(item.status)).length;
  const comparability = {
    status: "blocked_pending_explicit_alignment",
    numericComparisonPerformed: false,
    requiredDimensions: ["product_identity_or_curated_crosswalk","measurement_unit_and_conversion","geography","observation_period","origin","quality_grade","commercial_stage"],
    blockers: [
      "El PMR de SIAP es un promedio anual municipal del productor; SNIIM es una observación fechada de mercado mayorista.",
      "No existe un cruce aprobado entre códigos de cultivo SIAP y códigos de producto SNIIM.",
      "No se ha demostrado equivalencia de origen, calidad, presentación, punto de entrega ni etapa comercial."
    ]
  };
  const conflictCheck = {
    status: "not_assessed_without_comparable_pairs",
    conflictsDetected: null,
    note: "No se declara ausencia de contradicciones: primero se requiere una pareja de observaciones con producto, unidad, geografía y periodo comparables."
  };
  const decisionGates = {
    priceRecommendation: {
      status: sniimCurrent ? "reference_only" : "blocked",
      currentWholesaleReferenceAvailable: sniimCurrent,
      recommendationAuthorized: false,
      blockers: [
        "falta_costo_unitario_verificado_del_tenant",
        "falta_cantidad_disponible_y_calidad_del_lote",
        "falta_destino_y_costo_de_entrega",
        "falta_demanda_actual_de_comprador_o_oferta_vinculante",
        "falta_cruce_alineado_de_producto_unidad_y_origen_siap_sniim"
      ]
    },
    buyerVerification: {
      status: "not_verified",
      denueDirectoryEntries: denueCount,
      buyerConfirmed: false,
      blockers: ["denue_es_solo_directorio","intencion_de_compra_e_inventario_no_verificados","el_contacto_requiere_autorizacion_separada"]
    },
    productionForecast: {
      status: cropPresent ? "historical_context_only" : "blocked",
      latestAgriculturalYear: cropPresent ? cropYear : null,
      forecastAuthorized: false,
      blockers: ["missing_tenant_field_observations","missing_current_lot_and_crop_stage","weather_and_method_specific_validation_required"]
    }
  };

  return {
    policyVersion: AGRO_EVIDENCE_POLICY.version,
    generatedAt: clock.toISOString(),
    geographyCode: stateCode,
    overallStatus: available === 0 ? "no_reference_data" : available === sourceAssessments.length ? "reference_coverage_present" : "partial_reference_coverage",
    summary: {
      sourcesExpected: sourceAssessments.length,
      sourcesWithRecords: available,
      currentReferenceSources: currentReferences,
      numericCrossSourceComparisons: 0,
      buyerVerified: false,
      priceRecommendationAuthorized: false
    },
    sources: sourceAssessments,
    reconciliation: { comparability, conflictCheck },
    decisionGates,
    scoringNote: AGRO_EVIDENCE_POLICY.note
  };
}

export function getInegiStateCode(stateCode) {
  return STATE_INEGI_CODES[stateCode] || null;
}
