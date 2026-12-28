import test from "node:test";
import assert from "node:assert/strict";
import {
  appendProducerSignalEvent,
  normalizeProducerSignalEvent,
  normalizeProducerSignalRequest,
  ProducerSignalError,
  storeProducerSignal
} from "../src/producer-signals.mjs";

const signalId = "a3c4c51e-9131-4cc0-a6c2-dad6fb95e1ce";
const eventId = "c1bb6a55-c2c0-4d3f-b6f3-09f79a9e82d0";
const valid = () => ({
  signalId,
  signal: {
    schemaVersion: 1,
    issueCode: "buyer_unavailable",
    domain: "commercial",
    summary: "No encuentro comprador para mi cosecha.",
    narrative: "Tengo maíz disponible y no he encontrado una opción de compra cercana.",
    reportedAt: "2026-12-28T10:30:00-06:00",
    geography: { stateCode: "MX-PUE", municipality: "Tecamachalco" },
    reporterContext: { participantRole: "farmer", scale: "small", productionSector: "crop", product: "maíz" },
    productionStage: "marketing",
    consent: {
      storeReport: true,
      contactForFollowUp: true,
      useInAnonymizedResearch: false,
      publishAnonymizedSummary: false
    },
    privacyMode: "tenant_only",
    safetySensitive: false,
    captureChannel: "field_portal"
  }
});

test("normalizes a private producer report with a valid UUID and no personal identifiers", () => {
  const request = normalizeProducerSignalRequest(valid());
  assert.equal(request.signalId, signalId);
  assert.equal(request.signal.geography.stateCode, "MX-PUE");
  assert.equal("email" in request.signal, false);
  assert.equal("phone" in request.signal, false);
});

test("rejects undeclared top-level fields instead of persisting ungoverned metadata", () => {
  const input = valid();
  input.email = "person@example.com";
  assert.throws(() => normalizeProducerSignalRequest(input), { code: "UNKNOWN_BODY_FIELD" });
});

test("rejects a non-UUID report identifier and missing consent", () => {
  const input = valid();
  input.signalId = "bad";
  assert.throws(() => normalizeProducerSignalRequest(input), { code: "INVALID_SIGNAL_ID" });
  const noConsent = valid();
  noConsent.signal.consent.storeReport = false;
  assert.throws(() => normalizeProducerSignalRequest(noConsent), { code: "CONSENT_REQUIRED" });
});

test("safety sensitive reports must be restricted and cannot be published", () => {
  const input = valid();
  input.signal.issueCode = "insecurity_or_extortion";
  input.signal.domain = "security";
  input.signal.safetySensitive = true;
  input.signal.privacyMode = "tenant_only";
  assert.throws(() => normalizeProducerSignalRequest(input), { code: "SAFETY_PRIVACY_REQUIRED" });
  input.signal.privacyMode = "restricted";
  input.signal.consent.publishAnonymizedSummary = true;
  assert.throws(() => normalizeProducerSignalRequest(input), { code: "SAFETY_PUBLICATION_FORBIDDEN" });
});

test("publication requires separate anonymized research consent", () => {
  const input = valid();
  input.signal.consent.publishAnonymizedSummary = true;
  assert.throws(() => normalizeProducerSignalRequest(input), { code: "ANONYMIZED_RESEARCH_CONSENT_REQUIRED" });
});

test("rejects invalid dates instead of normalizing calendar overflow", () => {
  const input = valid();
  input.signal.reportedAt = "2026-02-31T10:00:00Z";
  assert.throws(() => normalizeProducerSignalRequest(input), { code: "INVALID_DATETIME" });
});

test("stores the producer report using the authenticated tenant and location and returns a receipt", async () => {
  const request = normalizeProducerSignalRequest(valid());
  const calls = [];
  const client = { query: async (sql, params) => {
    calls.push({ sql, params });
    return { rowCount: 1, rows: [{ signalId, issueCode: "buyer_unavailable", privacyMode: "tenant_only", safetySensitive: false, createdAt: "2026-12-28T16:30:00.000Z" }] };
  }};
  const saved = await storeProducerSignal(client, {
    tenantId: "tenant-from-session",
    locationId: "location-from-session",
    userId: "9e0a8c18-e5b8-4f86-b6f8-a2e5bcb4b151",
    contactEmail: "Producer@Example.com",
    request
  });
  assert.equal(saved.duplicate, false);
  assert.equal(saved.status, "received");
  assert.equal(calls[0].params[0], "tenant-from-session");
  assert.equal(calls[0].params[1], "location-from-session");
  assert.equal(calls[0].params[3], "9e0a8c18-e5b8-4f86-b6f8-a2e5bcb4b151");
  assert.equal(calls[0].params[4], "producer@example.com");
});

test("does not store a contact email unless the producer explicitly opts in", async () => {
  const input = valid();
  input.signal.consent.contactForFollowUp = false;
  const request = normalizeProducerSignalRequest(input);
  let params;
  const client = { query: async (_sql, values) => {
    params = values;
    return { rowCount: 1, rows: [{ signalId, issueCode: "buyer_unavailable", privacyMode: "tenant_only", safetySensitive: false }] };
  }};
  await storeProducerSignal(client, {tenantId:"t",locationId:"l",userId:"u",contactEmail:"producer@example.com",request});
  assert.equal(params[4], null);
});

test("same signal ID and same payload is idempotent", async () => {
  const request = normalizeProducerSignalRequest(valid());
  let calls = 0;
  const client = { query: async sql => {
    calls += 1;
    if (calls === 1) return { rowCount: 0, rows: [] };
    return { rowCount: 1, rows: [{ signalId, issueCode: "buyer_unavailable", privacyMode: "tenant_only", safetySensitive: false, requestHash: await import("node:crypto").then(({createHash})=>createHash("sha256").update(JSON.stringify(request.signal)).digest("hex")), createdAt: "2026-12-28T16:30:00.000Z" }] };
  }};
  // Use the production canonical hash by taking the value inserted into the first statement.
  const firstClient = { query: async (sql, params) => {
    calls += 1;
    if (calls === 1) { firstClient.hash = params[25]; return { rowCount: 1, rows: [{signalId,issueCode:"buyer_unavailable",privacyMode:"tenant_only",safetySensitive:false,createdAt:"2026-12-28T16:30:00.000Z"}] }; }
    return { rowCount: 0, rows: [] };
  }};
  const first = await storeProducerSignal(firstClient, {tenantId:"t",locationId:"l",userId:"u",contactEmail:"producer@example.com",request});
  assert.equal(first.duplicate, false);
  const replayClient = { query: async (sql, params) => sql.startsWith("INSERT")
    ? { rowCount: 0, rows: [] }
    : { rowCount: 1, rows: [{signalId,issueCode:"buyer_unavailable",privacyMode:"tenant_only",safetySensitive:false,requestHash:firstClient.hash,createdAt:"2026-12-28T16:30:00.000Z"}] }
  };
  const replay = await storeProducerSignal(replayClient, {tenantId:"t",locationId:"l",userId:"u",contactEmail:"producer@example.com",request});
  assert.equal(replay.duplicate, true);
});

test("signal event status advances in sequence and is idempotent", async () => {
  const event = normalizeProducerSignalEvent({ eventId, status: "reviewed", publicMessage: "Revisaremos tu reporte." }, signalId);
  assert.equal(event.signalId, signalId);
  const calls = [];
  const client = { query: async (sql, params) => {
    calls.push({sql,params});
    if (sql.includes("pg_advisory_xact_lock")) return {rowCount:1,rows:[]};
    if (sql.includes("SELECT event_id AS")) return {rowCount:0,rows:[]};
    if (sql.includes("SELECT signal_id FROM")) return {rowCount:1,rows:[{signal_id:signalId}]};
    if (sql.includes("SELECT event_sequence,status")) return {rowCount:0,rows:[]};
    if (sql.includes("INSERT INTO public.nodaltra_producer_signal_events")) return {rowCount:1,rows:[{eventId,signalId,eventSequence:1,status:"reviewed",publicMessage:"Revisaremos tu reporte."}]};
    throw new Error("Unexpected query");
  }};
  const saved = await appendProducerSignalEvent(client,{tenantId:"t",locationId:"l",userId:"reviewer",event});
  assert.equal(saved.eventSequence,1);
  assert.ok(calls.some(call=>call.sql.includes("pg_advisory_xact_lock")));
});

test("rejects a skipped status transition", async () => {
  const event = normalizeProducerSignalEvent({eventId,status:"closed"},signalId);
  const client = { query: async sql => {
    if (sql.includes("pg_advisory_xact_lock")) return {rowCount:1,rows:[]};
    if (sql.includes("SELECT event_id AS")) return {rowCount:0,rows:[]};
    if (sql.includes("SELECT signal_id FROM")) return {rowCount:1,rows:[{signal_id:signalId}]};
    if (sql.includes("SELECT event_sequence,status")) return {rowCount:0,rows:[]};
    return {rowCount:0,rows:[]};
  }};
  await assert.rejects(
    appendProducerSignalEvent(client,{tenantId:"t",locationId:"l",userId:"reviewer",event}),
    {code:"INVALID_STATUS_TRANSITION",status:409}
  );
});
