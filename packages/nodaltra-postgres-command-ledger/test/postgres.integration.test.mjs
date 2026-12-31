import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import assert from 'node:assert/strict';
import { MIGRATION_FILES } from '../src/postgres-runtime.mjs';
import { createAgroInputLotFromReceipt, issueAgroInput, reverseAgroInputConsumption, listAgroInputLots, changeAgroInputLotStatus } from '../../../apps/nodaltra-api/src/agro-input-inventory.mjs';
const databaseUrl = process.env.NODALTRA_TEST_DATABASE_URL;

test('PostgreSQL 16 migrations enforce tenant/location RLS and immutable domain events', { skip: !databaseUrl }, async () => {
  const { Pool } = await import('pg');
  const admin = new Pool({ connectionString: databaseUrl });
  const appUrl = new URL(databaseUrl);
  appUrl.username = 'nodaltra_app';
  appUrl.password = 'nodaltra_app_test_password';
  const app = new Pool({ connectionString: appUrl.toString() });
  try {
    const { runMigrations, assertMigrationsCurrent, assertRuntimeRoleSafe } = await import('../src/postgres-runtime.mjs');
    // Supabase exposes these predefined API roles. Recreate their existence in the
    // vanilla PostgreSQL CI service so the hardening migration exercises the same ACL surface.
    await admin.query(`
      DO $roles$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role NOLOGIN; END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='nodaltra_app') THEN CREATE ROLE nodaltra_app NOLOGIN NOSUPERUSER NOBYPASSRLS; END IF;
      END
      $roles$;
    `);
    const migrationResult = await runMigrations(admin);
    assert.equal(migrationResult.applied.length, MIGRATION_FILES.length);
    assert.deepEqual(migrationResult.versions, MIGRATION_FILES);
    assert.deepEqual(await assertMigrationsCurrent(admin), { ready: true, migrations: MIGRATION_FILES.length });
    await admin.query("ALTER ROLE nodaltra_app LOGIN PASSWORD 'nodaltra_app_test_password'");
    await runMigrations(admin,{appRole:'nodaltra_app'});
    assert.deepEqual(await assertRuntimeRoleSafe(app), { safe: true, role: 'nodaltra_app' });
    assert.deepEqual(await assertMigrationsCurrent(app), { ready: true, migrations: MIGRATION_FILES.length });
    const agroPrivileges = await admin.query(`
      SELECT
        has_table_privilege('anon','public.nodaltra_agro_ref_sources','SELECT') AS anon_read,
        has_table_privilege('anon','public.nodaltra_agro_ref_sources','INSERT') AS anon_insert,
        has_table_privilege('anon','public.nodaltra_agro_ref_sources','TRUNCATE') AS anon_truncate,
        has_table_privilege('authenticated','public.nodaltra_agro_ref_indicators','UPDATE') AS authenticated_update,
        has_table_privilege('service_role','public.nodaltra_agro_ref_market_quotes','DELETE') AS service_delete,
        has_table_privilege('nodaltra_app','public.nodaltra_agro_ref_sources','SELECT') AS app_read,
        has_table_privilege('nodaltra_app','public.nodaltra_agro_ref_sources','INSERT') AS app_insert,
        has_table_privilege('nodaltra_agro_ingest','public.nodaltra_agro_ref_ingestion_runs','INSERT') AS ingest_insert,
        has_table_privilege('nodaltra_agro_ingest','public.nodaltra_agro_ref_sources','INSERT') AS ingest_source_insert
    `);
    assert.deepEqual(agroPrivileges.rows[0], {
      anon_read: true, anon_insert: false, anon_truncate: false,
      authenticated_update: false, service_delete: false,
      app_read: true, app_insert: false, ingest_insert: true, ingest_source_insert: false
    });
    const agroCostPrivileges = await admin.query(`
      SELECT
        has_table_privilege('anon','public.nodaltra_agro_cost_entries','SELECT') AS anon_read,
        has_table_privilege('authenticated','public.nodaltra_agro_cost_allocations','INSERT') AS authenticated_insert,
        has_table_privilege('nodaltra_app','public.nodaltra_agro_cost_entries','SELECT') AS app_read,
        has_table_privilege('nodaltra_app','public.nodaltra_agro_cost_entries','INSERT') AS app_insert,
        has_table_privilege('nodaltra_app','public.nodaltra_agro_cost_entries','UPDATE') AS app_update,
        has_table_privilege('nodaltra_app','public.nodaltra_agro_cost_entries','DELETE') AS app_delete,
        has_table_privilege('nodaltra_app','public.nodaltra_agro_cost_allocations','INSERT') AS app_allocation_insert,
        has_table_privilege('nodaltra_app','public.nodaltra_agro_cost_allocations','UPDATE') AS app_allocation_update
    `);
    assert.deepEqual(agroCostPrivileges.rows[0],{
      anon_read:false,authenticated_insert:false,app_read:true,app_insert:true,
      app_update:false,app_delete:false,app_allocation_insert:true,app_allocation_update:false
    },'Agro cost ledger tables are private, tenant-scoped and append-only for runtime');
    const agroInputPrivileges=await admin.query(`
      SELECT
        has_table_privilege('anon','public.nodaltra_agro_input_items','SELECT') AS anon_read,
        has_table_privilege('authenticated','public.nodaltra_agro_input_movements','INSERT') AS authenticated_insert,
        has_table_privilege('nodaltra_app','public.nodaltra_agro_input_items','SELECT') AS item_read,
        has_table_privilege('nodaltra_app','public.nodaltra_agro_input_items','INSERT') AS item_insert,
        has_table_privilege('nodaltra_app','public.nodaltra_agro_input_items','UPDATE') AS item_update,
        has_table_privilege('nodaltra_app','public.nodaltra_agro_input_items','DELETE') AS item_delete,
        has_table_privilege('nodaltra_app','public.nodaltra_agro_input_lots','INSERT') AS lot_insert,
        has_table_privilege('nodaltra_app','public.nodaltra_agro_input_lots','UPDATE') AS lot_update,
        has_table_privilege('nodaltra_app','public.nodaltra_agro_input_movements','INSERT') AS movement_insert,
        has_table_privilege('nodaltra_app','public.nodaltra_agro_input_movements','UPDATE') AS movement_update,
        has_table_privilege('nodaltra_app','public.nodaltra_agro_input_movements','DELETE') AS movement_delete,
        has_table_privilege('nodaltra_app','public.nodaltra_agro_input_lot_status_events','INSERT') AS status_insert,
        has_table_privilege('nodaltra_app','public.nodaltra_agro_input_lot_status_events','UPDATE') AS status_update
    `);
    assert.deepEqual(agroInputPrivileges.rows[0],{
      anon_read:false,authenticated_insert:false,item_read:true,item_insert:true,item_update:true,item_delete:false,
      lot_insert:true,lot_update:false,movement_insert:true,movement_update:false,movement_delete:false,
      status_insert:true,status_update:false
    },'Agro input catalogue has controlled updates while lots, movements and status events are append-only');

    const ingestRole = await admin.query("SELECT rolsuper,rolbypassrls,rolcanlogin FROM pg_roles WHERE rolname='nodaltra_agro_ingest'");
    assert.deepEqual(ingestRole.rows[0], { rolsuper: false, rolbypassrls: false, rolcanlogin: false });
    const agroEventPrivileges = await admin.query(`
      SELECT
        has_table_privilege('nodaltra_app','public.nodaltra_agro_loss_events','INSERT') AS loss_insert,
        has_table_privilege('nodaltra_app','public.nodaltra_agro_loss_events','UPDATE') AS loss_update,
        has_table_privilege('nodaltra_app','public.nodaltra_agro_traceability_events','INSERT') AS trace_insert,
        has_table_privilege('nodaltra_app','public.nodaltra_agro_traceability_events','UPDATE') AS trace_update
    `);
    assert.deepEqual(agroEventPrivileges.rows[0], {
      loss_insert: true, loss_update: false,
      trace_insert: true, trace_update: false
    }, 'Agro loss and traceability event tables remain append-only for the runtime role');
    const flowPrivileges = await admin.query(`
      SELECT
        has_table_privilege('nodaltra_app','public.nodaltra_flow_events','SELECT') AS flow_read,
        has_table_privilege('nodaltra_app','public.nodaltra_flow_events','INSERT') AS flow_insert,
        has_table_privilege('nodaltra_app','public.nodaltra_flow_events','UPDATE') AS flow_update,
        has_table_privilege('nodaltra_app','public.nodaltra_flow_run_refs','SELECT') AS refs_read,
        has_table_privilege('nodaltra_app','public.nodaltra_flow_run_refs','INSERT') AS refs_insert,
        has_table_privilege('nodaltra_app','public.nodaltra_flow_run_refs','UPDATE') AS refs_update
    `);
    assert.deepEqual(flowPrivileges.rows[0], {
      flow_read:true,flow_insert:true,flow_update:false,
      refs_read:true,refs_insert:true,refs_update:false
    }, 'flow projections and random identifier mappings are tenant-isolated append-only runtime tables');
    const problemPrivileges = await admin.query(`
      SELECT
        has_table_privilege('nodaltra_app','public.nodaltra_problem_cases','SELECT') AS cases_read,
        has_table_privilege('nodaltra_app','public.nodaltra_problem_cases','INSERT') AS cases_insert,
        has_table_privilege('nodaltra_app','public.nodaltra_problem_cases','UPDATE') AS cases_update,
        has_table_privilege('nodaltra_app','public.nodaltra_problem_model_versions','INSERT') AS models_insert,
        has_table_privilege('nodaltra_app','public.nodaltra_problem_model_versions','UPDATE') AS models_update,
        has_table_privilege('nodaltra_app','public.nodaltra_problem_observations','INSERT') AS observations_insert,
        has_table_privilege('nodaltra_app','public.nodaltra_problem_observations','UPDATE') AS observations_update,
        has_table_privilege('nodaltra_app','public.nodaltra_problem_interventions','UPDATE') AS interventions_update,
        has_table_privilege('nodaltra_app','public.nodaltra_problem_evolution_assessments','INSERT') AS assessments_insert,
        has_table_privilege('nodaltra_app','public.nodaltra_problem_evolution_assessments','UPDATE') AS assessments_update,
        has_table_privilege('nodaltra_app','public.nodaltra_problem_intervention_tasks','INSERT') AS tasks_insert,
        has_table_privilege('nodaltra_app','public.nodaltra_problem_intervention_tasks','UPDATE') AS tasks_update,
        has_table_privilege('nodaltra_app','public.nodaltra_problem_intervention_task_events','INSERT') AS task_events_insert,
        has_table_privilege('nodaltra_app','public.nodaltra_problem_intervention_task_events','UPDATE') AS task_events_update
    `);
    assert.deepEqual(problemPrivileges.rows[0], {
      cases_read:true,cases_insert:true,cases_update:true,
      models_insert:true,models_update:false,
      observations_insert:true,observations_update:false,
      interventions_update:true,
      assessments_insert:true,assessments_update:false,
      tasks_insert:true,tasks_update:true,task_events_insert:true,task_events_update:false
    }, 'problem resolution keeps editable orchestration state separate from immutable causal, observation and event evidence');

    const assignmentRls=await admin.query(
      "SELECT c.relname,c.relrowsecurity,c.relforcerowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname=ANY($1)",
      [['nodaltra_purchase_order_assignments','nodaltra_shipment_assignments','nodaltra_route_assignments','nodaltra_problem_case_assignments','nodaltra_security_audit_events','nodaltra_agro_cost_entries','nodaltra_agro_cost_allocations','nodaltra_agro_input_items','nodaltra_agro_input_lots','nodaltra_agro_input_movements','nodaltra_agro_input_lot_status_events','nodaltra_agro_cost_coverage_attestations','nodaltra_agro_b2b_settlements','nodaltra_agro_b2b_settlement_lines','nodaltra_agro_lot_spec_snapshots','nodaltra_agro_lot_spec_reviews']]
    );
    assert.equal(assignmentRls.rowCount,16,'all assignment, security audit, cost ledger and Agro input inventory tables exist');
    for(const row of assignmentRls.rows){
      assert.equal(row.relrowsecurity,true,row.relname+' RLS enabled');
      assert.equal(row.relforcerowsecurity,true,row.relname+' FORCE RLS enabled');
    }
    const assignmentPrivileges=await admin.query(`
      SELECT
        has_table_privilege('nodaltra_app','public.nodaltra_purchase_order_assignments','SELECT') AS po_read,
        has_table_privilege('nodaltra_app','public.nodaltra_purchase_order_assignments','INSERT') AS po_insert,
        has_table_privilege('nodaltra_app','public.nodaltra_purchase_order_assignments','UPDATE') AS po_update,
        has_table_privilege('nodaltra_app','public.nodaltra_purchase_order_assignments','DELETE') AS po_delete,
        has_table_privilege('nodaltra_app','public.nodaltra_shipment_assignments','INSERT') AS shipment_insert,
        has_table_privilege('nodaltra_app','public.nodaltra_route_assignments','INSERT') AS route_insert,
        has_table_privilege('nodaltra_app','public.nodaltra_problem_case_assignments','INSERT') AS case_insert
    `);
    assert.deepEqual(assignmentPrivileges.rows[0],{
      po_read:true,po_insert:true,po_update:true,po_delete:false,
      shipment_insert:true,route_insert:true,case_insert:true
    },'assignment CRUD is scoped and DELETE is withheld in favor of logical revocation');
    const coverageAcl=await admin.query(`
      SELECT
        has_table_privilege('anon','public.nodaltra_agro_cost_coverage_attestations','SELECT') AS anon_read,
        has_table_privilege('authenticated','public.nodaltra_agro_cost_coverage_attestations','INSERT') AS authenticated_insert,
        has_table_privilege('nodaltra_app','public.nodaltra_agro_cost_coverage_attestations','SELECT') AS app_read,
        has_table_privilege('nodaltra_app','public.nodaltra_agro_cost_coverage_attestations','INSERT') AS app_insert,
        has_table_privilege('nodaltra_app','public.nodaltra_agro_cost_coverage_attestations','UPDATE') AS app_update,
        has_table_privilege('nodaltra_app','public.nodaltra_agro_cost_coverage_attestations','DELETE') AS app_delete
    `);
    assert.deepEqual(coverageAcl.rows[0],{
      anon_read:false,authenticated_insert:false,app_read:true,app_insert:true,app_update:false,app_delete:false
    },'cost coverage is app-scoped and append-only');

    const settlementAcl=await admin.query(`
      SELECT has_table_privilege('anon','public.nodaltra_agro_b2b_settlements','SELECT') AS anon_read,
             has_table_privilege('authenticated','public.nodaltra_agro_b2b_settlement_lines','INSERT') AS authenticated_insert,
             has_table_privilege('nodaltra_app','public.nodaltra_agro_b2b_settlements','SELECT') AS app_header_read,
             has_table_privilege('nodaltra_app','public.nodaltra_agro_b2b_settlements','INSERT') AS app_header_insert,
             has_table_privilege('nodaltra_app','public.nodaltra_agro_b2b_settlements','UPDATE') AS app_header_update,
             has_table_privilege('nodaltra_app','public.nodaltra_agro_b2b_settlement_lines','SELECT') AS app_line_read,
             has_table_privilege('nodaltra_app','public.nodaltra_agro_b2b_settlement_lines','INSERT') AS app_line_insert,
             has_table_privilege('nodaltra_app','public.nodaltra_agro_b2b_settlement_lines','DELETE') AS app_line_delete
    `);
    assert.deepEqual(settlementAcl.rows[0],{anon_read:false,authenticated_insert:false,app_header_read:true,app_header_insert:true,app_header_update:false,app_line_read:true,app_line_insert:true,app_line_delete:false},'Settlement tables are participant-readable and append-only');

    const commercialSpecAcl=await admin.query(`
      SELECT has_table_privilege('anon','public.nodaltra_agro_ref_product_spec_schemas','SELECT') AS anon_schema_read,
             has_table_privilege('nodaltra_app','public.nodaltra_agro_ref_product_spec_schemas','SELECT') AS app_schema_read,
             has_table_privilege('nodaltra_app','public.nodaltra_agro_ref_product_spec_schemas','INSERT') AS app_schema_insert,
             has_table_privilege('nodaltra_app','public.nodaltra_agro_lot_spec_snapshots','SELECT') AS app_snapshot_read,
             has_table_privilege('nodaltra_app','public.nodaltra_agro_lot_spec_snapshots','INSERT') AS app_snapshot_insert,
             has_table_privilege('nodaltra_app','public.nodaltra_agro_lot_spec_snapshots','UPDATE') AS app_snapshot_update,
             has_table_privilege('nodaltra_app','public.nodaltra_agro_lot_spec_reviews','SELECT') AS app_review_read,
             has_table_privilege('nodaltra_app','public.nodaltra_agro_lot_spec_reviews','INSERT') AS app_review_insert,
             has_table_privilege('nodaltra_app','public.nodaltra_agro_lot_spec_reviews','DELETE') AS app_review_delete,
             has_table_privilege('nodaltra_app','public.nodaltra_agro_ref_market_quote_spec_mappings','INSERT') AS app_mapping_insert,
             has_table_privilege('nodaltra_app','public.nodaltra_agro_ref_market_quote_spec_mappings','UPDATE') AS app_mapping_update,
             has_table_privilege('nodaltra_app','public.nodaltra_agro_ref_market_quote_spec_mappings','DELETE') AS app_mapping_delete,
             has_table_privilege('nodaltra_agro_ingest','public.nodaltra_agro_ref_market_quote_spec_mappings','INSERT') AS ingest_mapping_insert
    `);
    assert.deepEqual(commercialSpecAcl.rows[0],{
      anon_schema_read:false,app_schema_read:true,app_schema_insert:false,
      app_snapshot_read:true,app_snapshot_insert:true,app_snapshot_update:false,
      app_review_read:true,app_review_insert:true,app_review_delete:false,
      app_mapping_insert:true,app_mapping_update:false,app_mapping_delete:false,ingest_mapping_insert:true
    },'commercial specs are append-only and market mappings are ingestor-owned');
    assert.equal(Number((await admin.query("SELECT count(*) FROM public.nodaltra_agro_ref_product_spec_schemas WHERE schema_status='active'")).rows[0].count),11,'v1 taxonomy is seeded only for the eleven known reference product codes');
    assert.equal(Number((await admin.query("SELECT count(*) FROM public.nodaltra_agro_ref_market_quote_spec_mappings WHERE mapping_status='verified'")).rows[0].count),0,'raw market quotes are never silently mapped or auto-approved');

    const problemRls = await admin.query(`
      SELECT c.relname,c.relrowsecurity,c.relforcerowsecurity
      FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='public' AND c.relname=ANY($1)
    `,[['nodaltra_problem_cases','nodaltra_problem_model_versions','nodaltra_problem_case_events','nodaltra_problem_observations','nodaltra_problem_interventions','nodaltra_problem_intervention_events','nodaltra_problem_evolution_assessments','nodaltra_problem_intervention_tasks','nodaltra_problem_intervention_task_events']]);
    assert.equal(problemRls.rowCount,9,'all problem-resolution tables exist');
    for(const row of problemRls.rows){
      assert.equal(row.relrowsecurity,true,row.relname+' RLS enabled');
      assert.equal(row.relforcerowsecurity,true,row.relname+' FORCE RLS enabled');
    }

    const fieldRls=await admin.query(
      "SELECT c.relname,c.relrowsecurity,c.relforcerowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname=ANY($1)",
      [['nodaltra_field_intakes','nodaltra_field_intake_events','nodaltra_producer_signals','nodaltra_producer_signal_events']]
    );
    assert.equal(fieldRls.rowCount,4,'Acompana and producer evidence tables exist');
    for(const row of fieldRls.rows){
      assert.equal(row.relrowsecurity,true,row.relname+' RLS enabled');
      assert.equal(row.relforcerowsecurity,true,row.relname+' FORCE RLS enabled');
    }

    const publicViews = await admin.query(`
      SELECT c.relname, COALESCE(array_to_string(c.reloptions, ','), '') AS options
      FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='public' AND c.relkind='v'
        AND c.relname=ANY($1)
    `,[['nodaltra_agro_public_supply','nodaltra_agro_public_demand','nodaltra_b2b_public_listings','nodaltra_agro_public_quality_evidence','nodaltra_agro_public_lot_spec_evidence']]);
    assert.equal(publicViews.rowCount,5,'all public projections exist including quality evidence');
    for (const view of publicViews.rows) {
      assert.ok(view.options.includes('security_invoker=true'), view.relname + ' must use security_invoker');
    }
    const qualityProjection = await admin.query(`
      SELECT p.prosecdef, array_to_string(p.proconfig, ',') AS config,
             has_function_privilege('anon',p.oid,'EXECUTE') AS anon_execute,
             has_function_privilege('authenticated',p.oid,'EXECUTE') AS authenticated_execute,
             has_function_privilege('nodaltra_app',p.oid,'EXECUTE') AS app_execute
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid=p.pronamespace
      WHERE n.nspname='public' AND p.proname='nodaltra_agro_public_quality_evidence_read'
    `);
    assert.equal(qualityProjection.rowCount,1,'quality projection function exists');
    assert.equal(qualityProjection.rows[0].prosecdef,true,'quality projection uses a narrow SECURITY DEFINER');
    assert.match(qualityProjection.rows[0].config||"",/search_path=pg_catalog, public/,'quality projection pins search_path');
    assert.equal(qualityProjection.rows[0].anon_execute,true);
    assert.equal(qualityProjection.rows[0].authenticated_execute,true);
    assert.equal(qualityProjection.rows[0].app_execute,true);

    const specProjection=await admin.query(`
      SELECT p.prosecdef,array_to_string(p.proconfig,',') AS config,
             has_function_privilege('anon',p.oid,'EXECUTE') AS anon_execute,
             has_function_privilege('authenticated',p.oid,'EXECUTE') AS authenticated_execute,
             has_function_privilege('nodaltra_app',p.oid,'EXECUTE') AS app_execute
      FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
      WHERE n.nspname='public' AND p.proname='nodaltra_agro_public_lot_spec_evidence_read'
    `);
    assert.equal(specProjection.rowCount,1,'lot specification public projection function exists');
    assert.equal(specProjection.rows[0].prosecdef,true,'lot specification projection uses a narrow SECURITY DEFINER');
    assert.match(specProjection.rows[0].config||"",/search_path=pg_catalog, public/);
    assert.equal(specProjection.rows[0].anon_execute,true);
    assert.equal(specProjection.rows[0].authenticated_execute,true);
    assert.equal(specProjection.rows[0].app_execute,true);
     const projectionExecution=await admin.query("SELECT count(*)::integer AS rows FROM public.nodaltra_agro_public_lot_spec_evidence_read()");
     assert.equal(projectionExecution.rowCount,1,"public specification projection SQL executes, including schema metadata joins");

    const specColumns=await admin.query("SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name='nodaltra_agro_public_lot_spec_evidence'");
    const exposedSpecColumns=specColumns.rows.map(row=>row.column_name);
    for(const privateColumn of ['tenant_id','location_id','production_lot_id','seller_tenant_id','seller_location_id','actor_id','evidence_reference'])assert.equal(exposedSpecColumns.includes(privateColumn),false,'public lot specification projection must not expose '+privateColumn);
    assert.equal(exposedSpecColumns.includes('schema_definition'),true,'public projection includes only the versioned public schema definition');

    const qualityProjectionColumns = await admin.query(
      "SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name='nodaltra_agro_public_quality_evidence'"
    );
    const exposedQualityColumns = qualityProjectionColumns.rows.map(row=>row.column_name);
    for (const privateColumn of ['tenant_id','location_id','production_lot_id','seller_tenant_id','seller_location_id','notes','evidence']) {
      assert.equal(exposedQualityColumns.includes(privateColumn),false,'public quality projection must not expose '+privateColumn);
    }
    assert.ok(Number((await app.query("SELECT count(*) FROM nodaltra_agro_ref_sources")).rows[0].count) > 0);
    await admin.query("GRANT nodaltra_agro_ingest TO postgres WITH SET TRUE");
    const ingestClient = await admin.connect();
    try {
      await ingestClient.query("BEGIN");
      await ingestClient.query("SET LOCAL ROLE nodaltra_agro_ingest");
      await ingestClient.query("INSERT INTO nodaltra_agro_ref_ingestion_runs(source_code,reference_year,source_sha256,source_bytes,status) VALUES ('SIAP_PECUARIO_MUNI',2025,repeat('a',64),1000,'running')");
      assert.equal(Number((await ingestClient.query("SELECT count(*) FROM nodaltra_agro_ref_ingestion_runs")).rows[0].count), 1);
      await ingestClient.query("ROLLBACK");
    } catch (error) {
      try { await ingestClient.query("ROLLBACK"); } catch {}
      throw error;
    } finally {
      ingestClient.release();
    }
    const anonClient = await admin.connect();
    try {
      await anonClient.query("BEGIN");
      await anonClient.query("SET LOCAL ROLE anon");
      assert.ok(Number((await anonClient.query("SELECT count(*) FROM nodaltra_agro_ref_sources")).rows[0].count) > 0);
      assert.ok(Number((await anonClient.query("SELECT count(*) FROM public.nodaltra_agro_public_quality_evidence")).rows[0].count) >= 0);
      await anonClient.query("ROLLBACK");
    } catch (error) {
      try { await anonClient.query("ROLLBACK"); } catch {}
      throw error;
    } finally {
      anonClient.release();
    }
    const protectedSystemState = await app.query("SELECT (SELECT count(*) FROM nodaltra_platform_state) AS platform_rows, (SELECT count(*) FROM nodaltra_schema_migrations) AS migration_rows");
    assert.equal(Number(protectedSystemState.rows[0].platform_rows), 1);
    assert.equal(Number(protectedSystemState.rows[0].migration_rows), MIGRATION_FILES.length);
    const platformBootstrapClient = await app.connect();
    try {
      await platformBootstrapClient.query("BEGIN");
      const bootstrapState = await platformBootstrapClient.query("SELECT bootstrapped_at FROM nodaltra_platform_state WHERE singleton_id=1 FOR UPDATE");
      assert.equal(bootstrapState.rowCount, 1);
      await platformBootstrapClient.query("UPDATE nodaltra_platform_state SET bootstrapped_at=now(),tenant_id='rls-probe' WHERE singleton_id=1");
      await platformBootstrapClient.query("ROLLBACK");
    } catch (error) {
      try { await platformBootstrapClient.query("ROLLBACK"); } catch {}
      throw error;
    } finally {
      platformBootstrapClient.release();
    }
    const exposedDefinerFunctions = await admin.query(`
      SELECT
        has_function_privilege('anon','public.nodaltra_list_dispatch_scopes(integer)','EXECUTE') AS anon_dispatch,
        has_function_privilege('authenticated','public.nodaltra_list_dispatch_scopes(integer)','EXECUTE') AS authenticated_dispatch,
        has_function_privilege('anon','public.nodaltra_list_members(text,text,uuid,boolean,integer)','EXECUTE') AS anon_members,
        has_function_privilege('anon','public.nodaltra_suspend_member(text,text,uuid,uuid)','EXECUTE') AS anon_suspend
    `);
    assert.deepEqual(exposedDefinerFunctions.rows[0], {
      anon_dispatch: false, authenticated_dispatch: false, anon_members: false, anon_suspend: false
    });
    const userA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const userB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    await admin.query("INSERT INTO nodaltra_tenants(tenant_id,name) VALUES ('tenant-a','Tenant A'),('tenant-b','Tenant B'),('tenant-c','Tenant C')");
    const modelProfile = { schemaVersion:1, industryCode:"producer_manufacturer", organizationStructure:"single_location", enabledModules:["identity_access","catalog_basic"], settings:{ currencyCode:"MXN", timeZone:"America/Mexico_City", channels:["wholesale"], inventoryMode:"none" } };
    await admin.query("INSERT INTO nodaltra_business_model_profiles(tenant_id,schema_version,industry_code,organization_structure,revision,profile_json,updated_by) VALUES ('tenant-a',1,'producer_manufacturer','single_location',1,$1::jsonb,$2)",[JSON.stringify(modelProfile),'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa']);
    await admin.query("INSERT INTO nodaltra_business_model_profile_revisions(tenant_id,revision,schema_version,profile_json,changed_by) VALUES ('tenant-a',1,1,$1::jsonb,$2)",[JSON.stringify(modelProfile),'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa']);

    const protectedTables = ['nodaltra_devices','nodaltra_aggregate_versions','nodaltra_command_receipts','nodaltra_domain_events','nodaltra_outbox','nodaltra_catalog_items','nodaltra_orders','nodaltra_order_lines','nodaltra_catalog_sync_state','nodaltra_consumer_inbox','nodaltra_kitchen_tickets','nodaltra_kitchen_ticket_lines','nodaltra_kitchen_ticket_transitions','nodaltra_tenants','nodaltra_locations','nodaltra_memberships','nodaltra_roles','nodaltra_role_permissions','nodaltra_membership_role_bindings','nodaltra_inventory_items','nodaltra_inventory_balances','nodaltra_product_recipes','nodaltra_product_recipe_lines','nodaltra_inventory_movements','nodaltra_invitations','nodaltra_catalog_control','nodaltra_business_model_profiles','nodaltra_business_model_profile_revisions','nodaltra_supplier_accounts','nodaltra_supplier_items','nodaltra_purchase_orders','nodaltra_purchase_order_lines','nodaltra_goods_receipts','nodaltra_goods_receipt_lines','nodaltra_carriers','nodaltra_logistics_routes','nodaltra_shipments','nodaltra_route_stops','nodaltra_shipment_events','nodaltra_payment_records','nodaltra_payment_events','nodaltra_reconciliation_batches','nodaltra_reconciliation_lines','nodaltra_b2b_listings','nodaltra_b2b_orders','nodaltra_b2b_order_lines','nodaltra_b2b_order_events','nodaltra_platform_state','nodaltra_schema_migrations','nodaltra_agro_ref_sources','nodaltra_agro_ref_indicators','nodaltra_agro_ref_market_quotes','nodaltra_agro_ref_livestock_production','nodaltra_agro_ref_ingestion_runs','nodaltra_agro_production_units','nodaltra_agro_production_cycles','nodaltra_agro_lots','nodaltra_agro_loss_events','nodaltra_agro_quality_checks','nodaltra_agro_traceability_events','nodaltra_agro_supply_offers','nodaltra_agro_demand_requests','nodaltra_agro_matches','nodaltra_agro_order_reservations','nodaltra_flow_events','nodaltra_flow_run_refs','nodaltra_problem_cases','nodaltra_problem_model_versions','nodaltra_problem_case_events','nodaltra_problem_observations','nodaltra_problem_interventions','nodaltra_problem_intervention_events','nodaltra_problem_evolution_assessments','nodaltra_problem_intervention_tasks','nodaltra_problem_intervention_task_events','nodaltra_field_intakes','nodaltra_field_intake_events','nodaltra_producer_signals','nodaltra_producer_signal_events','nodaltra_purchase_order_assignments','nodaltra_shipment_assignments','nodaltra_route_assignments','nodaltra_problem_case_assignments','nodaltra_security_audit_events','nodaltra_agro_input_items','nodaltra_agro_input_lots','nodaltra_agro_input_movements','nodaltra_agro_input_lot_status_events','nodaltra_agro_b2b_settlements','nodaltra_agro_b2b_settlement_lines','nodaltra_agro_lot_spec_snapshots','nodaltra_agro_lot_spec_reviews'];
    const flags = await admin.query("SELECT c.relname,c.relrowsecurity,c.relforcerowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname=ANY($1)", [protectedTables]);
    assert.equal(flags.rowCount, protectedTables.length);
    for (const row of flags.rows) {
      assert.equal(row.relrowsecurity, true, row.relname + ' RLS enabled');
      assert.equal(row.relforcerowsecurity, true, row.relname + ' FORCE RLS enabled');
    }

    await admin.query("INSERT INTO nodaltra_devices(tenant_id,device_id,location_id,status) VALUES ('tenant-a','device-a','location-a','active'),('tenant-b','device-b','location-b','active')");
    await admin.query("INSERT INTO nodaltra_catalog_items(tenant_id,location_id,item_id,name,price_minor,currency,status,catalog_version) VALUES ('tenant-a','location-a','sku-a','A',100,'MXN','active','0001'),('tenant-a','location-a2','sku-a2','A2',200,'MXN','active','0001'),('tenant-b','location-b','sku-b','B',300,'MXN','active','0001')");
    await admin.query("INSERT INTO nodaltra_catalog_sync_state(tenant_id,location_id,catalog_version,item_count) VALUES ('tenant-a','location-a','0001',1),('tenant-b','location-b','0001',1)");
    await admin.query("INSERT INTO nodaltra_inventory_items(tenant_id,location_id,ingredient_id,sku,name,base_unit) VALUES ('tenant-a','location-a','beans','BEANS','Coffee beans','g'),('tenant-b','location-b','beans-b','BEANS-B','Coffee beans B','g')");
    await admin.query("INSERT INTO nodaltra_inventory_balances(tenant_id,location_id,ingredient_id,quantity,average_unit_cost_minor) VALUES ('tenant-a','location-a','beans',1000,20),('tenant-b','location-b','beans-b',500,25)");
    await admin.query("INSERT INTO nodaltra_product_recipes(tenant_id,location_id,product_id) VALUES ('tenant-a','location-a','sku-a')");
    await admin.query("INSERT INTO nodaltra_product_recipe_lines(tenant_id,location_id,product_id,ingredient_id,quantity_per_product) VALUES ('tenant-a','location-a','sku-a','beans',18)");
    await admin.query("INSERT INTO nodaltra_inventory_movements(tenant_id,location_id,movement_id,ingredient_id,movement_type,quantity_delta,unit_cost_minor,idempotency_key,request_hash,actor_id) VALUES ('tenant-a','location-a','eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','beans','receipt',1000,20,'seed:beans','aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','admin')");
    await admin.query("INSERT INTO nodaltra_locations(tenant_id,location_id,name) VALUES ('tenant-a','location-a','Location A'),('tenant-a','location-a2','Location A2'),('tenant-b','location-b','Location B'),('tenant-c','location-c','Location C')");
    await admin.query("INSERT INTO nodaltra_memberships(tenant_id,membership_id,user_id,email,display_name) VALUES ('tenant-a','11111111-1111-4111-8111-111111111111',$1,'a@example.com','User A'),('tenant-b','22222222-2222-4222-8222-222222222222',$2,'b@example.com','User B')",[userA,userB]);
    const causalModel = {
      schemaVersion:1,problemCode:"maize.commercialization",title:"Comercialización de maíz",
      summary:"Modelo inicial para integración y pruebas; relaciones hipotéticas.",
      variables:[
        {code:"farm_margin",name:"Margen por hectárea",kind:"state",unit:"MXN/ha",direction:"higher_is_better",signal:"lagging",measurementMethod:"Ingreso neto menos costos",cadence:"por ciclo"},
        {code:"cash_available",name:"Efectivo disponible",kind:"stock",unit:"MXN",direction:"higher_is_better",signal:"leading",measurementMethod:"Saldo conciliado",cadence:"semanal"}
      ],
      causalLinks:[
        {code:"margin_to_cash",from:"farm_margin",to:"cash_available",polarity:"positive",delay:"al liquidar ventas",evidenceStatus:"hypothesis",confidence:"low",rationale:"Hipótesis para probar en campo."}
      ],
      feedbackLoops:[
        {code:"reinvestment_loop",members:["farm_margin","cash_available"],dynamics:"reinforcing",valence:"beneficial",evidenceStatus:"hypothesis",confidence:"low",rationale:"Hipótesis que requiere seguimiento multicíclo."}
      ]
    };
    const causalJson=JSON.stringify(causalModel);
    const problemCaseA='aaaaaaaa-1111-4111-8111-111111111111';
    const problemCaseB='bbbbbbbb-2222-4222-8222-222222222222';
    const modelVersionA='cccccccc-3333-4333-8333-333333333333';
    const interventionA='dddddddd-4444-4444-8444-444444444444';
    await admin.query(
      "INSERT INTO nodaltra_problem_cases(tenant_id,location_id,problem_case_id,problem_code,problem_domain,title,description,subject_type,severity,created_by,updated_by) VALUES ('tenant-a','location-a',$1,'maize.commercialization','commercial','Comercialización de maíz','Caso de prueba','production_cycle',3,$2,$2),('tenant-b','location-b',$3,'maize.commercialization','commercial','Comercialización de maíz B','Caso de prueba B','production_cycle',3,$4,$4)",
      [problemCaseA,userA,problemCaseB,userB]
    );
    await admin.query(
      "INSERT INTO nodaltra_problem_model_versions(tenant_id,location_id,problem_case_id,model_version_id,version_number,model_json,model_sha256,created_by) VALUES ('tenant-a','location-a',$1,$2,1,$3::jsonb,$4,$5)",
      [problemCaseA,modelVersionA,causalJson,createHash('sha256').update(causalJson).digest('hex'),userA]
    );
    await admin.query(
      "UPDATE nodaltra_problem_cases SET active_model_version=1,active_model_version_id=$2 WHERE tenant_id='tenant-a' AND location_id='location-a' AND problem_case_id=$1",
      [problemCaseA,modelVersionA]
    );
    await admin.query(
      "INSERT INTO nodaltra_problem_case_events(tenant_id,location_id,problem_case_id,event_sequence,event_type,outcome,actor_id,event_summary) VALUES ('tenant-a','location-a',$1,1,'case_created','succeeded',$2,'Caso creado para prueba')",
      [problemCaseA,userA]
    );
    const projectedProblemFlow=await admin.query(
      "SELECT source_system,flow_key,stage_key,outcome FROM nodaltra_flow_events WHERE tenant_id='tenant-a' AND location_id='location-a' AND flow_run_id=(SELECT flow_run_id FROM nodaltra_flow_run_refs WHERE tenant_id='tenant-a' AND location_id='location-a' AND source_system='nodaltra-core' AND flow_key='problem_resolution' AND source_ref=$1)",
      [problemCaseA]
    );
    assert.deepEqual(projectedProblemFlow.rows,[{source_system:'nodaltra-core',flow_key:'problem_resolution',stage_key:'case_created',outcome:'succeeded'}]);

    const scopedProblemClient=await app.connect();
    try{
      await scopedProblemClient.query("BEGIN");
      await scopedProblemClient.query("SELECT set_config('app.tenant_id','tenant-a',true),set_config('app.location_id','location-a',true),set_config('app.user_id',$1,true)",[userA]);
      assert.equal(Number((await scopedProblemClient.query("SELECT count(*) FROM nodaltra_problem_cases")).rows[0].count),1,'problem case visibility is limited to current tenant/location');
      await assert.rejects(
        scopedProblemClient.query("UPDATE nodaltra_problem_model_versions SET version_number=2 WHERE tenant_id='tenant-a' AND location_id='location-a' AND problem_case_id=$1",[problemCaseA]),
        /permission denied/
      );
      await scopedProblemClient.query("ROLLBACK");
    }catch(error){try{await scopedProblemClient.query("ROLLBACK");}catch{}throw error;}
    finally{scopedProblemClient.release();}

    await admin.query(
      "INSERT INTO nodaltra_problem_interventions(tenant_id,location_id,problem_case_id,intervention_id,model_version_id,title,intervention_type,proposed_mechanism,expected_effect,created_by,updated_by) VALUES ('tenant-a','location-a',$1,$2,$3,'Prueba de coordinación','commercial_coordination','Coordinar una cotización colectiva',$4::jsonb,$5,$5)",
      [problemCaseA,interventionA,modelVersionA,JSON.stringify({variableCode:'farm_margin',direction:'increase',tolerance:0}),userA]
    );
    const selfApprovalClient=await app.connect();
    try{
      await selfApprovalClient.query("BEGIN");
      await selfApprovalClient.query("SELECT set_config('app.tenant_id','tenant-a',true),set_config('app.location_id','location-a',true),set_config('app.user_id',$1,true)",[userA]);
      await assert.rejects(
        selfApprovalClient.query("UPDATE nodaltra_problem_interventions SET status='approved',approved_by=$1,approved_at=now(),updated_by=$1 WHERE tenant_id='tenant-a' AND location_id='location-a' AND intervention_id=$2",[userA,interventionA]),
        /different authenticated actor/
      );
      await selfApprovalClient.query("ROLLBACK");
    }catch(error){try{await selfApprovalClient.query("ROLLBACK");}catch{}throw error;}
    finally{selfApprovalClient.release();}

    const taskId='eeeeeeee-5555-4555-8555-555555555555';
    const orchestrated=await admin.connect();
    try{
      await orchestrated.query("BEGIN");
      await orchestrated.query("SELECT set_config('app.tenant_id','tenant-a',true),set_config('app.location_id','location-a',true),set_config('app.user_id',$1,true)",[userB]);
      await orchestrated.query("UPDATE nodaltra_problem_interventions SET status='approved',approved_by=$1,approved_at=now(),updated_by=$1 WHERE tenant_id='tenant-a' AND location_id='location-a' AND intervention_id=$2",[userB,interventionA]);
      await orchestrated.query("UPDATE nodaltra_problem_interventions SET status='in_progress',updated_by=$1 WHERE tenant_id='tenant-a' AND location_id='location-a' AND intervention_id=$2",[userB,interventionA]);
      await orchestrated.query(
        "INSERT INTO nodaltra_problem_intervention_tasks(tenant_id,location_id,problem_case_id,intervention_id,task_id,title,description,assigned_to,created_by,updated_by) VALUES ('tenant-a','location-a',$1,$2,$3,'Solicitar cotización','Contactar compradores elegibles',$4,$4,$4)",
        [problemCaseA,interventionA,taskId,userB]
      );
      await orchestrated.query(
        "UPDATE nodaltra_problem_intervention_tasks SET status='in_progress',updated_by=$1 WHERE tenant_id='tenant-a' AND location_id='location-a' AND task_id=$2",
        [userB,taskId]
      );
      await orchestrated.query("COMMIT");
    }catch(error){try{await orchestrated.query("ROLLBACK");}catch{}throw error;}
    finally{orchestrated.release();}
    const taskTimeline=await admin.query(
      "SELECT event_type FROM nodaltra_problem_intervention_task_events WHERE tenant_id='tenant-a' AND location_id='location-a' AND task_id=$1 ORDER BY event_sequence",
      [taskId]
    );
    assert.deepEqual(taskTimeline.rows.map(row=>row.event_type),['created','started']);
    const taskFlow=await admin.query(
      "SELECT stage_key FROM nodaltra_flow_events WHERE tenant_id='tenant-a' AND location_id='location-a' AND flow_run_id=(SELECT flow_run_id FROM nodaltra_flow_run_refs WHERE tenant_id='tenant-a' AND location_id='location-a' AND source_system='nodaltra-core' AND flow_key='problem_resolution' AND source_ref=$1) ORDER BY sequence",
      [problemCaseA]
    );
    assert.deepEqual(taskFlow.rows.map(row=>row.stage_key),['case_created','task_created','task_status_changed']);
    const taskDefinitionClient=await app.connect();
    try{
      await taskDefinitionClient.query("BEGIN");
      await taskDefinitionClient.query("SELECT set_config('app.tenant_id','tenant-a',true),set_config('app.location_id','location-a',true),set_config('app.user_id',$1,true)",[userB]);
      await assert.rejects(
        taskDefinitionClient.query("UPDATE nodaltra_problem_intervention_tasks SET assigned_to=$1,updated_by=$2 WHERE tenant_id='tenant-a' AND location_id='location-a' AND task_id=$3",[userA,userB,taskId]),
        /Task definition is immutable/
      );
      await taskDefinitionClient.query("ROLLBACK");
    }catch(error){try{await taskDefinitionClient.query("ROLLBACK");}catch{}throw error;}
    finally{taskDefinitionClient.release();}

    await admin.query(
      "INSERT INTO nodaltra_supplier_accounts(tenant_id,location_id,supplier_id,display_name,status,verification_status,created_by) VALUES ('tenant-a','location-a','88888888-8888-4888-8888-888888888888','Supplier A','active','pending',$1)",
      [userA]
    );
    await admin.query(
      "INSERT INTO nodaltra_b2b_listings(tenant_id,location_id,listing_id,title,description,category,unit,price_minor,currency,minimum_quantity,available_quantity,region,status,published,created_by) VALUES ('tenant-b','location-b','99999999-9999-4999-8999-999999999999','Coffee beans wholesale','Green coffee','Coffee','kg',2000,'MXN',1,100,'Queretaro','active',true,$1)",
      [userB]
    );
    const migration015 = await readFile(new URL("../migrations/015_nodaltra_agro_business_profiles.sql", import.meta.url), "utf8");
    await admin.query(migration015);
    const unclassifiedProfile = await admin.query("SELECT tenant_id FROM nodaltra_business_model_profiles WHERE tenant_id='tenant-b'");
    assert.equal(unclassifiedProfile.rowCount,0,'profile migration must not silently classify an existing tenant');
    const unclassifiedHistory = await admin.query("SELECT revision FROM nodaltra_business_model_profile_revisions WHERE tenant_id='tenant-b'");
    assert.equal(unclassifiedHistory.rowCount,0,'an unclassified tenant must not receive an invented profile history');
    await admin.query("INSERT INTO nodaltra_roles(tenant_id,role_id,code,name,is_system) VALUES ('tenant-a','33333333-3333-4333-8333-333333333333','owner','Owner',true),('tenant-b','44444444-4444-4444-8444-444444444444','owner','Owner',true)");
    await admin.query("INSERT INTO nodaltra_roles(tenant_id,role_id,code,name,is_system,template_version) VALUES ('tenant-a','55555555-5555-4555-8555-555555555555','agro_cost_recorder','Capturista de costos',true,5)");

    await admin.query("INSERT INTO nodaltra_role_permissions(tenant_id,role_id,permission_code) VALUES ('tenant-a','33333333-3333-4333-8333-333333333333','operations.read'),('tenant-a','33333333-3333-4333-8333-333333333333','operations.manage'),('tenant-a','33333333-3333-4333-8333-333333333333','team.manage'),('tenant-a','33333333-3333-4333-8333-333333333333','field.intake.submit'),('tenant-a','33333333-3333-4333-8333-333333333333','field.sensitive.read'),('tenant-a','33333333-3333-4333-8333-333333333333','agro.reference.read'),('tenant-a','33333333-3333-4333-8333-333333333333','agro.public_demand.read'),('tenant-a','33333333-3333-4333-8333-333333333333','platform.organization.manage'),('tenant-a','33333333-3333-4333-8333-333333333333','security.assignments.manage'),('tenant-a','33333333-3333-4333-8333-333333333333','security.audit.read'),('tenant-b','44444444-4444-4444-8444-444444444444','operations.read')");
    await admin.query("INSERT INTO nodaltra_role_permissions(tenant_id,role_id,permission_code) VALUES ('tenant-a','55555555-5555-4555-8555-555555555555','agro.cost.read'),('tenant-a','55555555-5555-4555-8555-555555555555','agro.cost.capture')");
    const agroCostRole = await admin.query(`
      SELECT r.code,array_agg(p.permission_code ORDER BY p.permission_code) AS permissions
      FROM public.nodaltra_roles r
      LEFT JOIN public.nodaltra_role_permissions p ON p.tenant_id=r.tenant_id AND p.role_id=r.role_id
      WHERE r.tenant_id='tenant-a' AND r.code='agro_cost_recorder'
      GROUP BY r.code
    `);
    assert.deepEqual(agroCostRole.rows[0],{
      code:'agro_cost_recorder',
      permissions:['agro.cost.capture','agro.cost.read']
    },'Agro cost recorder can read and capture but cannot allocate or reverse');

    await admin.query("INSERT INTO nodaltra_roles(tenant_id,role_id,code,name,is_system,template_version) VALUES ('tenant-a','66666666-6666-4666-8666-666666666666','agro_input_storekeeper','Almacenista de insumos Agro',true,6),('tenant-a','77777777-7777-4777-8777-777777777777','agro_input_controller','Controlador de almacén Agro',true,6)");
    await admin.query("INSERT INTO nodaltra_role_permissions(tenant_id,role_id,permission_code) VALUES ('tenant-a','66666666-6666-4666-8666-666666666666','agro.inventory.read'),('tenant-a','66666666-6666-4666-8666-666666666666','agro.inventory.receive'),('tenant-a','66666666-6666-4666-8666-666666666666','agro.inventory.issue'),('tenant-a','77777777-7777-4777-8777-777777777777','agro.inventory.read'),('tenant-a','77777777-7777-4777-8777-777777777777','agro.inventory.item.manage'),('tenant-a','77777777-7777-4777-8777-777777777777','agro.inventory.adjust'),('tenant-a','77777777-7777-4777-8777-777777777777','agro.inventory.quarantine')");
    const agroInputRoles=await admin.query(`
      SELECT r.code,array_agg(p.permission_code ORDER BY p.permission_code) AS permissions
      FROM public.nodaltra_roles r
      LEFT JOIN public.nodaltra_role_permissions p ON p.tenant_id=r.tenant_id AND p.role_id=r.role_id
      WHERE r.tenant_id='tenant-a' AND r.code IN ('agro_input_storekeeper','agro_input_controller')
      GROUP BY r.code ORDER BY r.code
    `);
    assert.deepEqual(agroInputRoles.rows,[
      {code:'agro_input_controller',permissions:['agro.inventory.adjust','agro.inventory.item.manage','agro.inventory.quarantine','agro.inventory.read']},
      {code:'agro_input_storekeeper',permissions:['agro.inventory.issue','agro.inventory.read','agro.inventory.receive']}
    ],'Agro input storekeeper and controller have distinct least-privilege permissions');

    await admin.query("INSERT INTO nodaltra_membership_role_bindings(tenant_id,binding_id,membership_id,role_id,scope_type,scope_id) VALUES ('tenant-a','55555555-5555-4555-8555-555555555555','11111111-1111-4111-8111-111111111111','33333333-3333-4333-8333-333333333333','tenant','*'),('tenant-b','66666666-6666-4666-8666-666666666666','22222222-2222-4222-8222-222222222222','44444444-4444-4444-8444-444444444444','tenant','*')");



        const reviewerId='cccccccc-cccc-4ccc-8ccc-cccccccccccd';
    const reviewerMembership='eeeeeeee-eeee-4eee-8eee-eeeeeeeeee01';
    const reviewerRole='ffffffff-ffff-4fff-8fff-fffffffffff1';
    const reviewerBinding='eeeeeeee-eeee-4eee-8eee-eeeeeeeeee02';
    const intakeId='abababab-1111-4111-8111-abababababab';
    const intakeEventId='abababab-2222-4222-8222-abababababab';
    await admin.query(
      "INSERT INTO nodaltra_field_intakes(tenant_id,location_id,intake_id,created_by,created_by_email,created_by_name,intake_type,payload) VALUES ('tenant-a','location-a',$1,$2,'producer@example.com','Producer','sale_request',$3::jsonb)",
      [intakeId,userA,JSON.stringify({product:"maíz",quantity:"1000",unit:"kg"})]
    );
    await admin.query(
      "INSERT INTO nodaltra_field_intake_events(tenant_id,location_id,event_id,intake_id,status,public_message,created_by) VALUES ('tenant-a','location-a',$1,$2,'reviewed','Revisaremos tu solicitud.',$3)",
      [intakeEventId,intakeId,userA]
    );
    const intakeReviewer=await app.connect();
    try{
      await intakeReviewer.query("BEGIN");
      await intakeReviewer.query("SELECT set_config('app.user_id',$1,true),set_config('app.tenant_id','tenant-a',true),set_config('app.location_id','location-a',true)",[userA]);
      assert.equal((await intakeReviewer.query("SELECT intake_id FROM nodaltra_field_intakes")).rowCount,1 ,"scoped owner can read requests in authorized scope");
      assert.equal((await intakeReviewer.query("SELECT event_id FROM nodaltra_field_intake_events")).rowCount,1 ,"scoped owner can read the producer-visible status event");
      await intakeReviewer.query("ROLLBACK");
    }catch(error){try{await intakeReviewer.query("ROLLBACK");}catch{}throw error;}
    finally{intakeReviewer.release();}

    const intakeOtherTenant=await app.connect();
    try{
      await intakeOtherTenant.query("BEGIN");
      await intakeOtherTenant.query("SELECT set_config('app.user_id',$1,true),set_config('app.tenant_id','tenant-b',true),set_config('app.location_id','location-b',true)",[userB]);
      assert.equal((await intakeOtherTenant.query("SELECT intake_id FROM nodaltra_field_intakes")).rowCount,0,"another tenant cannot read producer requests");
      assert.equal((await intakeOtherTenant.query("SELECT event_id FROM nodaltra_field_intake_events")).rowCount,0,"another tenant cannot read producer request events");
      await intakeOtherTenant.query("ROLLBACK");
    }catch(error){try{await intakeOtherTenant.query("ROLLBACK");}catch{}throw error;}
    finally{intakeOtherTenant.release();}

    const fieldPrivileges=await admin.query("SELECT has_table_privilege('nodaltra_app','public.nodaltra_field_intakes','SELECT') AS intake_read,has_table_privilege('nodaltra_app','public.nodaltra_field_intakes','INSERT') AS intake_insert,has_table_privilege('nodaltra_app','public.nodaltra_field_intakes','UPDATE') AS intake_update,has_table_privilege('nodaltra_app','public.nodaltra_field_intakes','DELETE') AS intake_delete,has_table_privilege('nodaltra_app','public.nodaltra_field_intake_events','UPDATE') AS event_update,has_table_privilege('nodaltra_app','public.nodaltra_field_intake_events','DELETE') AS event_delete");
    assert.deepEqual(fieldPrivileges.rows[0],{intake_read:true,intake_insert:true,intake_update:false,intake_delete:false,event_update:false,event_delete:false});
    await assert.rejects(()=>admin.query("UPDATE nodaltra_field_intakes SET payload='{}'::jsonb WHERE intake_id=$1",[intakeId]),error=>error.code==='55000');
    await assert.rejects(()=>admin.query("DELETE FROM nodaltra_field_intake_events WHERE event_id=$1",[intakeEventId]),error=>error.code==='55000');

    await admin.query("INSERT INTO nodaltra_memberships(tenant_id,membership_id,user_id,email,display_name,status) VALUES ('tenant-a',$1,$2,'reviewer@example.com','Reviewer','active')",[reviewerMembership,reviewerId]);
    await admin.query("INSERT INTO nodaltra_roles(tenant_id,role_id,code,name,is_system) VALUES ('tenant-a',$1,'manager','Manager',true)",[reviewerRole]);
    await admin.query("INSERT INTO nodaltra_role_permissions(tenant_id,role_id,permission_code) VALUES ('tenant-a',$1,'team.manage'),('tenant-a',$1,'field.intake.submit')",[reviewerRole]);
    await admin.query("INSERT INTO nodaltra_membership_role_bindings(tenant_id,binding_id,membership_id,role_id,scope_type,scope_id) VALUES ('tenant-a',$1,$2,$3,'tenant','*')",[reviewerBinding,reviewerMembership,reviewerRole]);

    const signalNormal='abababab-abab-4bab-8bab-abababababab';
    const signalRestricted='bcbcbcbc-bcbc-4bcb-8bcb-bcbcbcbcbcbc';
    const consentNormal=JSON.stringify({storeReport:true,contactForFollowUp:true,useInAnonymizedResearch:false,publishAnonymizedSummary:false});
    const consentRestricted=JSON.stringify({storeReport:true,contactForFollowUp:false,useInAnonymizedResearch:false,publishAnonymizedSummary:false});
    const signalSql="INSERT INTO nodaltra_producer_signals(tenant_id,location_id,signal_id,created_by,follow_up_email,issue_code,domain,summary,narrative,reported_at,state_code,municipality,participant_role,participant_scale,production_sector,product,production_stage,attempted_actions,requested_support,consent,privacy_mode,safety_sensitive,capture_channel,request_sha256) VALUES "+
      "('tenant-a','location-a',$1,$3,'producer@example.com','buyer_unavailable','commercial','No encuentro comprador','No encuentro comprador para mi cosecha.','2026-12-28T10:00:00Z','MX-PUE','Tecamachalco','farmer','small','crop','maíz','marketing','[]'::jsonb,'find_buyer',$4::jsonb,'tenant_only',false,'field_portal',repeat('a',64)),"+
      "('tenant-a','location-a',$2,$3,NULL,'insecurity_or_extortion','security','Reporte de seguridad','Reporte privado de seguridad.','2026-12-28T10:05:00Z','MX-PUE','Tecamachalco','farmer','small','crop',NULL,'production','[]'::jsonb,'report_problem',$5::jsonb,'restricted',true,'field_portal',repeat('b',64))";
    await admin.query(signalSql,[signalNormal,signalRestricted,userA,consentNormal,consentRestricted]);
    await assert.rejects(()=>admin.query(
      "INSERT INTO nodaltra_producer_signals(tenant_id,location_id,signal_id,created_by,follow_up_email,issue_code,domain,summary,narrative,reported_at,state_code,municipality,participant_role,participant_scale,production_sector,production_stage,attempted_actions,requested_support,consent,privacy_mode,safety_sensitive,capture_channel,request_sha256) "+
      "VALUES ('tenant-a','location-a','abababab-aaaa-4aaa-8aaa-abababababab',$1,NULL,'insecurity_or_extortion','security','Prueba','Prueba','2026-12-28T10:00:00Z','MX-PUE','Tecamachalco','farmer','small','crop','production','[]'::jsonb,'report_problem',$2::jsonb,'tenant_only',false,'field_portal',repeat('c',64))",
      [userA,consentRestricted]
    ),error=>error.code==='23514');
    const normalSignalEvent='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
    const restrictedSignalEvent='dddddddd-dddd-4ddd-8ddd-dddddddddddd';
    await admin.query("INSERT INTO nodaltra_producer_signal_events(tenant_id,location_id,event_id,signal_id,event_sequence,status,public_message,created_by) VALUES ('tenant-a','location-a',$1,$3,1,'reviewed','Estamos revisándolo.',$5),('tenant-a','location-a',$2,$4,1,'reviewed','Mensaje privado.',$5)",[normalSignalEvent,restrictedSignalEvent,signalNormal,signalRestricted,userA]);

    const reviewerClient=await app.connect();
    try{
      await reviewerClient.query("BEGIN");
      await reviewerClient.query("SELECT set_config('app.user_id',$1,true),set_config('app.tenant_id','tenant-a',true),set_config('app.location_id','location-a',true)",[reviewerId]);
      const reviewerSignals=await reviewerClient.query("SELECT signal_id,privacy_mode,follow_up_email FROM nodaltra_producer_signals ORDER BY signal_id");
      assert.deepEqual(reviewerSignals.rows,[{signal_id:signalNormal,privacy_mode:'tenant_only',follow_up_email:'producer@example.com'}],"A scoped reviewer can read ordinary reports and only the explicitly consented contact channel, but not safety-sensitive reports.");
      const reviewerEvents=await reviewerClient.query("SELECT signal_id FROM nodaltra_producer_signal_events ORDER BY signal_id");
      assert.deepEqual(reviewerEvents.rows,[{signal_id:signalNormal}],"Safety-sensitive report messages are also restricted.");
      await reviewerClient.query("ROLLBACK");
    }catch(error){try{await reviewerClient.query("ROLLBACK");}catch{}throw error;}
    finally{reviewerClient.release();}

    const producerOwnerClient=await app.connect();
    try{
      await producerOwnerClient.query("BEGIN");
      await producerOwnerClient.query("SELECT set_config('app.user_id',$1,true),set_config('app.tenant_id','tenant-a',true),set_config('app.location_id','location-a',true)",[userA]);
      const ownerSignals=await producerOwnerClient.query("SELECT signal_id FROM nodaltra_producer_signals ORDER BY signal_id");
      assert.deepEqual(ownerSignals.rows,[{signal_id:signalNormal},{signal_id:signalRestricted}]);
      await producerOwnerClient.query("ROLLBACK");
    }catch(error){try{await producerOwnerClient.query("ROLLBACK");}catch{}throw error;}
    finally{producerOwnerClient.release();}

    const otherTenantSignalClient=await app.connect();
    try{
      await otherTenantSignalClient.query("BEGIN");
      await otherTenantSignalClient.query("SELECT set_config('app.user_id',$1,true),set_config('app.tenant_id','tenant-b',true),set_config('app.location_id','location-b',true)",[userB]);
      const invisibleSignals=await otherTenantSignalClient.query("SELECT signal_id FROM nodaltra_producer_signals");
      assert.equal(invisibleSignals.rowCount,0,"Another tenant cannot read producer reports.");
      await otherTenantSignalClient.query("ROLLBACK");
    }catch(error){try{await otherTenantSignalClient.query("ROLLBACK");}catch{}throw error;}
    finally{otherTenantSignalClient.release();}

    const producerEvidencePrivileges=await admin.query("SELECT has_table_privilege('nodaltra_app','public.nodaltra_producer_signals','SELECT') AS signals_read,has_table_privilege('nodaltra_app','public.nodaltra_producer_signals','INSERT') AS signals_insert,has_table_privilege('nodaltra_app','public.nodaltra_producer_signals','UPDATE') AS signals_update,has_table_privilege('nodaltra_app','public.nodaltra_producer_signals','DELETE') AS signals_delete,has_table_privilege('nodaltra_app','public.nodaltra_producer_signal_events','INSERT') AS events_insert,has_table_privilege('nodaltra_app','public.nodaltra_producer_signal_events','UPDATE') AS events_update");
    assert.deepEqual(producerEvidencePrivileges.rows[0],{signals_read:true,signals_insert:true,signals_update:false,signals_delete:false,events_insert:true,events_update:false});
    await assert.rejects(()=>admin.query("UPDATE nodaltra_producer_signals SET summary='tampered' WHERE signal_id=$1",[signalNormal]),error=>error.code==='55000');
    await assert.rejects(()=>admin.query("DELETE FROM nodaltra_producer_signal_events WHERE event_id=$1",[normalSignalEvent]),error=>error.code==='55000');

    const inviteToken = 'Z'.repeat(43);
    const inviteTokenHash = createHash('sha256').update(inviteToken).digest('hex');
    await admin.query("INSERT INTO nodaltra_invitations(tenant_id,invitation_id,email,token_hash,role_id,scope_type,scope_id,invited_by,expires_at) VALUES ('tenant-a','77777777-7777-4777-8777-777777777777','new@example.com',$1,'33333333-3333-4333-8333-333333333333','location','location-a',$2,now()+interval '7 days')",[inviteTokenHash,userA]);


    const client = await app.connect();
    try {
      await client.query('BEGIN');
      const empty = await client.query('SELECT item_id FROM nodaltra_catalog_items');
      assert.equal(empty.rowCount, 0, 'unset scope sees no tenant rows');
      await client.query("SELECT set_config('app.user_id',$1,true),set_config('app.tenant_id','tenant-a',true),set_config('app.location_id','location-a',true)",[userA]);
      const visibleMemberships = await client.query('SELECT tenant_id,membership_id FROM nodaltra_memberships');
      assert.equal(visibleMemberships.rowCount,1,'membership RLS only exposes the authenticated user');
      assert.equal(visibleMemberships.rows[0].tenant_id,'tenant-a');
      const { authorizeScope } = await import('../../../apps/nodaltra-api/src/authorization.mjs');
      const authorized = await authorizeScope(client,{userId:userA,tenantId:'tenant-a',locationId:'location-a'},'operations.manage');
      assert.equal(authorized.permissions.includes('operations.manage'),true);
      await assert.rejects(
        () => authorizeScope(client,{userId:userA,tenantId:'tenant-b',locationId:'location-b'},'operations.read'),
        { code:'SCOPE_NOT_AUTHORIZED' }
      );
      await client.query("SELECT set_config('app.tenant_id','tenant-a',true),set_config('app.location_id','location-a',true)");
      const visible = await client.query('SELECT item_id FROM nodaltra_catalog_items ORDER BY item_id');
      assert.deepEqual(visible.rows.map(row => row.item_id), ['sku-a']);
      const visibleDevices = await client.query('SELECT device_id FROM nodaltra_devices');
      assert.deepEqual(visibleDevices.rows.map(row => row.device_id), ['device-a']);
      const visibleSync = await client.query('SELECT tenant_id FROM nodaltra_catalog_sync_state');
      assert.deepEqual(visibleSync.rows.map(row => row.tenant_id), ['tenant-a']);
      const sourceEventId='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
      const sourceAggregateId='dddddddd-dddd-4ddd-8ddd-dddddddddddd';
      await client.query(
        "INSERT INTO nodaltra_domain_events(event_id,tenant_id,location_id,aggregate_type,aggregate_id,aggregate_version,event_type,actor_id,request_id,payload) VALUES($1,'tenant-a','location-a','document',$2,1,'document.received',$3,$4,$5::jsonb)",
        [sourceEventId,sourceAggregateId,userA,'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',JSON.stringify({filename:"PRIVATE-FILE-NAME"})]
      );
      const projectedFlow=await client.query(
        "SELECT event_id,flow_run_id,source_system,flow_key,stage_key,outcome,source_event_id FROM nodaltra_flow_events WHERE tenant_id='tenant-a' AND location_id='location-a' AND source_event_id=$1",
        [sourceEventId]
      );
      assert.equal(projectedFlow.rowCount,1,'a committed command-ledger event is projected into flow observability');
      assert.notEqual(projectedFlow.rows[0].event_id,sourceEventId,'client-visible event reference is random, not the source event ID');
      assert.notEqual(projectedFlow.rows[0].flow_run_id,sourceAggregateId,'flow run reference is random, not the source aggregate ID');
      assert.equal(projectedFlow.rows[0].source_system,'nodaltra-core');
      assert.equal(projectedFlow.rows[0].flow_key,'document');
      assert.equal(projectedFlow.rows[0].stage_key,'document.received');
      assert.equal(projectedFlow.rows[0].outcome,'succeeded');
      await client.query("SAVEPOINT flow_append_only_update_probe");
      await assert.rejects(
        () => client.query("UPDATE nodaltra_flow_events SET outcome='failed' WHERE event_id=$1",[projectedFlow.rows[0].event_id]),
        error => error.code==='42501'
      ,'the tenant runtime role has no UPDATE privilege on append-only flow event projections');
      await client.query("ROLLBACK TO SAVEPOINT flow_append_only_update_probe");
      await client.query("RELEASE SAVEPOINT flow_append_only_update_probe");
      const demandId='aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeee1';
      await client.query(
        "INSERT INTO nodaltra_agro_demand_requests(buyer_tenant_id,buyer_location_id,demand_id,product_category,product_name,quantity_requested,quantity_unit,destination_state_code,created_by) VALUES('tenant-a','location-a',$1,'vegetables','Tomate',10,'kg','MX-QRO',$2)",
        [demandId,userA]
      );
      const demandFlow=await client.query(
        "SELECT source_system,flow_key,stage_key,outcome FROM nodaltra_flow_events WHERE tenant_id='tenant-a' AND location_id='location-a' AND flow_key='demand_request' AND flow_run_id=(SELECT flow_run_id FROM nodaltra_flow_run_refs WHERE tenant_id='tenant-a' AND location_id='location-a' AND source_system='nodaltra-agro' AND flow_key='demand_request' AND source_ref=$1)",
        [demandId]
      );
      assert.equal(demandFlow.rowCount,1,'Agro demand request creation is projected into an independently scoped process');
      assert.deepEqual(demandFlow.rows[0],{source_system:'nodaltra-agro',flow_key:'demand_request',stage_key:'demand_created',outcome:'waiting'});

      const routeId='aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeee2';
      await client.query(
        "INSERT INTO nodaltra_logistics_routes(tenant_id,location_id,route_id,route_code,status,created_by) VALUES('tenant-a','location-a',$1,'ROUTE-FLOW-CI','planned',$2)",
        [routeId,userA]
      );
      const routeFlow=await client.query(
        "SELECT source_system,flow_key,stage_key,outcome FROM nodaltra_flow_events WHERE tenant_id='tenant-a' AND location_id='location-a' AND flow_key='logistics_route' AND flow_run_id=(SELECT flow_run_id FROM nodaltra_flow_run_refs WHERE tenant_id='tenant-a' AND location_id='location-a' AND source_system='nodaltra-economic-network' AND flow_key='logistics_route' AND source_ref=$1)",
        [routeId]
      );
      assert.equal(routeFlow.rowCount,1,'logistics route creation is projected into an independently scoped process');
      assert.deepEqual(routeFlow.rows[0],{source_system:'nodaltra-economic-network',flow_key:'logistics_route',stage_key:'route_created',outcome:'waiting'});

      const visibleInventory = await client.query('SELECT ingredient_id FROM nodaltra_inventory_items ORDER BY ingredient_id');
      assert.deepEqual(visibleInventory.rows.map(row => row.ingredient_id), ['beans'], 'inventory RLS exposes only the active tenant/location');
      const visibleBalance = await client.query('SELECT quantity::text FROM nodaltra_inventory_balances WHERE ingredient_id=\'beans\'');
      assert.equal(visibleBalance.rows[0].quantity, '1000.000000');
      const visibleInvitations = await client.query('SELECT email FROM nodaltra_invitations');
      assert.deepEqual(visibleInvitations.rows.map(row => row.email), ['new@example.com'], 'invitation RLS exposes only the active tenant');
      const visibleModelProfile = await client.query('SELECT industry_code,revision FROM nodaltra_business_model_profiles');
      assert.deepEqual(visibleModelProfile.rows.map(row => ({industry_code:row.industry_code,revision:row.revision})),[{industry_code:'producer_manufacturer',revision:'1'}],'business model configuration is tenant scoped');
      const visibleModelRevisions = await client.query('SELECT revision FROM nodaltra_business_model_profile_revisions ORDER BY revision');
      assert.deepEqual(visibleModelRevisions.rows.map(row=>row.revision),['1'],'profile history is tenant scoped');
      // Buyer-side creation is scoped to tenant A and the selected location.
      await client.query(
        "INSERT INTO nodaltra_b2b_orders(buyer_tenant_id,buyer_location_id,seller_tenant_id,seller_location_id,order_id,listing_id,status,item_snapshot,quantity,unit_price_minor,total_minor,currency,idempotency_key,created_by) VALUES ('tenant-a','location-a','tenant-b','location-b','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1','99999999-9999-4999-8999-999999999999','submitted',$1::jsonb,2,2000,4000,'MXN','b2b-order-test-key-001',$2)",
        [JSON.stringify({title:"Coffee beans wholesale",unit:"kg"}),userA]
      );
      await client.query(
        "INSERT INTO nodaltra_b2b_order_lines(buyer_tenant_id,buyer_location_id,seller_tenant_id,seller_location_id,order_id,line_id,listing_id,title_snapshot,quantity,unit,unit_price_minor,line_total_minor,currency) VALUES ('tenant-a','location-a','tenant-b','location-b','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1','99999999-9999-4999-8999-999999999999','Coffee beans wholesale',2,'kg',2000,4000,'MXN')"
      );
      const supplierVisible = await client.query("SELECT supplier_id FROM nodaltra_supplier_accounts");
      assert.deepEqual(supplierVisible.rows.map(row=>row.supplier_id),['88888888-8888-4888-8888-888888888888']);
      const publicListingVisible = await client.query("SELECT listing_id FROM nodaltra_b2b_listings WHERE published=true");
      assert.deepEqual(publicListingVisible.rows.map(row=>row.listing_id),['99999999-9999-4999-8999-999999999999'],'published listings are searchable across tenants');
      const buyerOrderVisible = await client.query("SELECT order_id FROM nodaltra_b2b_orders");
      assert.deepEqual(buyerOrderVisible.rows.map(row=>row.order_id),['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1']);
      const buyerLineVisible = await client.query("SELECT line_id FROM nodaltra_b2b_order_lines");
      assert.deepEqual(buyerLineVisible.rows.map(row=>row.line_id),['bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1']);
      // Seller can read the transaction, but cannot modify the buyer's note.
      await client.query("SELECT set_config('app.tenant_id','tenant-b',true),set_config('app.location_id','location-b',true),set_config('app.user_id',$1,true)",[userB]);
      const sellerOrderVisible = await client.query("SELECT order_id FROM nodaltra_b2b_orders");
      assert.deepEqual(sellerOrderVisible.rows.map(row=>row.order_id),['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1']);
      await client.query("UPDATE nodaltra_b2b_orders SET status='accepted',seller_note='Accepted' WHERE order_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'");
      await client.query('SAVEPOINT seller_cannot_edit_buyer_note');
      await assert.rejects(
        () => client.query("UPDATE nodaltra_b2b_orders SET buyer_note='Tampered' WHERE order_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'"),
        error => error.code === '42501'
      );
      await client.query('ROLLBACK TO SAVEPOINT seller_cannot_edit_buyer_note');
      await client.query("SELECT set_config('app.tenant_id','tenant-a',true),set_config('app.location_id','location-a',true),set_config('app.user_id',$1,true)",[userA]);
      await client.query("UPDATE nodaltra_b2b_orders SET status='cancelled',buyer_note='Cancelled by buyer' WHERE order_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'");
      await client.query('SAVEPOINT buyer_cannot_edit_seller_note');
      await assert.rejects(
        () => client.query("UPDATE nodaltra_b2b_orders SET seller_note='Tampered' WHERE order_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'"),
        error => error.code === '42501'
      );
      await client.query('ROLLBACK TO SAVEPOINT buyer_cannot_edit_seller_note');

      await client.query("SELECT set_config('app.tenant_id','tenant-c',true),set_config('app.location_id','location-c',true),set_config('app.user_id',$1,true)",[userA]);
      const unrelatedSuppliers = await client.query("SELECT supplier_id FROM nodaltra_supplier_accounts");
      const unrelatedOrders = await client.query("SELECT order_id FROM nodaltra_b2b_orders");
      const unrelatedLines = await client.query("SELECT line_id FROM nodaltra_b2b_order_lines");
      const unrelatedPublicListings = await client.query("SELECT listing_id FROM nodaltra_b2b_listings WHERE published=true");
      assert.equal(unrelatedSuppliers.rowCount,0,'unrelated tenant cannot read private supplier data');
      assert.equal(unrelatedOrders.rowCount,0,'unrelated tenant cannot read B2B transaction envelopes');
      assert.equal(unrelatedLines.rowCount,0,'unrelated tenant cannot read B2B line snapshots');
      assert.equal(unrelatedPublicListings.rowCount,1,'unrelated tenant can browse only intentionally published listing data');
      await client.query("SELECT set_config('app.tenant_id','tenant-a',true),set_config('app.location_id','location-a',true),set_config('app.user_id',$1,true)",[userA]);
      await client.query('SAVEPOINT tenant_violation');
      await assert.rejects(
        () => client.query("INSERT INTO nodaltra_catalog_items(tenant_id,location_id,item_id,name,price_minor,currency,status,catalog_version) VALUES ('tenant-b','location-b','forbidden','Forbidden',1,'MXN','active','0001')"),
        error => error.code === '42501'
      );
      await client.query('ROLLBACK TO SAVEPOINT tenant_violation');
      await client.query('SAVEPOINT location_violation');
      await assert.rejects(
        () => client.query("INSERT INTO nodaltra_devices(tenant_id,device_id,location_id,status) VALUES ('tenant-a','wrong-location','location-a2','active')"),
        error => error.code === '42501'
      );
      await client.query('ROLLBACK TO SAVEPOINT location_violation');
      await client.query('SAVEPOINT inventory_tenant_violation');
      await assert.rejects(
        () => client.query("INSERT INTO nodaltra_inventory_items(tenant_id,location_id,ingredient_id,sku,name,base_unit) VALUES ('tenant-b','location-b','forbidden','FORBIDDEN','Forbidden','g')"),
        error => error.code === '42501'
      );
      await client.query('ROLLBACK TO SAVEPOINT inventory_tenant_violation');
      await client.query('SAVEPOINT invitation_tenant_violation');
      await assert.rejects(
        () => client.query("INSERT INTO nodaltra_invitations(tenant_id,invitation_id,email,token_hash,role_id,scope_type,scope_id,invited_by,expires_at) VALUES ('tenant-b','88888888-8888-4888-8888-888888888888','other@example.com','bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb','44444444-4444-4444-8444-444444444444','tenant','*',$1,now()+interval '7 days')",[userA]),
        error => error.code === '42501'
      );
      await client.query('ROLLBACK TO SAVEPOINT invitation_tenant_violation');
      await client.query('SAVEPOINT profile_history_immutable');
      await assert.rejects(
        () => client.query("UPDATE nodaltra_business_model_profile_revisions SET profile_json='{}'::jsonb WHERE tenant_id='tenant-a' AND revision=1"),
        error => error.code === '42501'
      );
      await client.query('ROLLBACK TO SAVEPOINT profile_history_immutable');
      await client.query('SAVEPOINT profile_tenant_violation');
      await assert.rejects(
        () => client.query("INSERT INTO nodaltra_business_model_profiles(tenant_id,schema_version,industry_code,organization_structure,revision,profile_json,updated_by) VALUES ('tenant-b',1,'producer_manufacturer','single_location',1,$1::jsonb,$2)",[JSON.stringify(modelProfile),'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa']),
        error => error.code === '42501'
      );
      await client.query('ROLLBACK TO SAVEPOINT profile_tenant_violation');
      await client.query('ROLLBACK');
    } finally { client.release(); }

    // Even the privileged migration owner cannot rewrite historical profile snapshots.
    await assert.rejects(
      () => admin.query("UPDATE nodaltra_business_model_profile_revisions SET profile_json='{}'::jsonb WHERE tenant_id='tenant-a' AND revision=1"),
      error => error.code === '55000'
    );

    await admin.query("INSERT INTO nodaltra_domain_events(event_id,tenant_id,location_id,aggregate_type,aggregate_id,aggregate_version,event_type,actor_id,request_id,payload) VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','tenant-a','location-a','order','order-a',1,'order.created','user-a','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','{}'::jsonb)");
    await admin.query("INSERT INTO nodaltra_domain_events(event_id,tenant_id,location_id,aggregate_type,aggregate_id,aggregate_version,event_type,actor_id,request_id,payload) VALUES ('99999999-9999-4999-8999-999999999999','tenant-a','location-a','order','order-b',1,'order.accept','user-a','cccccccc-cccc-4ccc-8ccc-cccccccccccc','{}'::jsonb)");
    await admin.query("INSERT INTO nodaltra_outbox(event_id,tenant_id,location_id,topic,payload) VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','tenant-a','location-a','order.created','{}'::jsonb)");
    await admin.query("INSERT INTO nodaltra_outbox(event_id,tenant_id,location_id,topic,payload) VALUES ('99999999-9999-4999-8999-999999999999','tenant-a','location-a','order.accept','{}'::jsonb)");
    const dispatchScopes = await app.query("SELECT tenant_id,location_id FROM nodaltra_list_dispatch_scopes(1000)");
    assert.deepEqual(dispatchScopes.rows,[{tenant_id:'tenant-a',location_id:'location-a'}],'runtime dispatcher sees only active scopes with due order.accept events');
    await assert.rejects(() => app.query("SELECT * FROM nodaltra_list_dispatch_scopes(5001)"), error => error.code === '22023');
    await admin.query("UPDATE nodaltra_outbox SET published_at=now() WHERE event_id='99999999-9999-4999-8999-999999999999'");
    // Invitation acceptance is atomic, email-bound, tenant-scoped and single-use.
    const invitedUser = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
    const { acceptInvitation } = await import('../src/invitations.mjs');
    const invitationClient = await app.connect();
    try {
      await invitationClient.query('BEGIN');
            const acceptedInvite = await acceptInvitation(invitationClient, {
        tenantId:'tenant-a', locationId:'location-a', userId:invitedUser,
        email:'new@example.com', displayName:'New teammate', token:inviteToken
      });
      assert.equal(acceptedInvite.accepted,true);
      await invitationClient.query('COMMIT');
    } catch(error) { await invitationClient.query('ROLLBACK'); throw error; }
    finally { invitationClient.release(); }
    // Tenant-scoped member listing and owner-only suspension use narrow SQL functions.
    const memberAdmin = await app.connect();
    try {
      await memberAdmin.query('BEGIN');
      await memberAdmin.query("SELECT set_config('app.user_id',$1,true),set_config('app.tenant_id','tenant-a',true),set_config('app.location_id','location-a',true)",[userA]);
      const memberList = await memberAdmin.query("SELECT * FROM public.nodaltra_list_members($1,$2,$3,true,200)",['tenant-a','location-a',userA]);
      assert.deepEqual(memberList.rows.map(row=>row.email),['a@example.com','new@example.com','reviewer@example.com'],'tenant-wide listing includes the owner, invited member and previously seeded field reviewer exactly once');
      const invitedMember = memberList.rows.find(row=>row.email==='new@example.com');
      assert.ok(invitedMember);
      const suspended = await memberAdmin.query("SELECT public.nodaltra_suspend_member($1,$2,$3,$4) AS membership_id",['tenant-a','location-a',userA,invitedMember.membership_id]);
      assert.equal(suspended.rowCount,1);
      const afterSuspend = await memberAdmin.query("SELECT status FROM public.nodaltra_list_members($1,$2,$3,true,200) WHERE email='new@example.com'",['tenant-a','location-a',userA]);
      assert.equal(afterSuspend.rows[0].status,'suspended');
      await memberAdmin.query('COMMIT');
    } catch(error) { await memberAdmin.query('ROLLBACK'); throw error; }
    finally { memberAdmin.release(); }

    const assignedUser='12121212-1212-4121-8121-121212121212';
    const assignedMembership='13131313-1313-4131-8131-131313131313';
    const assignedRole='14141414-1414-4141-8141-141414141414';
    const assignedBinding='15151515-1515-4151-8151-151515151515';
    const assignmentId='16161616-1616-4161-8161-161616161616';
    await admin.query(
      "INSERT INTO nodaltra_memberships(tenant_id,membership_id,user_id,email,display_name) VALUES ('tenant-a',$1,$2,'field@example.com','Field advisor')",
      [assignedMembership,assignedUser]
    );
    await admin.query(
      "INSERT INTO nodaltra_roles(tenant_id,role_id,code,name,is_system,template_version) VALUES ('tenant-a',$1,'field_advisor','Técnico de campo',true,3)",
      [assignedRole]
    );
    await admin.query(
      "INSERT INTO nodaltra_role_permissions(tenant_id,role_id,permission_code) VALUES ('tenant-a',$1,'field.assigned.read')",
      [assignedRole]
    );
    await admin.query(
      "INSERT INTO nodaltra_membership_role_bindings(tenant_id,binding_id,membership_id,role_id,scope_type,scope_id) VALUES ('tenant-a',$1,$2,$3,'location','location-a')",
      [assignedBinding,assignedMembership,assignedRole]
    );

    const assignmentClient=await app.connect();
    let auditEventId=null;
    try{
      await assignmentClient.query("BEGIN");
      await assignmentClient.query(
        "SELECT set_config('app.user_id',$1,true),set_config('app.tenant_id','tenant-a',true),set_config('app.location_id','location-a',true)",
        [userA]
      );
      const targetPermission=await assignmentClient.query(
        "SELECT public.nodaltra_membership_has_permission('tenant-a','location-a',$1,'field.assigned.read') AS allowed",
        [assignedMembership]
      );
      assert.equal(targetPermission.rows[0].allowed,true,"the assigned membership has the field.assigned.read permission");
      const wrongPermission=await assignmentClient.query(
        "SELECT public.nodaltra_membership_has_permission('tenant-a','location-a',$1,'procurement.assigned.read') AS allowed",
        [assignedMembership]
      );
      assert.equal(wrongPermission.rows[0].allowed,false,"field staff do not inherit procurement assignment access");

      await assignmentClient.query(
        "INSERT INTO public.nodaltra_problem_case_assignments(tenant_id,location_id,assignment_id,problem_case_id,membership_id,work_role,assigned_by_membership_id) VALUES ('tenant-a','location-a',$1,$2,$3,'field_advisor','11111111-1111-4111-8111-111111111111')",
        [assignmentId,problemCaseA,assignedMembership]
      );
      const audit=await assignmentClient.query(
        "INSERT INTO public.nodaltra_security_audit_events(tenant_id,location_id,actor_user_id,actor_membership_id,action,resource_type,resource_id,assignment_id,target_membership_id,metadata) VALUES ('tenant-a','location-a',$1,'11111111-1111-4111-8111-111111111111','assignment.created','problem-case',$2,$3,$4,$5::jsonb) RETURNING event_id",
        [userA,problemCaseA,assignmentId,assignedMembership,JSON.stringify({workRole:"field_advisor"})]
      );
      auditEventId=audit.rows[0].event_id;
      await assignmentClient.query("COMMIT");
    }catch(error){
      try{await assignmentClient.query("ROLLBACK");}catch{}
      throw error;
    }finally{assignmentClient.release();}

    const assignedReader=await app.connect();
    try{
      await assignedReader.query("BEGIN");
      await assignedReader.query(
        "SELECT set_config('app.user_id',$1,true),set_config('app.tenant_id','tenant-a',true),set_config('app.location_id','location-a',true)",
        [assignedUser]
      );
      assert.equal((await assignedReader.query("SELECT assignment_id FROM public.nodaltra_problem_case_assignments WHERE assignment_id=$1",[assignmentId])).rowCount,1,"assigned member can see their own current assignment");
      await assignedReader.query("COMMIT");
    }catch(error){try{await assignedReader.query("ROLLBACK");}catch{}throw error;}
    finally{assignedReader.release();}

    const unassignedReader=await app.connect();
    try{
      await unassignedReader.query("BEGIN");
      await unassignedReader.query(
        "SELECT set_config('app.user_id',$1,true),set_config('app.tenant_id','tenant-a',true),set_config('app.location_id','location-a',true)",
        [userB]
      );
      assert.equal((await unassignedReader.query("SELECT assignment_id FROM public.nodaltra_problem_case_assignments WHERE assignment_id=$1",[assignmentId])).rowCount,0,"an unassigned identity cannot enumerate the assignment");
      await unassignedReader.query("COMMIT");
    }catch(error){try{await unassignedReader.query("ROLLBACK");}catch{}throw error;}
    finally{unassignedReader.release();}

    const auditRls=await admin.query(
      "SELECT c.relrowsecurity,c.relforcerowsecurity,has_table_privilege('nodaltra_app','public.nodaltra_security_audit_events','SELECT') AS app_read,has_table_privilege('nodaltra_app','public.nodaltra_security_audit_events','INSERT') AS app_insert,has_table_privilege('nodaltra_app','public.nodaltra_security_audit_events','UPDATE') AS app_update,has_table_privilege('nodaltra_app','public.nodaltra_security_audit_events','DELETE') AS app_delete,has_table_privilege('nodaltra_app','public.nodaltra_security_audit_events','TRUNCATE') AS app_truncate FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname='nodaltra_security_audit_events'"
    );
    assert.deepEqual(auditRls.rows[0],{relrowsecurity:true,relforcerowsecurity:true,app_read:true,app_insert:true,app_update:false,app_delete:false,app_truncate:false});
    await assert.rejects(
      () => admin.query("UPDATE public.nodaltra_security_audit_events SET action='tampered' WHERE event_id=$1",[auditEventId]),
      error=>error.code==='55000'
    );
    await assert.rejects(
      () => admin.query("DELETE FROM public.nodaltra_security_audit_events WHERE event_id=$1",[auditEventId]),
      error=>error.code==='55000'
    );

    const revokeClient=await app.connect();
    try{
      await revokeClient.query("BEGIN");
      await revokeClient.query(
        "SELECT set_config('app.user_id',$1,true),set_config('app.tenant_id','tenant-a',true),set_config('app.location_id','location-a',true)",
        [userA]
      );
      await revokeClient.query(
        "UPDATE public.nodaltra_problem_case_assignments SET status='revoked',revoked_at=now(),revoked_by_membership_id='11111111-1111-4111-8111-111111111111' WHERE tenant_id='tenant-a' AND location_id='location-a' AND assignment_id=$1",
        [assignmentId]
      );
      await revokeClient.query(
        "INSERT INTO public.nodaltra_security_audit_events(tenant_id,location_id,actor_user_id,actor_membership_id,action,resource_type,resource_id,assignment_id,target_membership_id) VALUES ('tenant-a','location-a',$1,'11111111-1111-4111-8111-111111111111','assignment.revoked','problem-case',$2,$3,$4)",
        [userA,problemCaseA,assignmentId,assignedMembership]
      );
      await revokeClient.query("COMMIT");
    }catch(error){try{await revokeClient.query("ROLLBACK");}catch{}throw error;}
    finally{revokeClient.release();}

    const afterRevocation=await app.connect();
    try{
      await afterRevocation.query("BEGIN");
      await afterRevocation.query(
        "SELECT set_config('app.user_id',$1,true),set_config('app.tenant_id','tenant-a',true),set_config('app.location_id','location-a',true)",
        [assignedUser]
      );
      assert.equal((await afterRevocation.query("SELECT assignment_id FROM public.nodaltra_problem_case_assignments WHERE assignment_id=$1",[assignmentId])).rowCount,0,"revoked assignment is immediately invisible on the next request");
      await afterRevocation.query("COMMIT");
    }catch(error){try{await afterRevocation.query("ROLLBACK");}catch{}throw error;}
    finally{afterRevocation.release();}
    const invitationVerify = await app.connect();
    try {
      await invitationVerify.query('BEGIN');
      await invitationVerify.query("SELECT set_config('app.user_id',$1,true),set_config('app.tenant_id','tenant-a',true),set_config('app.location_id','location-a',true)",[invitedUser]);
      const member = await invitationVerify.query("SELECT membership_id FROM nodaltra_memberships WHERE user_id=$1",[invitedUser]);
      const binding = await invitationVerify.query("SELECT role_id,scope_type,scope_id FROM nodaltra_membership_role_bindings WHERE membership_id=$1",[member.rows[0].membership_id]);
      const accepted = await invitationVerify.query("SELECT accepted_at,accepted_by FROM nodaltra_invitations WHERE invitation_id='77777777-7777-4777-8777-777777777777'");
      await invitationVerify.query('COMMIT');
      assert.equal(member.rowCount,1);
      assert.equal(binding.rowCount,1);
      assert.equal(binding.rows[0].scope_type,'location');
      assert.equal(binding.rows[0].scope_id,'location-a');
      assert.ok(accepted.rows[0].accepted_at);
      assert.equal(accepted.rows[0].accepted_by,invitedUser);
    } finally { invitationVerify.release(); }
    await assert.rejects(async () => {
      const retryClient = await app.connect();
      try {
        await retryClient.query('BEGIN');
        await acceptInvitation(retryClient, {
          tenantId:'tenant-a',locationId:'location-a',userId:invitedUser,
          email:'new@example.com',displayName:'New teammate',token:inviteToken
        });
        await retryClient.query('COMMIT');
      } catch(error) { await retryClient.query('ROLLBACK'); throw error; }
      finally { retryClient.release(); }
    }, { code:'INVITATION_INVALID_OR_EXPIRED' });

    // Inventory deduction occurs at explicit order acceptance and is replay-safe.
    await admin.query("UPDATE nodaltra_catalog_items SET inventory_tracked=true WHERE tenant_id='tenant-a' AND location_id='location-a' AND item_id='sku-a'");
    await admin.query("INSERT INTO nodaltra_orders(tenant_id,location_id,order_id,status,currency,subtotal_minor,total_minor,catalog_snapshot,created_by,device_id) VALUES ('tenant-a','location-a','order-inventory','received','MXN',200,200,'{}'::jsonb,$1,'device-a')",[userA]);
    await admin.query("INSERT INTO nodaltra_order_lines(tenant_id,location_id,order_id,line_number,item_id,quantity,item_name_snapshot,unit_price_minor,line_total_minor,currency,catalog_version) VALUES ('tenant-a','location-a','order-inventory',1,'sku-a',2,'Coffee A',100,200,'MXN','0001')");
    const inventoryContext = { tenantId:'tenant-a', locationId:'location-a', userId:userA };
    const inventoryClient = await app.connect();
    try {
      await inventoryClient.query('BEGIN');
      await inventoryClient.query("SELECT set_config('app.user_id',$1,true),set_config('app.tenant_id','tenant-a',true),set_config('app.location_id','location-a',true)",[userA]);
      const { createOrderAcceptHandler } = await import('../src/order-accept.mjs');
      const { consumeOrderInventory } = await import('../src/inventory.mjs');
      const accepted = await createOrderAcceptHandler()(inventoryClient,{context:inventoryContext,envelope:{aggregateId:'order-inventory',payload:{}}});
      assert.equal(accepted.result.status,'accepted');
      await consumeOrderInventory(inventoryClient,{...inventoryContext,orderId:'order-inventory',lines:[{lineNumber:1,itemId:'sku-a',quantity:2,itemName:'Coffee A'}]});
      await inventoryClient.query('COMMIT');
    } catch(error) { await inventoryClient.query('ROLLBACK'); throw error; }
    finally { inventoryClient.release(); }
    const inventoryVerify = await app.connect();
    try {
      await inventoryVerify.query('BEGIN');
      await inventoryVerify.query("SELECT set_config('app.tenant_id','tenant-a',true),set_config('app.location_id','location-a',true)");
      const balance = await inventoryVerify.query("SELECT quantity::text FROM nodaltra_inventory_balances WHERE ingredient_id='beans'");
      const consumption = await inventoryVerify.query("SELECT quantity_delta::text,source_product_id,source_recipe_version FROM nodaltra_inventory_movements WHERE reference_id='order-inventory' AND movement_type='order_consumption'");
      await inventoryVerify.query('COMMIT');
      assert.equal(balance.rows[0].quantity,'964.000000','two accepted products consume 36 grams once');
      assert.equal(consumption.rowCount,1,'retry does not append a second consumption movement');
      assert.equal(consumption.rows[0].quantity_delta,'-36.000000');
      assert.equal(consumption.rows[0].source_product_id,'sku-a');
      assert.equal(consumption.rows[0].source_recipe_version,1);
    } finally { inventoryVerify.release(); }
    // Cancelling a queued kitchen ticket atomically restores the exact consumed recipe quantities.
    const ticketId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
    await admin.query("INSERT INTO nodaltra_kitchen_tickets(tenant_id,location_id,ticket_id,source_order_id,status,accepted_at) VALUES ('tenant-a','location-a',$1,'order-inventory','queued',now())",[ticketId]);
    const cancelClient = await app.connect();
    try {
      await cancelClient.query('BEGIN');
      await cancelClient.query("SELECT set_config('app.user_id',$1,true),set_config('app.tenant_id','tenant-a',true),set_config('app.location_id','location-a',true)",[userA]);
      const { createKitchenTicketLifecycleHandler } = await import('../src/kitchen-ticket-lifecycle.mjs');
      const cancelled = await createKitchenTicketLifecycleHandler()(cancelClient,{
        context:inventoryContext,
        envelope:{aggregateId:ticketId,commandType:'kitchen.ticket.cancel',payload:{},requestId:'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'}
      });
      assert.equal(cancelled.result.status,'cancelled');
      assert.equal(cancelled.result.inventoryMovementsReversed,1);
      await cancelClient.query('COMMIT');
    } catch(error) { await cancelClient.query('ROLLBACK'); throw error; }
    finally { cancelClient.release(); }
    const cancellationVerify = await app.connect();
    try {
      await cancellationVerify.query('BEGIN');
      await cancellationVerify.query("SELECT set_config('app.user_id',$1,true),set_config('app.tenant_id','tenant-a',true),set_config('app.location_id','location-a',true)",[userA]);
      const restoredBalance = await cancellationVerify.query("SELECT quantity::text FROM nodaltra_inventory_balances WHERE ingredient_id='beans'");
      const reversal = await cancellationVerify.query("SELECT quantity_delta::text,source_product_id,source_recipe_version FROM nodaltra_inventory_movements WHERE reference_type='order_cancel' AND reference_id='order-inventory'");
      const cancelledOrder = await cancellationVerify.query("SELECT status FROM nodaltra_orders WHERE order_id='order-inventory'");
      await cancellationVerify.query('COMMIT');
      assert.equal(restoredBalance.rows[0].quantity,'1000.000000');
      assert.equal(reversal.rowCount,1);
      assert.equal(reversal.rows[0].quantity_delta,'36.000000');
      assert.equal(reversal.rows[0].source_product_id,'sku-a');
      assert.equal(reversal.rows[0].source_recipe_version,1);
      assert.equal(cancelledOrder.rows[0].status,'cancelled');
    } finally { cancellationVerify.release(); }
    const { claimOutboxBatch, markOutboxPublished } = await import('../src/outbox-publisher.mjs');
    const workerA = await claimOutboxBatch(app, { context: { tenantId: 'tenant-a', locationId: 'location-a' }, workerId: 'worker-a', limit: 5, leaseSeconds: 30 });
    assert.equal(workerA.length, 1);
    assert.equal(workerA[0].eventId, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
    const workerB = await claimOutboxBatch(app, { context: { tenantId: 'tenant-a', locationId: 'location-a' }, workerId: 'worker-b', limit: 5, leaseSeconds: 30 });
    assert.equal(workerB.length, 0, 'second worker cannot claim an active lease');
    await admin.query("UPDATE nodaltra_outbox SET locked_until=now()-interval '1 second' WHERE event_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'");
    const reclaimed = await claimOutboxBatch(app, { context: { tenantId: 'tenant-a', locationId: 'location-a' }, workerId: 'worker-a', limit: 5, leaseSeconds: 30 });
    assert.equal(reclaimed.length, 1, 'expired lease can be reclaimed');
    assert.notEqual(reclaimed[0].leaseToken, workerA[0].leaseToken, 'reclaim receives a new fencing token even for the same worker id');
    await assert.rejects(() => markOutboxPublished(app, { context: { tenantId: 'tenant-a', locationId: 'location-a' }, eventId: workerA[0].eventId, workerId: 'worker-a', leaseToken: workerA[0].leaseToken }), { code: 'OUTBOX_LEASE_LOST' });
    await markOutboxPublished(app, { context: { tenantId: 'tenant-a', locationId: 'location-a' }, eventId: reclaimed[0].eventId, workerId: 'worker-a', leaseToken: reclaimed[0].leaseToken });
    const { consumeEventOnce } = await import('../src/consumer-inbox.mjs');
    const inboxEvent = { eventId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', type: 'order.created', data: { orderId: 'order-a' } };
    const inboxContext = { tenantId: 'tenant-a', locationId: 'location-a' };
    const applyInboxProjection = async (tx, payload, scope) => {
      await tx.query(`
        INSERT INTO nodaltra_aggregate_versions(tenant_id,location_id,aggregate_type,aggregate_id,version)
        VALUES($1,$2,'order',$3,1)
        ON CONFLICT(tenant_id,location_id,aggregate_type,aggregate_id)
        DO UPDATE SET version=nodaltra_aggregate_versions.version+1
      `, [scope.tenantId, scope.locationId, payload.data.orderId]);
    };
    const firstConsume = await consumeEventOnce(app, { context: inboxContext, consumerName: 'order.projection', eventId: inboxEvent.eventId, event: inboxEvent, handle: applyInboxProjection });
    const duplicateConsume = await consumeEventOnce(app, { context: inboxContext, consumerName: 'order.projection', eventId: inboxEvent.eventId, event: inboxEvent, handle: applyInboxProjection });
    assert.equal(firstConsume.duplicate, false);
    assert.equal(duplicateConsume.duplicate, true);
    const projectionClient = await app.connect();
    let projection;
    try {
      await projectionClient.query('BEGIN');
      await projectionClient.query("SELECT set_config('app.tenant_id','tenant-a',true),set_config('app.location_id','location-a',true)");
      projection = await projectionClient.query("SELECT version FROM nodaltra_aggregate_versions WHERE tenant_id='tenant-a' AND location_id='location-a' AND aggregate_type='order' AND aggregate_id='order-a'");
      await projectionClient.query('COMMIT');
    } finally { projectionClient.release(); }
    assert.equal(projection.rows[0].version, '1', 'duplicate delivery does not repeat transactional projection side effects');
    await assert.rejects(() => consumeEventOnce(app, { context: inboxContext, consumerName: 'order.projection', eventId: inboxEvent.eventId, event: { ...inboxEvent, data: { orderId: 'tampered' } }, handle: applyInboxProjection }), { code: 'INBOX_EVENT_MISMATCH' });

    // Cross-tenant B2B orders reserve a real production lot atomically.
        const sellerUnit='10000000-0000-4000-8000-000000000001';
        const lotId='20000000-0000-4000-8000-000000000001';
        const listingId='30000000-0000-4000-8000-000000000001';
        const offerId='40000000-0000-4000-8000-000000000001';
        const demandId='50000000-0000-4000-8000-000000000001';
        const matchId='60000000-0000-4000-8000-000000000001';
        await admin.query(
          "UPDATE nodaltra_business_model_profiles SET industry_code='crop_producer',profile_json=$1::jsonb,updated_by=$2,updated_at=now() WHERE tenant_id='tenant-a'",
          [JSON.stringify({schemaVersion:1,industryCode:'crop_producer',organizationStructure:'single_location',enabledModules:['identity_access','agro_production','agro_marketplace','agro_traceability','b2b_network'],settings:{currencyCode:'MXN',timeZone:'America/Mexico_City',channels:['wholesale'],inventoryMode:'none'}}),userA]
        );
        await admin.query(
          "INSERT INTO nodaltra_agro_production_units(tenant_id,location_id,production_unit_id,code,name,unit_type,state_code,state_name,municipality_code,municipality_name,created_by) VALUES ('tenant-b','location-b',$1,'FARM-01','Rancho B','farm','MX-QRO','Querétaro','22-014','Querétaro',$2)",
          [sellerUnit,userB]
        );
        await admin.query(
          "INSERT INTO nodaltra_agro_lots(tenant_id,location_id,production_lot_id,production_unit_id,lot_code,product_category,product_code,product_name,quantity_produced,quantity_available,quantity_unit,currency,state_code,municipality_code,municipality_name,created_by) VALUES ('tenant-b','location-b',$1,$2,'TOM-LOT-01','crop','tomato','Tomate',100,100,'kg','MXN','MX-QRO','22-014','Querétaro',$3)",
          [lotId,sellerUnit,userB]
        );
        await admin.query(
          "INSERT INTO nodaltra_b2b_listings(tenant_id,location_id,listing_id,title,description,category,unit,price_minor,currency,minimum_quantity,available_quantity,region,status,published,created_by) VALUES ('tenant-b','location-b',$1,'Tomate','Tomate de lote trazable','crop','kg',2000,'MXN',10,100,'Querétaro','active',true,$2)",
          [listingId,userB]
        );
        await admin.query(
          "INSERT INTO nodaltra_agro_supply_offers(seller_tenant_id,seller_location_id,supply_offer_id,production_lot_id,listing_id,product_category,product_code,product_name,quantity_offered,quantity_available,minimum_quantity,quantity_unit,price_minor,currency,state_code,municipality_code,municipality_name,quality_status,status) VALUES ('tenant-b','location-b',$1,$2,$3,'crop','tomato','Tomate',100,100,10,'kg',2000,'MXN','MX-QRO','22-014','Querétaro','verified','published')",
          [offerId,lotId,listingId]
        );
        await admin.query("UPDATE nodaltra_agro_lots SET quality_status='verified' WHERE tenant_id='tenant-b' AND location_id='location-b' AND production_lot_id=$1",[lotId]);
        const qualityCheckId='80000000-0000-4000-8000-000000000001';
        const qualityResults={schemaVersion:1,attributes:[{code:'moisture_pct',value:12,unit:'%',evidenceType:'laboratory_test',method:'Humedad gravimétrica',evidenceRef:'LAB-QRO-2026-001',observedAt:'2026-12-29T09:00:00Z'}]};
        await admin.query(
          "INSERT INTO nodaltra_agro_quality_checks(tenant_id,location_id,quality_check_id,production_lot_id,check_type,status,checked_by,method,results,evidence,notes) VALUES('tenant-b','location-b',$1,$2,'grain_quality','passed',$3,'Humedad gravimétrica',$4::jsonb,$5::jsonb,'private internal note')",
          [qualityCheckId,lotId,userB,JSON.stringify(qualityResults),JSON.stringify([{reference:'LAB-QRO-2026-001',type:'laboratory_test'}])]
        );
        const publicQualityAnon = await admin.connect();
        try {
          await publicQualityAnon.query("BEGIN");
          await publicQualityAnon.query("SET LOCAL ROLE anon");
          const visibleQuality = await publicQualityAnon.query(
            "SELECT quality_check_status,quality_attributes FROM public.nodaltra_agro_public_quality_evidence WHERE public_ref=md5('nodaltra-agro-public-quality-v1:'||$1::text)",
            [offerId]
          );
          assert.equal(visibleQuality.rowCount,1,'anonymous buyer can read quality evidence only for the published offer');
          assert.deepEqual(visibleQuality.rows[0].quality_attributes,qualityResults.attributes);
          await publicQualityAnon.query("ROLLBACK");
        } catch (error) {
          try { await publicQualityAnon.query("ROLLBACK"); } catch {}
          throw error;
        } finally {
          publicQualityAnon.release();
        }
        const publicQuality = await admin.query(
          "SELECT public_ref,quality_check_status,lot_quality_status,quality_attributes FROM public.nodaltra_agro_public_quality_evidence WHERE public_ref=md5('nodaltra-agro-public-quality-v1:'||$1::text)",
          [offerId]
        );
        assert.equal(publicQuality.rowCount,1,'published offer exposes minimal passed quality measurements');
        assert.equal(publicQuality.rows[0].quality_check_status,'passed');
        assert.equal(publicQuality.rows[0].lot_quality_status,'verified');
        assert.deepEqual(publicQuality.rows[0].quality_attributes,qualityResults.attributes);

        await admin.query(
          "INSERT INTO nodaltra_agro_demand_requests(buyer_tenant_id,buyer_location_id,demand_id,product_category,product_code,product_name,quantity_requested,quantity_unit,target_price_minor,currency,destination_state_code,destination_municipality_code,destination_municipality_name,visibility,created_by) VALUES ('tenant-a','location-a',$1,'crop','tomato','Tomate',50,'kg',2500,'MXN','MX-QRO','22-014','Querétaro','private',$2)",
          [demandId,userA]
        );
        await admin.query(
          "INSERT INTO nodaltra_agro_matches(buyer_tenant_id,buyer_location_id,match_id,demand_id,seller_tenant_id,seller_location_id,supply_offer_id,match_score,score_breakdown,status) VALUES ('tenant-a','location-a',$1,$2,'tenant-b','location-b',$3,100,'{\"product\":40,\"region\":25,\"price\":15,\"quantity\":10,\"delivery\":10}'::jsonb,'suggested')",
          [matchId,demandId,offerId]
        );
        const insertB2bOrder = async (orderId,key,quantity) => {
          const client=await app.connect();
          try {
            await client.query('BEGIN');
            await client.query("SELECT set_config('app.user_id',$1,true),set_config('app.tenant_id','tenant-a',true),set_config('app.location_id','location-a',true)",[userA]);
            await client.query(
              "INSERT INTO nodaltra_b2b_orders(buyer_tenant_id,buyer_location_id,seller_tenant_id,seller_location_id,order_id,listing_id,status,item_snapshot,quantity,unit_price_minor,total_minor,currency,idempotency_key,created_by) VALUES ('tenant-a','location-a','tenant-b','location-b',$1,$2,'submitted','{\"title\":\"Tomate\",\"unit\":\"kg\"}'::jsonb,$3,2000,$4,'MXN',$5,$6)",
              [orderId,listingId,quantity,Math.round(Number(quantity)*2000),key,userA]
            );
            await client.query('COMMIT');
          } catch(error) { await client.query('ROLLBACK'); throw error; }
          finally { client.release(); }
        };
        await insertB2bOrder('70000000-0000-4000-8000-000000000001','agro-order-001',10);
        const reservationClient = await app.connect();
        let reservationId;
        try {
          await reservationClient.query('BEGIN');
          await reservationClient.query("SELECT set_config('app.user_id',$1,true),set_config('app.tenant_id','tenant-a',true),set_config('app.location_id','location-a',true)",[userA]);
          const reserved = await reservationClient.query(
            "SELECT public.nodaltra_agro_reserve_order('tenant-a','location-a',$1,$2,10,$3,$4) AS reservation_id",
            ['70000000-0000-4000-8000-000000000001',listingId,demandId,matchId]
          );
          reservationId=reserved.rows[0].reservation_id;
          await reservationClient.query('COMMIT');
        } catch(error) { await reservationClient.query('ROLLBACK'); throw error; }
        finally { reservationClient.release(); }
        let reservedState = await admin.query(
          "SELECT l.quantity_available::text AS lot_available,l.quantity_reserved::text AS lot_reserved,o.quantity_available::text AS offer_available,b.available_quantity::text AS listing_available,d.quantity_committed::text AS demand_committed,m.status AS match_status,r.status AS reservation_status FROM nodaltra_agro_lots l JOIN nodaltra_agro_supply_offers o ON o.supply_offer_id=$1 JOIN nodaltra_b2b_listings b ON b.listing_id=$2 JOIN nodaltra_agro_demand_requests d ON d.demand_id=$3 JOIN nodaltra_agro_matches m ON m.match_id=$4 JOIN nodaltra_agro_order_reservations r ON r.reservation_id=$5 WHERE l.production_lot_id=$6",
          [offerId,listingId,demandId,matchId,reservationId,lotId]
        );
        assert.deepEqual(reservedState.rows[0],{lot_available:'90.000000',lot_reserved:'10.000000',offer_available:'90.000000',listing_available:'90.000000',demand_committed:'10.000000',match_status:'ordered',reservation_status:'reserved'});
        const cancelOrderClient = await app.connect();
        try {
          await cancelOrderClient.query('BEGIN');
          await cancelOrderClient.query("SELECT set_config('app.user_id',$1,true),set_config('app.tenant_id','tenant-a',true),set_config('app.location_id','location-a',true)",[userA]);
          await cancelOrderClient.query("UPDATE nodaltra_b2b_orders SET status='cancelled' WHERE buyer_tenant_id='tenant-a' AND buyer_location_id='location-a' AND order_id='70000000-0000-4000-8000-000000000001'");
          await cancelOrderClient.query('COMMIT');
        } catch(error) { await cancelOrderClient.query('ROLLBACK'); throw error; }
        finally { cancelOrderClient.release(); }
        const releaseClient=await app.connect();
        try{
          await releaseClient.query('BEGIN');
          await releaseClient.query("SELECT set_config('app.user_id',$1,true),set_config('app.tenant_id','tenant-a',true),set_config('app.location_id','location-a',true)",[userA]);
          const released=await releaseClient.query("SELECT public.nodaltra_agro_apply_order_transition('tenant-a','location-a',$1) AS result",['70000000-0000-4000-8000-000000000001']);
          assert.equal(released.rows[0].result,'released');
          await releaseClient.query('COMMIT');
        }catch(error){await releaseClient.query('ROLLBACK');throw error;}
        finally{releaseClient.release();}
        const afterRelease=await admin.query(
          "SELECT l.quantity_available::text AS lot_available,l.quantity_reserved::text AS lot_reserved,o.quantity_available::text AS offer_available,b.available_quantity::text AS listing_available,d.quantity_committed::text AS demand_committed,m.status AS match_status,r.status AS reservation_status FROM nodaltra_agro_lots l JOIN nodaltra_agro_supply_offers o ON o.supply_offer_id=$1 JOIN nodaltra_b2b_listings b ON b.listing_id=$2 JOIN nodaltra_agro_demand_requests d ON d.demand_id=$3 JOIN nodaltra_agro_matches m ON m.match_id=$4 JOIN nodaltra_agro_order_reservations r ON r.reservation_id=$5 WHERE l.production_lot_id=$6",
          [offerId,listingId,demandId,matchId,reservationId,lotId]
        );
        assert.deepEqual(afterRelease.rows[0],{lot_available:'100.000000',lot_reserved:'0.000000',offer_available:'100.000000',listing_available:'100.000000',demand_committed:'0.000000',match_status:'suggested',reservation_status:'released'});
        await insertB2bOrder('70000000-0000-4000-8000-000000000002','agro-order-002',10);
        const secondReservation=await app.connect();
        let reservationTwo;
        try{
          await secondReservation.query('BEGIN');
          await secondReservation.query("SELECT set_config('app.user_id',$1,true),set_config('app.tenant_id','tenant-a',true),set_config('app.location_id','location-a',true)",[userA]);
          reservationTwo=(await secondReservation.query("SELECT public.nodaltra_agro_reserve_order('tenant-a','location-a',$1,$2,10,$3,$4) AS reservation_id",['70000000-0000-4000-8000-000000000002',listingId,demandId,matchId])).rows[0].reservation_id;
          await secondReservation.query('COMMIT');
        }catch(error){await secondReservation.query('ROLLBACK');throw error;}
        finally{secondReservation.release();}
        const sellerAcceptClient = await app.connect();
        try {
          await sellerAcceptClient.query('BEGIN');
          await sellerAcceptClient.query("SELECT set_config('app.user_id',$1,true),set_config('app.tenant_id','tenant-b',true),set_config('app.location_id','location-b',true)",[userB]);
          const accepted=await sellerAcceptClient.query(
            "UPDATE nodaltra_b2b_orders SET status='accepted',decided_by=$1,decided_at=now() WHERE buyer_tenant_id='tenant-a' AND buyer_location_id='location-a' AND order_id='70000000-0000-4000-8000-000000000002' RETURNING status,seller_tenant_id,seller_location_id",
            [userB]
          );
          assert.equal(accepted.rowCount,1,'Seller tenant/location must be allowed to accept its bilateral order.');
          assert.equal(accepted.rows[0].status,'accepted');
          const reservationState=await sellerAcceptClient.query(
            "SELECT r.status AS reservation_status,o.status AS order_status FROM nodaltra_agro_order_reservations r JOIN nodaltra_b2b_orders o ON o.buyer_tenant_id=r.buyer_tenant_id AND o.buyer_location_id=r.buyer_location_id AND o.order_id=r.order_id WHERE r.buyer_tenant_id='tenant-a' AND r.buyer_location_id='location-a' AND r.order_id='70000000-0000-4000-8000-000000000002' AND r.reservation_id=$1",
            [reservationTwo]
          );
          assert.deepEqual(reservationState.rows,[{reservation_status:'reserved',order_status:'accepted'}]);
          await sellerAcceptClient.query('COMMIT');
        } catch(error) { await sellerAcceptClient.query('ROLLBACK'); throw error; }
        finally { sellerAcceptClient.release(); }
    
        const shipmentId='80000000-0000-4000-8000-000000000001';
        const shipmentClient=await app.connect();
        try {
          await shipmentClient.query('BEGIN');
          await shipmentClient.query("SELECT set_config('app.user_id',$1,true),set_config('app.tenant_id','tenant-b',true),set_config('app.location_id','location-b',true)",[userB]);
          await shipmentClient.query(
            "INSERT INTO nodaltra_shipments(tenant_id,location_id,shipment_id,source_type,source_id,direction,status,tracking_number,recipient_name,address_snapshot,idempotency_key,created_by) VALUES('tenant-b','location-b',$1,'b2b_order','70000000-0000-4000-8000-000000000002','outbound','ready','NOD-TRACK-002','Buyer A','{\"address\":\"Destino comprador\",\"city\":\"Queretaro\"}'::jsonb,'shipment-agro-0002',$2)",
            [shipmentId,userB]
          );
          const reservationBeforeFulfillment=await shipmentClient.query(
            "SELECT r.status AS reservation_status,o.status AS order_status,r.seller_tenant_id,r.seller_location_id,r.production_lot_id::text AS production_lot_id,r.quantity::text AS reserved_quantity,l.product_name,l.lot_code,l.quantity_unit FROM nodaltra_agro_order_reservations r JOIN nodaltra_b2b_orders o ON o.buyer_tenant_id=r.buyer_tenant_id AND o.buyer_location_id=r.buyer_location_id AND o.order_id=r.order_id JOIN nodaltra_agro_lots l ON l.tenant_id=r.seller_tenant_id AND l.location_id=r.seller_location_id AND l.production_lot_id=r.production_lot_id WHERE r.buyer_tenant_id='tenant-a' AND r.buyer_location_id='location-a' AND r.order_id='70000000-0000-4000-8000-000000000002' AND r.reservation_id=$1",
            [reservationTwo]
          );
          const reservationSnapshot=reservationBeforeFulfillment.rows[0];
          assert.equal(reservationSnapshot?.reservation_status,'reserved');
          assert.equal(reservationSnapshot?.order_status,'accepted');
          assert.equal(reservationSnapshot?.seller_tenant_id,'tenant-b');
          assert.equal(reservationSnapshot?.seller_location_id,'location-b');
          assert.equal(Number(reservationSnapshot?.reserved_quantity),10);
          assert.ok(reservationSnapshot?.production_lot_id,'The reservation must identify its canonical production lot.');
          await shipmentClient.query(
            "INSERT INTO nodaltra_agro_fulfillments(seller_tenant_id,seller_location_id,fulfillment_id,buyer_tenant_id,buyer_location_id,order_id,reservation_id,production_lot_id,shipment_id,product_name,lot_code,quantity,quantity_unit,tracking_number,idempotency_key,created_by) VALUES('tenant-b','location-b',$1,'tenant-a','location-a','70000000-0000-4000-8000-000000000002',$2,$3,$4,$5,$6,10,$7,'NOD-TRACK-002','fulfillment-agro-0002',$8)",
            ['90000000-0000-4000-8000-000000000001',reservationTwo,reservationSnapshot.production_lot_id,shipmentId,reservationSnapshot.product_name,reservationSnapshot.lot_code,reservationSnapshot.quantity_unit,userB]
          );
          await shipmentClient.query('COMMIT');
        } catch(error) { await shipmentClient.query('ROLLBACK'); throw error; }
        finally { shipmentClient.release(); }
    
        const buyerFulfillmentClient=await app.connect();
        try {
          await buyerFulfillmentClient.query('BEGIN');
          await buyerFulfillmentClient.query("SELECT set_config('app.user_id',$1,true),set_config('app.tenant_id','tenant-a',true),set_config('app.location_id','location-a',true)",[userA]);
          const visible=await buyerFulfillmentClient.query("SELECT status,tracking_number FROM nodaltra_agro_fulfillments WHERE order_id='70000000-0000-4000-8000-000000000002'");
          assert.deepEqual(visible.rows,[{status:'ready',tracking_number:'NOD-TRACK-002'}]);
          const forbidden=await buyerFulfillmentClient.query("UPDATE nodaltra_agro_fulfillments SET status='delivered' WHERE order_id='70000000-0000-4000-8000-000000000002' RETURNING fulfillment_id");
          assert.equal(forbidden.rowCount,0,'buyer may read fulfillment but only seller logistics may advance shipment status');
          await buyerFulfillmentClient.query('COMMIT');
        } catch(error) { await buyerFulfillmentClient.query('ROLLBACK'); throw error; }
        finally { buyerFulfillmentClient.release(); }
    
        const sellerProgressClient = await app.connect();
        try {
          await sellerProgressClient.query('BEGIN');
          await sellerProgressClient.query("SELECT set_config('app.user_id',$1,true),set_config('app.tenant_id','tenant-b',true),set_config('app.location_id','location-b',true)",[userB]);
          for (const status of ['processing','ready','dispatched','delivered']) {
            await sellerProgressClient.query(
              "UPDATE nodaltra_b2b_orders SET status=$1 WHERE buyer_tenant_id='tenant-a' AND buyer_location_id='location-a' AND order_id='70000000-0000-4000-8000-000000000002'",
              [status]
            );
          }
          for (const status of ['dispatched','in_transit','delivered']) {
            await sellerProgressClient.query(
              "UPDATE nodaltra_shipments SET status=$1,updated_at=now() WHERE tenant_id='tenant-b' AND location_id='location-b' AND shipment_id=$2",
              [status,shipmentId]
            );
          }
          await sellerProgressClient.query('COMMIT');
        } catch(error) { await sellerProgressClient.query('ROLLBACK'); throw error; }
        finally { sellerProgressClient.release(); }
    
        const completeOrderClient = await app.connect();
        try {
          await completeOrderClient.query('BEGIN');
          await completeOrderClient.query("SELECT set_config('app.user_id',$1,true),set_config('app.tenant_id','tenant-a',true),set_config('app.location_id','location-a',true)",[userA]);
          await completeOrderClient.query("UPDATE nodaltra_b2b_orders SET status='completed' WHERE buyer_tenant_id='tenant-a' AND buyer_location_id='location-a' AND order_id='70000000-0000-4000-8000-000000000002'");
          await completeOrderClient.query('COMMIT');
        } catch(error) { await completeOrderClient.query('ROLLBACK'); throw error; }
        finally { completeOrderClient.release(); }
        const completeClient=await app.connect();
        try{
          await completeClient.query('BEGIN');
          await completeClient.query("SELECT set_config('app.user_id',$1,true),set_config('app.tenant_id','tenant-a',true),set_config('app.location_id','location-a',true)",[userA]);
          const completed=await completeClient.query("SELECT public.nodaltra_agro_apply_order_transition('tenant-a','location-a',$1) AS result",['70000000-0000-4000-8000-000000000002']);
          assert.equal(completed.rows[0].result,'fulfilled');
          await completeClient.query('COMMIT');
        }catch(error){await completeClient.query('ROLLBACK');throw error;}
        finally{completeClient.release();}
        const settled=await admin.query("SELECT quantity_available::text AS available,quantity_reserved::text AS reserved,quantity_sold::text AS sold FROM nodaltra_agro_lots WHERE production_lot_id=$1",[lotId]);
        assert.deepEqual(settled.rows[0],{available:'90.000000',reserved:'0.000000',sold:'10.000000'});
        const fulfilled=await admin.query("SELECT status,tracking_number FROM nodaltra_agro_fulfillments WHERE order_id='70000000-0000-4000-8000-000000000002'");
        assert.deepEqual(fulfilled.rows,[{status:'delivered',tracking_number:'NOD-TRACK-002'}]);
        await insertB2bOrder('70000000-0000-4000-8000-000000000003','agro-order-003',100);
        const overflow=await app.connect();
        try{
          await overflow.query('BEGIN');
          await overflow.query("SELECT set_config('app.user_id',$1,true),set_config('app.tenant_id','tenant-a',true),set_config('app.location_id','location-a',true)",[userA]);
          await assert.rejects(
            () => overflow.query("SELECT public.nodaltra_agro_reserve_order('tenant-a','location-a',$1,$2,100,$3,NULL)",['70000000-0000-4000-8000-000000000003',listingId,demandId]),
            error=>error.code==='23514'
          );
          await overflow.query('ROLLBACK');
        }catch(error){try{await overflow.query('ROLLBACK');}catch{} throw error;}
        finally{overflow.release();}
        const noOversell=await admin.query("SELECT quantity_available::text AS available,quantity_reserved::text AS reserved,quantity_sold::text AS sold FROM nodaltra_agro_lots WHERE production_lot_id=$1",[lotId]);
        assert.deepEqual(noOversell.rows[0],{available:'90.000000',reserved:'0.000000',sold:'10.000000'});
    
        // Operational livestock proof: tenant/location scope, append-only event records
        // and transactional headcount changes after mortality, birth and transfer.
        const herdUnitA='11000000-0000-4000-8000-000000000001';
        const herdUnitB='11000000-0000-4000-8000-000000000002';
        const herdA='12000000-0000-4000-8000-000000000001';
        const herdB='12000000-0000-4000-8000-000000000002';
        await admin.query(
          "INSERT INTO nodaltra_agro_production_units(tenant_id,location_id,production_unit_id,code,name,unit_type,state_code,state_name,municipality_code,municipality_name,created_by) VALUES('tenant-a','location-a',$1,'RANCH-A','Hato A','ranch','MX-QRO','Querétaro','22-014','Querétaro',$3),('tenant-a','location-a',$2,'RANCH-B','Hato B','ranch','MX-QRO','Querétaro','22-014','Querétaro',$3)",
          [herdUnitA,herdUnitB,userA]
        );
        const livestockClient=await app.connect();
        try{
          await livestockClient.query('BEGIN');
          await livestockClient.query("SELECT set_config('app.user_id',$1,true),set_config('app.tenant_id','tenant-a',true),set_config('app.location_id','location-a',true)",[userA]);
          await livestockClient.query(
            "INSERT INTO nodaltra_agro_herd_batches(tenant_id,location_id,herd_batch_id,production_unit_id,batch_code,species_code,species_name,breed_or_line,production_purpose,animal_count,opening_animal_count,average_live_weight_kg,started_on,created_by) VALUES('tenant-a','location-a',$1,$2,'HERD-A','BOVINE','Bovino','Angus','meat',12,12,270,'2026-12-01',$3),('tenant-a','location-a',$4,$5,'HERD-B','BOVINE','Bovino','Angus','meat',0,0,NULL,'2026-12-01',$3)",
            [herdA,herdUnitA,userA,herdB,herdUnitB]
          );
          await livestockClient.query(
            "INSERT INTO nodaltra_agro_livestock_health_events(tenant_id,location_id,health_event_id,herd_batch_id,event_type,animals_affected,severity,occurred_at,idempotency_key,actor_id) VALUES('tenant-a','location-a','14000000-0000-4000-8000-000000000001',$1,'mortality',2,'high','2026-12-20T09:00:00Z','livestock-mortality-a1',$2)",
            [herdA,userA]
          );
          await livestockClient.query("UPDATE nodaltra_agro_herd_batches SET animal_count=animal_count-2 WHERE tenant_id='tenant-a' AND location_id='location-a' AND herd_batch_id=$1",[herdA]);
          await livestockClient.query(
            "INSERT INTO nodaltra_agro_livestock_feed_records(tenant_id,location_id,feed_record_id,herd_batch_id,feed_type,quantity,quantity_unit,cost_minor,currency,fed_at,idempotency_key,actor_id) VALUES('tenant-a','location-a','15000000-0000-4000-8000-000000000001',$1,'Forraje',40,'kg',120000,'MXN','2026-12-21T12:00:00Z','livestock-feed-a1',$2)",
            [herdA,userA]
          );
          const costEntryId='18000000-0000-4000-8000-000000000001';
          const costAllocationId='19000000-0000-4000-8000-000000000001';
          const costReversalId='1a000000-0000-4000-8000-000000000001';
          const costReversalAllocationId='1b000000-0000-4000-8000-000000000001';
          await livestockClient.query(
            "INSERT INTO public.nodaltra_agro_cost_entries(tenant_id,location_id,cost_entry_id,domain,cost_code,record_basis,recognition_basis,incurred_at,quantity,quantity_unit,amount_minor,currency,source_type,source_id,source_component,evidence_status,evidence,idempotency_key,request_sha256,actor_id) VALUES('tenant-a','location-a',$1,'livestock','feed','actual','consumed_input','2026-12-21T12:00:00Z',40,'kg',120000,'MXN','manual','integration-feed-cost-001','primary','documented','[]'::jsonb,'integration:cost:entry:001',$2,$3)",
            [costEntryId,'a'.repeat(64),userA]
          );
          const visibleCostEntries=await livestockClient.query(
            "SELECT count(*)::integer AS count FROM public.nodaltra_agro_cost_entries WHERE tenant_id='tenant-a' AND location_id='location-a'"
          );
          assert.equal(visibleCostEntries.rows[0].count,1,'cost ledger reads stay within the active tenant/location');
          const otherTenantCosts=await livestockClient.query(
            "SELECT count(*)::integer AS count FROM public.nodaltra_agro_cost_entries WHERE tenant_id='tenant-b'"
          );
          assert.equal(otherTenantCosts.rows[0].count,0,'RLS prevents cost visibility across tenants');
          await livestockClient.query(
            "INSERT INTO public.nodaltra_agro_cost_allocations(tenant_id,location_id,allocation_id,cost_entry_id,target_type,herd_batch_id,allocated_amount_minor,allocation_method,idempotency_key,request_sha256,actor_id) VALUES('tenant-a','location-a',$1,$2,'herd_batch',$3,70000,'direct','integration:cost:alloc:001',$4,$5)",
            [costAllocationId,costEntryId,herdA,'b'.repeat(64),userA]
          );
          await livestockClient.query("SAVEPOINT agro_cost_duplicate_source");
          await assert.rejects(
            livestockClient.query(
              "INSERT INTO public.nodaltra_agro_cost_entries(tenant_id,location_id,cost_entry_id,domain,cost_code,record_basis,recognition_basis,incurred_at,amount_minor,currency,source_type,source_id,source_component,idempotency_key,request_sha256,actor_id) VALUES('tenant-a','location-a','18000000-0000-4000-8000-000000000002','livestock','feed','actual','consumed_input','2026-12-21T12:00:00Z',120000,'MXN','manual','integration-feed-cost-001','primary','integration:cost:entry:duplicate',repeat('f',64)::char(64),$1)",
              [userA]
            ),
            error=>error.code==='23505'
          );
          await livestockClient.query("ROLLBACK TO SAVEPOINT agro_cost_duplicate_source");
          await livestockClient.query("RELEASE SAVEPOINT agro_cost_duplicate_source");

          await livestockClient.query("SAVEPOINT agro_cost_overallocation");
          await assert.rejects(
            livestockClient.query(
              "INSERT INTO public.nodaltra_agro_cost_allocations(tenant_id,location_id,allocation_id,cost_entry_id,target_type,herd_batch_id,allocated_amount_minor,allocation_method,idempotency_key,request_sha256,actor_id) VALUES('tenant-a','location-a','19000000-0000-4000-8000-000000000002',$1,'herd_batch',$2,60000,'direct','integration:cost:alloc:002',$3,$4)",
              [costEntryId,herdA,'c'.repeat(64),userA]
            ),
            error=>error.code==='23514' && /allocations exceed unallocated source amount/.test(error.message)
          );
          await livestockClient.query("ROLLBACK TO SAVEPOINT agro_cost_overallocation");
          await livestockClient.query("RELEASE SAVEPOINT agro_cost_overallocation");
          await livestockClient.query(
            "INSERT INTO public.nodaltra_agro_cost_entries(tenant_id,location_id,cost_entry_id,entry_type,domain,cost_code,record_basis,recognition_basis,incurred_at,amount_minor,currency,source_type,source_id,source_component,evidence_status,evidence,reversal_of_entry_id,idempotency_key,request_sha256,actor_id) VALUES('tenant-a','location-a',$1,'reversal','livestock','feed','actual','consumed_input',now(),120000,'MXN','reversal',$2::text,'reversal','documented','[]'::jsonb,$2::uuid,'integration:cost:reversal:001',$3,$4)",
            [costReversalId,costEntryId,'d'.repeat(64),userA]
          );
          await livestockClient.query(
            "INSERT INTO public.nodaltra_agro_cost_allocations(tenant_id,location_id,allocation_id,cost_entry_id,allocation_type,target_type,herd_batch_id,allocated_amount_minor,allocation_method,reversal_of_allocation_id,idempotency_key,request_sha256,actor_id) VALUES('tenant-a','location-a',$1,$2,'reversal','herd_batch',$3,70000,'direct',$4,'integration:cost:reverse-alloc:001',$5,$6)",
            [costReversalAllocationId,costReversalId,herdA,costAllocationId,'e'.repeat(64),userA]
          );
          const netAllocation=await livestockClient.query(
            "SELECT sum(CASE WHEN allocation_type='reversal' THEN -allocated_amount_minor ELSE allocated_amount_minor END)::text AS net FROM public.nodaltra_agro_cost_allocations WHERE tenant_id='tenant-a' AND location_id='location-a' AND target_type='herd_batch' AND herd_batch_id=$1",
            [herdA]
          );
          assert.equal(netAllocation.rows[0].net,"0",'reversals negate cost allocations without mutating their source');


          await livestockClient.query(
            "INSERT INTO nodaltra_agro_livestock_weight_records(tenant_id,location_id,weight_record_id,herd_batch_id,animals_sampled,average_weight_kg,method,measured_at,idempotency_key,actor_id) VALUES('tenant-a','location-a','16000000-0000-4000-8000-000000000001',$1,10,282,'Báscula calibrada','2026-12-22T08:00:00Z','livestock-weight-a1',$2)",
            [herdA,userA]
          );
          await livestockClient.query("UPDATE nodaltra_agro_herd_batches SET average_live_weight_kg=282 WHERE tenant_id='tenant-a' AND location_id='location-a' AND herd_batch_id=$1",[herdA]);
          await livestockClient.query(
            "INSERT INTO nodaltra_agro_livestock_reproduction_events(tenant_id,location_id,reproduction_event_id,herd_batch_id,event_type,animals_involved,offspring_count,occurred_at,idempotency_key,actor_id) VALUES('tenant-a','location-a','17000000-0000-4000-8000-000000000001',$1,'birth',1,2,'2026-12-22T11:00:00Z','livestock-birth-a1',$2)",
            [herdA,userA]
          );
          await livestockClient.query("UPDATE nodaltra_agro_herd_batches SET animal_count=animal_count+2 WHERE tenant_id='tenant-a' AND location_id='location-a' AND herd_batch_id=$1",[herdA]);
          await livestockClient.query(
            "INSERT INTO nodaltra_agro_livestock_movements(tenant_id,location_id,movement_id,source_herd_batch_id,destination_herd_batch_id,movement_type,animals_moved,destination_snapshot,external_document_status,moved_at,idempotency_key,actor_id) VALUES('tenant-a','location-a','18000000-0000-4000-8000-000000000001',$1,$2,'transfer',3,'{}'::jsonb,'evidence_recorded','2026-12-22T15:00:00Z','livestock-transfer-a1',$3)",
            [herdA,herdB,userA]
          );
          await livestockClient.query("UPDATE nodaltra_agro_herd_batches SET animal_count=animal_count-3 WHERE tenant_id='tenant-a' AND location_id='location-a' AND herd_batch_id=$1",[herdA]);
          await livestockClient.query("UPDATE nodaltra_agro_herd_batches SET animal_count=animal_count+3 WHERE tenant_id='tenant-a' AND location_id='location-a' AND herd_batch_id=$1",[herdB]);
          const herdCounts=await livestockClient.query("SELECT batch_code,animal_count,average_live_weight_kg::text AS average_weight FROM nodaltra_agro_herd_batches WHERE tenant_id='tenant-a' AND location_id='location-a' AND herd_batch_id=ANY($1::uuid[]) ORDER BY batch_code",[[herdA,herdB]]);
          assert.deepEqual(herdCounts.rows,[
            {batch_code:'HERD-A',animal_count:9,average_weight:'282.000000'},
            {batch_code:'HERD-B',animal_count:3,average_weight:null}
          ]);
          await livestockClient.query('COMMIT');
                    await assert.rejects(
            admin.query("UPDATE public.nodaltra_agro_cost_entries SET amount_minor=1 WHERE tenant_id='tenant-a' AND location_id='location-a' AND cost_entry_id='18000000-0000-4000-8000-000000000001'"),
            error=>error.code==='55000'
          );
          await assert.rejects(
            admin.query("DELETE FROM public.nodaltra_agro_cost_allocations WHERE tenant_id='tenant-a' AND location_id='location-a' AND allocation_id='19000000-0000-4000-8000-000000000001'"),
            error=>error.code==='55000'
          );
        }catch(error){await livestockClient.query('ROLLBACK');throw error;}
        finally{livestockClient.release();}
    
        // Competing allocation requests serialize on the same per-cost advisory lock.
        const concurrentCostEntry='18000000-0000-4000-8000-000000000002';
        const costSeedClient=await app.connect();
        try {
          await costSeedClient.query('BEGIN');
          await costSeedClient.query("SELECT set_config('app.tenant_id','tenant-a',true),set_config('app.location_id','location-a',true),set_config('app.user_id',$1,true)",[userA]);
          await costSeedClient.query(
            "INSERT INTO public.nodaltra_agro_cost_entries(tenant_id,location_id,cost_entry_id,domain,cost_code,record_basis,recognition_basis,incurred_at,amount_minor,currency,source_type,source_id,source_component,evidence_status,evidence,idempotency_key,request_sha256,actor_id) VALUES('tenant-a','location-a',$1,'livestock','feed','actual','consumed_input','2026-12-21T12:00:00Z',100000,'MXN','manual','integration-feed-cost-race','primary','declared','[]'::jsonb,'integration:cost:race:entry',$2,$3)",
            [concurrentCostEntry,'f'.repeat(64),userA]
          );
          await costSeedClient.query('COMMIT');
        } catch(error) {
          try { await costSeedClient.query('ROLLBACK'); } catch {}
          throw error;
        } finally {
          costSeedClient.release();
        }

        const allocationRaceA=await app.connect();
        const allocationRaceB=await app.connect();
        try {
          await allocationRaceA.query('BEGIN');
          await allocationRaceB.query('BEGIN');
          await allocationRaceA.query("SELECT set_config('app.tenant_id','tenant-a',true),set_config('app.location_id','location-a',true),set_config('app.user_id',$1,true)",[userA]);
          await allocationRaceB.query("SELECT set_config('app.tenant_id','tenant-a',true),set_config('app.location_id','location-a',true),set_config('app.user_id',$1,true)",[userA]);
          await allocationRaceA.query(
            "INSERT INTO public.nodaltra_agro_cost_allocations(tenant_id,location_id,allocation_id,cost_entry_id,target_type,herd_batch_id,allocated_amount_minor,allocation_method,idempotency_key,request_sha256,actor_id) VALUES('tenant-a','location-a','19000000-0000-4000-8000-000000000003',$1,'herd_batch',$2,60000,'direct','integration:cost:race:alloc-a',$3,$4)",
            [concurrentCostEntry,herdA,'a'.repeat(64),userA]
          );
          const competingAllocation=allocationRaceB.query(
            "INSERT INTO public.nodaltra_agro_cost_allocations(tenant_id,location_id,allocation_id,cost_entry_id,target_type,herd_batch_id,allocated_amount_minor,allocation_method,idempotency_key,request_sha256,actor_id) VALUES('tenant-a','location-a','19000000-0000-4000-8000-000000000004',$1,'herd_batch',$2,50000,'direct','integration:cost:race:alloc-b',$3,$4)",
            [concurrentCostEntry,herdA,'b'.repeat(64),userA]
          );
          await allocationRaceA.query('COMMIT');
          await assert.rejects(
            competingAllocation,
            error=>error.code==='23514' && /allocations exceed unallocated source amount/.test(error.message)
          );
          await allocationRaceB.query('ROLLBACK');
          const raceTotal=await admin.query(
            "SELECT sum(allocated_amount_minor)::text AS total FROM public.nodaltra_agro_cost_allocations WHERE tenant_id='tenant-a' AND location_id='location-a' AND cost_entry_id=$1 AND allocation_type='allocation'",
            [concurrentCostEntry]
          );
          assert.equal(raceTotal.rows[0].total,"60000",'concurrent allocations cannot exceed the original 100000 minor units');
        } catch(error) {
          try { await allocationRaceA.query('ROLLBACK'); } catch {}
          try { await allocationRaceB.query('ROLLBACK'); } catch {}
          throw error;
        } finally {
          allocationRaceA.release();
          allocationRaceB.release();
        }

        const otherTenantLivestock=await app.connect();
        try{
          await otherTenantLivestock.query('BEGIN');
          await otherTenantLivestock.query("SELECT set_config('app.user_id',$1,true),set_config('app.tenant_id','tenant-b',true),set_config('app.location_id','location-b',true)",[userB]);
          const invisible=await otherTenantLivestock.query("SELECT herd_batch_id FROM nodaltra_agro_herd_batches WHERE tenant_id='tenant-a' AND location_id='location-a'");
          assert.equal(invisible.rowCount,0,'Another tenant cannot read this herd.');
          await otherTenantLivestock.query('COMMIT');
        }catch(error){await otherTenantLivestock.query('ROLLBACK');throw error;}
        finally{otherTenantLivestock.release();}
    
        await assert.rejects(() => admin.query("UPDATE nodaltra_agro_livestock_health_events SET notes='tampered' WHERE health_event_id='14000000-0000-4000-8000-000000000001'"),error=>error.code==='55000');
        await assert.rejects(() => admin.query("DELETE FROM nodaltra_agro_livestock_feed_records WHERE feed_record_id='15000000-0000-4000-8000-000000000001'"),error=>error.code==='55000');
        const livestockPrivileges=await admin.query("SELECT has_table_privilege('nodaltra_app','public.nodaltra_agro_herd_batches','INSERT') AS herd_insert,has_table_privilege('nodaltra_app','public.nodaltra_agro_livestock_health_events','INSERT') AS health_insert,has_table_privilege('nodaltra_app','public.nodaltra_agro_livestock_health_events','UPDATE') AS health_update,has_table_privilege('nodaltra_app','public.nodaltra_agro_livestock_health_events','DELETE') AS health_delete,has_table_privilege('nodaltra_app','public.nodaltra_agro_livestock_health_events','TRUNCATE') AS health_truncate");
        const fulfillmentGuard=await admin.query("SELECT prosecdef,proconfig FROM pg_proc WHERE oid='public.nodaltra_agro_guard_fulfillment()'::regprocedure");
        assert.equal(fulfillmentGuard.rows[0]?.prosecdef,false,"Fulfillment guard must remain SECURITY INVOKER and respect participant RLS.");
        assert.ok(fulfillmentGuard.rows[0]?.proconfig?.some(value=>value.includes("search_path=pg_catalog, public")),"Fulfillment trigger must pin a trusted search_path.");
        const reservationWrite=await admin.query("SELECT has_table_privilege('nodaltra_app','public.nodaltra_agro_order_reservations','INSERT') AS app_can_insert_reservation,has_table_privilege('nodaltra_app','public.nodaltra_agro_order_reservations','UPDATE') AS app_can_update_reservation,has_table_privilege('nodaltra_app','public.nodaltra_agro_order_reservations','DELETE') AS app_can_delete_reservation");
        assert.deepEqual(reservationWrite.rows[0],{
          app_can_insert_reservation:false,
          app_can_update_reservation:false,
          app_can_delete_reservation:false
        },"Reservations must be created and transitioned only through guarded security-definer domain functions.");
    
        assert.deepEqual(livestockPrivileges.rows[0],{herd_insert:true,health_insert:true,health_update:false,health_delete:false,health_truncate:false});
    
    
        

    const purchaseSupplier='33333333-3333-4333-8333-333333333333';
    const purchaseOrder='44444444-4444-4444-8444-444444444444';
    await admin.query(
      "INSERT INTO public.nodaltra_supplier_accounts(tenant_id,location_id,supplier_id,display_name,status,verification_status,created_by) VALUES ('tenant-a','location-a',$1,'Proveedor de prueba','active','verified',$2)",
      [purchaseSupplier,userA]
    );
    await admin.query(
      "INSERT INTO public.nodaltra_purchase_orders(tenant_id,location_id,purchase_order_id,supplier_id,order_number,status,currency,subtotal_minor,tax_minor,total_minor,idempotency_key,created_by) VALUES ('tenant-a','location-a',$1,$2,'PO-MAKER-CHECKER-001','submitted','MXN',10000,0,10000,'integration:maker-checker:001',$3)",
      [purchaseOrder,purchaseSupplier,userA]
    );
    const makerCheckerClient=await admin.connect();
    try {
      await makerCheckerClient.query("SELECT set_config('app.user_id',$1,false)",[userA]);
      await assert.rejects(
        () => makerCheckerClient.query(
          "UPDATE public.nodaltra_purchase_orders SET status='approved',approved_by=$2,approved_at=now() WHERE tenant_id='tenant-a' AND location_id='location-a' AND purchase_order_id=$1",
          [purchaseOrder,userA]
        ),
        error => error.code==='23514' && error.constraint==='nodaltra_purchase_orders_maker_checker'
      );
      await makerCheckerClient.query("SELECT set_config('app.user_id',$1,false)",[userB]);
      const otherActor='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
      await assert.rejects(
        () => makerCheckerClient.query(
          "UPDATE public.nodaltra_purchase_orders SET status='approved',approved_by=$2,approved_at=now() WHERE tenant_id='tenant-a' AND location_id='location-a' AND purchase_order_id=$1",
          [purchaseOrder,otherActor]
        ),
        error => error.code==='23514' && error.constraint==='nodaltra_purchase_orders_approver_identity'
      );
      await makerCheckerClient.query(
        "UPDATE public.nodaltra_purchase_orders SET status='approved',approved_by=$2,approved_at=now() WHERE tenant_id='tenant-a' AND location_id='location-a' AND purchase_order_id=$1",
        [purchaseOrder,userB]
      );
      await assert.rejects(
        () => makerCheckerClient.query(
          "UPDATE public.nodaltra_purchase_orders SET approved_by=$2 WHERE tenant_id='tenant-a' AND location_id='location-a' AND purchase_order_id=$1",
          [purchaseOrder,userA]
        ),
        error => error.code==='23514' && error.constraint==='nodaltra_purchase_orders_approval_immutable'
      );
      await assert.rejects(
        () => makerCheckerClient.query(
          "UPDATE public.nodaltra_purchase_orders SET created_by=$2 WHERE tenant_id='tenant-a' AND location_id='location-a' AND purchase_order_id=$1",
          [purchaseOrder,userB]
        ),
        error => error.code==='23514' && error.constraint==='nodaltra_purchase_orders_creator_immutable'
      );
    } finally {
      makerCheckerClient.release();
    }
    await assert.rejects(
      () => admin.query(
        "INSERT INTO public.nodaltra_purchase_orders(tenant_id,location_id,purchase_order_id,supplier_id,order_number,status,currency,subtotal_minor,tax_minor,total_minor,idempotency_key,created_by,approved_by,approved_at) VALUES ('tenant-a','location-a','55555555-5555-4555-8555-555555555555',$1,'PO-MAKER-CHECKER-002','approved','MXN',10000,0,10000,'integration:maker-checker:002',$2,$3,now())",
        [purchaseSupplier,userA,userB]
      ),
      error => error.code==='23514' && error.constraint==='nodaltra_purchase_orders_maker_checker_insert'
    );
    const approverAssignmentConstraint=await admin.query(
      "SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE conrelid='public.nodaltra_purchase_order_assignments'::regclass AND conname='nodaltra_purchase_order_assignments_work_role_check'"
    );
    assert.match(approverAssignmentConstraint.rows[0].definition,/procurement_approver/);

    // Full Agro input path: supplier SKU -> purchase order -> accepted receipt lot -> costed consumption -> exact reversal.
    const agroInputItemId='55000000-0000-4000-8000-000000000001';
    const agroSupplierId='56000000-0000-4000-8000-000000000001';
    const agroSupplierItemId='57000000-0000-4000-8000-000000000001';
    const agroPurchaseOrderId='58000000-0000-4000-8000-000000000001';
    const agroPurchaseLineId='59000000-0000-4000-8000-000000000001';
    const agroReceiptId='5a000000-0000-4000-8000-000000000001';
    const agroReceiptLineId='5b000000-0000-4000-8000-000000000001';
    await admin.query(
      "INSERT INTO public.nodaltra_agro_input_items(tenant_id,location_id,input_item_id,item_code,name,input_category,domain,base_unit,issue_policy,requires_supplier_batch,expiry_required,storage_class,created_by) VALUES('tenant-a','location-a',$1,'FEED-ALFALFA-001','Alfalfa en pacas','feed','livestock','kg','fefo',true,true,'dry',$2)",
      [agroInputItemId,userA]
    );
    await admin.query(
      "INSERT INTO public.nodaltra_supplier_accounts(tenant_id,location_id,supplier_id,display_name,status,verification_status,created_by) VALUES('tenant-a','location-a',$1,'Forrajes del Bajío','active','verified',$2)",
      [agroSupplierId,userA]
    );
    await admin.query(
      "INSERT INTO public.nodaltra_supplier_items(tenant_id,location_id,supplier_item_id,supplier_id,supplier_sku,name,base_unit,purchase_unit,inventory_quantity_per_purchase_unit,unit_price_minor,currency,minimum_order_quantity,lead_time_days,status,agro_input_item_id) VALUES('tenant-a','location-a',$1,$2,'ALF-25','Alfalfa en paca de 25 kg','kg','sack',25,50000,'MXN',1,2,'active',$3)",
      [agroSupplierItemId,agroSupplierId,agroInputItemId]
    );
    await admin.query(
      "INSERT INTO public.nodaltra_purchase_orders(tenant_id,location_id,purchase_order_id,supplier_id,order_number,status,currency,subtotal_minor,tax_minor,total_minor,idempotency_key,created_by,submitted_at) VALUES('tenant-a','location-a',$1,$2,'PO-AGRO-INPUT-001','submitted','MXN',150000,0,150000,'integration:agro-input:po:001',$3,now())",
      [agroPurchaseOrderId,agroSupplierId,userA]
    );
    await assert.rejects(
      () => admin.query(
        "INSERT INTO public.nodaltra_purchase_order_lines(tenant_id,location_id,purchase_order_id,line_id,line_number,supplier_item_id,sku_snapshot,name_snapshot,quantity_ordered,purchase_unit,inventory_ingredient_id,inventory_quantity_per_purchase_unit,unit_price_minor,line_total_minor) VALUES('tenant-a','location-a',$1,'59000000-0000-4000-8000-000000000002',2,$2,'ALF-25','Alfalfa genérica',1,'sack',NULL,25,50000,50000)",
        [agroPurchaseOrderId,agroSupplierItemId]
      ),
      error=>error.code==='23514' && /Agro-linked supplier SKU/.test(error.message)
    );
    await admin.query(
      "INSERT INTO public.nodaltra_purchase_order_lines(tenant_id,location_id,purchase_order_id,line_id,line_number,supplier_item_id,sku_snapshot,name_snapshot,quantity_ordered,purchase_unit,inventory_ingredient_id,inventory_quantity_per_purchase_unit,unit_price_minor,line_total_minor,agro_input_item_id,agro_input_quantity_per_purchase_unit,agro_input_base_unit_snapshot) VALUES('tenant-a','location-a',$1,$2,1,$3,'ALF-25','Alfalfa en paca de 25 kg',3,'sack',NULL,25,50000,150000,$4,25,'kg')",
      [agroPurchaseOrderId,agroPurchaseLineId,agroSupplierItemId,agroInputItemId]
    );
    const agroOrderApprover=await admin.connect();
    try {
      await agroOrderApprover.query("SELECT set_config('app.user_id',$1,false)",[userB]);
      await agroOrderApprover.query(
        "UPDATE public.nodaltra_purchase_orders SET status='approved',approved_by=$2,approved_at=now() WHERE tenant_id='tenant-a' AND location_id='location-a' AND purchase_order_id=$1",
        [agroPurchaseOrderId,userB]
      );
      await agroOrderApprover.query(
        "UPDATE public.nodaltra_purchase_orders SET status='ordered',ordered_at=now() WHERE tenant_id='tenant-a' AND location_id='location-a' AND purchase_order_id=$1",
        [agroPurchaseOrderId]
      );
    } finally {
      agroOrderApprover.release();
    }

    let agroInputLotId;
    let agroConsumptionMovementId;
    const agroInventoryClient=await app.connect();
    try {
      await agroInventoryClient.query("BEGIN");
      await agroInventoryClient.query(
        "SELECT set_config('app.user_id',$1,true),set_config('app.tenant_id','tenant-a',true),set_config('app.location_id','location-a',true)",
        [userA]
      );
      await agroInventoryClient.query(
        "INSERT INTO public.nodaltra_goods_receipts(tenant_id,location_id,receipt_id,purchase_order_id,reference,idempotency_key,received_by) VALUES('tenant-a','location-a',$1,$2,'Factura de proveedor / remisión 001','integration:agro-input:receipt:001',$3)",
        [agroReceiptId,agroPurchaseOrderId,userA]
      );
      await agroInventoryClient.query(
        "INSERT INTO public.nodaltra_goods_receipt_lines(tenant_id,location_id,receipt_id,receipt_line_id,purchase_order_id,purchase_order_line_id,accepted_quantity,rejected_quantity,rejection_reason,unit_cost_minor,supplier_lot_code,manufactured_on,expires_on,storage_area,inspection_status,certificate_reference) VALUES('tenant-a','location-a',$1,$2,$3,$4,2,1,'Una paca con empaque dañado',50000,'ALF-LOT-2026-12','2026-11-01','2027-06-30','Almacén seco A','quarantined','CERT-DECLARADO-001')",
        [agroReceiptId,agroReceiptLineId,agroPurchaseOrderId,agroPurchaseLineId]
      );
      const received=await createAgroInputLotFromReceipt(agroInventoryClient,{
        tenantId:'tenant-a',locationId:'location-a',userId:userA,
        purchaseOrderId:agroPurchaseOrderId,purchaseOrderLineId:agroPurchaseLineId,
        receiptId:agroReceiptId,receiptLineId:agroReceiptLineId,inspectionStatus:'quarantined'
      });
      agroInputLotId=received.inputLotId;
      assert.equal(received.quantityReceived,'50');
      assert.equal(received.acquisitionValueMinor,100000);
      assert.equal(received.status,'quarantined','partially rejected deliveries enter quarantine by default');
      await agroInventoryClient.query(
        "UPDATE public.nodaltra_purchase_order_lines SET quantity_received=2 WHERE tenant_id='tenant-a' AND location_id='location-a' AND purchase_order_id=$1 AND line_id=$2",
        [agroPurchaseOrderId,agroPurchaseLineId]
      );
      const lots=await listAgroInputLots(agroInventoryClient,{tenantId:'tenant-a',locationId:'location-a',includeEmpty:true});
      const lot=lots.find(x=>x.inputLotId===agroInputLotId);
      assert.equal(lot.quantityAvailable,'50.000000');
      assert.equal(lot.valueAvailableMinor,'100000');
      assert.equal(lot.supplierLotCode,'ALF-LOT-2026-12');
      assert.equal(lot.status,'quarantined');
      const released=await changeAgroInputLotStatus(agroInventoryClient,{
        tenantId:'tenant-a',locationId:'location-a',userId:userA,inputLotId:agroInputLotId,
        input:{status:'available',reason:'Inspección completada; lote aceptado para uso',idempotencyKey:'integration:agro-input:release:001'}
      });
      assert.equal(released.status,'available','a controller must release the lot explicitly after inspection');
      await agroInventoryClient.query("COMMIT");
    } catch(error) {
      try { await agroInventoryClient.query("ROLLBACK"); } catch {}
      throw error;
    } finally {
      agroInventoryClient.release();
    }
    const legacyReceiptMovements=await admin.query(
      "SELECT count(*)::integer AS count FROM public.nodaltra_inventory_movements WHERE tenant_id='tenant-a' AND location_id='location-a' AND reference_type='goods_receipt' AND reference_id=$1",
      [agroReceiptId]
    );
    assert.equal(legacyReceiptMovements.rows[0].count,0,'Agro receipt never writes into the legacy recipe/ingredient inventory');
    await assert.rejects(
      () => admin.query("UPDATE public.nodaltra_goods_receipt_lines SET unit_cost_minor=1 WHERE tenant_id='tenant-a' AND location_id='location-a' AND receipt_id=$1 AND receipt_line_id=$2",[agroReceiptId,agroReceiptLineId]),
      error=>error.code==='55000'
    );
    await assert.rejects(
      () => admin.query("UPDATE public.nodaltra_purchase_order_lines SET unit_price_minor=1 WHERE tenant_id='tenant-a' AND location_id='location-a' AND purchase_order_id=$1 AND line_id=$2",[agroPurchaseOrderId,agroPurchaseLineId]),
      error=>error.code==='55000'
    );
    await assert.rejects(
      () => admin.query("UPDATE public.nodaltra_purchase_orders SET currency='USD' WHERE tenant_id='tenant-a' AND location_id='location-a' AND purchase_order_id=$1",[agroPurchaseOrderId]),
      error=>error.code==='55000'
    );
    await assert.rejects(
      () => admin.query("UPDATE public.nodaltra_agro_input_items SET base_unit='g' WHERE tenant_id='tenant-a' AND location_id='location-a' AND input_item_id=$1",[agroInputItemId]),
      error=>error.code==='55000'
    );

    const consumptionClient=await app.connect();
    try {
      await consumptionClient.query("BEGIN");
      await consumptionClient.query(
        "SELECT set_config('app.user_id',$1,true),set_config('app.tenant_id','tenant-a',true),set_config('app.location_id','location-a',true)",
        [userA]
      );
      const consumed=await issueAgroInput(consumptionClient,{
        tenantId:'tenant-a',locationId:'location-a',userId:userA,inputItemId:agroInputItemId,
        input:{quantity:'10',targetType:'herd_batch',targetId:herdA,idempotencyKey:'integration:agro-input:consume:001',note:'Ración del hato HERD-A'}
      });
      assert.equal(consumed.movements.length,1);
      agroConsumptionMovementId=consumed.movements[0].movementId;
      assert.equal(consumed.movements[0].quantityDelta,'-10.000000');
      assert.equal(consumed.movements[0].cost.amountMinor,'20000');
      const replay=await issueAgroInput(consumptionClient,{
        tenantId:'tenant-a',locationId:'location-a',userId:userA,inputItemId:agroInputItemId,
        input:{quantity:'10',targetType:'herd_batch',targetId:herdA,idempotencyKey:'integration:agro-input:consume:001',note:'Ración del hato HERD-A'}
      });
      assert.equal(replay.replayed,true,'same idempotency key and payload returns the original consumption');
      await assert.rejects(
        () => issueAgroInput(consumptionClient,{
          tenantId:'tenant-a',locationId:'location-a',userId:userA,inputItemId:agroInputItemId,
          input:{quantity:'11',targetType:'herd_batch',targetId:herdA,idempotencyKey:'integration:agro-input:consume:001',note:'Payload diferente'}
        }),
        error=>error.code==='IDEMPOTENCY_CONFLICT'
      );
      const netStock=await listAgroInputLots(consumptionClient,{tenantId:'tenant-a',locationId:'location-a',includeEmpty:true});
      const netLot=netStock.find(x=>x.inputLotId===agroInputLotId);
      assert.equal(netLot.quantityAvailable,'40.000000');
      assert.equal(netLot.valueAvailableMinor,'80000');
      const costRows=await consumptionClient.query(
        "SELECT e.amount_minor::text AS amount,e.currency,e.domain,e.cost_code,a.allocated_amount_minor::text AS allocated,a.target_type,a.herd_batch_id FROM public.nodaltra_agro_cost_entries e JOIN public.nodaltra_agro_cost_allocations a ON a.tenant_id=e.tenant_id AND a.location_id=e.location_id AND a.cost_entry_id=e.cost_entry_id WHERE e.tenant_id='tenant-a' AND e.location_id='location-a' AND e.source_type='agro_input_movement' AND e.source_id=$1",
        [agroConsumptionMovementId]
      );
      assert.deepEqual(costRows.rows,[{
        amount:'20000',currency:'MXN',domain:'livestock',cost_code:'feed',
        allocated:'20000',target_type:'herd_batch',herd_batch_id:herdA
      }]);
      await consumptionClient.query("COMMIT");
    } catch(error) {
      try { await consumptionClient.query("ROLLBACK"); } catch {}
      throw error;
    } finally {
      consumptionClient.release();
    }

    const crossTenantInputClient=await app.connect();
    try {
      await crossTenantInputClient.query("BEGIN");
      await crossTenantInputClient.query(
        "SELECT set_config('app.user_id',$1,true),set_config('app.tenant_id','tenant-b',true),set_config('app.location_id','location-b',true)",
        [userB]
      );
      assert.equal((await crossTenantInputClient.query("SELECT input_lot_id FROM public.nodaltra_agro_input_lots")).rowCount,0);
      assert.equal((await crossTenantInputClient.query("SELECT movement_id FROM public.nodaltra_agro_input_movements")).rowCount,0);
      assert.equal((await crossTenantInputClient.query("SELECT cost_entry_id FROM public.nodaltra_agro_cost_entries WHERE source_type='agro_input_movement'")).rowCount,0);
      await crossTenantInputClient.query("ROLLBACK");
    } catch(error) {
      try { await crossTenantInputClient.query("ROLLBACK"); } catch {}
      throw error;
    } finally {
      crossTenantInputClient.release();
    }

    const reversalClient=await app.connect();
    try {
      await reversalClient.query("BEGIN");
      await reversalClient.query(
        "SELECT set_config('app.user_id',$1,true),set_config('app.tenant_id','tenant-a',true),set_config('app.location_id','location-a',true)",
        [userA]
      );
      const reversed=await reverseAgroInputConsumption(reversalClient,{
        tenantId:'tenant-a',locationId:'location-a',userId:userA,movementId:agroConsumptionMovementId,
        input:{reason:'Se anuló la administración de alimento',idempotencyKey:'integration:agro-input:reverse:001'}
      });
      assert.equal(reversed.replayed,false);
      assert.ok(reversed.cost.reversalCostEntryId);
      await reversalClient.query("COMMIT");
    } catch(error) {
      try { await reversalClient.query("ROLLBACK"); } catch {}
      throw error;
    } finally {
      reversalClient.release();
    }
    const restoredInputLot=await admin.query(
      "SELECT sum(m.quantity_delta)::text AS quantity,sum(m.value_delta_minor)::text AS value FROM public.nodaltra_agro_input_movements m WHERE m.tenant_id='tenant-a' AND m.location_id='location-a' AND m.input_lot_id=$1",
      [agroInputLotId]
    );
    assert.deepEqual(restoredInputLot.rows[0],{quantity:'50.000000',value:'100000'});
    const reversedCostNet=await admin.query(
      "SELECT sum(CASE WHEN entry_type='reversal' THEN -amount_minor ELSE amount_minor END)::text AS net FROM public.nodaltra_agro_cost_entries WHERE tenant_id='tenant-a' AND location_id='location-a' AND source_type IN ('agro_input_movement','reversal') AND (source_id=$1 OR reversal_of_entry_id IN (SELECT cost_entry_id FROM public.nodaltra_agro_cost_entries WHERE source_type='agro_input_movement' AND source_id=$1))",
      [agroConsumptionMovementId]
    );
    assert.equal(reversedCostNet.rows[0].net,'0');

    const concurrentIssue=async(idempotencyKey)=>{
      const client=await app.connect();
      try{
        await client.query("BEGIN");
        await client.query(
          "SELECT set_config('app.user_id',$1,true),set_config('app.tenant_id','tenant-a',true),set_config('app.location_id','location-a',true)",
          [userA]
        );
        const result=await issueAgroInput(client,{
          tenantId:'tenant-a',locationId:'location-a',userId:userA,inputItemId:agroInputItemId,
          input:{quantity:'30',targetType:'herd_batch',targetId:herdA,idempotencyKey,note:'Prueba concurrente de almacén'}
        });
        await client.query("COMMIT");
        return{ok:true,movementId:result.movements[0].movementId};
      }catch(error){
        try{await client.query("ROLLBACK");}catch{}
        return{ok:false,code:error.code};
      }finally{client.release();}
    };
    const concurrentResults=await Promise.all([
      concurrentIssue('integration:agro-input:race:001'),
      concurrentIssue('integration:agro-input:race:002')
    ]);
    assert.equal(concurrentResults.filter(x=>x.ok).length,1,'only one concurrent 30 kg issue can consume from 50 kg stock');
    assert.equal(concurrentResults.find(x=>!x.ok).code,'INSUFFICIENT_AGRO_INPUT_STOCK');
    const concurrentBalance=await admin.query(
      "SELECT sum(quantity_delta)::text AS quantity FROM public.nodaltra_agro_input_movements WHERE tenant_id='tenant-a' AND location_id='location-a' AND input_lot_id=$1",
      [agroInputLotId]
    );
    assert.equal(concurrentBalance.rows[0].quantity,'20.000000','competing issues cannot make lot stock negative');
    const winningIssue=concurrentResults.find(x=>x.ok);
    const raceReversalClient=await app.connect();
    try{
      await raceReversalClient.query("BEGIN");
      await raceReversalClient.query(
        "SELECT set_config('app.user_id',$1,true),set_config('app.tenant_id','tenant-a',true),set_config('app.location_id','location-a',true)",
        [userA]
      );
      await reverseAgroInputConsumption(raceReversalClient,{
        tenantId:'tenant-a',locationId:'location-a',userId:userA,movementId:winningIssue.movementId,
        input:{reason:'Cerrar prueba de concurrencia',idempotencyKey:'integration:agro-input:race-reverse:001'}
      });
      await raceReversalClient.query("COMMIT");
    }catch(error){
      try{await raceReversalClient.query("ROLLBACK");}catch{}
      throw error;
    }finally{raceReversalClient.release();}
    const finalAgroInputBalance=await admin.query(
      "SELECT sum(quantity_delta)::text AS quantity,sum(value_delta_minor)::text AS value FROM public.nodaltra_agro_input_movements WHERE tenant_id='tenant-a' AND location_id='location-a' AND input_lot_id=$1",
      [agroInputLotId]
    );
    assert.deepEqual(finalAgroInputBalance.rows[0],{quantity:'50.000000',value:'100000'});
    const statusEventClient=await app.connect();
    let statusEventId;
    try {
      await statusEventClient.query("BEGIN");
      await statusEventClient.query(
        "SELECT set_config('app.user_id',$1,true),set_config('app.tenant_id','tenant-a',true),set_config('app.location_id','location-a',true)",
        [userA]
      );
      const statusEvent=await changeAgroInputLotStatus(statusEventClient,{
        tenantId:'tenant-a',locationId:'location-a',userId:userA,inputLotId:agroInputLotId,
        input:{status:'quarantined',reason:'Cierre de prueba de inmutabilidad',idempotencyKey:'integration:agro-input:status:quarantine:001'}
      });
      statusEventId=statusEvent.statusEventId;
      assert.equal(statusEvent.status,'quarantined');
      await statusEventClient.query("COMMIT");
    } catch(error) {
      try { await statusEventClient.query("ROLLBACK"); } catch {}
      throw error;
    } finally {
      statusEventClient.release();
    }
    await assert.rejects(
      () => admin.query("UPDATE public.nodaltra_agro_input_lot_status_events SET status='blocked' WHERE tenant_id='tenant-a' AND location_id='location-a' AND status_event_id=$1",[statusEventId]),
      error=>error.code==='55000'
    );
    const coverageProductionUnitId='5d000000-0000-4000-8000-000000000001';
    const coverageProductionLotId='5e000000-0000-4000-8000-000000000001';
    await admin.query(
      "INSERT INTO public.nodaltra_agro_production_units(tenant_id,location_id,production_unit_id,code,name,unit_type,state_code,state_name,municipality_code,municipality_name,created_by) VALUES('tenant-a','location-a',$1,'COVERAGE-UNIT-01','Unidad de cobertura','farm','MX-QRO','Querétaro','22-014','Querétaro',$2)",
      [coverageProductionUnitId,userA]
    );
    await admin.query(
      "INSERT INTO public.nodaltra_agro_lots(tenant_id,location_id,production_lot_id,production_unit_id,lot_code,product_category,product_code,product_name,quantity_produced,quantity_available,quantity_unit,currency,state_code,municipality_code,municipality_name,created_by) VALUES('tenant-a','location-a',$1,$2,'COVERAGE-LOT-01','crop','tomato','Tomate',100,100,'kg','MXN','MX-QRO','22-014','Querétaro',$3)",
      [coverageProductionLotId,coverageProductionUnitId,userA]
    );
    const coverageAttestationId='5c000000-0000-4000-8000-000000000001';
    const completeCostCodes=[
      'seed','fertilizer','crop_protection','feed','veterinary','medicine','breeding',
      'labor','family_labor','water','energy','fuel','machinery_rental',
      'machinery_depreciation','land_rent','land_opportunity','harvesting',
      'packaging','sorting','storage','cold_storage','transport','commission',
      'insurance','maintenance','financing','administration','other'
    ];
    const coverageClient=await app.connect();
    try {
      await coverageClient.query("BEGIN");
      await coverageClient.query(
        "SELECT set_config('app.user_id',$1,true),set_config('app.tenant_id','tenant-a',true),set_config('app.location_id','location-a',true)",
        [userA]
      );
      const coverageInsert=await coverageClient.query(
        "INSERT INTO public.nodaltra_agro_cost_coverage_attestations(tenant_id,location_id,attestation_id,production_lot_id,coverage_status,cost_scope,period_start,period_end,included_cost_codes,excluded_cost_codes,evidence,note,idempotency_key,request_sha256,actor_id) VALUES('tenant-a','location-a',$1,$2,'complete','full_economic','2026-01-01','2026-12-31',$3::text[],'{}'::text[],$4::jsonb,'Manager revisó el alcance de costos del ciclo y del lote.','integration:cost-coverage:001',repeat('a',64),$5) RETURNING attestation_id",
        [coverageAttestationId,coverageProductionLotId,completeCostCodes,JSON.stringify([{type:'receipt',reference:'COV-REF-001'}]),userA]
      );
      assert.equal(coverageInsert.rows[0].attestation_id,coverageAttestationId);
      assert.equal((await coverageClient.query("SELECT attestation_id FROM public.nodaltra_agro_cost_coverage_attestations WHERE production_lot_id=$1",[coverageProductionLotId])).rowCount,1);
      await coverageClient.query("COMMIT");
    } catch(error) {
      try { await coverageClient.query("ROLLBACK"); } catch {}
      throw error;
    } finally {
      coverageClient.release();
    }
    const crossTenantCoverage=await app.connect();
    try {
      await crossTenantCoverage.query("BEGIN");
      await crossTenantCoverage.query(
        "SELECT set_config('app.user_id',$1,true),set_config('app.tenant_id','tenant-b',true),set_config('app.location_id','location-b',true)",
        [userB]
      );
      assert.equal((await crossTenantCoverage.query("SELECT attestation_id FROM public.nodaltra_agro_cost_coverage_attestations")).rowCount,0);
      await crossTenantCoverage.query("ROLLBACK");
    } finally { crossTenantCoverage.release(); }
    await assert.rejects(
      () => admin.query("UPDATE public.nodaltra_agro_cost_coverage_attestations SET note='tampered text' WHERE attestation_id=$1",[coverageAttestationId]),
      error=>error.code==='55000'
    );
    await assert.rejects(
      () => admin.query("DELETE FROM public.nodaltra_agro_cost_coverage_attestations WHERE attestation_id=$1",[coverageAttestationId]),
      error=>error.code==='55000'
    );
    await assert.rejects(
      () => admin.query("UPDATE public.nodaltra_agro_input_movements SET quantity_delta=0 WHERE tenant_id='tenant-a' AND location_id='location-a' AND movement_id=$1",[agroConsumptionMovementId]),
      error=>error.code==='55000'
    );
    await assert.rejects(
      () => admin.query("DELETE FROM public.nodaltra_agro_input_lots WHERE tenant_id='tenant-a' AND location_id='location-a' AND input_lot_id=$1",[agroInputLotId]),
      error=>error.code==='55000'
    );
    await assert.rejects(
      () => admin.query("UPDATE public.nodaltra_agro_cost_entries SET amount_minor=1 WHERE tenant_id='tenant-a' AND location_id='location-a' AND source_type='agro_input_movement' AND source_id=$1",[agroConsumptionMovementId]),
      error=>error.code==='55000'
    );

    // Restaurant/KDS projection is intentionally not part of the active Agro/B2B release.
    // Worker tests assert that command, kitchen, ingredient-ledger and public-menu routes fail closed.
    await assert.rejects(() => admin.query("UPDATE nodaltra_domain_events SET event_type='tampered' WHERE event_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'"), error => error.code === '55000');
    await assert.rejects(() => admin.query("DELETE FROM nodaltra_domain_events WHERE event_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'"), error => error.code === '55000');
    await assert.rejects(() => admin.query("UPDATE nodaltra_inventory_movements SET quantity_delta=0 WHERE movement_id='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'"), error => error.code === '55000');
    await assert.rejects(() => admin.query("DELETE FROM nodaltra_inventory_movements WHERE movement_id='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'"), error => error.code === '55000');
  } finally {
    await app.end();
    await admin.query('DROP OWNED BY nodaltra_app').catch(() => {});
    await admin.query('DROP ROLE IF EXISTS nodaltra_app').catch(() => {});
    await admin.end();
  }
});
