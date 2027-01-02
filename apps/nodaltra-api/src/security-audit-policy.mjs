/**
 * Versioned audit-coverage matrix.
 * "handler" means the domain route writes its own audit event transactionally;
 * "middleware" means the request-attempt middleware writes it before the handler.
 */
export const SECURITY_AUDIT_MATRIX_VERSION = "nodaltra-access-v4";

const rows = [
  { method: "GET", path: /^\/api\/auth\/mfa\/status$/, action: "mfa.status.read", resourceType: "audit-log", auditOwner: "middleware" },
  { method: "POST", path: /^\/api\/auth\/mfa\/enroll$/, action: "mfa.factor.enrollment_started", resourceType: "audit-log", auditOwner: "middleware" },
  { method: "POST", path: /^\/api\/auth\/mfa\/[0-9a-f-]{36}\/challenge$/i, action: "mfa.factor.challenge_started", resourceType: "audit-log", auditOwner: "middleware" },
  { method: "POST", path: /^\/api\/auth\/mfa\/[0-9a-f-]{36}\/verify$/i, action: "mfa.factor.verify_requested", resourceType: "audit-log", auditOwner: "middleware" },
  { method: "DELETE", path: /^\/api\/auth\/mfa\/[0-9a-f-]{36}$/i, action: "mfa.factor.removal_requested", resourceType: "audit-log", auditOwner: "middleware" },
  { method: "POST", path: /^\/api\/members\/[0-9a-f-]{36}\/suspend$/i, action: "membership.suspended", resourceType: "membership", auditOwner: "handler" },
  { method: "POST", path: /^\/api\/members\/invitations$/, action: "membership.invitation.created", resourceType: "role", auditOwner: "handler" },
  { method: "POST", path: /^\/api\/members\/invitations\/[0-9a-f-]{36}\/revoke$/i, action: "membership.invitation.revoked", resourceType: "membership", auditOwner: "handler" },
  { method: "POST", path: /^\/api\/security\/assignments$/, action: "security.assignments.created", resourceType: "assignment", auditOwner: "handler" },
  { method: "DELETE", path: /^\/api\/security\/assignments\/[a-z-]+\/[0-9a-f-]{36}$/i, action: "security.assignments.revoked", resourceType: "assignment", auditOwner: "handler" },
  { method: "GET", path: /^\/api\/economic\/(?:purchase-orders|routes|shipments)(?:\/|$)/, action: "economic.resource.read", resourceType: "purchase-order", auditOwner: "handler" },
  { method: "POST", path: /^\/api\/economic\/(?:purchase-orders|routes|shipments)(?:\/|$)/, action: "economic.resource.mutated", resourceType: "purchase-order", auditOwner: "handler" }
];

export function resolveSecurityAuditPolicy(method, pathname) {
  const normalizedMethod = String(method || "").toUpperCase();
  const path = String(pathname || "").split("?")[0];
  const row = rows.find(item => item.method === normalizedMethod && item.path.test(path));
  return row ? Object.freeze({ ...row, path: path.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/gi, ":id") }) : null;
}

export function listSecurityAuditCoverage() {
  return rows.map(({ method, path, action, resourceType, auditOwner }) => ({
    method, routePattern: path.source, action, resourceType, auditOwner
  }));
}
