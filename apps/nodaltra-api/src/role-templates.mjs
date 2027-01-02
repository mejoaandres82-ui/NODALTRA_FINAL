/**
 * Immutable, versioned default role templates for newly bootstrapped tenants.
 * Existing roles are changed only by a separately reviewed database migration.
 */
export const ROLE_TEMPLATE_VERSION = 3;

const OWNER_PERMISSIONS = Object.freeze([
  "operations.read", "operations.manage", "team.manage", "platform.organization.manage",
  "catalog.manage", "procurement.read", "procurement.manage", "logistics.read",
  "logistics.manage", "finance.read", "finance.manage", "b2b.read", "b2b.manage",
  "operating_system.baseline.read", "operating_system.baseline.manage",
  "operating_system.monitoring.read", "operating_system.monitoring.write",
  "operating_system.outcome.review", "agent.grant.read", "agent.grant.manage",
  "agent.grant.approve", "agent.grant.revoke", "agent.grant.execute"
]);

const MANAGER_PERMISSIONS = Object.freeze([
  "operations.read", "operations.manage", "team.manage", "catalog.manage",
  "procurement.read", "procurement.manage", "logistics.read", "logistics.manage",
  "finance.read", "finance.manage", "b2b.read", "b2b.manage",
  "operating_system.baseline.read", "operating_system.monitoring.read",
  "operating_system.monitoring.write", "agent.grant.read", "agent.grant.approve",
  "agent.grant.execute"
]);

export const DEFAULT_ROLE_TEMPLATES = Object.freeze([
  Object.freeze({ code: "owner", name: "Propietario", permissions: OWNER_PERMISSIONS }),
  Object.freeze({ code: "manager", name: "Gerente", permissions: MANAGER_PERMISSIONS }),
  Object.freeze({ code: "operator", name: "Operador", permissions: Object.freeze([
    "operations.read", "operations.manage"
  ]) }),
  Object.freeze({ code: "viewer", name: "Solo lectura", permissions: Object.freeze([
    "operations.read"
  ]) })
]);
