import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = dirname(fileURLToPath(import.meta.url));
const requiredSchemas = [
  "../schemas/agro-sale-economics-input.v1.schema.json",
  "../schemas/specialist-result.v1.schema.json",
  "../schemas/service-opportunity-candidate.v1.schema.json"
];

for (const relativePath of requiredSchemas) {
  const path = join(root, relativePath);
  const raw = await readFile(path, "utf8");
  const schema = JSON.parse(raw);
  if (schema.$schema !== "https://json-schema.org/draft/2020-12/schema"
    || schema.type !== "object" || schema.additionalProperties !== false) {
    throw new Error("Schema contract invalid: " + relativePath);
  }
  if (schema.properties?.schemaVersion?.const !== 1) {
    throw new Error("Schema is missing explicit schemaVersion=1: " + relativePath);
  }
  process.stdout.write("PASS " + relativePath + "\n");
}
