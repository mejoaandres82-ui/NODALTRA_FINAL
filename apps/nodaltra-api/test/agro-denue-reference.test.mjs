import test from "node:test";
import assert from "node:assert/strict";
import {
  validateDenueReferenceQuery,
  readDenueEstablishmentReference
} from "../src/agro-denue-reference.mjs";

test("valida una búsqueda DENUE persistida por municipio y clase SCIAN aprobada", () => {
  const query = validateDenueReferenceQuery({
    municipality: "22014", activityCode: "431130", limit: 25, offset: 0
  });
  assert.deepEqual(query, {
    municipality: "22014",
    stateCode: "22",
    municipalityCode: "014",
    activityCode: "431130",
    activityName: "Comercio al por mayor de frutas y verduras frescas",
    limit: 25,
    offset: 0
  });
  assert.throws(() => validateDenueReferenceQuery({ municipality: "22014", activityCode: "431110" }), {
    code: "DENUE_ACTIVITY_NOT_CURATED"
  });
  assert.throws(() => validateDenueReferenceQuery({ municipality: "22000" }));
  assert.throws(() => validateDenueReferenceQuery({ municipality: "22014", limit: 51 }));
});

test("consulta solo campos públicos persistidos, con paginación y sin inferir intención de compra", async () => {
  const statements = [];
  const client = {
    async query(sql, params) {
      statements.push({ sql, params });
      if (sql.includes("FROM public.nodaltra_agro_ref_establishments") && sql.includes("SELECT establishment_id")) {
        return { rows: [{
          establishmentId: "123456",
          establishmentName: "Distribuidora Agrícola del Centro",
          activityCode: "431130",
          activityName: "Comercio al por mayor de frutas y verduras frescas",
          employmentSizeBand: "11 a 30 personas",
          longitudeApprox: -100.36,
          latitudeApprox: 20.59,
          retrievedAt: "2027-01-01T00:00:00.000Z",
          sourceUrl: "https://www.inegi.org.mx/servicios/api_denue.html"
        }] };
      }
      return { rows: [{ total: 1, latest_retrieved_at: "2027-01-01T00:00:00.000Z", activity_classes: 1 }] };
    }
  };
  const result = await readDenueEstablishmentReference(client, {
    municipality: "22014", activityCode: "431130", limit: 10, offset: 20
  });
  assert.equal(result.total, 1);
  assert.equal(result.establishments.length, 1);
  assert.equal(result.establishments[0].establishmentName, "Distribuidora Agrícola del Centro");
  assert.equal(result.interpretation.purchasingIntentVerified, false);
  assert.equal(result.interpretation.consentToContact, false);
  assert.equal(result.interpretation.exactAddressReturned, false);
  assert.equal(statements.length, 2);
  assert.deepEqual(statements[0].params, ["22", "014", "431130", 10, 20]);
  assert.ok(statements.every(item => !/telefono|correo|calle|razon_social/i.test(item.sql)));
});
