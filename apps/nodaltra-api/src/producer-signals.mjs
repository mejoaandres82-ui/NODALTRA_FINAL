import { createHash } from "node:crypto";
import { normalizeProducerSignal } from "../../../packages/nodaltra-producer-evidence/src/index.mjs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const STATUSES = new Set(["reviewed", "referred", "closed"]);
const TRANSITIONS = Object.freeze({
  received: new Set(["reviewed"]),
  reviewed: new Set(["referred", "closed"]),
  referred: new Set(["closed"]),
  closed: new Set()
});

export class ProducerSignalError extends Error {
  constructor(code, message, status = 400) {
    super(message);
    this.name = "ProducerSignalError";
    this.code = code;
    this.status = status;
  }
}
function fail(code, message, status = 400) {
  throw new ProducerSignalError(code, message, status);
}
function canonicalJson(value) {
  if (Array.isArray(value)) return "[" + value.map(canonicalJson).join(",") + "]";
  if (value && typeof value === "object") {
    return "{" + Object.keys(value).sort().map(key => JSON.stringify(key) + ":" + canonicalJson(value[key])).join(",") + "}";
  }
  return JSON.stringify(value);
}

export function normalizeProducerSignalRequest(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) fail("INVALID_BODY", "El reporte debe ser un objeto.");
  const extraKeys=Object.keys(input).filter(key=>!["signalId","signal"].includes(key));
  if(extraKeys.length)fail("UNKNOWN_BODY_FIELD","El reporte contiene campos no permitidos.");
  const signalId = typeof input.signalId === "string" ? input.signalId.trim() : "";
  if (!UUID.test(signalId)) fail("INVALID_SIGNAL_ID", "El folio del reporte no es válido.");
  let signal;
  try {
    signal = normalizeProducerSignal(input.signal);
  } catch (error) {
    throw new ProducerSignalError(error.code || "INVALID_PRODUCER_SIGNAL", error.message || "El reporte no cumple el formato.");
  }
  return Object.freeze({ signalId, signal });
}

export async function storeProducerSignal(client, { tenantId, locationId, userId, contactEmail = null, request }) {
  const canonical = canonicalJson(request.signal);
  const requestHash = createHash("sha256").update(canonical).digest("hex");
  const signal = request.signal;
  const reporter = signal.reporterContext;
  let followUpEmail = null;
  if (signal.consent.contactForFollowUp === true) {
    const normalizedEmail = typeof contactEmail === "string" ? contactEmail.trim().toLowerCase() : "";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail) || normalizedEmail.length > 254) {
      fail("CONTACT_EMAIL_REQUIRED", "No pudimos validar el correo de tu cuenta para dar seguimiento.", 403);
    }
    followUpEmail = normalizedEmail;
  }
  const sql = [
    "INSERT INTO public.nodaltra_producer_signals (",
    "tenant_id,location_id,signal_id,created_by,follow_up_email,issue_code,domain,summary,narrative,reported_at,",
    "state_code,municipality,participant_role,participant_scale,production_sector,product,",
    "production_stage,impact,attempted_actions,requested_support,consent,privacy_mode,",
    "safety_sensitive,capture_channel,related_operation_ref,request_sha256",
    ") VALUES (",
    "$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,",
    "$18::jsonb,$19::jsonb,$20,$21::jsonb,$22,$23,$24,$25,$26",
    ") ON CONFLICT (tenant_id,location_id,signal_id) DO NOTHING",
    "RETURNING signal_id AS \"signalId\",issue_code AS \"issueCode\",privacy_mode AS \"privacyMode\",",
    "safety_sensitive AS \"safetySensitive\",created_at AS \"createdAt\""
  ].join(" ");
  const result = await client.query(sql, [
    tenantId, locationId, request.signalId, userId, followUpEmail, signal.issueCode, signal.domain,
    signal.summary, signal.narrative, signal.reportedAt, signal.geography.stateCode,
    signal.geography.municipality, reporter.participantRole, reporter.scale,
    reporter.productionSector, reporter.product || null, signal.productionStage,
    signal.impact ? JSON.stringify(signal.impact) : null,
    JSON.stringify(signal.attemptedActions || []), signal.requestedSupport || null,
    JSON.stringify(signal.consent), signal.privacyMode, signal.safetySensitive,
    signal.captureChannel, signal.relatedOperationRef || null, requestHash
  ]);
  if (result.rowCount) return { ...result.rows[0], status: "received", duplicate: false };

  const existing = await client.query(
    "SELECT signal_id AS \"signalId\",issue_code AS \"issueCode\",privacy_mode AS \"privacyMode\"," +
    "safety_sensitive AS \"safetySensitive\",request_sha256 AS \"requestHash\",created_at AS \"createdAt\" " +
    "FROM public.nodaltra_producer_signals " +
    "WHERE tenant_id=$1 AND location_id=$2 AND signal_id=$3 AND created_by=$4",
    [tenantId, locationId, request.signalId, userId]
  );
  if (!existing.rowCount) fail("SIGNAL_ID_CONFLICT", "El folio ya existe y no pertenece a esta cuenta.", 409);
  const prior = existing.rows[0];
  if (prior.requestHash !== requestHash) fail("IDEMPOTENCY_CONFLICT", "Este folio ya se envió con información diferente. Prepara un nuevo reporte.", 409);
  return {
    signalId: prior.signalId,
    issueCode: prior.issueCode,
    privacyMode: prior.privacyMode,
    safetySensitive: prior.safetySensitive,
    createdAt: prior.createdAt,
    status: "received",
    duplicate: true
  };
}

export function normalizeProducerSignalEvent(input, signalIdFromPath) {
  if (!input || typeof input !== "object" || Array.isArray(input)) fail("INVALID_BODY", "La actualización debe ser un objeto.");
  const eventId = typeof input.eventId === "string" ? input.eventId.trim() : "";
  const signalId = typeof signalIdFromPath === "string" ? signalIdFromPath.trim() : "";
  if (!UUID.test(eventId) || !UUID.test(signalId)) fail("INVALID_EVENT_ID", "El folio de seguimiento no es válido.");
  if (!STATUSES.has(input.status)) fail("INVALID_EVENT_STATUS", "El estado de seguimiento no está disponible.");
  const publicMessage = input.publicMessage == null ? "" : input.publicMessage;
  if (typeof publicMessage !== "string" || publicMessage.trim().length > 500) fail("INVALID_PUBLIC_MESSAGE", "El mensaje no puede superar 500 caracteres.");
  return Object.freeze({ eventId, signalId, status: input.status, publicMessage: publicMessage.normalize("NFC").trim() });
}

export async function appendProducerSignalEvent(client, { tenantId, locationId, userId, event }) {
  const lockKey = tenantId + ":" + locationId + ":" + event.signalId;
  await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [lockKey]);

  const duplicate = await client.query(
    "SELECT event_id AS \"eventId\",signal_id AS \"signalId\",event_sequence AS \"eventSequence\"," +
    "status,public_message AS \"publicMessage\",created_at AS \"createdAt\" " +
    "FROM public.nodaltra_producer_signal_events WHERE tenant_id=$1 AND location_id=$2 AND event_id=$3",
    [tenantId, locationId, event.eventId]
  );
  if (duplicate.rowCount) {
    const row = duplicate.rows[0];
    if (row.signalId !== event.signalId || row.status !== event.status || row.publicMessage !== event.publicMessage) {
      fail("EVENT_ID_CONFLICT", "Este folio de seguimiento ya se usó para otra actualización.", 409);
    }
    return { ...row, duplicate: true };
  }

  const signal = await client.query(
    "SELECT signal_id FROM public.nodaltra_producer_signals WHERE tenant_id=$1 AND location_id=$2 AND signal_id=$3",
    [tenantId, locationId, event.signalId]
  );
  if (!signal.rowCount) fail("SIGNAL_NOT_FOUND", "No encontramos ese reporte en esta organización.", 404);

  const previous = await client.query(
    "SELECT event_sequence,status FROM public.nodaltra_producer_signal_events " +
    "WHERE tenant_id=$1 AND location_id=$2 AND signal_id=$3 ORDER BY event_sequence DESC LIMIT 1",
    [tenantId, locationId, event.signalId]
  );
  const currentStatus = previous.rows[0]?.status || "received";
  if (!TRANSITIONS[currentStatus]?.has(event.status)) {
    fail("INVALID_STATUS_TRANSITION", "El reporte debe avanzar paso a paso. Estado actual: " + currentStatus + ".", 409);
  }
  const eventSequence = Number(previous.rows[0]?.event_sequence || 0) + 1;
  const inserted = await client.query(
    "INSERT INTO public.nodaltra_producer_signal_events " +
    "(tenant_id,location_id,event_id,signal_id,event_sequence,status,public_message,created_by) " +
    "VALUES ($1,$2,$3,$4,$5,$6,$7,$8) " +
    "RETURNING event_id AS \"eventId\",signal_id AS \"signalId\",event_sequence AS \"eventSequence\"," +
    "status,public_message AS \"publicMessage\",created_at AS \"createdAt\"",
    [tenantId, locationId, event.eventId, event.signalId, eventSequence, event.status, event.publicMessage, userId]
  );
  return { ...inserted.rows[0], duplicate: false };
}
