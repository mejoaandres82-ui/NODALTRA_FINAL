function isoOrNull(value) {
  if (value === null || value === undefined) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/**
 * Converts a database row into the deliberately small, privacy-safe flow DTO.
 * Do not add actor IDs, aggregate IDs, request IDs or event payloads here.
 */
export function normalizeFlowEventRow(row, now = new Date()) {
  if (!row || typeof row.event_id !== "string" || typeof row.event_type !== "string" ||
      typeof row.aggregate_type !== "string" || row.occurred_at === null || row.occurred_at === undefined) {
    throw new TypeError("Invalid domain event row");
  }

  const attemptsValue = Number(row.delivery_attempts ?? 0);
  const acknowledgementsValue = Number(row.consumer_acknowledgements ?? 0);
  const attempts = Number.isSafeInteger(attemptsValue) && attemptsValue >= 0 ? attemptsValue : 0;
  const consumerAcknowledgements =
    Number.isSafeInteger(acknowledgementsValue) && acknowledgementsValue >= 0 ? acknowledgementsValue : 0;
  const nowMs = now instanceof Date ? now.getTime() : Number(now);
  const lockedUntil = isoOrNull(row.locked_until);
  const availableAt = isoOrNull(row.available_at);
  const leaseIsActive = lockedUntil !== null && new Date(lockedUntil).getTime() > nowMs;
  const retryIsScheduled = attempts > 0 && availableAt !== null &&
    new Date(availableAt).getTime() > nowMs;

  let deliveryStatus = "no_outbox";
  if (row.dead_lettered_at) deliveryStatus = "dead_lettered";
  else if (row.published_at) deliveryStatus = "published";
  else if (leaseIsActive) deliveryStatus = "delivering";
  else if (retryIsScheduled) deliveryStatus = "retry_scheduled";
  else if (row.outbox_exists === true || row.outbox_exists === "t") deliveryStatus = "pending";

  return {
    eventId: row.event_id,
    eventType: row.event_type,
    aggregateType: row.aggregate_type,
    aggregateVersion: Number(row.aggregate_version ?? 0),
    occurredAt: isoOrNull(row.occurred_at),
    deliveryStatus,
    attempts,
    availableAt,
    lockedUntil,
    publishedAt: isoOrNull(row.published_at),
    deadLetteredAt: isoOrNull(row.dead_lettered_at),
    consumerAcknowledgements
  };
}
