import { Hono } from "hono";
import { randomUUID } from "node:crypto";
import { createPgPool, withTransaction } from "./db.mjs";
import { assertHighRiskAal2, requireOrigin, requireUser } from "./auth.mjs";
import { appendSecurityAudit } from "./security-audit.mjs";
import { AuthorizationError, authorizeScope } from "./authorization.mjs";
import { HttpInputError, readJson, scopeHeaders } from "./http.mjs";

const api = new Hono();
const poolFor = env => createPgPool(env);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const RESOURCES = Object.freeze({
  "purchase-order": Object.freeze({
    resourceType: "purchase-order",
    table: "public.nodaltra_purchase_order_assignments",
    resourceTable: "public.nodaltra_purchase_orders",
    idColumn: "purchase_order_id",
    roles: Object.freeze(["procurement_clerk", "procurement_approver", "observer"]),
    permission: "procurement.assigned.read"
  }),
  shipment: Object.freeze({
    resourceType: "shipment",
    table: "public.nodaltra_shipment_assignments",
    resourceTable: "public.nodaltra_shipments",
    idColumn: "shipment_id",
    roles: Object.freeze(["driver", "dispatcher", "observer"]),
    permission: "logistics.assigned.read"
  }),
  route: Object.freeze({
    resourceType: "route",
    table: "public.nodaltra_route_assignments",
    resourceTable: "public.nodaltra_logistics_routes",
    idColumn: "route_id",
    roles: Object.freeze(["driver", "dispatcher", "observer"]),
    permission: "logistics.assigned.read"
  }),
  "problem-case": Object.freeze({
    resourceType: "problem-case",
    table: "public.nodaltra_problem_case_assignments",
    resourceTable: "public.nodaltra_problem_cases",
    idColumn: "problem_case_id",
    roles: Object.freeze(["field_advisor", "quality_inspector", "case_owner"]),
    permission: "field.assigned.read"
  })
});

function fail(code, message, status = 400) {
  throw new HttpInputError(code, message, status);
}

function object(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    fail("INVALID_BODY", "El cuerpo debe ser un objeto JSON.");
  }
  return value;
}

function uuid(value, field) {
  if (typeof value !== "string" || !UUID.test(value)) {
    fail("INVALID_" + field.toUpperCase(), "El identificador " + field + " no es válido.");
  }
  return value;
}

async function withPermission(context, permission, handler) {
  const env = context.env || {};
  const user = await requireUser(context, env);
  const scope = scopeHeaders(context);
  if (!scope.tenantId || !scope.locationId) {
    throw new AuthorizationError("SCOPE_REQUIRED", "Selecciona una organización y sucursal antes de continuar.", 400);
  }
  return withTransaction(poolFor(env), async client => {
    const authorization = await authorizeScope(client, {
      userId: user.userId,
      tenantId: scope.tenantId,
      locationId: scope.locationId
    }, null);
    if (!authorization.permissions.includes(permission)) {
      await appendSecurityAudit(client, context, user, authorization, {
        action: "authorization.denied",
        resourceType: permission === "security.audit.read" ? "audit-log" : "assignment",
        decision: "deny",
        reasonCode: "PERMISSION_DENIED",
        metadata: { method: context.req.method, requiredPermission: permission }
      });
      throw new AuthorizationError("PERMISSION_DENIED", "No tienes permiso para consultar este recurso.", 403);
    }
    if (context.req.method !== "GET") assertHighRiskAal2(user, env);
    return handler(client, authorization, user);
  });
}
async function appendAudit(client, context, user, authorization, {
  action, resourceType, resourceId = null, assignmentId = null,
  targetMembershipId = null, metadata = {}
}) {
  await client.query(
    "INSERT INTO public.nodaltra_security_audit_events(" +
      "tenant_id,location_id,event_id,actor_user_id,actor_membership_id,action," +
      "resource_type,resource_id,assignment_id,target_membership_id,decision," +
      "policy_version,request_id,metadata) " +
    "VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'allow','nodaltra-access-v4',$11,$12::jsonb)",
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
      context.get("requestId") || null,
      JSON.stringify(metadata)
    ]
  );
}

api.get("/assignments", async context => {
  const assignments = await withPermission(context, "security.assignments.manage", async (client, auth) => {
    const result = await client.query(
      "SELECT 'purchase-order' AS \"resourceType\",purchase_order_id AS \"resourceId\",assignment_id AS \"assignmentId\",membership_id AS \"membershipId\",work_role AS \"workRole\",starts_at AS \"startsAt\",expires_at AS \"expiresAt\",created_at AS \"createdAt\" " +
        "FROM public.nodaltra_purchase_order_assignments WHERE tenant_id=$1 AND location_id=$2 AND status='active' AND starts_at<=now() AND (expires_at IS NULL OR expires_at>now()) " +
      "UNION ALL " +
      "SELECT 'shipment',shipment_id,assignment_id,membership_id,work_role,starts_at,expires_at,created_at " +
        "FROM public.nodaltra_shipment_assignments WHERE tenant_id=$1 AND location_id=$2 AND status='active' AND starts_at<=now() AND (expires_at IS NULL OR expires_at>now()) " +
      "UNION ALL " +
      "SELECT 'route',route_id,assignment_id,membership_id,work_role,starts_at,expires_at,created_at " +
        "FROM public.nodaltra_route_assignments WHERE tenant_id=$1 AND location_id=$2 AND status='active' AND starts_at<=now() AND (expires_at IS NULL OR expires_at>now()) " +
      "UNION ALL " +
      "SELECT 'problem-case',problem_case_id,assignment_id,membership_id,work_role,starts_at,expires_at,created_at " +
        "FROM public.nodaltra_problem_case_assignments WHERE tenant_id=$1 AND location_id=$2 AND status='active' AND starts_at<=now() AND (expires_at IS NULL OR expires_at>now()) " +
      "ORDER BY \"createdAt\" DESC LIMIT 500",
      [auth.tenantId, auth.locationId]
    );
    await appendSecurityAudit(client, context, user, auth, {
      action: "security.assignments.read",
      resourceType: "assignment",
      metadata: { resultCount: result.rowCount }
    });
    return result.rows;
  });
  return context.json({ assignments });
});

api.post("/assignments", async context => {
  requireOrigin(context, context.env || {});
  const body = object(await readJson(context, 8 * 1024));
  const resourceType = body.resourceType;
  const definition = RESOURCES[resourceType];
  if (!definition) fail("INVALID_RESOURCE_TYPE", "El tipo de recurso no admite asignaciones.", 422);
  const resourceId = uuid(body.resourceId, "resource_id");
  const membershipId = uuid(body.membershipId, "membership_id");
  if (typeof body.workRole !== "string" || !definition.roles.includes(body.workRole)) {
    fail("INVALID_WORK_ROLE", "La función de trabajo no corresponde al tipo de recurso.", 422);
  }

  let expiresAt = null;
  if (body.expiresAt !== undefined && body.expiresAt !== null && body.expiresAt !== "") {
    if (typeof body.expiresAt !== "string" || !Number.isFinite(Date.parse(body.expiresAt))) {
      fail("INVALID_ASSIGNMENT_EXPIRY", "La fecha de vencimiento no es válida.", 422);
    }
    expiresAt = new Date(body.expiresAt);
    const now = Date.now();
    if (expiresAt.getTime() <= now || expiresAt.getTime() > now + 366 * 24 * 60 * 60 * 1000) {
      fail("INVALID_ASSIGNMENT_EXPIRY", "La asignación debe vencer en el futuro y dentro de los próximos 366 días.", 422);
    }
  }

  const assignment = await withPermission(context, "security.assignments.manage", async (client, auth, user) => {
    const member = await client.query(
      "SELECT membership_id AS \"membershipId\",status FROM public.nodaltra_list_members($1,$2,$3,$4,500) " +
        "WHERE membership_id=$5 AND status='active'",
      [
        auth.tenantId,
        auth.locationId,
        user.userId,
        auth.permissions.includes("platform.organization.manage"),
        membershipId
      ]
    );
    if (!member.rowCount) {
      throw new AuthorizationError("ASSIGNEE_NOT_IN_SCOPE", "La persona no tiene una membresía activa en esta organización y sucursal.", 404);
    }

    const targetPermission = await client.query(
      "SELECT public.nodaltra_membership_has_permission($1,$2,$3,$4) AS allowed",
      [auth.tenantId, auth.locationId, membershipId, definition.permission]
    );
    if (!targetPermission.rows[0]?.allowed) {
      throw new AuthorizationError("ASSIGNEE_ROLE_MISSING", "La persona no tiene un rol con acceso a este tipo de asignación.", 403);
    }

    const selectedColumns = definition.resourceType === "problem-case"
      ? definition.idColumn + ",problem_domain"
      : definition.idColumn;
    const resource = await client.query(
      "SELECT " + selectedColumns + " FROM " + definition.resourceTable +
        " WHERE tenant_id=$1 AND location_id=$2 AND " + definition.idColumn + "=$3 FOR UPDATE",
      [auth.tenantId, auth.locationId, resourceId]
    );
    if (!resource.rowCount) {
      throw new AuthorizationError("RESOURCE_NOT_FOUND", "El recurso no existe en la organización y sucursal seleccionadas.", 404);
    }
    if (definition.resourceType === "problem-case" && resource.rows[0].problem_domain === "security") {
      throw new AuthorizationError("RESTRICTED_CASE_ASSIGNMENT", "Los expedientes de seguridad requieren una política de acceso sensible independiente.", 403);
    }

    const expired = await client.query(
      "UPDATE " + definition.table +
        " SET status='revoked',revoked_at=now(),revoked_by_membership_id=$5 " +
        "WHERE tenant_id=$1 AND location_id=$2 AND " + definition.idColumn + "=$3 " +
        "AND membership_id=$4 AND status='active' AND expires_at IS NOT NULL AND expires_at<=now() " +
        "RETURNING assignment_id AS \"assignmentId\"",
      [auth.tenantId, auth.locationId, resourceId, membershipId, auth.membershipId]
    );
    for (const oldAssignment of expired.rows) {
      await appendAudit(client, context, user, auth, {
        action: "assignment.expired",
        resourceType,
        resourceId,
        assignmentId: oldAssignment.assignmentId,
        targetMembershipId: membershipId
      });
    }

    const assignmentId = randomUUID();
    const result = await client.query(
      "INSERT INTO " + definition.table +
        "(tenant_id,location_id,assignment_id," + definition.idColumn + ",membership_id,work_role,assigned_by_membership_id,expires_at) " +
        "VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING " +
        "RETURNING assignment_id AS \"assignmentId\",membership_id AS \"membershipId\",work_role AS \"workRole\",starts_at AS \"startsAt\",expires_at AS \"expiresAt\",status",
      [
        auth.tenantId,
        auth.locationId,
        assignmentId,
        resourceId,
        membershipId,
        body.workRole,
        auth.membershipId,
        expiresAt
      ]
    );
    if (!result.rowCount) {
      throw new AuthorizationError("ACTIVE_ASSIGNMENT_EXISTS", "Esta persona ya tiene una asignación activa para el recurso.", 409);
    }

    await appendAudit(client, context, user, auth, {
      action: "assignment.created",
      resourceType,
      resourceId,
      assignmentId,
      targetMembershipId: membershipId,
      metadata: { workRole: body.workRole, expiresAt: expiresAt?.toISOString() || null }
    });
    return { resourceType, resourceId, ...result.rows[0] };
  });

  return context.json({ ok: true, assignment }, 201);
});

api.delete("/assignments/:resourceType/:assignmentId", async context => {
  requireOrigin(context, context.env || {});
  const resourceType = context.req.param("resourceType");
  const definition = RESOURCES[resourceType];
  if (!definition) fail("INVALID_RESOURCE_TYPE", "El tipo de recurso no admite revocaciones.", 422);
  const assignmentId = uuid(context.req.param("assignmentId"), "assignment_id");

  const revoked = await withPermission(context, "security.assignments.manage", async (client, auth, user) => {
    const result = await client.query(
      "UPDATE " + definition.table +
        " SET status='revoked',revoked_at=now(),revoked_by_membership_id=$4 " +
        "WHERE tenant_id=$1 AND location_id=$2 AND assignment_id=$3 AND status='active' " +
        "RETURNING " + definition.idColumn + " AS \"resourceId\",membership_id AS \"membershipId\",assignment_id AS \"assignmentId\"",
      [auth.tenantId, auth.locationId, assignmentId, auth.membershipId]
    );
    if (!result.rowCount) {
      throw new AuthorizationError("ASSIGNMENT_NOT_ACTIVE", "La asignación no existe, ya venció o fue revocada.", 404);
    }

    await appendAudit(client, context, user, auth, {
      action: "assignment.revoked",
      resourceType,
      resourceId: result.rows[0].resourceId,
      assignmentId,
      targetMembershipId: result.rows[0].membershipId
    });
    return { resourceType, ...result.rows[0], revoked: true };
  });

  return context.json({ ok: true, assignment: revoked });
});

api.get("/audit-events", async context => {
  const limitValue = Number(context.req.query("limit") || "50");
  if (!Number.isSafeInteger(limitValue) || limitValue < 1 || limitValue > 100) {
    fail("INVALID_LIMIT", "El límite debe estar entre 1 y 100.", 422);
  }
  const events = await withPermission(context, "security.audit.read", async (client, auth) => {
    await appendSecurityAudit(client, context, user, auth, {
      action: "security.audit.read",
      resourceType: "audit-log",
      metadata: { requestedLimit: limitValue }
    });
    const result = await client.query(
      "SELECT event_id AS \"eventId\",actor_user_id AS \"actorUserId\",actor_membership_id AS \"actorMembershipId\"," +
        "action,resource_type AS \"resourceType\",resource_id AS \"resourceId\",assignment_id AS \"assignmentId\"," +
        "target_membership_id AS \"targetMembershipId\",decision,reason_code AS \"reasonCode\",policy_version AS \"policyVersion\"," +
        "request_id AS \"requestId\",metadata,occurred_at AS \"occurredAt\" " +
      "FROM public.nodaltra_security_audit_events WHERE tenant_id=$1 AND location_id=$2 " +
      "ORDER BY occurred_at DESC,event_id DESC LIMIT $3",
      [auth.tenantId, auth.locationId, limitValue]
    );
    return result.rows;
  });
  return context.json({ events });
});

export default api;
