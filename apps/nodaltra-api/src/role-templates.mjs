/**
 * Immutable, versioned default role templates for newly bootstrapped tenants.
 * Assigned-read roles receive access only to records linked to their membership.
 */
export const ROLE_TEMPLATE_VERSION = 9;

const OWNER_PERMISSIONS = Object.freeze([
  "operations.read", "operations.manage", "team.manage", "platform.organization.manage",
  "catalog.manage", "procurement.read", "procurement.manage", "logistics.read",
  "logistics.manage", "finance.read", "finance.manage", "b2b.read", "b2b.manage",
  "operating_system.baseline.read", "operating_system.baseline.manage",
  "operating_system.monitoring.read", "operating_system.monitoring.write",
  "operating_system.outcome.review", "agent.grant.read", "agent.grant.manage",
  "agent.grant.approve", "agent.grant.revoke", "agent.grant.execute",
  "security.assignments.manage", "security.audit.read",
  "procurement.assigned.read", "logistics.assigned.read", "field.assigned.read", "field.intake.submit",
  "agro.cost.read", "agro.cost.capture", "agro.cost.allocate", "agro.cost.reverse",
  "agro.cost.coverage.attest", "agro.economics.read",
  "agro.inventory.read", "agro.inventory.item.manage", "agro.inventory.receive",
  "agro.inventory.issue", "agro.inventory.adjust", "agro.inventory.quarantine"
]);

const MANAGER_PERMISSIONS = Object.freeze([
  "operations.read", "operations.manage", "team.manage", "catalog.manage",
  "procurement.read", "procurement.manage", "logistics.read", "logistics.manage",
  "finance.read", "finance.manage", "b2b.read", "b2b.manage",
  "operating_system.baseline.read", "operating_system.monitoring.read",
  "operating_system.monitoring.write", "agent.grant.read", "agent.grant.approve",
  "agent.grant.execute", "security.assignments.manage", "security.audit.read",
  "procurement.assigned.read", "logistics.assigned.read", "field.assigned.read", "field.intake.submit",
  "agro.cost.read", "agro.cost.capture", "agro.cost.allocate", "agro.cost.reverse",
  "agro.cost.coverage.attest", "agro.economics.read",
  "agro.inventory.read", "agro.inventory.item.manage", "agro.inventory.receive",
  "agro.inventory.issue", "agro.inventory.adjust", "agro.inventory.quarantine"
]);

export const DEFAULT_ROLE_TEMPLATES = Object.freeze([
  Object.freeze({ code: "owner", name: "Propietario", permissions: OWNER_PERMISSIONS }),
  Object.freeze({ code: "manager", name: "Gerente", permissions: MANAGER_PERMISSIONS }),
  Object.freeze({ code: "operator", name: "Operador", permissions: Object.freeze(["operations.read", "operations.manage"]) }),
  Object.freeze({ code: "viewer", name: "Solo lectura", permissions: Object.freeze(["operations.read"]) }),
  Object.freeze({ code: "procurement_clerk", name: "Auxiliar de compras", permissions: Object.freeze(["procurement.assigned.read"]) }),
  Object.freeze({ code: "procurement_preparer", name: "Capturista de compras", permissions: Object.freeze(["procurement.read", "procurement.order.create", "procurement.order.submit"]) }),
  Object.freeze({ code: "procurement_approver", name: "Aprobador de compras", permissions: Object.freeze(["procurement.assigned.read", "procurement.order.approve"]) }),
  Object.freeze({ code: "logistics_dispatcher", name: "Coordinador de logística", permissions: Object.freeze(["logistics.assigned.read"]) }),
  Object.freeze({ code: "carrier_driver", name: "Conductor", permissions: Object.freeze(["logistics.assigned.read"]) }),
  Object.freeze({ code: "field_advisor", name: "Técnico de campo", permissions: Object.freeze(["field.assigned.read"]) }),
  Object.freeze({ code: "producer", name: "Productor Agro", permissions: Object.freeze(["field.intake.submit"]) }),
  Object.freeze({ code: "quality_inspector", name: "Inspector de calidad", permissions: Object.freeze(["field.assigned.read"]) }),
  Object.freeze({ code: "case_owner", name: "Responsable de expediente", permissions: Object.freeze(["field.assigned.read"]) }),
  Object.freeze({ code: "auditor_readonly", name: "Auditor de solo lectura", permissions: Object.freeze(["security.audit.read"]) }),
  Object.freeze({ code: "agro_cost_recorder", name: "Capturista de costos Agro", permissions: Object.freeze(["agro.cost.read", "agro.cost.capture"]) }),
  Object.freeze({ code: "agro_input_storekeeper", name: "Almacenista de insumos Agro", permissions: Object.freeze(["agro.inventory.read", "agro.inventory.receive", "agro.inventory.issue", "procurement.assigned.read"]) }),
  Object.freeze({ code: "agro_input_controller", name: "Controlador de almacén Agro", permissions: Object.freeze(["agro.inventory.read", "agro.inventory.item.manage", "agro.inventory.adjust", "agro.inventory.quarantine"]) })
]);
