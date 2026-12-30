/**
 * Versioned, least-privilege role templates used for first-organization bootstrap.
 * Existing tenant roles are upgraded only by an explicit database migration.
 */
export const ROLE_TEMPLATE_VERSION = 2;

const OWNER_PERMISSIONS = Object.freeze([
  "operations.read", "operations.manage", "team.manage", "platform.organization.manage",
  "catalog.manage", "procurement.read", "procurement.manage", "logistics.read",
  "logistics.manage", "finance.read", "finance.manage", "b2b.read", "b2b.manage"
]);

const MANAGER_PERMISSIONS = Object.freeze([
  "operations.read", "operations.manage", "team.manage", "catalog.manage",
  "procurement.read", "procurement.manage", "logistics.read", "logistics.manage",
  "finance.read", "finance.manage", "b2b.read", "b2b.manage"
]);

export const DEFAULT_ROLE_TEMPLATES = Object.freeze([
  Object.freeze({ code: "owner", name: "Propietario", permissions: OWNER_PERMISSIONS }),
  Object.freeze({ code: "manager", name: "Gerente", permissions: MANAGER_PERMISSIONS }),
  Object.freeze({ code: "operator", name: "Operador", permissions: Object.freeze(["operations.read", "operations.manage"]) }),
  Object.freeze({ code: "viewer", name: "Solo lectura", permissions: Object.freeze(["operations.read"]) })
]);
