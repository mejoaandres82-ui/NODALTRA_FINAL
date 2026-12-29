import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const read = path => readFile(fileURLToPath(new URL(path, import.meta.url)), "utf8");

test("the active Economic Acquisition OS only accepts Agro/B2B segments", async () => {
  const [screening, server, html] = await Promise.all([
    read("../src/screening.mjs"),
    read("../src/server.mjs"),
    read("../public/index.html")
  ]);
  assert.match(screening, /SEGMENTS = \["producers", "buyers", "suppliers", "allies"\]/);
  assert.match(server, /if \(!SEGMENTS\.includes\(segment\)\)/);
  assert.match(server, /input\.segment \|\| "producers"/);
  assert.doesNotMatch(html, /option value="restaurants"/);
  assert.match(html, /option value="buyers"/);
});

test("legacy restaurant rows are preserved but hidden from active CRM and tasks", async () => {
  const [repository, server, migration] = await Promise.all([
    read("../src/repository.mjs"),
    read("../src/server.mjs"),
    read("../sql/migrations/002_nodaltra_segment_scope.sql")
  ]);
  assert.match(repository, /o\.segment = ANY\(ARRAY\['producers','buyers','suppliers','allies'\]/);
  assert.match(repository, /WHERE t\.status='pending_review'[\s\S]*o\.segment = ANY/);
  assert.match(server, /segment = ANY\(\$2::text\[\]\)/);
  assert.match(repository, /UPDATE automation_tasks[\s\S]*WHERE id=\$2 AND EXISTS[\s\S]*o\.segment = ANY/);
  assert.match(migration, /NOT VALID/);
  assert.match(migration, /ALTER COLUMN segments SET DEFAULT/);
  assert.match(migration, /campaigns_active_nodaltra_segments_check/);
  assert.doesNotMatch(migration, /DELETE\s+FROM/i);
});

test("the acquisition browser does not persist ADMIN_TOKEN and validates Maps links", async () => {
  const app = await read("../public/app.js");
  assert.doesNotMatch(app, /sessionStorage|localStorage/);
  assert.match(app, /safeGoogleMapsUrl/);
  assert.match(app, /encodeURIComponent\(btn\.dataset\.taskId\)/);
  assert.match(app, /encodeURIComponent\(id\)/);
});

