import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

async function readSchema(name) {
  const raw = await readFile(new URL("../schemas/" + name, import.meta.url), "utf8");
  return JSON.parse(raw);
}

test("Producer Signal JSON Schema is valid JSON and strict", async () => {
  const schema = await readSchema("producer-signal.v1.schema.json");
  assert.equal(schema.properties.schemaVersion.const, 1);
  assert.equal(schema.additionalProperties, false);
  assert.ok(schema.required.includes("consent"));
  assert.ok(schema.allOf.length >= 2);
});

test("Evidence Item JSON Schema is valid JSON and requires source provenance", async () => {
  const schema = await readSchema("evidence-item.v1.schema.json");
  assert.equal(schema.properties.schemaVersion.const, 1);
  assert.equal(schema.additionalProperties, false);
  assert.ok(schema.properties.source.required.includes("publisher"));
  assert.ok(schema.allOf.length >= 1);
});
