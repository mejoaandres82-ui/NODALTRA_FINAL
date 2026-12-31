import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { DEFAULT_ROLE_TEMPLATES, ROLE_TEMPLATE_VERSION } from "../src/role-templates.mjs";

const read = path => readFile(fileURLToPath(new URL(path, import.meta.url)), "utf8");

const EXPECTED = {
  owner: ["operations.read","operations.manage","team.manage","platform.organization.manage","catalog.manage","procurement.read","procurement.manage","logistics.read","logistics.manage","finance.read","finance.manage","b2b.read","b2b.manage","security.assignments.manage","security.audit.read","procurement.assigned.read","logistics.assigned.read","field.assigned.read","agro.cost.read","agro.cost.capture","agro.cost.allocate","agro.cost.reverse","agro.cost.coverage.attest","agro.economics.read","agro.settlement.manage","agro.inventory.read","agro.inventory.item.manage","agro.inventory.receive","agro.inventory.issue","agro.inventory.adjust","agro.inventory.quarantine","agro.product-spec.read","agro.product-spec.declare","agro.product-spec.verify"],
  manager: ["operations.read","operations.manage","team.manage","catalog.manage","procurement.read","procurement.manage","logistics.read","logistics.manage","finance.read","finance.manage","b2b.read","b2b.manage","security.assignments.manage","security.audit.read","procurement.assigned.read","logistics.assigned.read","field.assigned.read","agro.cost.read","agro.cost.capture","agro.cost.allocate","agro.cost.reverse","agro.cost.coverage.attest","agro.economics.read","agro.settlement.manage","agro.inventory.read","agro.inventory.item.manage","agro.inventory.receive","agro.inventory.issue","agro.inventory.adjust","agro.inventory.quarantine","agro.product-spec.read","agro.product-spec.declare","agro.product-spec.verify"],
  operator: ["operations.read","operations.manage"],
  viewer: ["operations.read"],
  procurement_clerk: ["procurement.assigned.read"],
  procurement_preparer: ["procurement.read","procurement.order.create","procurement.order.submit"],
  procurement_approver: ["procurement.assigned.read","procurement.order.approve"],
  logistics_dispatcher: ["logistics.assigned.read"],
  carrier_driver: ["logistics.assigned.read"],
  field_advisor: ["field.assigned.read"],
  quality_inspector: ["field.assigned.read","agro.product-spec.read","agro.product-spec.verify"],
  case_owner: ["field.assigned.read"],
  auditor_readonly: ["security.audit.read"],
  agro_cost_recorder: ["agro.cost.read","agro.cost.capture"],
  agro_input_storekeeper: ["agro.inventory.read","agro.inventory.receive","agro.inventory.issue"],
  agro_input_controller: ["agro.inventory.read","agro.inventory.item.manage","agro.inventory.adjust","agro.inventory.quarantine"]
};

test("the complete system role catalog matches the approved least-privilege matrix v8", () => {
  assert.equal(ROLE_TEMPLATE_VERSION, 9);
  const actual = new Map(DEFAULT_ROLE_TEMPLATES.map(role => [role.code, role]));
  assert.deepEqual([...actual.keys()].sort(), Object.keys(EXPECTED).sort());
  for (const [roleCode, expected] of Object.entries(EXPECTED)) {
    assert.deepEqual([...actual.get(roleCode).permissions].sort(), [...expected].sort(), roleCode + " permission matrix drift");
  }
});

test("assigned-only job profiles cannot cross procurement, logistics, finance or operations boundaries", () => {
  const actual = new Map(DEFAULT_ROLE_TEMPLATES.map(role => [role.code, new Set(role.permissions)]));
  const groups = {
    procurement_clerk: ["procurement.assigned.read"],
    procurement_approver: ["procurement.assigned.read","procurement.order.approve"],
    logistics_dispatcher: ["logistics.assigned.read"],
    carrier_driver: ["logistics.assigned.read"],
    field_advisor: ["field.assigned.read"],
    quality_inspector: ["field.assigned.read","agro.product-spec.read","agro.product-spec.verify"],
    case_owner: ["field.assigned.read"],
    auditor_readonly: ["security.audit.read"]
  };
  for (const [code, permissions] of Object.entries(groups)) {
    assert.deepEqual([...actual.get(code)].sort(), [...permissions].sort());
    for (const denied of ["finance.read","finance.manage","procurement.read","procurement.manage","logistics.read","logistics.manage","operations.read","operations.manage","team.manage","security.assignments.manage"]) {
      if (!permissions.includes(denied)) assert.equal(actual.get(code).has(denied), false, code + " must not receive " + denied);
    }
  }
});

test("server APIs, navigation and UI actions are guarded by the same granular permissions", async () => {
  const [economic,assignments,client] = await Promise.all([
    read("../src/economic-network.mjs"),
    read("../src/resource-assignments.mjs"),
    read("../src/client.mjs")
  ]);
  assert.match(economic, /procurement\.order\.create/);
  assert.match(economic, /procurement\.order\.submit/);
  assert.match(economic, /procurement\.order\.approve/);
  assert.match(economic, /PURCHASE_ORDER_NOT_ASSIGNED/);
  assert.match(economic, /MAKER_CHECKER_VIOLATION/);
  assert.match(assignments, /security\.assignments\.manage/);
  assert.match(assignments, /nodaltra_membership_has_permission/);
  assert.match(client, /canCreateOrder:state\.scope\.permissions\.includes\("procurement\.manage"\)\|\|state\.scope\.permissions\.includes\("procurement\.order\.create"\)/);
  assert.match(client, /canApproveOrder:state\.scope\.permissions\.includes\("procurement\.manage"\)\|\|state\.scope\.permissions\.includes\("procurement\.order\.approve"\)/);
  assert.match(client, /security-mfa/);
});

test("cost capture role cannot allocate, reverse, or cross into finance/procurement operations", () => {
 const actual = new Map(DEFAULT_ROLE_TEMPLATES.map(role => [role.code,new Set(role.permissions)]));
 assert.deepEqual([...actual.get("agro_cost_recorder")].sort(),["agro.cost.capture","agro.cost.read"]);
 for(const code of ["operator","viewer"]){
  for(const permission of ["agro.cost.read","agro.cost.capture","agro.cost.allocate","agro.cost.reverse"]) {
   assert.equal(actual.get(code).has(permission),false,code+" must not receive "+permission);
  }
 }
 for(const code of ["owner","manager"]){
  for(const permission of ["agro.cost.read","agro.cost.capture","agro.cost.allocate","agro.cost.reverse"]) {
   assert.equal(actual.get(code).has(permission),true,code+" must receive "+permission);
  }
 }
});


test("only owner and manager can attest full cost coverage or access netback decisions", () => {
 const actual = new Map(DEFAULT_ROLE_TEMPLATES.map(role => [role.code,new Set(role.permissions)]));
 for(const code of ["owner","manager"]){
  assert.equal(actual.get(code).has("agro.cost.coverage.attest"),true);
  assert.equal(actual.get(code).has("agro.economics.read"),true);
 }
 for(const [code,permissions] of actual){
  if(["owner","manager"].includes(code))continue;
  assert.equal(permissions.has("agro.cost.coverage.attest"),false,code+" cannot attest economic cost coverage");
  assert.equal(permissions.has("agro.economics.read"),false,code+" cannot read lot netback decisions");
 }
});
