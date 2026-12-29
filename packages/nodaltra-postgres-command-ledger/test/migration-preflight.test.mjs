import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MIGRATION_FILES, inspectMigrationPlan } from '../src/postgres-runtime.mjs';
import { getMigrationChecksum } from '../src/migration-checksum.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
async function checksum(filename) {
  return getMigrationChecksum(await readFile(path.join(ROOT, 'migrations', filename), 'utf8'));
}
function fakePool({ ledger = [], managed = [] } = {}) {
  return {
    async query(sql) {
      if (sql.includes('to_regclass')) return { rows: [{ ledger_exists: true, managed_history_exists: true }] };
      if (sql.includes('public.nodaltra_schema_migrations')) return { rows: ledger };
      if (sql.includes('supabase_migrations.schema_migrations')) return { rows: managed };
      throw new Error('Unexpected query in read-only preflight: ' + sql);
    }
  };
}

test('empty database reports every migration as pending without modifying it', async () => {
  const report = await inspectMigrationPlan(fakePool());
  assert.equal(report.ok, true);
  assert.equal(report.summary.total, MIGRATION_FILES.length);
  assert.equal(report.summary.pending, MIGRATION_FILES.length);
  assert.equal(report.summary.applied, 0);
  assert.ok(report.migrations.every(item => item.status === 'A_NEW_MIGRATION'));
});

test('custom ledger rows with exact checksums are recognized as applied', async () => {
  const version = MIGRATION_FILES[0];
  const report = await inspectMigrationPlan(fakePool({ ledger: [{ version, checksum: await checksum(version) }] }));
  assert.equal(report.ok, true);
  assert.equal(report.migrations[0].status, 'B_APPLIED_LEDGER');
  assert.equal(report.summary.applied, 1);
});

test('Supabase managed history adopts exact SQL without replaying it', async () => {
  const version = '029_agro_runtime_privileges_and_public_views.sql';
  const sql = await readFile(path.join(ROOT, 'migrations', version), 'utf8');
  const report = await inspectMigrationPlan(fakePool({
    managed: [{ name: '022_agro_runtime_privileges_and_public_views', version: '20261223061530', statements: [sql] }]
  }));
  const item = report.migrations.find(row => row.version === version);
  assert.equal(report.ok, true);
  assert.equal(item.status, 'B_APPLIED_SUPABASE_HISTORY');
  assert.equal(item.source, 'supabase_migrations.schema_migrations');
});

test('Supabase migration name with different SQL requires manual reconciliation', async () => {
  const version = '023_agro_livestock_data_pipeline.sql';
  const report = await inspectMigrationPlan(fakePool({
    managed: [{ name: '023_agro_livestock_data_pipeline', version: '20261223060033', statements: ['-- different historical SQL'] }]
  }));
  const item = report.migrations.find(row => row.version === version);
  assert.equal(report.ok, false);
  assert.equal(item.status, 'E_MANUAL_RECONCILIATION_REQUIRED');
});

test('checksum drift in the NODALTRA ledger is a hard preflight blocker', async () => {
  const version = MIGRATION_FILES[0];
  const report = await inspectMigrationPlan(fakePool({ ledger: [{ version, checksum: '0'.repeat(64) }] }));
  assert.equal(report.ok, false);
  assert.equal(report.migrations[0].status, 'C_CHECKSUM_MISMATCH');
});

test('unknown custom ledger versions are not silently accepted', async () => {
  const report = await inspectMigrationPlan(fakePool({ ledger: [{ version: '999_unexpected.sql', checksum: '0'.repeat(64) }] }));
  assert.equal(report.ok, false);
  assert.equal(report.unexpected_ledger[0].status, 'D_UNEXPECTED_LEDGER_ENTRY');
});

test('legacy migration aliases are preserved and adopted by their current canonical file', async () => {
  const canonical = '024_agro_reference_data_permissions.sql';
  const report = await inspectMigrationPlan(fakePool({
    ledger: [
      { version: '015_business_model_profiles.sql', checksum: await checksum('015_business_model_profiles.sql') },
      { version: '016_operational_catalog_and_public_menu.sql', checksum: await checksum('016_operational_catalog_and_public_menu.sql') },
      { version: '021_agro_reference_data_permissions.sql', checksum: await checksum(canonical) }
    ]
  }));
  const item = report.migrations.find(row => row.version === canonical);
  assert.equal(report.ok, true);
  assert.equal(item.status, 'B_APPLIED_LEDGER_ALIAS');
  assert.equal(report.recognized_legacy.length, 3);
});
