import test from "node:test";
import assert from "node:assert/strict";
import {
  fetchInegiBieIndicator, fetchInegiDenueByActivity, sanitizeInegiDenueEstablishment,
  searchCopernicusStac, validateCopernicusStacSearch,
  fetchSensorThingsObservations, validateAdaptDataset
} from "../src/data-acquisition-integrations.mjs";

const fakeResponse = payload => new Response(JSON.stringify(payload), {
  status: 200, headers: { "content-type": "application/json" }
});

test("INEGI BIE consulta solo indicadores allowlisted y normaliza la serie", async () => {
  let requestUrl = "";
  const result = await fetchInegiBieIndicator({
    indicatorId: "1002000001", geographyCode: "22014", historical: true,
    token: "token-bie-test-123456", allowedIndicatorIds: new Set(["1002000001"]),
    fetchImpl: async url => {
      requestUrl = String(url);
      return fakeResponse({ Series: [{
        INDICADOR: "1002000001", FREQ: "7", UNIT: "188", LASTUPDATE: "2026-12-01",
        OBSERVATIONS: [{ TIME_PERIOD: "2025", OBS_VALUE: "1234.50", OBS_STATUS: "3" }]
      }] });
    }
  });
  assert.match(requestUrl, /INDICATOR\/1002000001\/es\/22014\/false\/BISE\/2\.0/);
  assert.equal(result.observations[0].value, 1234.5);
  assert.equal(result.credentialsExposed, false);
  assert.equal(JSON.stringify(result).includes("token-bie-test"), false);
  await assert.rejects(fetchInegiBieIndicator({
    indicatorId: "1002000002", geographyCode: "22014", token: "token-bie-test-123456",
    allowedIndicatorIds: new Set(["1002000001"]), fetchImpl: async () => fakeResponse({ Series: [] })
  }), { code: "INEGI_INDICATOR_NOT_ALLOWED" });
});

test("INEGI BIE falla cerrado cuando falta token o la clave geográfica es inválida", async () => {
  await assert.rejects(fetchInegiBieIndicator({
    indicatorId: "1002000001", allowedIndicatorIds: new Set(["1002000001"])
  }), { code: "INEGI_BIE_NOT_CONFIGURED" });
  await assert.rejects(fetchInegiBieIndicator({
    indicatorId: "1002000001", geographyCode: "http://169.254.169.254", token: "token-bie-test-123456",
    allowedIndicatorIds: new Set(["1002000001"])
  }), { code: "INVALID_INEGI_GEOGRAPHY" });
});

test("DENUE expone identidad comercial y geografía aproximada, nunca contacto ni dirección", async () => {
  let requestUrl = "";
  const result = await fetchInegiDenueByActivity({
    stateCode: "22", municipalityCode: "014", activityCode: "431110",
    token: "token-denue-test-123456", allowedActivityCodes: new Set(["431110"]),
    fetchImpl: async url => {
      requestUrl = String(url);
      return fakeResponse([{
        Id: "12345", CLEE: "A123456789012345", Nombre: "Empacadora del Centro",
        Clase_actividad: "Comercio al por mayor de frutas y verduras", Estrato: "11 a 30 personas",
        Telefono: "4420000000", Correo_e: "persona@example.com", Calle: "Calle privada 123",
        Longitud: "-100.25", Latitud: "20.60", Ubicacion: "El Marqués, Querétaro"
      }]);
    }
  });
  assert.match(requestUrl, /BuscarAreaAct\/22\/014\/0\/0\/0\/0\/0\/0\/431110/);
  assert.equal(result.establishments.length, 1);
  assert.equal(result.establishments[0].longitudeApprox, -100.25);
  assert.equal(result.establishments[0].latitudeApprox, 20.6);
  assert.equal(result.establishments[0].consentToContact, false);
  const output = JSON.stringify(result);
  for (const suppressed of ["4420000000", "persona@example.com", "Calle privada 123", "token-denue-test"]) {
    assert.equal(output.includes(suppressed), false);
  }
  await assert.rejects(fetchInegiDenueByActivity({
    stateCode: "22", municipalityCode: "014", activityCode: "431110",
    token: "token-denue-test-123456", allowedActivityCodes: new Set()
  }), { code: "INEGI_DENUE_ALLOWLIST_REQUIRED" });
});

test("DENUE sanitizer rejects malformed identifiers and suppresses exact coordinates", () => {
  assert.equal(sanitizeInegiDenueEstablishment({ Id: "javascript:alert(1)" }), null);
  const output = sanitizeInegiDenueEstablishment({ Id: "1", Longitud: "-100.258991", Latitud: "20.601234" });
  assert.equal(output.longitudeApprox, -100.26);
  assert.equal(output.latitudeApprox, 20.6);
  const missingCoordinates = sanitizeInegiDenueEstablishment({
    Id: "2", Longitud: null, Latitud: ""
  });
  assert.equal(missingCoordinates.longitudeApprox, null);
  assert.equal(missingCoordinates.latitudeApprox, null);
  assert.equal("telephone" in output, false);
});

test("Copernicus STAC se limita a Sentinel-2 L2A y búsquedas de escala de parcela", async () => {
  let body = null;
  const result = await searchCopernicusStac({
    bbox: [-100.4, 20.5, -100.3, 20.6], startDate: "2026-01-01", endDate: "2026-01-31", limit: 5,
    fetchImpl: async (_url, init) => {
      body = JSON.parse(init.body);
      return fakeResponse({ features: [{
        id: "S2A_example", collection: "sentinel-2-l2a",
        properties: { datetime: "2026-01-15T17:10:00Z", platform: "sentinel-2a", "eo:cloud_cover": 12.5, gsd: 10 },
        geometry: { type: "Polygon", coordinates: [] },
        assets: { B04: { href: "https://download.example/sensitive-signed-url", type: "image/tiff", roles: ["data"] } }
      }] });
    }
  });
  assert.deepEqual(body.collections, ["sentinel-2-l2a"]);
  assert.equal(result.items[0].cloudCoverPercent, 12.5);
  assert.equal(result.imageryDownloaded, false);
  assert.equal(JSON.stringify(result).includes("sensitive-signed-url"), false);
  assert.throws(() => validateCopernicusStacSearch({
    bbox: [-120, 10, -110, 20], startDate: "2026-01-01", endDate: "2026-01-31"
  }), { code: "STAC_AREA_LIMIT_EXCEEDED" });
});

test("SensorThings requiere origen HTTPS público aprobado y devuelve observaciones acotadas", async () => {
  let requestUrl = "";
  const result = await fetchSensorThingsObservations({
    baseUrl: "https://sensors.example.org/v1.1", approvedOrigin: "https://sensors.example.org",
    accessToken: "sensor-token-test-123456",
    startDateTime: "2026-12-01T00:00:00Z", endDateTime: "2026-12-02T00:00:00Z",
    fetchImpl: async url => {
      requestUrl = String(url);
      return fakeResponse({ value: [{
        "@iot.id": 7, phenomenonTime: "2026-12-01T01:00:00Z", result: 24.5, resultTime: null
      }] });
    }
  });
  assert.match(requestUrl, /Observations\?/);
  assert.equal(result.observations[0].result, 24.5);
  assert.equal(result.taskingCommandsEnabled, false);
  await assert.rejects(fetchSensorThingsObservations({
    baseUrl: "http://127.0.0.1:8080/v1.1", approvedOrigin: "http://127.0.0.1:8080",
    accessToken: "sensor-token-test-123456",
    startDateTime: "2026-12-01T00:00:00Z", endDateTime: "2026-12-02T00:00:00Z"
  }), { code: "SENSORTHINGS_ORIGIN_NOT_APPROVED" });
  await assert.rejects(fetchSensorThingsObservations({
    baseUrl: "https://sensors.example.org/v1.1", approvedOrigin: "https://other.example.org",
    accessToken: "sensor-token-test-123456",
    startDateTime: "2026-12-01T00:00:00Z", endDateTime: "2026-12-02T00:00:00Z"
  }), { code: "SENSORTHINGS_ORIGIN_NOT_APPROVED" });
});

test("ADAPT Standard 2.0 valida Root, Catalog y Documents sin devolver el payload", () => {
  const result = validateAdaptDataset({
    rootSchemaVersion: "2.0.0",
    catalog: { growers: [{ id: "g-1" }], farms: [{ id: "f-1" }], fields: [{ id: "field-1" }] },
    documents: { workRecords: [{ id: "wr-1" }], plans: [] }
  });
  assert.equal(result.totalRecords, 4);
  assert.equal(result.catalogCounts.fields, 1);
  assert.equal(result.externalBinaryFilesImported, false);
  assert.equal(JSON.stringify(result).includes("g-1"), false);
  assert.throws(() => validateAdaptDataset({ rootSchemaVersion: "1.0.0", catalog: {} }), { code: "UNSUPPORTED_ADAPT_VERSION" });
  assert.throws(() => validateAdaptDataset({ rootSchemaVersion: "2.0.0" }), { code: "ADAPT_CATALOG_REQUIRED" });
});
