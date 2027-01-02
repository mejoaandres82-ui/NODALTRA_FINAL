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

test('the reconciled manifest has one canonical migration per numeric version',()=>{
  const versions=MIGRATION_FILES.map(filename=>Number(filename.slice(0,3)));
  assert.equal(new Set(versions).size,versions.length);
  assert.deepEqual(versions,Array.from({length:64},(_,index)=>index+1));
  assert.deepEqual(MIGRATION_FILES.slice(-12),[
    "053_role_template_version_and_minimum_privilege.sql",
    "054_resource_assignments_and_security_audit.sql",
    "055_procurement_maker_checker_and_audit_expansion.sql",
    "056_security_audit_operations_coverage.sql",
    "057_agro_quality_public_evidence.sql",
    "058_agro_cost_source_ledger_v2.sql",
    "059_agro_input_inventory_ledger.sql",
    "060_agro_cost_coverage_attestations.sql",
    "061_pin_internal_trigger_function_search_path.sql",
    "062_remove_duplicate_outbox_pending_index.sql",
    "063_agro_cost_inventory_role_permissions.sql",
    "064_producer_invitation_role.sql"
  ]);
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


test('known out-of-manifest Supabase history is reported explicitly and does not become a migration', async () => {
  const report = await inspectMigrationPlan(fakePool({
    managed: [{ name: 'agri_saas_schema', version: '20261223185959', statements: ['-- external history'] }]
  }));
  assert.equal(report.ok, true);
  assert.equal(report.recognized_external_history[0].name, 'agri_saas_schema');
  assert.equal(report.summary.recognized_external_history, 1);
});

test('audited production RLS hardening hotfix is recognized without replacing migration 020', async () => {
  const report = await inspectMigrationPlan(fakePool({
    managed: [{
      name: 'nodaltra_live_project_rls_and_function_search_path_hardening',
      version: '20261226043639',
      statements: [
        'ALTER TABLE public.nodaltra_platform_state ENABLE ROW LEVEL SECURITY;',
        'ALTER TABLE public.nodaltra_schema_migrations FORCE ROW LEVEL SECURITY;',
        'ALTER FUNCTION public.nodaltra_reject_event_mutation() SET search_path = pg_catalog, public;'
      ]
    }]
  }));
  const fullHardening = report.migrations.find(
    item => item.version === '020_public_schema_rls_and_definer_hardening.sql'
  );

  assert.equal(report.ok, true);
  assert.equal(report.recognized_external_history[0].name, 'nodaltra_live_project_rls_and_function_search_path_hardening');
  assert.equal(report.recognized_external_history[0].version, '20261226043639');
  assert.equal(report.summary.recognized_external_history, 1);
  // The production hotfix is only a subset of migration 020; keep the complete
  // versioned migration pending so it can apply the remaining hardening safely.
  assert.equal(fullHardening.status, 'A_NEW_MIGRATION');
});

test('unknown Supabase managed history blocks migration until reviewed', async () => {
  const report = await inspectMigrationPlan(fakePool({
    managed: [{ name: 'unknown_schema_patch', version: '20261227000000', statements: ['-- unknown'] }]
  }));
  assert.equal(report.ok, false);
  assert.equal(report.unexpected_managed_history[0].status, 'D_UNEXPECTED_SUPABASE_HISTORY');
});

test('legacy restaurant migration names are preserved as external history while agro-only replacements remain pending', async () => {
  const report = await inspectMigrationPlan(fakePool({
    managed: [
      { name: 'migration_015_business_model_profiles', version: '20261223045540', statements: ['-- legacy restaurant profile SQL'] },
      { name: 'migration_016_operational_catalog_and_public_menu', version: '20261223045541', statements: ['-- legacy restaurant catalog SQL'] }
    ]
  }));
  const profile = report.migrations.find(item => item.version === '015_nodaltra_agro_business_profiles.sql');
  const catalog = report.migrations.find(item => item.version === '016_nodaltra_product_catalog_metadata.sql');
  assert.equal(profile.status, 'A_NEW_MIGRATION');
  assert.equal(catalog.status, 'A_NEW_MIGRATION');
  assert.deepEqual(
    report.recognized_external_history.map(item => item.name).sort(),
    ['migration_015_business_model_profiles', 'migration_016_operational_catalog_and_public_menu']
  );
  assert.equal(report.ok, true);
});


test('a known superseded managed-history variant does not block an exact migration already recorded', async () => {
  const currentSql = await readFile(path.join(ROOT, 'migrations', '025_agro_livestock_ingestion_policy_hardening.sql'), 'utf8');
  const report = await inspectMigrationPlan(fakePool({
    managed: [
      { name: '024_agro_livestock_ingestion_policy_hardening', version: '20261223051301', statements: [currentSql] },
      { name: '025_agro_livestock_ingestion_policy_hardening', version: '20261223052539', statements: ['-- superseded earlier policy SQL'] }
    ]
  }));
  const migration = report.migrations.find(item => item.version === '025_agro_livestock_ingestion_policy_hardening.sql');
  assert.equal(migration.status, 'B_APPLIED_SUPABASE_HISTORY');
  assert.deepEqual(migration.managed_versions, ['20261223051301']);
  assert.equal(report.ok, true);
});

test('a mismatched legacy managed history still blocks when no exact current SQL is recorded', async () => {
  const report = await inspectMigrationPlan(fakePool({
    managed: [
      { name: '025_agro_livestock_ingestion_policy_hardening', version: '20261223052539', statements: ['-- superseded earlier policy SQL'] }
    ]
  }));
  const migration = report.migrations.find(item => item.version === '025_agro_livestock_ingestion_policy_hardening.sql');
  assert.equal(migration.status, 'E_MANUAL_RECONCILIATION_REQUIRED');
  assert.equal(report.ok, false);
});


test('runtime migration inspection does not probe the Supabase management schema', async () => {
  let queriedRelationCheck = false;
  const pool = {
    async query(sql) {
      if (sql.includes('to_regclass')) {
        queriedRelationCheck = true;
        assert.equal(sql.includes('supabase_migrations'), false);
        return { rows: [{ ledger_exists: true, managed_history_exists: false }] };
      }
      if (sql.includes('public.nodaltra_schema_migrations')) {
        return { rows: [] };
      }
      throw new Error('Runtime inspection must not access Supabase-managed migration history.');
    }
  };
  const report = await inspectMigrationPlan(pool, { includeManagedHistory: false });
  assert.equal(queriedRelationCheck, true);
  assert.equal(report.database.managed_history_available, false);
  assert.equal(report.summary.manual_reconciliation, 0);
});
