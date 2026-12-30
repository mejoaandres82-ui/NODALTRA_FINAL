const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const STATUSES = new Set(["reviewed","contacted","completed"]);
const TRANSITIONS = Object.freeze({
  received: new Set(["reviewed"]),
  reviewed: new Set(["contacted"]),
  contacted: new Set(["completed"]),
  completed: new Set()
});

export class FieldEventError extends Error {
  constructor(code, message, status = 400) {
    super(message);
    this.name = "FieldEventError";
    this.code = code;
    this.status = status;
  }
}

export function normalizeFieldEvent(input, intakeIdFromPath) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new FieldEventError("INVALID_BODY", "La actualización debe ser un objeto.");
  }
  const eventId = typeof input.eventId === "string" ? input.eventId.trim() : "";
  const intakeId = typeof intakeIdFromPath === "string" ? intakeIdFromPath.trim() : "";
  if (!UUID.test(eventId) || !UUID.test(intakeId)) {
    throw new FieldEventError("INVALID_EVENT_ID", "El folio de seguimiento no es válido.");
  }
  if (typeof input.status !== "string" || !STATUSES.has(input.status)) {
    throw new FieldEventError("INVALID_EVENT_STATUS", "El estado solicitado no está disponible.");
  }
  const publicMessage = input.publicMessage == null ? "" : input.publicMessage;
  if (typeof publicMessage !== "string" || publicMessage.trim().length > 500) {
    throw new FieldEventError("INVALID_PUBLIC_MESSAGE", "El mensaje no puede superar 500 caracteres.");
  }
  return Object.freeze({
    eventId,
    intakeId,
    status: input.status,
    publicMessage: publicMessage.normalize("NFC").trim()
  });
}

export async function appendFieldIntakeEvent(client, { tenantId, locationId, userId, event }) {
  // A transaction-scoped advisory lock serializes status transitions for one request.
  const lockKey = tenantId + ":" + locationId + ":" + event.intakeId;
  await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [lockKey]);

  const duplicate = await client.query(
    "SELECT event_id AS \"eventId\",intake_id AS \"intakeId\",status,public_message AS \"publicMessage\",created_at AS \"createdAt\" " +
    "FROM public.nodaltra_field_intake_events WHERE tenant_id=$1 AND location_id=$2 AND event_id=$3",
    [tenantId, locationId, event.eventId]
  );
  if (duplicate.rowCount) {
    const row = duplicate.rows[0];
    if (row.intakeId !== event.intakeId || row.status !== event.status || row.publicMessage !== event.publicMessage) {
      throw new FieldEventError("EVENT_ID_CONFLICT", "Este folio de seguimiento ya se usó para otra actualización.", 409);
    }
    return { ...row, duplicate: true };
  }

  const intake = await client.query(
    "SELECT intake_id FROM public.nodaltra_field_intakes WHERE tenant_id=$1 AND location_id=$2 AND intake_id=$3",
    [tenantId, locationId, event.intakeId]
  );
  if (!intake.rowCount) throw new FieldEventError("INTAKE_NOT_FOUND", "No encontramos esa solicitud en esta organización.", 404);

  const previous = await client.query(
    "SELECT status FROM public.nodaltra_field_intake_events WHERE tenant_id=$1 AND location_id=$2 AND intake_id=$3 " +
    "ORDER BY created_at DESC,event_id DESC LIMIT 1",
    [tenantId, locationId, event.intakeId]
  );
  const currentStatus = previous.rows[0]?.status || "received";
  if (!TRANSITIONS[currentStatus]?.has(event.status)) {
    throw new FieldEventError("INVALID_STATUS_TRANSITION", "La solicitud debe avanzar paso a paso. Estado actual: " + currentStatus + ".", 409);
  }

  const inserted = await client.query(
    "INSERT INTO public.nodaltra_field_intake_events(tenant_id,location_id,event_id,intake_id,status,public_message,created_by) " +
    "VALUES($1,$2,$3,$4,$5,$6,$7) " +
    "RETURNING event_id AS \"eventId\",intake_id AS \"intakeId\",status,public_message AS \"publicMessage\",created_at AS \"createdAt\"",
    [tenantId, locationId, event.eventId, event.intakeId, event.status, event.publicMessage, userId]
  );
  return { ...inserted.rows[0], duplicate: false };
}
