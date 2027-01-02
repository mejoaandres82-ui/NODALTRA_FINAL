import { createHash } from "node:crypto";
import { createPgPool, withTransaction } from "./db.mjs";
import {
  validateOperatingSystemBaseline,
  validateOperationalMonitoringObservation
} from "../../../packages/nodaltra-intelligence-contracts/src/index.mjs";
import {
  buildNasaPowerDailyUrl,
  fetchNasaPowerDaily,
  parseNasaPowerDailyPayload,
  fetchMetNorwayLocationforecast,
  parseMetNorwayLocationforecast
} from "../../../packages/nodaltra-intelligence-engine/src/weather-sources.mjs";

const WEATHER_SYSTEM_ID = "nodaltra_public_meteorology";
const NASA_SOURCE_ID = "nasa_power_daily";
const MET_SOURCE_ID = "met_norway_locationforecast";
const SYSTEM_ACTOR_ID = "00000000-0000-4000-8000-000000000046";
const DAY_MS = 24 * 60 * 60 * 1000;
const NASA_API_BASE = "https://power.larc.nasa.gov/api/temporal/daily/point";
const MET_API_BASE = "https://api.met.no/weatherapi/locationforecast/2.0/compact";

function shaId(prefix, value) {
  return prefix + createHash("sha256").update(value).digest("hex").slice(0, 32);
}
function isoDay(date) {
  return date.toISOString().slice(0, 10);
}
function dayTimestamp(date) {
  // NASA POWER's daily product covers the full UTC calendar day requested.
  return isoDay(date) + "T23:59:59.000Z";
}
function finite(value) {
  return typeof value === "number" && Number.isFinite(value);
}
function requiredWeatherIdentity(target) {
  const baseline = validateOperatingSystemBaseline(target?.validationBaseline);
  const site = target.weatherSite;
  if (!site || typeof site !== "object") throw Object.assign(new Error("El destino no contiene un sitio meteorológico autorizado."), { code: "WEATHER_SITE_REQUIRED" });
  if (!baseline.weatherSites?.some(item =>
    item.siteId === site.siteId
    && item.confirmedByActorId === baseline.ownerActorId
    && item.externalDisclosureAcknowledged
  )) throw Object.assign(new Error("El sitio no conserva la confirmación de propietario en la línea base vigente."), { code: "WEATHER_SITE_OWNER_CONSENT_REQUIRED" });
  const weatherSystem = baseline.systems.find(item => item.systemId === WEATHER_SYSTEM_ID);
  if (!weatherSystem || weatherSystem.integrationMode !== "public_api_read"
    || weatherSystem.accessMode !== "read_only"
    || !["owner_confirmed", "connected"].includes(weatherSystem.connectionStatus)) {
    throw Object.assign(new Error("El sistema meteorológico público no está confirmado para esta línea base."), { code: "WEATHER_SYSTEM_NOT_CONNECTED" });
  }
  if (!["approved", "monitoring"].includes(baseline.status)
    || baseline.monitoringConsent.status !== "granted"
    || !baseline.monitoringConsent.purposeCodes.includes("operational_monitoring")) {
    throw Object.assign(new Error("El monitoreo no tiene consentimiento vigente."), { code: "WEATHER_MONITORING_NOT_AUTHORIZED" });
  }
  return { baseline, site, weatherSystem };
}
function metric(metricId, value, unit, observedAt, evidenceRefs, classification) {
  return { metricId, value, unit, classification, observedAt, evidenceRefs };
}
function weatherEvidence(siteId, sourceId, extra = []) {
  return [
    "weather_site:" + siteId,
    "source:" + sourceId,
    "collector:nodaltra_weather_ingestion_v1",
    ...extra
  ];
}
function buildNasaObservation(target, row, recordedAt) {
  const { baseline, site } = requiredWeatherIdentity(target);
  const observedAt = dayTimestamp(new Date(row.date + "T00:00:00.000Z"));
  const validAt = row.date + "T23:59:59.000Z";
  const group = "climate_day:" + row.date;
  const evidenceRefs = weatherEvidence(site.siteId, NASA_SOURCE_ID, [group, "source_url:" + NASA_API_BASE, "weather_grid:nasa_power_daily"]);
  const metrics = [];
  const rawMappings = [
    ["maize_weather_tmax_c", row.tmaxC, "degC"],
    ["maize_weather_tmin_c", row.tminC, "degC"],
    ["maize_weather_dewpoint_c", row.dewpointC, "degC"],
    ["maize_weather_wind_10m_mps", row.windSpeed10mMps, "m/s"],
    ["maize_weather_solar_radiation_kwh_m2_day", row.solarRadiationKwhM2Day, "kWh/m2/day"]
  ];
  for (const [metricId, value, unit] of rawMappings) {
    if (finite(value)) metrics.push(metric(
      metricId, value, unit, observedAt, [...evidenceRefs, "parameter:" + metricId], "modelled"
    ));
  }
  if (row.eto0 && finite(row.eto0.value)) {
    metrics.push(metric(
      "maize_reference_et0_mm_day", row.eto0.value, "mm/day", observedAt,
      [...evidenceRefs, "method:FAO56_PENMAN_MONTEITH", "input_set:nasa_power_daily_v1"], "derived"
    ));
  }
  if (metrics.length === 0) return null;
  const identity = JSON.stringify({
    tenantId: baseline.tenantId,
    locationId: baseline.locationId,
    baselineId: baseline.baselineId,
    baselineVersion: baseline.version,
    siteId: site.siteId,
    date: row.date,
    metrics
  });
  return {
    schemaVersion: 1,
    observationId: shaId("wx_nasa_", identity),
    baselineId: baseline.baselineId,
    baselineVersion: baseline.version,
    tenantId: baseline.tenantId,
    systemId: WEATHER_SYSTEM_ID,
    pathwayId: "crop_water_demand",
    sourceRef: NASA_SOURCE_ID,
    observedAt,
    recordedAt,
    temporalKind: "modelled",
    validAt,
    healthStatus: row.dataCompletenessPercent >= baseline.monitoringPolicy.minimumDataCompletenessPercent ? "healthy" : "degraded",
    dataCompletenessPercent: row.dataCompletenessPercent,
    sourceAvailabilityPercent: 100,
    metrics,
    anomalies: [],
    evidenceRefs
  };
}
function buildMetNorwayObservation(target, row, recordedAt = new Date().toISOString()) {
  const { baseline, site } = requiredWeatherIdentity(target);
  const observedAt = row.sourceUpdatedAt;
  const evidenceRefs = weatherEvidence(site.siteId, MET_SOURCE_ID, [
    "forecast_issue:" + row.sourceUpdatedAt,
    "forecast_valid:" + row.validAt,
    "source_url:" + MET_API_BASE
  ]);
  const metricEvidence = evidenceRefs;
  const metricRows = [
    ["weather_forecast_air_temperature_c", row.airTemperatureC, "degC"],
    ["weather_forecast_relative_humidity_pct", row.relativeHumidityPct, "%"],
    ["weather_forecast_wind_speed_mps", row.windSpeedMps, "m/s"],
    ["weather_forecast_precipitation_next_1h_mm", row.precipitationNext1hMm, "mm"],
    ["weather_forecast_precipitation_probability_next_1h_pct", row.probabilityPrecipitationNext1hPct, "%"]
  ];
  const metrics = metricRows
    .filter(([, value]) => finite(value))
    .map(([metricId, value, unit]) => metric(metricId, value, unit, observedAt, [
      ...metricEvidence, "forecast_variable:" + metricId
    ], "forecast"));
  const identity = JSON.stringify({
    tenantId: baseline.tenantId,
    locationId: baseline.locationId,
    baselineId: baseline.baselineId,
    baselineVersion: baseline.version,
    siteId: site.siteId,
    issue: row.sourceUpdatedAt,
    validAt: row.validAt,
    metrics
  });
  return {
    schemaVersion: 1,
    observationId: shaId("wx_met_", identity),
    baselineId: baseline.baselineId,
    baselineVersion: baseline.version,
    tenantId: baseline.tenantId,
    systemId: WEATHER_SYSTEM_ID,
    pathwayId: "meteorological_forecast_monitoring",
    sourceRef: MET_SOURCE_ID,
    observedAt,
    recordedAt,
    temporalKind: "forecast",
    validAt: row.validAt,
    healthStatus: "healthy",
    dataCompletenessPercent: 100,
    sourceAvailabilityPercent: 100,
    metrics,
    anomalies: [],
    evidenceRefs
  };
}
async function claimWeatherSourceSlot(pool, target, providerId) {
  return withTransaction(pool, async client => {
    const result = await client.query(
      "SELECT public.nodaltra_claim_weather_source_slot($1,$2,$3,$4,$5,$6) AS claimed",
      [
        target.tenantId,
        target.locationId,
        target.baselineId,
        Number(target.baselineVersion),
        target.weatherSite.siteId,
        providerId
      ]
    );
    return result.rows?.[0]?.claimed === true;
  });
}
async function finishWeatherSourceSlot(pool, target, providerId, success) {
  return withTransaction(pool, async client => {
    const result = await client.query(
      "SELECT public.nodaltra_finish_weather_source_slot($1,$2,$3,$4,$5,$6,$7) AS finished",
      [
        target.tenantId,
        target.locationId,
        target.baselineId,
        Number(target.baselineVersion),
        target.weatherSite.siteId,
        providerId,
        success === true
      ]
    );
    return result.rows?.[0]?.finished === true;
  });
}
async function appendObservations(pool, target, observations) {
  const validated = observations.map(observation =>
    validateOperationalMonitoringObservation(observation,target.validationBaseline)
  );
  return withTransaction(pool, async client => {
    let inserted=0;
    let duplicates=0;
    for (const observation of validated) {
      const result = await client.query(
        "SELECT public.nodaltra_append_weather_observation($1,$2,$3,$4,$5,$6::jsonb) AS outcome",
        [
          target.tenantId,
          target.locationId,
          target.baselineId,
          Number(target.baselineVersion),
          observation.sourceRef,
          JSON.stringify(observation)
        ]
      );
      const outcome = result.rows?.[0]?.outcome;
      if (outcome === "stale_target" || outcome === "provider_not_authorized") {
        throw Object.assign(new Error("La línea base, el consentimiento o el proveedor cambió durante la sincronización."), {
          code: outcome === "stale_target" ? "WEATHER_TARGET_STALE" : "WEATHER_PROVIDER_NOT_AUTHORIZED"
        });
      }
      if (outcome === "inserted") inserted++;
      else if (outcome === "duplicate") duplicates++;
      else throw Object.assign(new Error("La función SQL de ingesta devolvió un resultado no reconocido."), { code: "WEATHER_APPEND_RESULT_INVALID" });
    }
    return {inserted,duplicates};
  });
}
function validateTarget(target) {
  const { baseline, site } = requiredWeatherIdentity(target);
  if (target.tenantId !== baseline.tenantId || target.locationId !== baseline.locationId
    || target.baselineId !== baseline.baselineId || Number(target.baselineVersion) !== baseline.version) {
    throw Object.assign(new Error("El destino no coincide con la línea base y sucursal autorizadas."), { code: "WEATHER_TARGET_SCOPE_MISMATCH" });
  }
  const providerIds = new Set(site.providerIds);
  if (providerIds.size === 0 || [...providerIds].some(provider => !baseline.systems.find(system => system.systemId === WEATHER_SYSTEM_ID)?.sourceRefs.includes(provider))) {
    throw Object.assign(new Error("Un proveedor solicitado no está declarado en el sistema meteorológico del baseline."), { code: "WEATHER_PROVIDER_NOT_REGISTERED" });
  }
  return { baseline, site, providerIds };
}

/** Collect only providers explicitly listed on the current owner-approved weather site. */
export async function ingestWeatherTarget(target, {
  pool,
  fetchImpl = fetch,
  userAgent,
  now = new Date()
} = {}) {
  if (!pool || typeof pool.connect !== "function") {
    throw Object.assign(new Error("PostgreSQL/Hyperdrive no está disponible."), { code: "DATABASE_UNAVAILABLE" });
  }
  const { baseline, site, providerIds } = validateTarget(target);
  const nowMs = now.getTime();
  const report = {
    tenantId: baseline.tenantId,
    locationId: baseline.locationId,
    baselineId: baseline.baselineId,
    baselineVersion: baseline.version,
    weatherSiteId: site.siteId,
    providers: {},
    inserted: 0,
    duplicates: 0,
    skipped: 0
  };

  if (providerIds.has(NASA_SOURCE_ID)) {
    const claimed = await claimWeatherSourceSlot(pool, target, NASA_SOURCE_ID);
    if (!claimed) {
      report.providers[NASA_SOURCE_ID] = { status: "not_due" };
    } else {
      try {
        const end = new Date(nowMs - 2 * DAY_MS);
        const start = new Date(end.getTime() - 6 * DAY_MS);
        const startDate = isoDay(start);
        const endDate = isoDay(end);
        const response = await fetchNasaPowerDaily({ site, startDate, endDate, fetchImpl });
        const rows = parseNasaPowerDailyPayload(response.payload, { site });
        let sourceSkipped = 0;
        const observations = rows.map(row => buildNasaObservation(target,row,now.toISOString()));
        const validObservations = observations.filter(Boolean);
        sourceSkipped = observations.length-validObservations.length;
        const appendResult = await appendObservations(pool,target,validObservations);
        const sourceInserted = appendResult.inserted;
        const sourceDuplicates = appendResult.duplicates;
        report.inserted += sourceInserted;
        report.duplicates += sourceDuplicates;
        report.skipped += sourceSkipped;
        await finishWeatherSourceSlot(pool, target, NASA_SOURCE_ID, true);
        report.providers[NASA_SOURCE_ID] = {
          status: "processed",
          startDate,
          endDate,
          rowsReceived: rows.length,
          inserted: sourceInserted,
          duplicates: sourceDuplicates,
          skipped: sourceSkipped
        };
      } catch (error) {
        try { await finishWeatherSourceSlot(pool, target, NASA_SOURCE_ID, false); } catch {}
        report.providers[NASA_SOURCE_ID] = {
          status: "failed",
          errorCode: typeof error?.code === "string" ? error.code : "WEATHER_PROVIDER_ERROR"
        };
      }
    }
  }

  if (providerIds.has(MET_SOURCE_ID)) {
    const claimed = await claimWeatherSourceSlot(pool, target, MET_SOURCE_ID);
    if (!claimed) {
      report.providers[MET_SOURCE_ID] = { status: "not_due" };
    } else {
      try {
        const response = await fetchMetNorwayLocationforecast({ site, fetchImpl, userAgent });
        const rows = parseMetNorwayLocationforecast(response.payload, { maximumPeriods: 120 });
        const observations = rows.map(row =>
          buildMetNorwayObservation(target,row,now.toISOString())
        );
        const appendResult = await appendObservations(pool,target,observations);
        const sourceInserted = appendResult.inserted;
        const sourceDuplicates = appendResult.duplicates;
        report.inserted += sourceInserted;
        report.duplicates += sourceDuplicates;
        await finishWeatherSourceSlot(pool, target, MET_SOURCE_ID, true);
        report.providers[MET_SOURCE_ID] = {
          status: "processed",
          forecastPeriodsReceived: rows.length,
          inserted: sourceInserted,
          duplicates: sourceDuplicates,
          attribution: "MET Norway Locationforecast — CC BY 4.0"
        };
      } catch (error) {
        try { await finishWeatherSourceSlot(pool, target, MET_SOURCE_ID, false); } catch {}
        report.providers[MET_SOURCE_ID] = {
          status: "failed",
          errorCode: typeof error?.code === "string" ? error.code : "WEATHER_PROVIDER_ERROR"
        };
      }
    }
  }

  return report;
}

/** Scheduled execution discovers only minimized, owner-consented targets through a SQL capability. */
export async function runScheduledWeatherIngestion(env, {
  fetchImpl = fetch,
  now = new Date()
} = {}) {
  const pool = createPgPool(env || {});
  const targets = await withTransaction(pool, async client => {
    const result = await client.query(
      "SELECT tenant_id AS \"tenantId\",location_id AS \"locationId\",baseline_id AS \"baselineId\"," +
      "baseline_version AS \"baselineVersion\",owner_actor_id AS \"ownerActorId\",weather_site AS \"weatherSite\"," +
      "validation_baseline AS \"validationBaseline\",last_nasa_ingested_at AS \"lastNasaIngestedAt\"," +
      "last_met_ingested_at AS \"lastMetIngestedAt\" " +
      "FROM public.nodaltra_weather_ingestion_targets()"
    );
    return result.rows;
  });
  const results = [];
  for (const target of targets) {
    try {
      results.push(await ingestWeatherTarget(target, {
        pool,
        fetchImpl,
        userAgent: env?.MET_NORWAY_USER_AGENT,
        now
      }));
    } catch (error) {
      results.push({
        tenantId: target.tenantId,
        locationId: target.locationId,
        baselineId: target.baselineId,
        errorCode: typeof error?.code === "string" ? error.code : "WEATHER_INGESTION_FAILED"
      });
    }
  }
  return {
    targetCount: targets.length,
    processedCount: results.length,
    insertedCount: results.reduce((sum, item) => sum + (item.inserted || 0), 0),
    duplicateCount: results.reduce((sum, item) => sum + (item.duplicates || 0), 0),
    results
  };
}

export function buildWeatherObservationForTest(target, provider, row, recordedAt) {
  if (provider === NASA_SOURCE_ID) return buildNasaObservation(target, row, recordedAt);
  if (provider === MET_SOURCE_ID) return buildMetNorwayObservation(target, row);
  throw Object.assign(new Error("Proveedor meteorológico no permitido."), { code: "WEATHER_PROVIDER_NOT_REGISTERED" });
}
