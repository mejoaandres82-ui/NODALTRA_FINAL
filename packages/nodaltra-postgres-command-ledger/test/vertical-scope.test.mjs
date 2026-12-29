import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { MIGRATION_FILES } from "../src/postgres-runtime.mjs";

const runtime = await readFile(new URL("../src/postgres-runtime.mjs", import.meta.url), "utf8");
const replacementProfile = await readFile(new URL("../migrations/015_nodaltra_agro_business_profiles.sql", import.meta.url), "utf8");
const replacementCatalog = await readFile(new URL("../migrations/016_nodaltra_product_catalog_metadata.sql", import.meta.url), "utf8");
const enforcement = await readFile(new URL("../migrations/035_nodaltra_agro_profile_scope.sql", import.meta.url), "utf8");

test("active migration manifest skips the historical restaurant profile and QR migrations", () => {
  assert.match(runtime, /015_nodaltra_agro_business_profiles\.sql/);
  assert.match(runtime, /016_nodaltra_product_catalog_metadata\.sql/);
  assert.match(runtime, /035_nodaltra_agro_profile_scope\.sql/);
  assert.doesNotMatch(runtime, /015_business_model_profiles\.sql/);
  assert.doesNotMatch(runtime, /016_operational_catalog_and_public_menu\.sql/);
});

test("Agro profile migration creates tenant configuration without classifying existing tenants", () => {
  assert.match(replacementProfile, /CREATE TABLE IF NOT EXISTS public\.nodaltra_business_model_profiles/);
  assert.match(replacementProfile, /CREATE TABLE IF NOT EXISTS public\.nodaltra_business_model_profile_revisions/);
  assert.match(replacementProfile, /FORCE ROW LEVEL SECURITY/);
  assert.match(replacementProfile, /BEFORE UPDATE OR DELETE/);
  assert.doesNotMatch(replacementProfile, /INSERT INTO .*nodaltra_business_model_profiles/s);
  assert.doesNotMatch(replacementProfile, /'restaurant'|'cafe'|'bakery'/);
});

test("generic catalog migration adds product metadata only; no menu, QR or kitchen station schema", () => {
  assert.match(replacementCatalog, /ADD COLUMN IF NOT EXISTS category/);
  assert.match(replacementCatalog, /ADD COLUMN IF NOT EXISTS description/);
  assert.match(replacementCatalog, /status IN \('draft','active','inactive'\)/);
  const executableSql = replacementCatalog.replace(/^--.*$/gm, "");
  assert.doesNotMatch(executableSql, /station|public_menu|menu_qr|kitchen_ticket/i);
});

test("final scope migration refuses existing restaurant classifications and blocks restaurant modules", () => {
  assert.match(enforcement, /NODALTRA scope migration blocked/);
  assert.match(enforcement, /'orders_basic','kitchen_kds','inventory_ingredient_ledger'/);
  assert.match(enforcement, /nodaltra_business_model_profiles_enabled_modules_scope_check/);
  assert.doesNotMatch(enforcement, /UPDATE public\.nodaltra_business_model_profiles/);
});
