import test from "node:test";
import assert from "node:assert/strict";
import { ingestWeatherTarget } from "../src/weather-ingestion.mjs";
import { getProductionPathwayBlueprints } from "../../../packages/nodaltra-intelligence-engine/src/production-pathways.mjs";
import { validateOperatingSystemBaseline, validateOperationalMonitoringObservation } from "../../../packages/nodaltra-intelligence-contracts/src/index.mjs";

const TENANT = "tenant-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const LOCATION = "location-bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const OWNER = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const APPROVER = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const SITE = {
  siteId: "field_north",
  displayName: "Parcela Norte",
  latitude: 20.5888,
  longitude: -100.3899,
  elevationMeters: 1820,
  providerIds: ["nasa_power_daily", "met_norway_locationforecast"],
  externalDisclosureAcknowledged: true,
  confirmedByActorId: OWNER,
  confirmedAt: "2026-12-01T10:00:00.000Z"
};

function weatherBaseline() {
  const crop = getProductionPathwayBlueprints().crop_production;
  const systems = [
    { ...crop.system },
    ...(crop.supportingSystems || []).map(item => ({
      ...item,
      connectionStatus: item.systemId === "nodaltra_public_meteorology" ? "connected" : item.connectionStatus
    }))
  ];
  const pathways = crop.pathways.map(pathway => ({
    ...pathway,
    metrics: pathway.metrics.map(metric => ({ ...metric })),
    controlPoints: pathway.controlPoints.map(control => ({ ...control }))
  }));
  return validateOperatingSystemBaseline({
    schemaVersion: 1,
    baselineId: "qro_weather_baseline",
    version: 1,
    tenantId: TENANT,
    locationId: LOCATION,
    ownerActorId: OWNER,
    status: "approved",
    jurisdiction: { countryCode: "MX", stateCode: "MX-QUE", municipalityCode: "MX-QUE-014" },
    businessProfile: {
      industryCode: "agriculture",
      organizationType: "producer",
      activityCodes: ["crop_production"]
    },
    systems,
    pathways,
    weatherSites: [SITE],
    monitoringPolicy: {
      minimumObservationWindowDays: 7,
      minimumObservationsPerCriticalPathway: 2,
      freshnessSloMinutes: 1440,
      minimumDataCompletenessPercent: 90,
      minimumSourceAvailabilityPercent: 95,
      requireOwnerOutcomeReview: true
    },
    monitoringConsent: {
      status: "granted",
      grantedByActorId: OWNER,
      grantedAt: "2026-12-01T10:00:00.000Z",
      purposeCodes: ["operational_monitoring"],
      revokedAt: null,
      revocationReason: null
    },
    dataPolicy: {
      permittedPurposes: ["operational_monitoring"],
      permittedDataClasses: [
        "operational_metric", "geospatial_location", "inventory_availability", "quality_summary"
      ],
      retentionPolicyRef: "qro_weather_retention_v1",
      modelTrainingAllowed: false,
      crossTenantSharingAllowed: false
    },
    createdAt: "2026-12-01T09:00:00.000Z",
    approvedAt: "2026-12-01T10:00:00.000Z",
    approvedByActorId: APPROVER
  });
}

function nasaPayload() {
  return {
    properties: {
      parameter: {
        T2M_MAX: { "20261228": 24.5 },
        T2M_MIN: { "20261228": 8.2 },
        T2MDEW: { "20261228": 3.5 },
        WS10M: { "20261228": 2.2 },
        ALLSKY_SFC_SW_DWN: { "20261228": 5.1 }
      }
    }
  };
}
function metPayload() {
  return {
    properties: {
      meta: { updated_at: "2026-12-31T09:00:00Z" },
      timeseries: [{
        time: "2026-12-31T10:00:00Z",
        data: {
          instant: { details: {
            air_temperature: 18.2,
            relative_humidity: 42,
            wind_speed: 3.4
          }},
          next_1_hours: { details: {
            precipitation_amount: 0.4,
            probability_of_precipitation: 25
          }}
        }
      }]
    }
  };
}
function target(baseline, overrides = {}) {
  return {
    tenantId: baseline.tenantId,
    locationId: baseline.locationId,
    baselineId: baseline.baselineId,
    baselineVersion: baseline.version,
    ownerActorId: baseline.ownerActorId,
    weatherSite: baseline.weatherSites[0],
    validationBaseline: baseline,
    lastNasaIngestedAt: null,
    lastMetIngestedAt: null,
    ...overrides
  };
}
function insertPool(insertedRows, { claimAllowed = true, calls = [] } = {}) {
  return {
    async connect() {
      return {
        async query(sql, args) {
          if (["BEGIN", "COMMIT", "ROLLBACK"].includes(sql)) return { rows: [] };
          if (sql.includes("nodaltra_claim_weather_source_slot")) {
            calls.push({ type: "claim", providerId: args[5] });
            return { rows: [{ claimed: claimAllowed }] };
          }
          if (sql.includes("nodaltra_finish_weather_source_slot")) {
            calls.push({ type: "finish", providerId: args[5], success: args[6], baselineVersion: args[3] });
            return { rows: [{ finished: true }] };
          }
          assert.match(sql, /nodaltra_append_weather_observation/);
          const observation = JSON.parse(args[5]);
          insertedRows.push(observation);
          calls.push({ type: "append", sourceRef: observation.sourceRef });
          return { rows: [{ outcome: "inserted" }] };
        },
        async release() {}
      };
    }
  };
}

test("weather ingestion persists NASA modelled daily inputs and MET forecast periods as distinct temporal kinds", async () => {
  const baseline = weatherBaseline();
  const insertedRows = [];
  const fetchCalls = [];
  const poolCalls = [];
  const result = await ingestWeatherTarget(target(baseline), {
    pool: insertPool(insertedRows, { calls: poolCalls }),
    now: new Date("2026-12-31T12:00:00.000Z"),
    userAgent: "NODALTRA-Weather/1.0 (+https://nodaltra-api.nodaltra-mx.workers.dev/)",
    fetchImpl: async (url, options) => {
      fetchCalls.push({ url: new URL(url), options });
      return {
        ok: true,
        json: async () => new URL(url).hostname === "power.larc.nasa.gov" ? nasaPayload() : metPayload()
      };
    }
  });

  assert.equal(result.inserted, 2);
  assert.equal(result.duplicates, 0);
  assert.deepEqual(poolCalls.filter(call => call.type === "claim").map(call => call.providerId), [
    "nasa_power_daily", "met_norway_locationforecast"
  ]);
  assert.equal(poolCalls.filter(call => call.type === "finish" && call.success === true).length, 2);
  assert.equal(poolCalls.filter(call => call.type === "append").length, 2,
    "one transaction batch should append all daily rows from each provider, not reconnect per forecast period");
  assert.equal(result.providers.nasa_power_daily.status, "processed");
  assert.equal(result.providers.met_norway_locationforecast.status, "processed");
  assert.equal(fetchCalls.length, 2);
  const nasa = insertedRows.find(item => item.sourceRef === "nasa_power_daily");
  const met = insertedRows.find(item => item.sourceRef === "met_norway_locationforecast");
  assert.ok(nasa);
  assert.ok(met);
  assert.equal(nasa.temporalKind, "modelled");
  assert.equal(nasa.pathwayId, "crop_water_demand");
  assert.equal(nasa.metrics.find(item => item.metricId === "maize_reference_et0_mm_day").classification, "derived");
  assert.equal(nasa.metrics.find(item => item.metricId === "maize_weather_tmax_c").classification, "modelled");
  assert.equal(met.temporalKind, "forecast");
  assert.equal(met.pathwayId, "meteorological_forecast_monitoring");
  assert.equal(met.validAt, "2026-12-31T10:00:00.000Z");
  assert.ok(met.metrics.every(item => item.classification === "forecast"));
  assert.ok(met.evidenceRefs.includes("weather_site:field_north"));
  assert.ok(met.evidenceRefs.includes("source:met_norway_locationforecast"));
  assert.equal(validateOperationalMonitoringObservation(nasa, baseline).temporalKind, "modelled");
  assert.equal(validateOperationalMonitoringObservation(met, baseline).temporalKind, "forecast");
});

test("weather ingestion obeys NASA daily and MET Norway global cadence on manual or scheduled reruns", async () => {
  const baseline = weatherBaseline();
  const insertedRows = [];
  const poolCalls = [];
  let calls = 0;
  const result = await ingestWeatherTarget(target(baseline), {
    pool: insertPool(insertedRows, { claimAllowed: false, calls: poolCalls }),
    now: new Date("2026-12-31T12:00:00.000Z"),
    userAgent: "NODALTRA-Weather/1.0 (+https://nodaltra-api.nodaltra-mx.workers.dev/)",
    fetchImpl: async () => {
      calls++;
      return { ok: true, json: async () => ({}) };
    }
  });
  assert.equal(calls, 0);
  assert.deepEqual(poolCalls.filter(call => call.type === "claim").map(call => call.providerId), [
    "nasa_power_daily", "met_norway_locationforecast"
  ]);
  assert.equal(result.providers.nasa_power_daily.status, "not_due");
  assert.equal(result.providers.met_norway_locationforecast.status, "not_due");
  assert.equal(result.inserted, 0);
  assert.equal(insertedRows.length, 0);
});

test("provider failures close the persistent polling slot to immediate retries", async () => {
  const baseline = weatherBaseline();
  const insertedRows = [];
  const poolCalls = [];
  const result = await ingestWeatherTarget(target(baseline), {
    pool: insertPool(insertedRows, { calls: poolCalls }),
    now: new Date("2026-12-31T12:00:00.000Z"),
    userAgent: "NODALTRA-Weather/1.0 (+https://nodaltra-api.nodaltra-mx.workers.dev/)",
    fetchImpl: async () => ({ ok: false, status: 503 })
  });
  assert.equal(result.providers.nasa_power_daily.status, "failed");
  assert.equal(result.providers.met_norway_locationforecast.status, "failed");
  assert.equal(poolCalls.filter(call => call.type === "finish" && call.success === false).length, 2);
});

test("weather ingestion refuses a site after owner monitoring consent is revoked", async () => {
  const baseline = weatherBaseline();
  const revoked = validateOperatingSystemBaseline({
    ...baseline,
    version: 2,
    status: "suspended",
    monitoringConsent: {
      ...baseline.monitoringConsent,
      status: "revoked",
      revokedAt: "2026-12-31T11:00:00.000Z",
      revocationReason: "El propietario suspendió el monitoreo."
    },
    approvedAt: baseline.approvedAt,
    approvedByActorId: baseline.approvedByActorId
  });
  await assert.rejects(
    () => ingestWeatherTarget(target(revoked), {
      pool: insertPool([]),
      now: new Date("2026-12-31T12:00:00.000Z"),
      userAgent: "NODALTRA-Weather/1.0 (+https://nodaltra-api.nodaltra-mx.workers.dev/)",
      fetchImpl: async () => { throw new Error("The provider must not be called."); }
    }),
    { code: "WEATHER_MONITORING_NOT_AUTHORIZED" }
  );
});
