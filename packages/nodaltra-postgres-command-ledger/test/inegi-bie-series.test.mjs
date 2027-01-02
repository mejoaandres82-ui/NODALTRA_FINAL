import test from "node:test";
import assert from "node:assert/strict";
import {
  INEGI_BIE_SOURCE_CODE,
  validateInegiBieSeriesConfig,
  parseInegiBiePeriod,
  normalizeInegiGeographyCode,
  mapInegiBieObservation,
  fetchInegiBieSeries,
  importInegiBieSeries
} from "../scripts/import-inegi-bie-series.mjs";

const seriesConfig = [{
  indicatorId: "123456",
  indicatorCode: "inpc.general.annual",
  indicatorName: "Inflación general anual",
  geographyCode: "22",
  geographyLabel: "Querétaro",
  unit: "%",
  periodFrequency: "annual",
  sourceFrequencyCode: "A",
  sourceUnitCode: "percentage",
  sourceUnitMultiplier: "0",
  variationBasis: "annual_pct",
  referenceBase: "INPC",
  observationStatus: "official",
  observationStatusMap: { "1": "official" }
}];

const responseFor = observations => new Response(JSON.stringify({
  Series: [{
    INDICADOR: "123456",
    FREQ: "A",
    TOPIC: "prices",
    UNIT: "percentage",
    UNIT_MULT: "0",
    LASTUPDATE: "31/12/2026",
    OBSERVATIONS: observations
  }]
}), { status: 200, headers: { "content-type": "application/json" } });

test("requires an explicit, bounded BIE series allowlist with declared semantics", () => {
  const normalized = validateInegiBieSeriesConfig(JSON.stringify(seriesConfig));
  assert.equal(normalized.length, 1);
  assert.equal(normalized[0].periodFrequency, "annual");
  assert.throws(() => validateInegiBieSeriesConfig([{ ...seriesConfig[0], indicatorId: "1" }]), { code: "INVALID_BIE_INDICATOR_ID" });
  assert.throws(() => validateInegiBieSeriesConfig([{ ...seriesConfig[0], unapproved: true }]), { code: "UNKNOWN_BIE_CONFIG_FIELD" });
  assert.throws(() => validateInegiBieSeriesConfig([seriesConfig[0], seriesConfig[0]]), { code: "DUPLICATE_BIE_SERIES" });
  assert.throws(() => validateInegiBieSeriesConfig([
    seriesConfig[0],
    { ...seriesConfig[0], indicatorId: "654321" }
  ]), { code: "DUPLICATE_BIE_SERIES" });
  assert.throws(() => validateInegiBieSeriesConfig([]), { code: "INVALID_BIE_CONFIG" });
});

test("converts annual, monthly and quarterly BIE periods into exact calendar bounds", () => {
  assert.deepEqual(parseInegiBiePeriod("2025", "annual"), {
    periodStart: "2025-01-01", periodEnd: "2025-12-31", periodKind: "annual", timePeriod: "2025"
  });
  assert.deepEqual(parseInegiBiePeriod("2024/02", "monthly"), {
    periodStart: "2024-02-01", periodEnd: "2024-02-29", periodKind: "monthly", timePeriod: "2024/02"
  });
  assert.deepEqual(parseInegiBiePeriod("2026/T3", "quarterly"), {
    periodStart: "2026-07-01", periodEnd: "2026-09-30", periodKind: "quarterly", timePeriod: "2026/T3"
  });
  assert.deepEqual(parseInegiBiePeriod("2026/4", "quarterly"), {
    periodStart: "2026-10-01", periodEnd: "2026-12-31", periodKind: "quarterly", timePeriod: "2026/4"
  });
  assert.throws(() => parseInegiBiePeriod("2024/13", "monthly"), { code: "UNSUPPORTED_BIE_PERIOD" });
  assert.throws(() => parseInegiBiePeriod("2024/02", "quarterly"), { code: "UNSUPPORTED_BIE_PERIOD" });
  assert.throws(() => parseInegiBiePeriod("2025", "monthly"), { code: "UNSUPPORTED_BIE_PERIOD" });
});

test("normalizes national, state and municipal INEGI geography without losing municipal identity", () => {
  assert.equal(normalizeInegiGeographyCode("00"), "MX");
  assert.equal(normalizeInegiGeographyCode("22"), "MX-QRO");
  assert.equal(normalizeInegiGeographyCode("22014"), "MX-QRO-22014");
});

test("maps numeric BIE observations with dates, source metadata and configured status", () => {
  const row = mapInegiBieObservation(seriesConfig[0], {
    TIME_PERIOD: "2025", OBS_VALUE: "4.25", OBS_STATUS: "1", OBS_EXCEPTION: null, COBER_GEO: "22"
  }, {
    FREQ: "A", TOPIC: "prices", UNIT: "percentage", UNIT_MULT: "0", LASTUPDATE: "31/12/2026"
  }, { sourceResponseSha256: "a".repeat(64) });
  assert.equal(row.source_code, INEGI_BIE_SOURCE_CODE);
  assert.equal(row.geography_code, "MX-QRO");
  assert.equal(row.value, 4.25);
  assert.equal(row.period_start, "2025-01-01");
  assert.equal(row.period_end, "2025-12-31");
  assert.equal(row.published_at, "2026-12-31T00:00:00.000Z");
  assert.equal(row.observation_status, "official");
  assert.equal(row.metadata.sourceObservationStatus, "1");
  assert.throws(() => mapInegiBieObservation(seriesConfig[0], {
    TIME_PERIOD: "2025", OBS_VALUE: "4.25", OBS_STATUS: "P"
  }), { code: "UNMAPPED_BIE_OBSERVATION_STATUS" });
  assert.equal(row.metadata.sourceResponseSha256, "a".repeat(64));
  assert.equal(JSON.stringify(row).includes("secret-token"), false);
});

test("omits suppressed and non-numeric BIE observations rather than imputing values", () => {
  assert.equal(mapInegiBieObservation(seriesConfig[0], {
    TIME_PERIOD: "2025", OBS_VALUE: null
  }), null);
  assert.equal(mapInegiBieObservation(seriesConfig[0], {
    TIME_PERIOD: "2025", OBS_VALUE: "N/E"
  }), null);
});

test("fetches only the requested series and never returns or stores the token", async () => {
  const token = "test-bie-private-token";
  let requestedUrl = "";
  const fetched = await fetchInegiBieSeries(seriesConfig[0], {
    token,
    fetchImpl: async url => {
      requestedUrl = String(url);
      return responseFor([{ TIME_PERIOD: "2025", OBS_VALUE: "4.25" }]);
    }
  });
  assert.ok(requestedUrl.includes(encodeURIComponent(token)));
  assert.equal(fetched.config.indicatorId, "123456");
  assert.equal(fetched.observations.length, 1);
  assert.equal(JSON.stringify(fetched).includes(token), false);
});

test("dry-run validates the source batch and produces a digest without requiring database credentials", async () => {
  const result = await importInegiBieSeries({
    token: "test-bie-private-token",
    seriesConfig,
    dryRun: true,
    fetchImpl: async () => responseFor([
      { TIME_PERIOD: "2024", OBS_VALUE: "3.8", OBS_STATUS: "1" },
      { TIME_PERIOD: "2025", OBS_VALUE: "4.25", OBS_STATUS: "1" },
      { TIME_PERIOD: "2026", OBS_VALUE: null, OBS_STATUS: "M" }
    ])
  });
  assert.equal(result.dryRun, true);
  assert.equal(result.sourceCode, INEGI_BIE_SOURCE_CODE);
  assert.equal(result.seriesRequested, 1);
  assert.equal(result.observationsReceived, 3);
  assert.equal(result.rowsToWrite, 2);
  assert.equal(result.rowsSkipped, 1);
  assert.deepEqual(result.periods, ["2024", "2025"]);
  assert.equal(result.credentialsExposed, false);
  assert.equal(JSON.stringify(result).includes("test-bie-private-token"), false);
});

test("fails closed on absent token, failed upstream and mismatched indicator", async () => {
  await assert.rejects(() => fetchInegiBieSeries(seriesConfig[0], { token: "" }), { code: "INEGI_BIE_TOKEN_REQUIRED" });
  await assert.rejects(() => fetchInegiBieSeries(seriesConfig[0], {
    token: "test-bie-private-token",
    fetchImpl: async () => new Response("{}", { status: 403 })
  }), { code: "INEGI_BIE_AUTH_FAILED" });
  await assert.rejects(() => fetchInegiBieSeries(seriesConfig[0], {
    token: "test-bie-private-token",
    fetchImpl: async () => new Response(JSON.stringify({ Series: [{ INDICADOR: "999999", OBSERVATIONS: [] }] }), { status: 200 })
  }), { code: "INEGI_BIE_INDICATOR_NOT_RETURNED" });
  await assert.rejects(() => fetchInegiBieSeries({ ...seriesConfig[0], sourceUnitMultiplier: "3" }, {
    token: "test-bie-private-token",
    fetchImpl: async () => responseFor([{ TIME_PERIOD: "2025", OBS_VALUE: "4.25" }])
  }), { code: "INEGI_BIE_UNIT_MULTIPLIER_MISMATCH" });
  await assert.rejects(() => fetchInegiBieSeries({ ...seriesConfig[0], sourceFrequencyCode: "M" }, {
    token: "test-bie-private-token",
    fetchImpl: async () => responseFor([{ TIME_PERIOD: "2025", OBS_VALUE: "4.25" }])
  }), { code: "INEGI_BIE_FREQUENCY_MISMATCH" });
});
