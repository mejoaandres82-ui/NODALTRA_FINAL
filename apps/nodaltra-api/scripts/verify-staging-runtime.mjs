import { Pool } from "pg";
import {
  assertMigrationsCurrent,
  assertRuntimeRoleSafe
} from "../../../packages/nodaltra-postgres-command-ledger/src/postgres-runtime.mjs";

const PROJECT_REF = "xsiwxnjrfnnlujgfctsn";
const RUNTIME_ROLE = "nodaltra_staging_runtime";
const rawUrl = process.env.NODALTRA_MIGRATION_DATABASE_URL || process.env.DATABASE_URL;
const runtimePassword = process.env.NODALTRA_STAGING_RUNTIME_PASSWORD;

if (!rawUrl || !runtimePassword) throw new Error("Falta la URI administrativa o la contraseña runtime temporal.");
const uri = new URL(rawUrl);
const host = uri.hostname.toLowerCase();
const pooler = host.endsWith(".pooler.supabase.com");
if (host !== "db." + PROJECT_REF + ".supabase.co" && !pooler) throw new Error("El verificador rechazó un host que no pertenece a nodaltra-staging.");
if (pooler && decodeURIComponent(uri.username) !== "postgres." + PROJECT_REF) throw new Error("La URI pooler no pertenece a nodaltra-staging.");
const runtimeUri = new URL(uri.toString());
runtimeUri.username = pooler ? RUNTIME_ROLE + "." + PROJECT_REF : RUNTIME_ROLE;
runtimeUri.password = runtimePassword;

// The administrative postgres identity verifies the Supabase migration ledger.
// The least-privilege runtime identity must not receive access to supabase_migrations.
const adminPool = new Pool({
  connectionString: uri.toString(),
  max: 1,
  connectionTimeoutMillis: 15000,
  application_name: "nodaltra-staging-admin-verify"
});
const runtimePool = new Pool({
  connectionString: runtimeUri.toString(),
  max: 1,
  connectionTimeoutMillis: 15000,
  application_name: "nodaltra-staging-runtime-verify"
});
try {
  const migrations = await assertMigrationsCurrent(adminPool);
  const role = await assertRuntimeRoleSafe(runtimePool);
  const requiredTables = [
    "nodaltra_flow_events",
    "nodaltra_flow_run_refs",
    "nodaltra_problem_cases",
    "nodaltra_problem_model_versions",
    "nodaltra_problem_observations",
    "nodaltra_problem_interventions",
    "nodaltra_problem_evolution_assessments",
    "nodaltra_field_intakes",
    "nodaltra_field_intake_events",
    "nodaltra_producer_signals",
    "nodaltra_producer_signal_events"
  ];
  const rls = await runtimePool.query(
    "SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity, " +
    "(SELECT count(*)::integer FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = c.relname) AS policies " +
    "FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace " +
    "WHERE n.nspname = 'public' AND c.relname = ANY($1::text[]) AND c.relkind IN ('r','p')",
    [requiredTables]
  );
  const observed = new Map(rls.rows.map(row => [row.relname, row]));
  const missing = requiredTables.filter(name => !observed.has(name));
  const unsafe = rls.rows.filter(row => !row.relrowsecurity || !row.relforcerowsecurity || row.policies < 1);
  if (missing.length || unsafe.length) {
    throw new Error("Falta cobertura RLS/FORCE RLS en las tablas nuevas de resolución, campo o evidencia.");
  }

  const grants = await runtimePool.query(
    "SELECT current_user AS role, pg_has_role(current_user, 'nodaltra_app', 'USAGE') AS inherits_app, " +
    "has_table_privilege(current_user, 'public.nodaltra_problem_cases', 'SELECT') AS can_read_cases, " +
    "has_table_privilege(current_user, 'public.nodaltra_field_intakes', 'INSERT') AS can_create_intakes, " +
    "has_table_privilege(current_user, 'public.nodaltra_producer_signals', 'INSERT') AS can_create_signals"
  );
  const grant = grants.rows[0];
  if (grant.role !== RUNTIME_ROLE || !grant.inherits_app || !grant.can_read_cases ||
      !grant.can_create_intakes || !grant.can_create_signals) {
    throw new Error("El runtime no hereda los privilegios esperados del rol NODALTRA.");
  }

  process.stdout.write(JSON.stringify({
    ok: true,
    runtime: role,
    migrations: migrations.migrations,
    requiredTables: requiredTables.length,
    rlsForceCoverage: rls.rows.length,
    policyCoverage: "present",
    runtimeGrants: grant,
    database: PROJECT_REF
  }, null, 2) + "\n");
} finally {
  await Promise.all([adminPool.end(), runtimePool.end()]);
}
