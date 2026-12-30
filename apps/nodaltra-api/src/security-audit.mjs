import { randomUUID } from "node:crypto";

const RESOURCE_TYPES = new Set([
  "purchase-order","shipment","route","problem-case","membership","role",
  "assignment","supplier","payment","b2b-order","problem-intervention","audit-log","platform","catalog","field-intake","producer-signal","agro-record","mfa-factor","device"
]);
const DECISIONS = new Set(["allow","deny"]);
const ACTION = /^[a-z][a-z0-9_.-]{1,95}$/;

/** Append one scoped event to the immutable security ledger. Never pass user payloads or secrets in metadata. */
export async function appendSecurityAudit(client, context, user, authorization, {
  action,
  resourceType,
  resourceId = null,
  assignmentId = null,
  targetMembershipId = null,
  decision = "allow",
  reasonCode = null,
  metadata = {}
}) {
  if (!ACTION.test(action || "") || !RESOURCE_TYPES.has(resourceType) || !DECISIONS.has(decision)) {
    throw new TypeError("Invalid security audit event contract");
  }
  const encodedMetadata = JSON.stringify(metadata ?? {});
  if (encodedMetadata.length > 4096) throw new TypeError("Security audit metadata exceeds 4 KB");
  await client.query(
    "INSERT INTO public.nodaltra_security_audit_events(" +
      "tenant_id,location_id,event_id,actor_user_id,actor_membership_id,action," +
      "resource_type,resource_id,assignment_id,target_membership_id,decision,reason_code," +
      "policy_version,request_id,metadata) " +
    "VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'nodaltra-access-v4',$13,$14::jsonb)",
    [
      authorization.tenantId,
      authorization.locationId,
      randomUUID(),
      user.userId,
      authorization.membershipId,
      action,
      resourceType,
      resourceId,
      assignmentId,
      targetMembershipId,
      decision,
      reasonCode,
      context?.get?.("requestId") || null,
      encodedMetadata
    ]
  );
}
