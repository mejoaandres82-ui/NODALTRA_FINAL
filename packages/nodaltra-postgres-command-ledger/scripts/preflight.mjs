import { createPostgresPool, inspectMigrationPlan } from '../src/postgres-runtime.mjs';

const connectionString = process.env.NODALTRA_MIGRATION_DATABASE_URL || process.env.DATABASE_URL;
if (!connectionString) {
  process.stderr.write('NODALTRA_MIGRATION_DATABASE_URL (o DATABASE_URL) es obligatorio. No se modificó la base.\n');
  process.exitCode = 1;
} else {
  const pool = await createPostgresPool({ connectionString, max: 1 });
  try {
    const report = await inspectMigrationPlan(pool);
    process.stdout.write(JSON.stringify(report, null, 2) + '\n');
    if (!report.ok) process.exitCode = 2;
  } catch (error) {
    process.stderr.write(JSON.stringify({
      ok: false,
      code: error.code || 'PREFLIGHT_FAILED',
      message: error.message,
      mutation_performed: false
    }, null, 2) + '\n');
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
