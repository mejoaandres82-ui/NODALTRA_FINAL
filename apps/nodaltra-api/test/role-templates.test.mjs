import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_ROLE_TEMPLATES, ROLE_TEMPLATE_VERSION } from "../src/role-templates.mjs";

test("role template v9 includes a one-permission Agro producer role", () => {
  assert.equal(ROLE_TEMPLATE_VERSION, 9);
  const producerRoles = DEFAULT_ROLE_TEMPLATES.filter(role => role.code === "producer");
  assert.equal(producerRoles.length, 1);
  assert.equal(producerRoles[0].name, "Productor Agro");
  assert.deepEqual([...producerRoles[0].permissions], ["field.intake.submit"]);
});

test("only owner and manager can delegate the producer intake capability", () => {
  const owner = DEFAULT_ROLE_TEMPLATES.find(role => role.code === "owner");
  const manager = DEFAULT_ROLE_TEMPLATES.find(role => role.code === "manager");
  const producer = DEFAULT_ROLE_TEMPLATES.find(role => role.code === "producer");

  assert.ok(owner.permissions.includes("field.intake.submit"));
  assert.ok(manager.permissions.includes("field.intake.submit"));
  assert.deepEqual([...producer.permissions], ["field.intake.submit"]);
});

test("role template codes remain unique", () => {
  const codes = DEFAULT_ROLE_TEMPLATES.map(role => role.code);
  assert.equal(new Set(codes).size, codes.length);
});
