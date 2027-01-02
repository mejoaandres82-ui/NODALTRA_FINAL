import test from "node:test";
import assert from "node:assert/strict";
import {
  collectDenueEstablishments,
  importDenueReference,
  validateDenueCaptureScopes,
  DENUE_PAGE_SIZE,
  DENUE_MAX_PAGES_PER_SCOPE,
  INEGI_DENUE_SOURCE_CODE
} from "../scripts/import-inegi-denue.mjs";

const token = "denue-private-token-for-tests";
const scope = [{
  stateCode: "22",
  municipalityCode: "014",
  municipalityGeoCode: "22014",
  municipalityName: "Querétaro",
  activityCode: "431130"
}];

const makeRecord = (overrides = {}) => ({
  Id: "123456",
  CLEE: "22014012345678901",
  Nombre: "Distribuidora Agrícola del Centro",
  Razon_social: "DATOS QUE NO DEBEN CONSERVARSE SA DE CV",
  Clase_actividad: "Comercio al por mayor de frutas y verduras frescas",
  Estrato: "11 a 30 personas",
  Telefono: "4421234567",
  Correo_e: "contacto@example.invalid",
  Calle: "Dirección exacta de prueba 123",
  Num_Exterior: "123",
  Ubicacion: "Santiago de Querétaro, Querétaro",
  Longitud: "-100.35891",
  Latitud: "20.58821",
  ...overrides
});
const response = payload => new Response(JSON.stringify(payload), {
  status: 200,
  headers: { "content-type": "application/json" }
});

test("default DENUE pilot scope is Querétaro municipality and uses only curated SCIAN 2023 classes", () => {
  const scopes = validateDenueCaptureScopes();
  assert.equal(scopes.length, 9);
  assert.ok(scopes.every(item => item.stateCode === "22" && item.municipalityCode === "014"));
  assert.ok(scopes.some(item => item.activityCode === "431130"));
  assert.ok(scopes.every(item => item.activityName.length > 0 && item.networkRole.length > 0));
});

test("rejects uncurated activities, geography mismatch and duplicate scopes", () => {
  assert.throws(() => validateDenueCaptureScopes([{
    stateCode: "22", municipalityCode: "014", activityCode: "431110"
  }]), { code: "DENUE_ACTIVITY_NOT_CURATED" });
  assert.throws(() => validateDenueCaptureScopes([{
    stateCode: "22", municipalityCode: "014", municipalityGeoCode: "22011", activityCode: "431130"
  }]), { code: "DENUE_GEOGRAPHY_MISMATCH" });
  assert.throws(() => validateDenueCaptureScopes([scope[0], scope[0]]), { code: "DUPLICATE_DENUE_CAPTURE_SCOPE" });
  assert.throws(() => validateDenueCaptureScopes([{ ...scope[0], allActivities: true }]), { code: "UNKNOWN_DENUE_SCOPE_FIELD" });
});

test("calls official BuscarAreaAct with municipality and six-digit class in the documented positions", async () => {
  let requestedUrl = "";
  const result = await collectDenueEstablishments({
    token,
    scopes: scope,
    fetchImpl: async url => {
      requestedUrl = String(url);
      return response([makeRecord()]);
    }
  });
  assert.match(
    requestedUrl,
    /BuscarAreaAct\/22\/014\/0\/0\/0\/0\/0\/0\/431130\/0\/1\/25\/0\//
  );
  assert.equal(result.rowsLoaded, 1);
  assert.equal(result.complete, true);
  assert.equal(result.rows[0].municipality_geo_code, undefined);
  assert.equal(result.rows[0].establishment_id, "123456");
  assert.equal(result.rows[0].activity_code, "431130");
  assert.equal(result.rows[0].longitude_approx, -100.36);
  assert.equal(result.rows[0].latitude_approx, 20.59);
  assert.equal(result.rows[0].metadata.exactAddressStored, false);
  assert.equal(result.rows[0].metadata.contactDetailsStored, false);
  assert.equal(result.rows[0].metadata.purchasingIntentVerified, false);
  assert.equal(JSON.stringify(result).includes(token), false);
  for (const privateValue of [
    "4421234567", "contacto@example.invalid", "Dirección exacta de prueba",
    "DATOS QUE NO DEBEN CONSERVARSE", "DATOS QUE NO DEBEN CONSERVARSE SA DE CV"
  ]) assert.equal(JSON.stringify(result).includes(privateValue), false);
});

test("paginates in bounded windows and records a capped scope instead of claiming completeness", async () => {
  let calls = 0;
  const result = await collectDenueEstablishments({
    token,
    scopes: scope,
    fetchImpl: async () => {
      calls++;
      return response(Array.from({ length: DENUE_PAGE_SIZE }, () => makeRecord()));
    }
  });
  assert.equal(calls, DENUE_MAX_PAGES_PER_SCOPE);
  assert.equal(result.pagesFetched, DENUE_MAX_PAGES_PER_SCOPE);
  assert.equal(result.rowsSeen, DENUE_PAGE_SIZE * DENUE_MAX_PAGES_PER_SCOPE);
  assert.equal(result.rowsLoaded, 1);
  assert.equal(result.duplicateRows, DENUE_PAGE_SIZE * DENUE_MAX_PAGES_PER_SCOPE - 1);
  assert.equal(result.complete, false);
  assert.equal(result.scopeResults[0].status, "capped_at_maximum_pages");
  assert.deepEqual(result.cappedScopes, [{ municipalityGeoCode: "22014", activityCode: "431130" }]);
});

test("rejects conflicting duplicate identities and malformed source responses before any persistence", async () => {
  let calls = 0;
  await assert.rejects(() => collectDenueEstablishments({
    token,
    scopes: scope,
    fetchImpl: async () => {
      calls++;
      if (calls === 1) {
        return response([
          makeRecord(),
          ...Array.from({ length: 24 }, (_, index) => makeRecord({ Id: String(200000 + index) }))
        ]);
      }
      return response([makeRecord({ Nombre: "Nombre incompatible" })]);
    }
  }), { code: "DENUE_CONFLICTING_DUPLICATE" });
  await assert.rejects(() => collectDenueEstablishments({
    token,
    scopes: scope,
    fetchImpl: async () => response({ data: [] })
  }), { code: "INEGI_DENUE_INVALID_RESPONSE" });
});

test("dry-run validates all pages without requiring PostgreSQL credentials", async () => {
  const result = await importDenueReference({
    token,
    scopes: scope,
    dryRun: true,
    fetchImpl: async () => response([makeRecord()])
  });
  assert.equal(result.dryRun, true);
  assert.equal(result.sourceCode, INEGI_DENUE_SOURCE_CODE);
  assert.equal(result.scopesRequested, 1);
  assert.equal(result.pagesFetched, 1);
  assert.equal(result.rowsSeen, 1);
  assert.equal(result.rowsValidated, 1);
  assert.equal(result.rowsRejected, 0);
  assert.equal(result.scopeComplete, true);
  assert.equal(JSON.stringify(result).includes(token), false);
});

test("requires the private token and never returns upstream credentials or PII", async () => {
  await assert.rejects(() => collectDenueEstablishments({
    token: "", scopes: scope, fetchImpl: async () => response([])
  }), { code: "INEGI_DENUE_TOKEN_REQUIRED" });
});
