import { createHash } from "node:crypto";

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/**
 * Check an invitation before creating a Supabase Auth identity.
 * Call inside a transaction using the least-privilege runtime role.
 * No membership is created here; acceptance remains authenticated and email-verified.
 */
export async function hasValidProducerInvitation(client, { tenantId, locationId, email, token }) {
  if (typeof token !== "string" || !TOKEN_PATTERN.test(token)) return false;
  if (typeof email !== "string" || !email.trim()) return false;

  await client.query(
    "SELECT set_config('app.tenant_id',$1,true),set_config('app.location_id',$2,true)",
    [tenantId, locationId]
  );

  const tokenHash = createHash("sha256").update(token).digest("hex");
  const result = await client.query(
    "SELECT i.invitation_id FROM public.nodaltra_invitations i " +
    "JOIN public.nodaltra_roles r ON r.tenant_id=i.tenant_id AND r.role_id=i.role_id " +
    "JOIN public.nodaltra_locations l ON l.tenant_id=i.tenant_id AND l.location_id=$4 AND l.status='active' " +
    "WHERE i.tenant_id=$1 AND i.token_hash=$2 AND lower(i.email)=lower($3) " +
    "AND r.code='producer' AND i.accepted_at IS NULL AND i.revoked_at IS NULL AND i.expires_at>now() " +
    "AND ((i.scope_type='tenant' AND i.scope_id='*') OR (i.scope_type='location' AND i.scope_id=$4)) " +
    "LIMIT 1",
    [tenantId, tokenHash, email.trim().toLowerCase(), locationId]
  );
  return result.rowCount > 0;
}
