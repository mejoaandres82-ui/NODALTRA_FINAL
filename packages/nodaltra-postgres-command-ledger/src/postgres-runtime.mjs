import { getMigrationChecksum, isMigrationChecksumCompatible } from './migration-checksum.mjs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
export const MIGRATION_FILES=Object.freeze([
 '001_command_ledger.sql','002_order_vertical_slice.sql','003_device_registry_catalog_sync.sql',
 '004_outbox_delivery.sql','005_outbox_fencing_and_dead_letter.sql','006_consumer_inbox.sql',
 '007_kitchen_tickets.sql','008_kitchen_ticket_lifecycle.sql','009_identity_authorization.sql',
 '010_inventory_ledger.sql','011_membership_invitations.sql','012_multi_tenant_dispatcher.sql','013_member_administration.sql','014_catalog_management.sql','015_nodaltra_agro_business_profiles.sql','016_nodaltra_product_catalog_metadata.sql',
 '017_economic_network.sql','018_b2b_order_lines.sql','019_economic_network_integrity.sql','020_public_schema_rls_and_definer_hardening.sql','021_agro_official_economic_intelligence.sql','022_livestock_economic_intelligence.sql','023_agro_livestock_data_pipeline.sql','024_agro_reference_data_permissions.sql','025_agro_livestock_ingestion_policy_hardening.sql','026_siap_livestock_source_registry.sql',
 '027_agro_producer_buyer_network.sql','028_agro_business_model_industries.sql','029_agro_runtime_privileges_and_public_views.sql',
 '030_agro_public_views_security_invoker.sql','031_agro_public_view_select_only.sql','032_agro_public_privilege_allowlist.sql',
 '033_public_projection_refs.sql','034_unified_flow_observability.sql','035_nodaltra_agro_profile_scope.sql',
 '036_agro_fulfillment_bridge.sql','037_agro_livestock_operations.sql',
 '038_agro_fulfillment_guard_scoped_lock.sql','039_agro_livestock_headcount_transfer.sql',
 '040_problem_resolution_core.sql','041_field_assistance_intakes.sql',
 '042_field_intake_events.sql','043_producer_voice_evidence.sql','044_operating_system_monitoring_governance.sql',
 '045_agent_grants_and_tool_call_quotas.sql','046_nodaltra_weather_ingestion.sql','047_siap_agricultural_municipal_reference.sql','048_sniim_reviewed_market_quotes.sql','049_inegi_bie_series_ingestion.sql','050_inegi_denue_establishments.sql','051_agro_lot_cost_ledger.sql',
 '052_agro_economics_read_permission.sql','053_role_template_version_and_minimum_privilege.sql',
 '054_resource_assignments_and_security_audit.sql','055_procurement_maker_checker_and_audit_expansion.sql',
 '056_security_audit_operations_coverage.sql','057_agro_quality_public_evidence.sql',
 '058_agro_cost_source_ledger_v2.sql','059_agro_input_inventory_ledger.sql',
 '060_agro_cost_coverage_attestations.sql','061_pin_internal_trigger_function_search_path.sql','062_remove_duplicate_outbox_pending_index.sql','063_agro_cost_inventory_role_permissions.sql','064_producer_invitation_role.sql'
]);

export async function createPostgresPool({
 connectionString=process.env.DATABASE_URL,
 max=10,
 connectionTimeoutMillis=5000,
 idleTimeoutMillis=30000,
 sslRootCertPath=process.env.NODALTRA_POSTGRES_SSL_ROOT_CERT_PATH
}={}){
 if(typeof connectionString!=='string'||!connectionString.trim())throw new TypeError('DATABASE_URL es obligatorio.');
 const {Pool}=await import('pg');
 const config={connectionString,max,connectionTimeoutMillis,idleTimeoutMillis,application_name:'nodaltra-control'};
 if(sslRootCertPath){
  const parsedUrl=new URL(connectionString);
  for(const parameter of ['sslmode','sslrootcert','sslcert','sslkey']) parsedUrl.searchParams.delete(parameter);
  config.connectionString=parsedUrl.toString();
  config.ssl={
   ca:await readFile(sslRootCertPath,'utf8'),
   rejectUnauthorized:true
  };
 }
 return new Pool(config);
}

const LEGACY_LEDGER_FILES = Object.freeze({
 '015_business_model_profiles.sql': '015_business_model_profiles.sql',
 '016_operational_catalog_and_public_menu.sql': '016_operational_catalog_and_public_menu.sql',
 '021_agro_reference_data_permissions.sql': '024_agro_reference_data_permissions.sql'
});
const LEDGER_ALIASES = Object.freeze({
 '024_agro_reference_data_permissions.sql': ['021_agro_reference_data_permissions.sql']
});
const MANAGED_NAME_ALIASES = Object.freeze({
 '021_agro_official_economic_intelligence.sql': ['017_agro_official_economic_intelligence'],
 '023_agro_livestock_data_pipeline.sql': ['019_agro_livestock_data_pipeline'],
 '024_agro_reference_data_permissions.sql': ['migration_021_agro_reference_data_permissions'],
 '025_agro_livestock_ingestion_policy_hardening.sql': ['024_agro_livestock_ingestion_policy_hardening'],
 '029_agro_runtime_privileges_and_public_views.sql': ['022_agro_runtime_privileges_and_public_views'],
 '030_agro_public_views_security_invoker.sql': ['023_agro_public_views_security_invoker'],
 '031_agro_public_view_select_only.sql': ['024_agro_public_view_select_only'],
 '032_agro_public_privilege_allowlist.sql': [
   'agro_public_privilege_allowlist_view_column_grants'
 ],
 '033_public_projection_refs.sql': ['agro_public_projection_opaque_references']
});
const EXTERNAL_MANAGED_HISTORY_NAMES = Object.freeze([
 'migration_015_business_model_profiles',
 'migration_016_operational_catalog_and_public_menu',
 '018_livestock_economic_intelligence',
 '020_agro_livestock_ingestion_policy_hardening',
 '025_agro_livestock_ingestion_policy_hardening',
 'agro_public_privilege_allowlist',
 'agri_saas_schema',
 'agri_operations_schema',
 'agri_accounting_connector',
 'nodaltra_network_os',
 'nodaltra_network_runtime_privileges_and_rls',
 'nodaltra_postgres_function_search_path_hardening',
 'nodaltra_network_runtime_identity_table_grants',
 'nodaltra_agri_predictive_intelligence',
 'nodaltra_predictive_runtime_grants',
 'agri_harvest_scenarios',
 'nodaltra_live_project_rls_and_function_search_path_hardening'
]);
const normalizeMigrationSql = value => String(value ?? '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
const migrationStem = filename => filename.replace(/\.sql$/i, '');

/**
 * Read-only inspection of the NODALTRA ledger and the complete Supabase CLI history.
 * It never applies SQL, rewrites checksums, or changes migration records.
 */
export async function inspectMigrationPlan(pool, { includeManagedHistory = true } = {}) {
 if (!pool?.query) throw new TypeError('Se requiere una conexión PostgreSQL para el preflight.');
 const relationResult = await pool.query(includeManagedHistory
  ? "SELECT to_regclass('public.nodaltra_schema_migrations') IS NOT NULL AS ledger_exists, to_regclass('supabase_migrations.schema_migrations') IS NOT NULL AS managed_history_exists"
  : "SELECT to_regclass('public.nodaltra_schema_migrations') IS NOT NULL AS ledger_exists, false AS managed_history_exists");
 const ledgerExists = relationResult.rows?.[0]?.ledger_exists === true;
 const managedHistoryExists = includeManagedHistory && relationResult.rows?.[0]?.managed_history_exists === true;
 const ledgerRows = ledgerExists
  ? (await pool.query('SELECT version, checksum FROM public.nodaltra_schema_migrations')).rows
  : [];
 const ledger = new Map(ledgerRows.map(row => [row.version, row.checksum]));
 const managedRows = managedHistoryExists
  ? (await pool.query('SELECT name, version, statements FROM supabase_migrations.schema_migrations ORDER BY version')).rows
  : [];
 const recognizedManagedNames = new Set(EXTERNAL_MANAGED_HISTORY_NAMES);
 for (const filename of MIGRATION_FILES) {
  const stem = migrationStem(filename);
  recognizedManagedNames.add(stem);
  recognizedManagedNames.add('migration_' + stem);
  for (const alias of MANAGED_NAME_ALIASES[filename] || []) recognizedManagedNames.add(alias);
 }
 const recognizedExternalHistory = managedRows
  .filter(row => EXTERNAL_MANAGED_HISTORY_NAMES.includes(row.name))
  .map(row => ({ name: row.name, version: row.version, status: 'D_RECOGNIZED_EXTERNAL_MANAGED_HISTORY' }));
 const unexpectedManagedHistory = managedRows
  .filter(row => !recognizedManagedNames.has(row.name))
  .map(row => ({ name: row.name, version: row.version, status: 'D_UNEXPECTED_SUPABASE_HISTORY' }));
 const plan = [];
 const blockers = [...unexpectedManagedHistory];
 const recognizedLegacy = [];
 const unexpectedLedger = [];
 const knownLedgerVersions = new Set([...MIGRATION_FILES, ...Object.keys(LEGACY_LEDGER_FILES)]);
 for (const version of ledger.keys()) {
  if (knownLedgerVersions.has(version)) continue;
  const issue = { version, status: 'D_UNEXPECTED_LEDGER_ENTRY' };
  unexpectedLedger.push(issue);
  blockers.push(issue);
 }
 for (const [legacyVersion, expectedFile] of Object.entries(LEGACY_LEDGER_FILES)) {
  const stored = ledger.get(legacyVersion);
  if (!stored) continue;
  const sql = await readFile(path.join(ROOT, 'migrations', expectedFile), 'utf8');
  if (isMigrationChecksumCompatible(stored, sql)) {
   recognizedLegacy.push({ version: legacyVersion, maps_to: expectedFile, status: 'B_RECOGNIZED_LEGACY_LEDGER' });
  } else {
   const issue = { version: legacyVersion, maps_to: expectedFile, status: 'C_LEGACY_CHECKSUM_MISMATCH' };
   unexpectedLedger.push(issue);
   blockers.push(issue);
  }
 }
 for (const filename of MIGRATION_FILES) {
  const sql = await readFile(path.join(ROOT, 'migrations', filename), 'utf8');
  const checksum = getMigrationChecksum(sql);
  const stored = ledger.get(filename);
  if (stored !== undefined) {
   if (isMigrationChecksumCompatible(stored, sql)) {
    plan.push({ version: filename, checksum, status: 'B_APPLIED_LEDGER', source: 'nodaltra_schema_migrations' });
   } else {
    const issue = { version: filename, status: 'C_CHECKSUM_MISMATCH', expected_checksum: checksum, stored_checksum: String(stored).trim() };
    plan.push(issue);
    blockers.push(issue);
   }
   continue;
  }
  const alias = (LEDGER_ALIASES[filename] || []).find(name => ledger.has(name));
  if (alias) {
   const aliasChecksum = ledger.get(alias);
   if (isMigrationChecksumCompatible(aliasChecksum, sql)) {
    plan.push({ version: filename, checksum, status: 'B_APPLIED_LEDGER_ALIAS', source: alias });
   } else {
    const issue = { version: filename, source: alias, status: 'C_CHECKSUM_MISMATCH', expected_checksum: checksum, stored_checksum: String(aliasChecksum).trim() };
    plan.push(issue);
    blockers.push(issue);
   }
   continue;
  }
  const stem = migrationStem(filename);
  const acceptableNames = new Set([stem, 'migration_' + stem, ...(MANAGED_NAME_ALIASES[filename] || [])]);
  const sameName = managedRows.filter(row => acceptableNames.has(row.name));
  const exactManaged = sameName.filter(row =>
   Array.isArray(row.statements) &&
   row.statements.some(statement => normalizeMigrationSql(statement) === normalizeMigrationSql(sql))
  );
  const conflictingNamed = sameName.filter(row => {
   const exactMatch = Array.isArray(row.statements) &&
    row.statements.some(statement => normalizeMigrationSql(statement) === normalizeMigrationSql(sql));
   // A known legacy name may coexist with a newer exact application of this migration.
   // Preserve the old history; only treat it as a conflict when no exact current SQL exists.
   const supersededExternalHistory = exactManaged.length > 0 &&
    EXTERNAL_MANAGED_HISTORY_NAMES.includes(row.name);
   return !exactMatch && !supersededExternalHistory;
  });
  if (conflictingNamed.length > 0) {
   const issue = {
    version: filename,
    status: 'E_MANUAL_RECONCILIATION_REQUIRED',
    managed_history_names: sameName.map(row => row.name),
    conflicting_managed_versions: conflictingNamed.map(row => row.version)
   };
   plan.push(issue);
   blockers.push(issue);
  } else if (exactManaged.length > 0) {
   plan.push({
    version: filename,
    checksum,
    status: 'B_APPLIED_SUPABASE_HISTORY',
    source: 'supabase_migrations.schema_migrations',
    managed_versions: exactManaged.map(row => row.version)
   });
  } else if (sameName.length > 0) {
   const issue = { version: filename, status: 'E_MANUAL_RECONCILIATION_REQUIRED', managed_history_names: sameName.map(row => row.name) };
   plan.push(issue);
   blockers.push(issue);
  } else {
   plan.push({ version: filename, checksum, status: 'A_NEW_MIGRATION', source: 'pending' });
  }
 }
 const summary = {
  total: plan.length,
  applied: plan.filter(item => item.status.startsWith('B_')).length,
  pending: plan.filter(item => item.status === 'A_NEW_MIGRATION').length,
  checksum_mismatches: plan.filter(item => item.status.startsWith('C_')).length,
  unexpected_history: unexpectedLedger.length + unexpectedManagedHistory.length,
  recognized_external_history: recognizedExternalHistory.length,
  manual_reconciliation: plan.filter(item => item.status.startsWith('E_')).length
 };
 return {
  ok: blockers.length === 0,
  database: { ledger_exists: ledgerExists, managed_history_available: managedHistoryExists },
  summary,
  migrations: plan,
  recognized_legacy: recognizedLegacy,
  recognized_external_history: recognizedExternalHistory,
  unexpected_ledger: unexpectedLedger,
  unexpected_managed_history: unexpectedManagedHistory,
  blockers
 };
}

/** Applies only new, reconciled SQL migrations under an advisory lock. */
export async function runMigrations(pool, { appRole = null } = {}) {
 if (!pool?.connect) throw new TypeError('Se requiere un pool PostgreSQL.');
 const client = await pool.connect();
 const applied = [];
 const adopted = [];
 try {
  await client.query("SELECT pg_advisory_lock(hashtext('nodaltra.schema.migrations.v1'))");
  const preflight = await inspectMigrationPlan(client);
  if (!preflight.ok) {
   throw Object.assign(
    new Error('Preflight de migraciones bloqueado: hay checksums incompatibles, historial inesperado o intervenciones manuales. No se ejecutó ninguna migración.'),
    { code: 'MIGRATION_PREFLIGHT_BLOCKED', details: preflight }
   );
  }
  await client.query('CREATE TABLE IF NOT EXISTS public.nodaltra_schema_migrations(version text PRIMARY KEY, checksum char(64) NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())');
  for (const item of preflight.migrations) {
   if (item.status === 'B_APPLIED_LEDGER') continue;
   if (item.status === 'B_APPLIED_SUPABASE_HISTORY' || item.status === 'B_APPLIED_LEDGER_ALIAS') {
    await client.query('INSERT INTO public.nodaltra_schema_migrations(version, checksum) VALUES($1, $2) ON CONFLICT(version) DO NOTHING', [item.version, item.checksum]);
    adopted.push(item.version);
    continue;
   }
   if (item.status !== 'A_NEW_MIGRATION') continue;
   const sql = await readFile(path.join(ROOT, 'migrations', item.version), 'utf8');
   await client.query('BEGIN');
   try {
    await client.query(sql);
    await client.query('INSERT INTO public.nodaltra_schema_migrations(version, checksum) VALUES($1, $2)', [item.version, item.checksum]);
    await client.query('COMMIT');
    applied.push(item.version);
   } catch (error) {
    await client.query('ROLLBACK');
    throw error;
   }
  }
  if (appRole !== null) {
   if (typeof appRole !== 'string' || !/^[a-z_][a-z0-9_]{0,62}$/.test(appRole)) throw new TypeError('NODALTRA_APP_DB_ROLE debe ser un identificador PostgreSQL simple.');
   const quoteIdent = value => '"' + String(value).replace(/"/g, '""') + '"';
   const role = quoteIdent(appRole);
   await client.query('GRANT USAGE ON SCHEMA public TO ' + role);
   await client.query('GRANT EXECUTE ON FUNCTION public.nodaltra_list_dispatch_scopes(integer) TO ' + role);
   await client.query('GRANT EXECUTE ON FUNCTION public.nodaltra_list_members(text,text,uuid,boolean,integer) TO ' + role);
   await client.query('GRANT EXECUTE ON FUNCTION public.nodaltra_suspend_member(text,text,uuid,uuid) TO ' + role);
   const tables = await client.query("SELECT tablename FROM pg_tables WHERE schemaname='public' AND left(tablename,9)='nodaltra_' AND tablename<>'nodaltra_schema_migrations' AND left(tablename,18)<>'nodaltra_agro_ref_'");
   const functionOnlyTables = new Set(['nodaltra_weather_ingestion_checkpoints']);
   const readOnlyFunctionTables = new Set(['nodaltra_agro_order_reservations']);
   const appendOnlyTables = new Set([
    'nodaltra_domain_events','nodaltra_kitchen_ticket_transitions',
    'nodaltra_business_model_profile_revisions','nodaltra_shipment_events',
    'nodaltra_payment_events','nodaltra_b2b_order_events',
    'nodaltra_agro_cost_entries','nodaltra_agro_cost_reviews',
    'nodaltra_agro_cost_entries_v2','nodaltra_agro_cost_allocations_v2',
    'nodaltra_agro_cost_coverage_attestations',
     'nodaltra_agro_loss_events','nodaltra_agro_quality_checks',
    'nodaltra_agro_traceability_events','nodaltra_agro_livestock_health_events',
    'nodaltra_agro_livestock_feed_records','nodaltra_agro_livestock_weight_records',
    'nodaltra_agro_livestock_reproduction_events','nodaltra_agro_livestock_movements',
    'nodaltra_flow_events','nodaltra_flow_run_refs',
    'nodaltra_problem_model_versions','nodaltra_problem_case_events',
    'nodaltra_problem_observations','nodaltra_problem_intervention_events',
    'nodaltra_problem_intervention_task_events','nodaltra_problem_evolution_assessments',
    'nodaltra_field_intakes','nodaltra_field_intake_events',
    'nodaltra_producer_signals','nodaltra_producer_signal_events',
    'nodaltra_operating_system_baselines','nodaltra_operational_monitoring_observations',
    'nodaltra_operating_outcome_assessments','nodaltra_agent_authorization_grants',
    'nodaltra_agent_tool_call_reservations','nodaltra_security_audit_events'
   ]);
   for (const row of tables.rows) {
    const table = 'public.' + quoteIdent(row.tablename);
    if (functionOnlyTables.has(row.tablename)) {
     const columns = await client.query(
      'SELECT attname FROM pg_attribute WHERE attrelid=$1::regclass AND attnum>0 AND NOT attisdropped ORDER BY attnum',
      [table]
     );
     for (const column of columns.rows) {
      const columnName = quoteIdent(column.attname);
      for (const privilege of ['SELECT','INSERT','UPDATE','REFERENCES']) {
       await client.query('REVOKE ' + privilege + ' (' + columnName + ') ON TABLE ' + table + ' FROM ' + role);
      }
     }
     await client.query('REVOKE ALL ON TABLE ' + table + ' FROM ' + role);
    } else if (readOnlyFunctionTables.has(row.tablename)) {
     await client.query('GRANT SELECT ON TABLE ' + table + ' TO ' + role);
     await client.query('REVOKE INSERT,UPDATE,DELETE,TRUNCATE ON TABLE ' + table + ' FROM ' + role);
    } else if (appendOnlyTables.has(row.tablename)) {
     const columns = await client.query(
      'SELECT attname FROM pg_attribute WHERE attrelid=$1::regclass AND attnum>0 AND NOT attisdropped ORDER BY attnum',
      [table]
     );
     for (const column of columns.rows) {
      const columnName = quoteIdent(column.attname);
      for (const privilege of ['SELECT','INSERT','UPDATE','REFERENCES']) {
       await client.query('REVOKE ' + privilege + ' (' + columnName + ') ON TABLE ' + table + ' FROM ' + role);
      }
     }
     await client.query('REVOKE ALL ON TABLE ' + table + ' FROM ' + role);
     await client.query('GRANT SELECT,INSERT ON TABLE ' + table + ' TO ' + role);
    } else {
     await client.query('GRANT SELECT,INSERT,UPDATE ON TABLE ' + table + ' TO ' + role);
     await client.query('REVOKE DELETE,TRUNCATE ON TABLE ' + table + ' FROM ' + role);
    }
   }
   await client.query('GRANT EXECUTE ON FUNCTION public.nodaltra_agro_reserve_order(text,text,uuid,uuid,numeric,uuid,uuid) TO ' + role);
   await client.query('GRANT EXECUTE ON FUNCTION public.nodaltra_agro_apply_order_transition(text,text,uuid) TO ' + role);
   const agroReferenceTables = await client.query("SELECT tablename FROM pg_tables WHERE schemaname='public' AND left(tablename,18)='nodaltra_agro_ref_'");
   for (const row of agroReferenceTables.rows) {
    const table = 'public.' + quoteIdent(row.tablename);
    await client.query('GRANT SELECT ON TABLE ' + table + ' TO ' + role);
    await client.query('REVOKE INSERT,UPDATE,DELETE,TRUNCATE ON TABLE ' + table + ' FROM ' + role);
   }
   await client.query('GRANT SELECT ON TABLE public.nodaltra_schema_migrations TO ' + role);
   const sequences = await client.query("SELECT sequencename FROM pg_sequences WHERE schemaname='public' AND left(sequencename,9)='nodaltra_'");
   for (const row of sequences.rows) await client.query('GRANT USAGE,SELECT ON SEQUENCE public.' + quoteIdent(row.sequencename) + ' TO ' + role);
  }
  return { applied, adopted, versions: [...MIGRATION_FILES], preflight: preflight.summary };
 } finally {
  try { await client.query("SELECT pg_advisory_unlock(hashtext('nodaltra.schema.migrations.v1'))"); } catch {}
  client.release();
 }
}

export async function assertMigrationsCurrent(pool) {
 const preflight = await inspectMigrationPlan(pool, { includeManagedHistory: false });
 const pending = preflight.migrations.filter(item => item.status !== 'B_APPLIED_LEDGER');
 if (!preflight.ok || pending.length > 0) {
  throw Object.assign(
   new Error('El esquema PostgreSQL no está completamente migrado o requiere reconciliación.'),
   { code: 'DATABASE_MIGRATIONS_PENDING', status: 503, details: preflight }
  );
 }
 return { ready: true, migrations: MIGRATION_FILES.length };
}

/** Refuses superuser or BYPASSRLS identities for the application runtime. */
export async function assertRuntimeRoleSafe(pool){
 const result=await pool.query(`SELECT r.rolname AS role,r.rolsuper,r.rolbypassrls,EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND left(c.relname,9)='nodaltra_' AND c.relkind IN ('r','p') AND c.relowner=r.oid) AS owns_protected_objects FROM pg_roles r WHERE r.rolname=current_user`);
 const role=result.rows?.[0];
 if(!role||role.rolsuper||role.rolbypassrls||role.owns_protected_objects)throw Object.assign(new Error('El rol runtime debe ser NOSUPERUSER, NOBYPASSRLS y no ser propietario de las tablas NODALTRA.'),{code:'UNSAFE_DATABASE_ROLE',status:503});
 return {safe:true,role:role.role};
}
