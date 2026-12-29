import "dotenv/config";
import { readFile } from "node:fs/promises";
import { query, closePool } from "./db.mjs";
try {
  const scripts = [
    ["schema", "../sql/schema.sql"],
    ["flow observability", "../sql/migrations/001_flow_observability.sql"],
    ["active NODALTRA segments", "../sql/migrations/002_nodaltra_segment_scope.sql"]
  ];
  for (const [label, path] of scripts) {
    const sql = await readFile(new URL(path, import.meta.url), "utf8");
    await query(sql);
    process.stdout.write(label + " applied.\n");
  }
} catch (error) {
  process.stderr.write(error.message + "\n");
  process.exitCode = 1;
} finally {
  await closePool();
}
