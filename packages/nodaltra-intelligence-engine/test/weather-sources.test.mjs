import test from "node:test";
import assert from "node:assert/strict";
import {
  buildNasaPowerDailyUrl,
  parseNasaPowerDailyPayload,
  calculateNasaPowerDailyFao56Eto,
  parseMetNorwayLocationforecast,
  fetchMetNorwayLocationforecast
} from "../src/weather-sources.mjs";

const site = {
  siteId: "field_north",
  latitude: 20.5888,
  longitude: -100.3899,
  elevationMeters: 1820
};
const nasaFixture = () => ({
  properties: {
    parameter: {
      T2M_MAX: { "20240101": 24.5, "20240102": 25.1 },
      T2M_MIN: { "20240101": 8.2, "20240102": 9.0 },
      T2MDEW: { "20240101": 3.5, "20240102": 4.0 },
      WS10M: { "20240101": 2.2, "20240102": 2.5 },
      ALLSKY_SFC_SW_DWN: { "20240101": 5.1, "20240102": 5.4 }
    }
  }
});

test("NASA POWER daily URL fixes provider, point, parameters, UTC and a bounded date window", () => {
  const url = new URL(buildNasaPowerDailyUrl({
    site, startDate: "2024-01-01", endDate: "2024-01-31"
  }));
  assert.equal(url.origin, "https://power.larc.nasa.gov");
  assert.equal(url.pathname, "/api/temporal/daily/point");
  assert.equal(url.searchParams.get("time-standard"), "UTC");
  assert.equal(url.searchParams.get("community"), "RE");
  assert.equal(url.searchParams.get("start"), "20240101");
  assert.equal(url.searchParams.get("end"), "20240131");
  assert.match(url.searchParams.get("parameters"), /T2MDEW/);
  assert.throws(() => buildNasaPowerDailyUrl({
    site, startDate: "2024-01-01", endDate: "2024-02-02"
  }), { code: "INVALID_WEATHER_RANGE" });
});

test("NASA POWER daily rows preserve provider values and produce sourced FAO-56 ETo with explicit unit conversion", () => {
  const rows = parseNasaPowerDailyPayload(nasaFixture(), { site });
  assert.equal(rows.length, 2);
  assert.equal(rows[0].solarRadiationKwhM2Day, 5.1);
  assert.equal(rows[0].dataCompletenessPercent, 100);
  assert.equal(rows[0].eto0.unit, "mm/day");
  assert.equal(rows[0].eto0.calculationCode, "FAO56_DAILY_PM_FROM_NASA_POWER_GRIDDED_METEOROLOGY_V1");
  assert.ok(Number.isFinite(rows[0].eto0.value));
  assert.ok(rows[0].eto0.value >= 0 && rows[0].eto0.value <= 20);
  assert.equal(rows[0].eto0.inputs.solarRadiationMjM2Day, 18.36);
  assert.ok(rows[0].eto0.inputs.windSpeed2mMps >= 0.5);
});

test("NASA POWER sentinel values are missing and never silently imputed into ETo", () => {
  const payload = nasaFixture();
  payload.properties.parameter.T2MDEW["20240101"] = -999;
  const rows = parseNasaPowerDailyPayload(payload, { site });
  assert.equal(rows[0].eto0, null);
  assert.deepEqual(rows[0].missingFields, ["T2MDEW"]);
  assert.equal(rows[0].dataCompletenessPercent, 80);
});

test("NASA POWER rejects invalid temperature and implausible physical inputs", () => {
  assert.throws(() => calculateNasaPowerDailyFao56Eto({
    date: "2024-01-01", tmaxC: 10, tminC: 12, dewpointC: 2,
    windSpeed10mMps: 2, solarRadiationKwhM2Day: 5
  }, site), { code: "NASA_POWER_TEMPERATURE_ORDER_INVALID" });
});

test("MET Norway request uses a unique application User-Agent, site altitude and rounded cache coordinates", async () => {
  let capturedUrl = null;
  let capturedHeaders = null;
  const result = await fetchMetNorwayLocationforecast({
    site,
    userAgent: "NODALTRA-Weather/1.0 (+https://nodaltra-api.nodaltra-mx.workers.dev/)",
    fetchImpl: async (url, options) => {
      capturedUrl = new URL(url);
      capturedHeaders = options.headers;
      return { ok: true, json: async () => ({
        properties: { meta: { updated_at: "2026-12-30T12:00:00Z" }, timeseries: [{
          time: "2026-12-30T13:00:00Z",
          data: { instant: { details: { air_temperature: 18, relative_humidity: 42, wind_speed: 3 } } }
        }] }
      }) };
    }
  });
  assert.equal(capturedUrl.searchParams.get("lat"), "20.5888");
  assert.equal(capturedUrl.searchParams.get("lon"), "-100.3899");
  assert.equal(capturedUrl.searchParams.get("altitude"), "1820");
  assert.equal(capturedHeaders["user-agent"], "NODALTRA-Weather/1.0 (+https://nodaltra-api.nodaltra-mx.workers.dev/)");
  assert.ok(result.payload.properties);
});

test("MET Norway rejects unidentified clients and non-integer ground altitude", async () => {
  await assert.rejects(
    () => fetchMetNorwayLocationforecast({ site, userAgent: "Mozilla/5.0", fetchImpl: async () => ({ ok: true, json: async () => ({}) }) }),
    { code: "MET_NORWAY_USER_AGENT_REQUIRED" }
  );
  await assert.rejects(
    () => fetchMetNorwayLocationforecast({
      site: { ...site, elevationMeters: 1820.5 },
      userAgent: "NODALTRA-Weather/1.0 (+https://nodaltra-api.nodaltra-mx.workers.dev/)",
      fetchImpl: async () => ({ ok: true, json: async () => ({}) })
    }),
    { code: "MET_NORWAY_ALTITUDE_INTEGER_REQUIRED" }
  );
});

test("MET Norway forecast records are kept separate and preserve issue time versus validity time", () => {
  const rows = parseMetNorwayLocationforecast({
    properties: {
      meta: { updated_at: "2026-12-30T12:00:00Z" },
      timeseries: [
        {
          time: "2026-12-30T13:00:00Z",
          data: {
            instant: { details: {
              air_temperature: 18.2, relative_humidity: 42, wind_speed: 3.4
            }},
            next_1_hours: { details: {
              precipitation_amount: 0.4, probability_of_precipitation: 25
            }}
          }
        }
      ]
    }
  });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].sourceUpdatedAt, "2026-12-30T12:00:00.000Z");
  assert.equal(rows[0].validAt, "2026-12-30T13:00:00.000Z");
  assert.equal(rows[0].precipitationNext1hMm, 0.4);
  assert.equal(rows[0].probabilityPrecipitationNext1hPct, 25);
});

test("MET Norway rejects malformed issue timestamps and incomplete forecast periods", () => {
  assert.throws(() => parseMetNorwayLocationforecast({
    properties: { meta: {}, timeseries: [] }
  }), { code: "MET_NORWAY_RESPONSE_INVALID" });
  assert.throws(() => parseMetNorwayLocationforecast({
    properties: {
      meta: { updated_at: "2026-12-30T12:00:00Z" },
      timeseries: [{ time: "2026-12-30T13:00:00Z", data: { instant: { details: {} } } }]
    }
  }), { code: "MET_NORWAY_FORECAST_CORE_METRIC_MISSING" });
});
