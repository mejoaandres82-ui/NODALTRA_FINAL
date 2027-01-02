import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import assert from 'node:assert/strict';
import { MIGRATION_FILES } from '../src/postgres-runtime.mjs';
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
    const hardenedTriggerFunctions = await admin.query(`
      SELECT
        p.proname,
        p.prosecdef,
        p.proconfig,
        count(t.oid) FILTER (WHERE NOT t.tgisinternal)::integer AS trigger_count
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid=p.pronamespace
      LEFT JOIN pg_trigger t ON t.tgfoid=p.oid
      WHERE n.nspname='public'
        AND p.proname = ANY($1::text[])
      GROUP BY p.oid,p.proname,p.prosecdef,p.proconfig
      ORDER BY p.proname
    `, [[
      'nodaltra_agro_cost_entry_identity_guard',
      'nodaltra_agro_cost_review_identity_guard',
      'nodaltra_agro_cost_reject_mutation',
      'nodaltra_reject_business_model_revision_mutation'
    ]]);
    assert.equal(hardenedTriggerFunctions.rowCount, 4, 'all four internal trigger functions remain installed');
    const expectedTriggerCounts = {
      nodaltra_agro_cost_entry_identity_guard: 1,
      nodaltra_agro_cost_review_identity_guard: 1,
      nodaltra_agro_cost_reject_mutation: 2,
      nodaltra_reject_business_model_revision_mutation: 1
    };
    for (const fn of hardenedTriggerFunctions.rows) {
      assert.equal(fn.prosecdef, false, fn.proname + ' remains SECURITY INVOKER');
      assert.ok(Array.isArray(fn.proconfig) && fn.proconfig.includes('search_path=""'),
        fn.proname + ' has an empty pinned search_path');
      assert.equal(fn.trigger_count, expectedTriggerCounts[fn.proname],
        fn.proname + ' remains attached to the expected triggers');
    }
    const outboxIndexState = await admin.query(`
      SELECT
        to_regclass('public.nodaltra_outbox_pending') IS NULL AS legacy_duplicate_absent,
        to_regclass('public.nodaltra_outbox_claimable') IS NOT NULL AS canonical_index_present,
        (
          SELECT count(*)::integer
          FROM pg_index i
          WHERE i.indrelid='public.nodaltra_outbox'::regclass
            AND pg_get_indexdef(i.indexrelid) LIKE
              '%USING btree (available_at, created_at) WHERE (published_at IS NULL)'
        ) AS equivalent_partial_indexes
    `);
    assert.deepEqual(outboxIndexState.rows[0], {
      legacy_duplicate_absent: true,
      canonical_index_present: true,
      equivalent_partial_indexes: 1
    }, 'the duplicate pending index is removed and the claimable index remains');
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
        has_table_privilege('nodaltra_agro_ingest','public.nodaltra_agro_ref_sources','INSERT') AS ingest_source_insert,\n        has_table_privilege('nodaltra_app','public.nodaltra_agro_ref_crop_production','SELECT') AS app_crop_read,\n        has_table_privilege('nodaltra_app','public.nodaltra_agro_ref_crop_production','INSERT') AS app_crop_insert,\n        has_table_privilege('nodaltra_app','public.nodaltra_agro_ref_crop_production','UPDATE') AS app_crop_update,\n        has_table_privilege('nodaltra_agro_ingest','public.nodaltra_agro_ref_crop_production','INSERT') AS ingest_crop_insert,\n        has_table_privilege('nodaltra_agro_ingest','public.nodaltra_agro_ref_crop_production','UPDATE') AS ingest_crop_update,\n        has_table_privilege('nodaltra_agro_ingest','public.nodaltra_agro_ref_crop_production','DELETE') AS ingest_crop_delete
    `);
    assert.deepEqual(agroPrivileges.rows[0], {
      anon_read: true, anon_insert: false, anon_truncate: false,
      authenticated_update: false, service_delete: false,
      app_read: true, app_insert: false, ingest_insert: true, ingest_source_insert: false,
      app_crop_read: true, app_crop_insert: false, app_crop_update: false,
      ingest_crop_insert: true, ingest_crop_update: true, ingest_crop_delete: false
    });
    const sniimQuotePrivileges = await admin.query(`
      SELECT
        has_table_privilege('nodaltra_app','public.nodaltra_agro_ref_market_quotes','SELECT') AS app_read,
        has_table_privilege('nodaltra_app','public.nodaltra_agro_ref_market_quotes','INSERT') AS app_insert,
        has_table_privilege('nodaltra_agro_ingest','public.nodaltra_agro_ref_market_quotes','INSERT') AS ingest_insert,
        has_table_privilege('nodaltra_agro_ingest','public.nodaltra_agro_ref_market_quotes','UPDATE') AS ingest_update,
        has_table_privilege('nodaltra_agro_ingest','public.nodaltra_agro_ref_market_quotes','DELETE') AS ingest_delete
    `);
    assert.deepEqual(sniimQuotePrivileges.rows[0], {
      app_read: true, app_insert: false, ingest_insert: true, ingest_update: true, ingest_delete: false
    });
    const denuePrivileges = await admin.query(`
      SELECT
        has_table_privilege('anon','public.nodaltra_agro_ref_establishments','SELECT') AS anon_read,
        has_table_privilege('authenticated','public.nodaltra_agro_ref_establishments','SELECT') AS authenticated_read,
        has_table_privilege('service_role','public.nodaltra_agro_ref_establishments','SELECT') AS service_read,
        has_table_privilege('nodaltra_app','public.nodaltra_agro_ref_establishments','SELECT') AS app_read,
        has_table_privilege('nodaltra_app','public.nodaltra_agro_ref_establishments','INSERT') AS app_insert,
        has_table_privilege('nodaltra_agro_ingest','public.nodaltra_agro_ref_establishments','INSERT') AS ingest_insert,
        has_table_privilege('nodaltra_agro_ingest','public.nodaltra_agro_ref_establishments','UPDATE') AS ingest_update,
        has_table_privilege('nodaltra_agro_ingest','public.nodaltra_agro_ref_establishments','DELETE') AS ingest_delete
    `);
    assert.deepEqual(denuePrivileges.rows[0], {
      anon_read: false, authenticated_read: false, service_read: false,
      app_read: true, app_insert: false, ingest_insert: true,
      ingest_update: true, ingest_delete: false
    }, 'DENUE reference is application-readable only and ingest-write only');

    const agroCostPrivileges = await admin.query(`
      SELECT
        has_table_privilege('anon','public.nodaltra_agro_cost_entries','SELECT') AS anon_read,
        has_table_privilege('authenticated','public.nodaltra_agro_cost_reviews','INSERT') AS authenticated_insert,
        has_table_privilege('service_role','public.nodaltra_agro_cost_entries','SELECT') AS service_read,
        has_table_privilege('nodaltra_app','public.nodaltra_agro_cost_entries','SELECT') AS app_read,
        has_table_privilege('nodaltra_app','public.nodaltra_agro_cost_entries','INSERT') AS app_insert,
        has_table_privilege('nodaltra_app','public.nodaltra_agro_cost_entries','UPDATE') AS app_update,
        has_table_privilege('nodaltra_app','public.nodaltra_agro_cost_entries','DELETE') AS app_delete,
        has_table_privilege('nodaltra_app','public.nodaltra_agro_cost_reviews','SELECT') AS app_review_read,
        has_table_privilege('nodaltra_app','public.nodaltra_agro_cost_reviews','INSERT') AS app_review_insert,
        has_table_privilege('nodaltra_app','public.nodaltra_agro_cost_reviews','UPDATE') AS app_review_update,
        has_table_privilege('anon','public.nodaltra_agro_cost_entries_v2','SELECT') AS anon_v2_read,
        has_table_privilege('authenticated','public.nodaltra_agro_cost_allocations_v2','INSERT') AS authenticated_v2_insert,
        has_table_privilege('service_role','public.nodaltra_agro_cost_entries_v2','SELECT') AS service_v2_read,
        has_table_privilege('nodaltra_app','public.nodaltra_agro_cost_entries_v2','SELECT') AS app_v2_read,
        has_table_privilege('nodaltra_app','public.nodaltra_agro_cost_entries_v2','INSERT') AS app_v2_insert,
        has_table_privilege('nodaltra_app','public.nodaltra_agro_cost_entries_v2','UPDATE') AS app_v2_update,
        has_table_privilege('nodaltra_app','public.nodaltra_agro_cost_entries_v2','DELETE') AS app_v2_delete,
        has_table_privilege('nodaltra_app','public.nodaltra_agro_cost_allocations_v2','SELECT') AS app_v2_alloc_read,
        has_table_privilege('nodaltra_app','public.nodaltra_agro_cost_allocations_v2','INSERT') AS app_v2_alloc_insert,
        has_table_privilege('nodaltra_app','public.nodaltra_agro_cost_allocations_v2','UPDATE') AS app_v2_alloc_update,
        has_table_privilege('nodaltra_app','public.nodaltra_agro_cost_allocations_v2','DELETE') AS app_v2_alloc_delete,
        has_table_privilege('nodaltra_app','public.nodaltra_agro_cost_coverage_attestations','SELECT') AS app_coverage_read,
        has_table_privilege('nodaltra_app','public.nodaltra_agro_cost_coverage_attestations','INSERT') AS app_coverage_insert,
        has_table_privilege('nodaltra_app','public.nodaltra_agro_cost_coverage_attestations','UPDATE') AS app_coverage_update,
        has_table_privilege('nodaltra_app','public.nodaltra_agro_cost_coverage_attestations','DELETE') AS app_coverage_delete
    `);
    assert.deepEqual(agroCostPrivileges.rows[0], {
      anon_read:false,authenticated_insert:false,service_read:false,
      app_read:true,app_insert:true,app_update:false,app_delete:false,
      app_review_read:true,app_review_insert:true,app_review_update:false,
      anon_v2_read:false,authenticated_v2_insert:false,service_v2_read:false,
      app_v2_read:true,app_v2_insert:true,app_v2_update:false,app_v2_delete:false,
      app_v2_alloc_read:true,app_v2_alloc_insert:true,app_v2_alloc_update:false,app_v2_alloc_delete:false,
      app_coverage_read:true,app_coverage_insert:true,app_coverage_update:false,app_coverage_delete:false
    }, 'lot cost capture and review ledgers are tenant-private and append-only');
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
      [['nodaltra_field_intakes','nodaltra_field_intake_events','nodaltra_producer_signals','nodaltra_producer_signal_events','nodaltra_operating_system_baselines','nodaltra_operational_monitoring_observations','nodaltra_operating_outcome_assessments','nodaltra_agent_authorization_grants','nodaltra_agent_tool_call_reservations']]
    );
    assert.equal(fieldRls.rowCount,9,'Acompana, producer evidence, OS monitoring and agent-governance tables exist');
    for(const row of fieldRls.rows){
      assert.equal(row.relrowsecurity,true,row.relname+' RLS enabled');
      assert.equal(row.relforcerowsecurity,true,row.relname+' FORCE RLS enabled');
    }

    const weatherCheckpointAcl = await admin.query(`
      SELECT
        has_table_privilege('nodaltra_app','public.nodaltra_weather_ingestion_checkpoints','SELECT') AS app_read,
        has_table_privilege('nodaltra_app','public.nodaltra_weather_ingestion_checkpoints','INSERT') AS app_insert,
        has_table_privilege('nodaltra_app','public.nodaltra_weather_ingestion_checkpoints','UPDATE') AS app_update,
        has_table_privilege('nodaltra_app','public.nodaltra_weather_ingestion_checkpoints','DELETE') AS app_delete,
        has_table_privilege('anon','public.nodaltra_weather_ingestion_checkpoints','SELECT') AS anon_read,
        has_table_privilege('authenticated','public.nodaltra_weather_ingestion_checkpoints','SELECT') AS authenticated_read,
        has_function_privilege('nodaltra_app','public.nodaltra_weather_ingestion_targets()','EXECUTE') AS app_targets,
        has_function_privilege('nodaltra_app','public.nodaltra_append_weather_observation(text,text,text,integer,text,jsonb)','EXECUTE') AS app_append,
        has_function_privilege('nodaltra_app','public.nodaltra_claim_weather_source_slot(text,text,text,integer,text,text)','EXECUTE') AS app_claim,
        has_function_privilege('nodaltra_app','public.nodaltra_finish_weather_source_slot(text,text,text,integer,text,text,boolean)','EXECUTE') AS app_finish,
        has_function_privilege('anon','public.nodaltra_weather_ingestion_targets()','EXECUTE') AS anon_targets,
        has_function_privilege('authenticated','public.nodaltra_append_weather_observation(text,text,text,integer,text,jsonb)','EXECUTE') AS authenticated_append
    `);
    assert.deepEqual(weatherCheckpointAcl.rows[0], {
      app_read:false,app_insert:false,app_update:false,app_delete:false,
      anon_read:false,authenticated_read:false,
      app_targets:true,app_append:true,app_claim:true,app_finish:true,
      anon_targets:false,authenticated_append:false
    }, 'weather retry state is private and only four narrow SQL capabilities are executable by nodaltra_app');

    await assert.rejects(
      () => app.query("SELECT * FROM public.nodaltra_weather_ingestion_checkpoints"),
      error => error.code === '42501'
    );
    const emptyWeatherTargets = await app.query("SELECT * FROM public.nodaltra_weather_ingestion_targets()");
    assert.equal(emptyWeatherTargets.rowCount,0,'no weather site is exposed until a current owner-consented baseline exists');
    const deniedWeatherClaim = await app.query(
      "SELECT public.nodaltra_claim_weather_source_slot('tenant-a','location-a','unapproved_weather_baseline',1,'qro_field','nasa_power_daily') AS claimed"
    );
    assert.equal(deniedWeatherClaim.rows[0].claimed,false,'unapproved or nonexistent weather baseline cannot reserve a source slot');
    const deniedWeatherFinish = await app.query(
      "SELECT public.nodaltra_finish_weather_source_slot('tenant-a','location-a','unapproved_weather_baseline',1,'qro_field','nasa_power_daily',true) AS finished"
    );
    assert.equal(deniedWeatherFinish.rows[0].finished,false,'a collector cannot finish an unclaimed source slot');

    const publicViews = await admin.query(`
      SELECT c.relname, COALESCE(array_to_string(c.reloptions, ','), '') AS options
      FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='public' AND c.relkind='v'
        AND c.relname=ANY($1)
    `,[['nodaltra_agro_public_supply','nodaltra_agro_public_demand','nodaltra_b2b_public_listings']]);
    assert.equal(publicViews.rowCount,3,'all public projections exist');
    for (const view of publicViews.rows) {
      assert.ok(view.options.includes('security_invoker=true'), view.relname + ' must use security_invoker');
    }
    assert.ok(Number((await app.query("SELECT count(*) FROM nodaltra_agro_ref_sources")).rows[0].count) > 0);
    await admin.query("GRANT nodaltra_agro_ingest TO postgres WITH SET TRUE");
    const ingestClient = await admin.connect();
    try {
      await ingestClient.query("BEGIN");
      await ingestClient.query("SET LOCAL ROLE nodaltra_agro_ingest");
      await ingestClient.query("INSERT INTO nodaltra_agro_ref_ingestion_runs(source_code,reference_year,source_sha256,source_bytes,status) VALUES ('SIAP_PECUARIO_MUNI',2025,repeat('a',64),1000,'running')");
      assert.equal(Number((await ingestClient.query("SELECT count(*) FROM nodaltra_agro_ref_ingestion_runs")).rows[0].count), 1);
      await ingestClient.query("INSERT INTO nodaltra_agro_ref_crop_production(source_code,agricultural_year,geography_code,geography_label,state_code,municipality_code,municipality_label,crop_code,crop_name,production_unit,cycle_code,cycle_name,modality_code,modality_name,production_volume,record_key,source_sha256,source_url) VALUES ('SIAP_AGRICOLA_MUNI',2025,'MX-QRO','Querétaro','MX-QRO','22-014','El Marqués','001','Maíz grano','Toneladas','pv','Primavera-Verano','temporal','Temporal',5500,repeat('b',64),repeat('c',64),'https://nube.agricultura.gob.mx/datosAbiertos/Agricola.php')");
      assert.equal(Number((await ingestClient.query("SELECT count(*) FROM nodaltra_agro_ref_crop_production")).rows[0].count), 1);
      await ingestClient.query(`INSERT INTO nodaltra_agro_ref_market_quotes
        (source_code,observed_on,market_code,market_name,state_code,product_code,product_name,product_category,origin,quality_grade,presentation,presentation_quantity,presentation_unit,price_min,price_max,price_mode,normalized_min_per_kg,normalized_max_per_kg,normalized_mode_per_kg,normalization_method,source_url,source_sha256,source_record_id,reviewed_at,reviewed_by_hash,review_status)
        VALUES ('SNIIM_REVIEWED_CAPTURE',DATE '2026-12-31','QRO_TEST_MARKET','Mercado de prueba','MX-QRO','tomate_prueba','Tomate de prueba','frutas_hortalizas','Querétaro','Primera','caja',20,'kg',100,120,110,5,6,5.5,'presentation_quantity_to_kg:20','https://www.economia-sniim.gob.mx/Nuevo/',repeat('d',64),'TEST-QUOTE-1',now(),repeat('e',64),'human_reviewed')`);
      assert.equal(Number((await ingestClient.query("SELECT count(*) FROM nodaltra_agro_ref_market_quotes WHERE source_code='SNIIM_REVIEWED_CAPTURE'")).rows[0].count), 1);
      await ingestClient.query(`INSERT INTO nodaltra_agro_ref_indicators
        (source_code,indicator_code,indicator_name,period_start,period_end,geography_code,geography_label,value,unit,variation_basis,reference_base,observation_status,source_url,metadata)
        VALUES ('INEGI_BIE_API','test.inpc.annual','Indicador de prueba INEGI BIE',DATE '2025-01-01',DATE '2025-12-31','MX-QRO','Querétaro',4.25,'%','annual_pct','INPC','official','https://www.inegi.org.mx/servicios/api-indicadores/','{"indicatorId":"123456","timePeriod":"2025"}'::jsonb)`);
      assert.equal(Number((await ingestClient.query("SELECT count(*) FROM nodaltra_agro_ref_indicators WHERE source_code='INEGI_BIE_API'")).rows[0].count), 1);
      await ingestClient.query(`INSERT INTO public.nodaltra_agro_ref_establishments
        (source_code,establishment_id,clee,establishment_name,activity_code,activity_name,activity_category,network_role,employment_size_band,state_code,municipality_code,municipality_name,longitude_approx,latitude_approx,source_response_sha256,record_sha256,source_url,metadata)
        VALUES ('INEGI_DENUE_API','123456','22014012345678901','Distribuidora Agrícola del Centro','431130','Comercio al por mayor de frutas y verduras frescas','crop','crop_distribution_channel','11 a 30 personas','22','014','Querétaro',-100.36,20.59,repeat('f',64),repeat('a',64),'https://www.inegi.org.mx/servicios/api_denue.html','{"exactAddressStored":false,"contactDetailsStored":false,"purchasingIntentVerified":false}'::jsonb)`);
      assert.equal(Number((await ingestClient.query("SELECT count(*) FROM nodaltra_agro_ref_establishments WHERE source_code='INEGI_DENUE_API'")).rows[0].count), 1);
      await ingestClient.query("SET LOCAL ROLE nodaltra_app");
      assert.equal(Number((await ingestClient.query("SELECT count(*) FROM nodaltra_agro_ref_crop_production")).rows[0].count), 1, "application role can read imported public crop reference data");
      assert.equal(Number((await ingestClient.query("SELECT count(*) FROM nodaltra_agro_ref_market_quotes WHERE source_code='SNIIM_REVIEWED_CAPTURE'")).rows[0].count), 1, "application role can read reviewed SNIIM quotes");
      assert.equal(Number((await ingestClient.query("SELECT count(*) FROM nodaltra_agro_ref_indicators WHERE source_code='INEGI_BIE_API'")).rows[0].count), 1, "application role can read persisted INEGI BIE series");
      assert.equal(Number((await ingestClient.query("SELECT count(*) FROM nodaltra_agro_ref_establishments WHERE source_code='INEGI_DENUE_API'")).rows[0].count), 1, "application role can read persisted DENUE reference establishments");
      const denueColumns = await ingestClient.query("SELECT attname FROM pg_attribute WHERE attrelid='public.nodaltra_agro_ref_establishments'::regclass AND attnum>0 AND NOT attisdropped");
      assert.equal(denueColumns.rows.some(row => /telefono|phone|email|correo|calle|address|razon_social/i.test(row.attname)), false, "DENUE persistence schema excludes contact and exact-address fields");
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
    const reviewerId='cccccccc-cccc-4ccc-8ccc-cccccccccccd';
    const reviewerMembership='eeeeeeee-eeee-4eee-8eee-eeeeeeeeee01';
    const reviewerTenantBMembership='eeeeeeee-eeee-4eee-8eee-eeeeeeeeee03';
    const reviewerTenantBBinding='eeeeeeee-eeee-4eee-8eee-eeeeeeeeee04';
    const reviewerRole='ffffffff-ffff-4fff-8fff-fffffffffff1';
    const reviewerBinding='eeeeeeee-eeee-4eee-8eee-eeeeeeeeee02';
    await admin.query("INSERT INTO nodaltra_tenants(tenant_id,name) VALUES ('tenant-a','Tenant A'),('tenant-b','Tenant B'),('tenant-c','Tenant C')");
    const modelProfile = { schemaVersion:1, industryCode:"producer_manufacturer", organizationStructure:"single_location", enabledModules:["identity_access","catalog_basic"], settings:{ currencyCode:"MXN", timeZone:"America/Mexico_City", channels:["wholesale"], inventoryMode:"none" } };
    await admin.query("INSERT INTO nodaltra_business_model_profiles(tenant_id,schema_version,industry_code,organization_structure,revision,profile_json,updated_by) VALUES ('tenant-a',1,'producer_manufacturer','single_location',1,$1::jsonb,$2)",[JSON.stringify(modelProfile),'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa']);
    await admin.query("INSERT INTO nodaltra_business_model_profile_revisions(tenant_id,revision,schema_version,profile_json,changed_by) VALUES ('tenant-a',1,1,$1::jsonb,$2)",[JSON.stringify(modelProfile),'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa']);

    const protectedTables = ['nodaltra_devices','nodaltra_aggregate_versions','nodaltra_command_receipts','nodaltra_domain_events','nodaltra_outbox','nodaltra_catalog_items','nodaltra_orders','nodaltra_order_lines','nodaltra_catalog_sync_state','nodaltra_consumer_inbox','nodaltra_kitchen_tickets','nodaltra_kitchen_ticket_lines','nodaltra_kitchen_ticket_transitions','nodaltra_tenants','nodaltra_locations','nodaltra_memberships','nodaltra_roles','nodaltra_role_permissions','nodaltra_membership_role_bindings','nodaltra_inventory_items','nodaltra_inventory_balances','nodaltra_product_recipes','nodaltra_product_recipe_lines','nodaltra_inventory_movements','nodaltra_invitations','nodaltra_catalog_control','nodaltra_business_model_profiles','nodaltra_business_model_profile_revisions','nodaltra_supplier_accounts','nodaltra_supplier_items','nodaltra_purchase_orders','nodaltra_purchase_order_lines','nodaltra_goods_receipts','nodaltra_goods_receipt_lines','nodaltra_carriers','nodaltra_logistics_routes','nodaltra_shipments','nodaltra_route_stops','nodaltra_shipment_events','nodaltra_payment_records','nodaltra_payment_events','nodaltra_reconciliation_batches','nodaltra_reconciliation_lines','nodaltra_b2b_listings','nodaltra_b2b_orders','nodaltra_b2b_order_lines','nodaltra_b2b_order_events','nodaltra_platform_state','nodaltra_schema_migrations','nodaltra_agro_ref_sources','nodaltra_agro_ref_indicators','nodaltra_agro_ref_market_quotes','nodaltra_agro_ref_livestock_production','nodaltra_agro_ref_ingestion_runs','nodaltra_agro_ref_crop_production','nodaltra_agro_ref_establishments','nodaltra_agro_production_units','nodaltra_agro_production_cycles','nodaltra_agro_lots','nodaltra_agro_cost_entries','nodaltra_agro_cost_reviews','nodaltra_agro_cost_entries_v2','nodaltra_agro_cost_allocations_v2','nodaltra_agro_cost_coverage_attestations','nodaltra_agro_loss_events','nodaltra_agro_quality_checks','nodaltra_agro_traceability_events','nodaltra_agro_supply_offers','nodaltra_agro_demand_requests','nodaltra_agro_matches','nodaltra_agro_order_reservations','nodaltra_flow_events','nodaltra_flow_run_refs','nodaltra_problem_cases','nodaltra_problem_model_versions','nodaltra_problem_case_events','nodaltra_problem_observations','nodaltra_problem_interventions','nodaltra_problem_intervention_events','nodaltra_problem_evolution_assessments','nodaltra_problem_intervention_tasks','nodaltra_problem_intervention_task_events','nodaltra_field_intakes','nodaltra_field_intake_events','nodaltra_producer_signals','nodaltra_producer_signal_events'];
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
    await admin.query("INSERT INTO nodaltra_roles(tenant_id,role_id,code,name,is_system) VALUES ('tenant-a','33333333-3333-4333-8333-333333333333','owner','Owner',true),('tenant-a','ffffffff-ffff-4fff-8fff-fffffffffff1','manager','Manager',true),('tenant-b','44444444-4444-4444-8444-444444444444','owner','Owner',true)");

    await admin.query("INSERT INTO nodaltra_role_permissions(tenant_id,role_id,permission_code) VALUES ('tenant-a','33333333-3333-4333-8333-333333333333','operations.read'),('tenant-a','33333333-3333-4333-8333-333333333333','operations.manage'),('tenant-a','33333333-3333-4333-8333-333333333333','team.manage'),('tenant-a','33333333-3333-4333-8333-333333333333','field.intake.submit'),('tenant-a','33333333-3333-4333-8333-333333333333','field.sensitive.read'),('tenant-a','33333333-3333-4333-8333-333333333333','agro.reference.read'),('tenant-a','33333333-3333-4333-8333-333333333333','agro.public_demand.read'),('tenant-a','33333333-3333-4333-8333-333333333333','platform.organization.manage'),('tenant-b','44444444-4444-4444-8444-444444444444','operations.read'),('tenant-b','44444444-4444-4444-8444-444444444444','agent.grant.read'),('tenant-b','44444444-4444-4444-8444-444444444444','agent.grant.execute'),('tenant-b','44444444-4444-4444-8444-444444444444','operations.manage')");
    await admin.query("INSERT INTO nodaltra_membership_role_bindings(tenant_id,binding_id,membership_id,role_id,scope_type,scope_id) VALUES ('tenant-a','55555555-5555-4555-8555-555555555555','11111111-1111-4111-8111-111111111111','33333333-3333-4333-8333-333333333333','tenant','*'),('tenant-b','66666666-6666-4666-8666-666666666666','22222222-2222-4222-8222-222222222222','44444444-4444-4444-8444-444444444444','tenant','*')");
    await admin.query("INSERT INTO nodaltra_memberships(tenant_id,membership_id,user_id,email,display_name,status) VALUES ('tenant-a',$1,$2,'reviewer@example.com','Reviewer','active'),('tenant-b',$3,$2,'reviewer-b@example.com','Reviewer B','active')",[reviewerMembership,reviewerId,reviewerTenantBMembership]);
    await admin.query("INSERT INTO nodaltra_membership_role_bindings(tenant_id,binding_id,membership_id,role_id,scope_type,scope_id) VALUES ('tenant-a',$1,$2,$3,'tenant','*'),('tenant-b',$4,$5,'44444444-4444-4444-8444-444444444444','tenant','*')",[reviewerBinding,reviewerMembership,reviewerRole,reviewerTenantBBinding,reviewerTenantBMembership]);
    await admin.query(
      "INSERT INTO nodaltra_role_permissions(tenant_id,role_id,permission_code) VALUES " +
      "('tenant-a','33333333-3333-4333-8333-333333333333','operating_system.baseline.read')," +
      "('tenant-a','33333333-3333-4333-8333-333333333333','operating_system.baseline.manage')," +
      "('tenant-a','33333333-3333-4333-8333-333333333333','operating_system.monitoring.read')," +
      "('tenant-a','33333333-3333-4333-8333-333333333333','operating_system.monitoring.write')," +
      "('tenant-a','33333333-3333-4333-8333-333333333333','operating_system.outcome.review')," +
      "('tenant-a','33333333-3333-4333-8333-333333333333','agent.grant.read')," +
      "('tenant-a','33333333-3333-4333-8333-333333333333','agent.grant.manage')," +
      "('tenant-a','33333333-3333-4333-8333-333333333333','agent.grant.approve')," +
      "('tenant-a','33333333-3333-4333-8333-333333333333','agent.grant.revoke')," +
      "('tenant-a','33333333-3333-4333-8333-333333333333','agent.grant.execute')"
    );
    await admin.query(
      "INSERT INTO nodaltra_role_permissions(tenant_id,role_id,permission_code) VALUES " +
      "('tenant-a','ffffffff-ffff-4fff-8fff-fffffffffff1','agent.grant.read')," +
      "('tenant-a','ffffffff-ffff-4fff-8fff-fffffffffff1','agent.grant.approve')," +
      "('tenant-a','ffffffff-ffff-4fff-8fff-fffffffffff1','agent.grant.execute')"
    );
    const governanceBaseline = {
      schemaVersion:1,baselineId:"qro_producer_baseline",version:1,tenantId:"tenant-a",locationId:"location-a",
      ownerActorId:userA,status:"owner_review_pending",jurisdiction:{countryCode:"MX",stateCode:"MX-QUE",municipalityCode:"MX-QUE-014"},
      businessProfile:{industryCode:"agriculture",organizationType:"producer",activityCodes:["crop_production"]},
      systems:[{systemId:"nodaltra_agro_inventory",systemType:"nodaltra_native",accessMode:"read_only",dataClasses:["inventory_availability"]}],
      pathways:[{pathwayId:"inventory_to_sale",systemRefs:["nodaltra_agro_inventory"],dataClasses:["inventory_availability"]}],
      monitoringPolicy:{},
      monitoringConsent:{status:"not_granted",grantedByActorId:null,grantedAt:null,purposeCodes:["operational_monitoring"],revokedAt:null,revocationReason:null},
      dataPolicy:{permittedDataClasses:["inventory_availability"],permittedPurposes:["operational_monitoring"]},
      createdAt:"2026-12-30T12:00:00Z",approvedAt:null,approvedByActorId:null
    };
    const approvedGovernanceBaseline = {
      ...governanceBaseline,
      version:2,
      status:"approved",
      monitoringConsent:{
        status:"granted",grantedByActorId:userA,grantedAt:"2026-12-30T12:30:00Z",
        purposeCodes:["operational_monitoring"],revokedAt:null,revocationReason:null
      },
      approvedAt:"2026-12-30T12:30:00Z",
      approvedByActorId:userA
    };
    const staleGovernanceObservation = {
      schemaVersion:1,observationId:"obs_qro_stale",baselineId:"qro_producer_baseline",baselineVersion:1,
      tenantId:"tenant-a",systemId:"nodaltra_agro_inventory",pathwayId:"inventory_to_sale",observedAt:"2026-12-30T11:00:00Z",
      recordedAt:"2026-12-30T12:00:00Z"
    };
    const governanceObservation = {
      schemaVersion:1,observationId:"obs_qro_001",baselineId:"qro_producer_baseline",baselineVersion:2,
      tenantId:"tenant-a",systemId:"nodaltra_agro_inventory",pathwayId:"inventory_to_sale",observedAt:"2026-12-30T11:00:00Z",
      recordedAt:"2026-12-30T12:30:00Z"
    };
    const governanceApp = await app.connect();
    try {
      await governanceApp.query("BEGIN");
      await governanceApp.query(
        "SELECT set_config('app.user_id',$1,true),set_config('app.tenant_id','tenant-a',true),set_config('app.location_id','location-a',true)",
        [userA]
      );
      await governanceApp.query(
        "INSERT INTO nodaltra_operating_system_baselines(tenant_id,location_id,baseline_id,version,owner_actor_id,status,baseline_json,created_by) VALUES ('tenant-a','location-a','qro_producer_baseline',1,$1,'owner_review_pending',$2::jsonb,$1)",
        [userA,JSON.stringify(governanceBaseline)]
      );
      await governanceApp.query(
        "INSERT INTO nodaltra_operating_system_baselines(tenant_id,location_id,baseline_id,version,owner_actor_id,status,baseline_json,created_by) VALUES ('tenant-a','location-a','qro_producer_baseline',2,$1,'approved',$2::jsonb,$1)",
        [userA,JSON.stringify(approvedGovernanceBaseline)]
      );
      await governanceApp.query("SAVEPOINT stale_observation_check");
      await assert.rejects(
        () => governanceApp.query(
          "INSERT INTO nodaltra_operational_monitoring_observations(tenant_id,location_id,observation_id,baseline_id,baseline_version,system_id,pathway_id,observed_at,recorded_at,observation_json,created_by) VALUES ('tenant-a','location-a','obs_qro_stale','qro_producer_baseline',1,'nodaltra_agro_inventory','inventory_to_sale','2026-12-30T11:00:00Z','2026-12-30T12:00:00Z',$1::jsonb,$2)",
          [JSON.stringify(staleGovernanceObservation),userA]
        ),
        error => error.code==='42501'
      );
      await governanceApp.query("ROLLBACK TO SAVEPOINT stale_observation_check");
      await governanceApp.query(
        "INSERT INTO nodaltra_operational_monitoring_observations(tenant_id,location_id,observation_id,baseline_id,baseline_version,system_id,pathway_id,observed_at,recorded_at,observation_json,created_by) VALUES ('tenant-a','location-a','obs_qro_001','qro_producer_baseline',2,'nodaltra_agro_inventory','inventory_to_sale','2026-12-30T11:00:00Z','2026-12-30T12:30:00Z',$1::jsonb,$2)",
        [JSON.stringify(governanceObservation),userA]
      );
      await governanceApp.query(
        "INSERT INTO nodaltra_operating_outcome_assessments(tenant_id,location_id,assessment_id,baseline_id,baseline_version,outcome_evidence,owner_review,readiness_snapshot,created_by) VALUES ('tenant-a','location-a','aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa','qro_producer_baseline',2,'[]'::jsonb,$1::jsonb,'{}'::jsonb,$2)",
        [JSON.stringify({actorId:userA,decision:"confirmed",reviewedAt:"2026-12-30T12:30:00Z",evidenceRefs:["owner-note-1"]}),userA]
      );
      assert.equal((await governanceApp.query("SELECT baseline_id FROM nodaltra_operating_system_baselines")).rowCount,2);
      assert.equal((await governanceApp.query("SELECT observation_id FROM nodaltra_operational_monitoring_observations")).rowCount,1);
      assert.equal((await governanceApp.query("SELECT assessment_id FROM nodaltra_operating_outcome_assessments")).rowCount,1);
      await governanceApp.query("SELECT set_config('app.location_id','location-a2',true)");
      assert.equal((await governanceApp.query("SELECT baseline_id FROM nodaltra_operating_system_baselines")).rowCount,0,"another location in the same tenant cannot read the baseline");
      await governanceApp.query("SELECT set_config('app.user_id',$1,true),set_config('app.tenant_id','tenant-b',true),set_config('app.location_id','location-b',true)",[userB]);
      assert.equal((await governanceApp.query("SELECT baseline_id FROM nodaltra_operating_system_baselines")).rowCount,0,"another tenant cannot read the baseline");
      assert.equal((await governanceApp.query("SELECT observation_id FROM nodaltra_operational_monitoring_observations")).rowCount,0,"another tenant cannot read observations");
      assert.equal((await governanceApp.query("SELECT assessment_id FROM nodaltra_operating_outcome_assessments")).rowCount,0,"another tenant cannot read outcome reviews");
      await governanceApp.query("COMMIT");

      // A delayed completion from version 1 must not overwrite a version-2 slot.
      await admin.query(
        "INSERT INTO public.nodaltra_weather_ingestion_checkpoints " +
        "(tenant_id,location_id,baseline_id,baseline_version,site_id,provider_id,last_attempt_at,next_allowed_at,last_outcome) " +
        "VALUES ('tenant-a','location-a','qro_producer_baseline',2,'qro_field','nasa_power_daily',clock_timestamp(),clock_timestamp()+interval '24 hours','started')"
      );
      const staleWeatherFinish = await app.query(
        "SELECT public.nodaltra_finish_weather_source_slot('tenant-a','location-a','qro_producer_baseline',1,'qro_field','nasa_power_daily',true) AS finished"
      );
      assert.equal(staleWeatherFinish.rows[0].finished,false,'a version-1 completion cannot finish a version-2 weather slot');
      const unmodifiedWeatherSlot = await admin.query(
        "SELECT baseline_version,last_outcome,last_success_at FROM public.nodaltra_weather_ingestion_checkpoints " +
        "WHERE tenant_id='tenant-a' AND location_id='location-a' AND baseline_id='qro_producer_baseline' " +
        "AND site_id='qro_field' AND provider_id='nasa_power_daily'"
      );
      assert.equal(unmodifiedWeatherSlot.rows[0].baseline_version,2);
      assert.equal(unmodifiedWeatherSlot.rows[0].last_outcome,'started');
      assert.equal(unmodifiedWeatherSlot.rows[0].last_success_at,null);

      const currentWeatherFinish = await app.query(
        "SELECT public.nodaltra_finish_weather_source_slot('tenant-a','location-a','qro_producer_baseline',2,'qro_field','nasa_power_daily',true) AS finished"
      );
      assert.equal(currentWeatherFinish.rows[0].finished,true,'the matching baseline version can finish its own weather slot');
      const completedWeatherSlot = await admin.query(
        "SELECT baseline_version,last_outcome,last_success_at FROM public.nodaltra_weather_ingestion_checkpoints " +
        "WHERE tenant_id='tenant-a' AND location_id='location-a' AND baseline_id='qro_producer_baseline' " +
        "AND site_id='qro_field' AND provider_id='nasa_power_daily'"
      );
      assert.equal(completedWeatherSlot.rows[0].baseline_version,2);
      assert.equal(completedWeatherSlot.rows[0].last_outcome,'succeeded');
      assert.ok(completedWeatherSlot.rows[0].last_success_at);


    } catch (error) {
      try { await governanceApp.query("ROLLBACK"); } catch {}
      throw error;
    } finally {
      governanceApp.release();
    }
    const governanceTableNames = [
      'nodaltra_operating_system_baselines',
      'nodaltra_operational_monitoring_observations',
      'nodaltra_operating_outcome_assessments'
    ];
    const governancePrivileges = await admin.query(
      "SELECT table_name, privilege, " +
      "has_table_privilege('nodaltra_app','public.' || table_name,privilege) AS granted " +
      "FROM (VALUES " +
      "('nodaltra_operating_system_baselines')," +
      "('nodaltra_operational_monitoring_observations')," +
      "('nodaltra_operating_outcome_assessments')) AS target(table_name) " +
      "CROSS JOIN (VALUES ('SELECT'),('INSERT'),('UPDATE'),('DELETE'),('TRUNCATE'),('REFERENCES'),('TRIGGER')) AS requested(privilege) " +
      "ORDER BY table_name,privilege"
    );
    assert.equal(governancePrivileges.rowCount, 21, 'all seven effective table privileges are checked for each governance table');
    for (const row of governancePrivileges.rows) {
      assert.equal(
        row.granted,
        row.privilege === 'SELECT' || row.privilege === 'INSERT',
        row.table_name + ' must grant only SELECT/INSERT to nodaltra_app; unexpected privilege: ' + row.privilege
      );
    }
    const governanceColumnPrivileges = await admin.query(
      "SELECT c.relname AS table_name,a.attname AS column_name,r.rolname AS grantee," +
      "x.privilege_type " +
      "FROM pg_attribute a " +
      "JOIN pg_class c ON c.oid=a.attrelid " +
      "JOIN pg_namespace n ON n.oid=c.relnamespace " +
      "CROSS JOIN LATERAL aclexplode(a.attacl) x " +
      "JOIN pg_roles r ON r.oid=x.grantee " +
      "WHERE n.nspname='public' AND c.relname=ANY($1) " +
      "AND a.attnum>0 AND NOT a.attisdropped AND r.rolname='nodaltra_app'",
      [governanceTableNames]
    );
    assert.equal(governanceColumnPrivileges.rowCount, 0, 'nodaltra_app must have no direct column-level ACL entries; SELECT/INSERT are table-level only');

    await assert.rejects(
      () => admin.query("UPDATE nodaltra_operating_system_baselines SET status='approved' WHERE baseline_id='qro_producer_baseline'"),
      error => error.code==='55000'
    );
    await assert.rejects(
      () => admin.query("DELETE FROM nodaltra_operational_monitoring_observations WHERE observation_id='obs_qro_001'"),
      error => error.code==='55000'
    );
    await assert.rejects(
      () => admin.query("UPDATE nodaltra_operating_outcome_assessments SET readiness_snapshot='{}'::jsonb WHERE assessment_id='aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa'"),
      error => error.code==='55000'
    );

    const agentGrantPending = {
      schemaVersion:1,grantId:"inventory_availability_read",version:1,tenantId:"tenant-a",
      baselineId:"qro_producer_baseline",baselineVersion:2,
      agentId:"inventory_availability",serviceId:"agro_inventory_monitoring",serviceVersion:1,
      status:"pending",issuedByActorId:userA,approvedByActorId:null,approvedAt:null,
      validFrom:"2026-12-30T12:30:00Z",expiresAt:"2027-01-30T12:30:00Z",
      scope:{systemIds:["nodaltra_agro_inventory"],pathwayIds:["inventory_to_sale"],resourceTypes:["lot_inventory_summary"],dataClasses:["inventory_availability"]},
      purposeCodes:["operational_monitoring"],toolCodes:["get_agro_lot_decision_context"],
      allowedActionLevels:["L1"],
      actionGrants:[{actionCode:"inventory_read",toolCode:"get_agro_lot_decision_context",actionLevel:"L1",purposeCode:"operational_monitoring",resourceTypes:["lot_inventory_summary"]}],
      requiredHumanRoles:[],
      limits:{maxToolCallsPerRun:2,maxCallsPerHour:10,maxRecordsPerRead:10,maxResultBytes:4096},
      sharingPolicy:{crossTenantAccess:false,externalDisclosure:false,modelTraining:false},
      revokedAt:null,revocationReason:null
    };
    const agentActiveGrant = {
      ...agentGrantPending,version:2,status:"active",approvedByActorId:reviewerId,
      approvedAt:"2026-12-30T12:40:00Z"
    };
    const agentRevokedGrant = {
      ...agentActiveGrant,version:3,status:"revoked",
      revokedAt:"2026-12-30T13:00:00Z",revocationReason:"Owner revoked test capability."
    };
    const agentGrantApp = await app.connect();
    try {
      await agentGrantApp.query("BEGIN");
      await agentGrantApp.query(
        "SELECT set_config('app.user_id',$1,true),set_config('app.tenant_id','tenant-a',true),set_config('app.location_id','location-a',true)",
        [userA]
      );
      await agentGrantApp.query("SAVEPOINT agent_l4_bypass_check");
      const agentL4BypassGrant = {
        ...agentGrantPending,
        grantId:"agent_l4_bypass",
        allowedActionLevels:["L4"],
        actionGrants:[{
          ...agentGrantPending.actionGrants[0],
          actionLevel:"L4"
        }]
      };
      await assert.rejects(
        () => agentGrantApp.query(
          "INSERT INTO nodaltra_agent_authorization_grants(tenant_id,location_id,grant_id,version,agent_id,service_id,service_version,baseline_id,baseline_version,status,issued_by_actor_id,approved_by_actor_id,revoked_by_actor_id,expires_at,grant_json,created_by) " +
          "VALUES ('tenant-a','location-a',$1,1,$2,$3,1,$4,2,'pending',$5,NULL,NULL,$6,$7::jsonb,$5)",
          [agentL4BypassGrant.grantId,agentL4BypassGrant.agentId,agentL4BypassGrant.serviceId,
            agentL4BypassGrant.baselineId,agentL4BypassGrant.issuedByActorId,agentL4BypassGrant.expiresAt,
            JSON.stringify(agentL4BypassGrant)]
        ),
        error=>error.code==='23514'
      );
      await agentGrantApp.query("ROLLBACK TO SAVEPOINT agent_l4_bypass_check");
      await agentGrantApp.query(
        "INSERT INTO nodaltra_agent_authorization_grants(tenant_id,location_id,grant_id,version,agent_id,service_id,service_version,baseline_id,baseline_version,status,issued_by_actor_id,approved_by_actor_id,revoked_by_actor_id,expires_at,grant_json,created_by) " +
        "VALUES ('tenant-a','location-a',$1,1,$2,$3,1,$4,2,'pending',$5,NULL,NULL,$6,$7::jsonb,$5)",
        [agentGrantPending.grantId,agentGrantPending.agentId,agentGrantPending.serviceId,
          agentGrantPending.baselineId,agentGrantPending.issuedByActorId,agentGrantPending.expiresAt,
          JSON.stringify(agentGrantPending)]
      );
      await agentGrantApp.query("SELECT set_config('app.user_id',$1,true)",[reviewerId]);
      await agentGrantApp.query(
        "INSERT INTO nodaltra_agent_authorization_grants(tenant_id,location_id,grant_id,version,agent_id,service_id,service_version,baseline_id,baseline_version,status,issued_by_actor_id,approved_by_actor_id,revoked_by_actor_id,expires_at,grant_json,created_by) " +
        "VALUES ('tenant-a','location-a',$1,2,$2,$3,1,$4,2,'active',$5,$6,NULL,$7,$8::jsonb,$6)",
        [agentActiveGrant.grantId,agentActiveGrant.agentId,agentActiveGrant.serviceId,
          agentActiveGrant.baselineId,agentActiveGrant.issuedByActorId,agentActiveGrant.approvedByActorId,
          agentActiveGrant.expiresAt,JSON.stringify(agentActiveGrant)]
      );
      await agentGrantApp.query(
        "INSERT INTO nodaltra_agent_tool_call_reservations(tenant_id,location_id,reservation_id,grant_id,grant_version,run_id,agent_id,service_id,service_version,system_id,pathway_id,resource_type,data_class,purpose_code,tool_code,action_code,action_level,record_count,result_bytes,created_by) " +
        "VALUES ('tenant-a','location-a','99999999-9999-4999-8999-999999999999',$1,2,'88888888-8888-4888-8888-888888888888',$2,$3,1,'nodaltra_agro_inventory','inventory_to_sale','lot_inventory_summary','inventory_availability','operational_monitoring','get_agro_lot_decision_context','inventory_read','L1',1,512,$4)",
        [agentActiveGrant.grantId,agentActiveGrant.agentId,agentActiveGrant.serviceId,reviewerId]
      );
      await agentGrantApp.query("COMMIT");
    } catch(error) {
      try { await agentGrantApp.query("ROLLBACK"); } catch {}
      throw error;
    } finally {
      agentGrantApp.release();
    }

    // Suspend the exact baseline after the grant was approved. Revocation must
    // still be possible even though the grant can no longer be used.
    const suspendedGovernanceBaseline = {
      ...approvedGovernanceBaseline,
      version:3,
      status:"suspended",
      monitoringConsent:{
        ...approvedGovernanceBaseline.monitoringConsent,
        status:"revoked",
        revokedAt:"2026-12-30T12:50:00Z",
        revocationReason:"Owner paused monitoring."
      }
    };
    const baselineSuspendApp=await app.connect();
    try {
      await baselineSuspendApp.query("BEGIN");
      await baselineSuspendApp.query(
        "SELECT set_config('app.user_id',$1,true),set_config('app.tenant_id','tenant-a',true),set_config('app.location_id','location-a',true)",
        [userA]
      );
      await baselineSuspendApp.query(
        "INSERT INTO nodaltra_operating_system_baselines(tenant_id,location_id,baseline_id,version,owner_actor_id,status,baseline_json,created_by) VALUES ('tenant-a','location-a','qro_producer_baseline',3,$1,'suspended',$2::jsonb,$1)",
        [userA,JSON.stringify(suspendedGovernanceBaseline)]
      );
      await baselineSuspendApp.query("COMMIT");
    } catch(error) {
      try { await baselineSuspendApp.query("ROLLBACK"); } catch {}
      throw error;
    } finally {
      baselineSuspendApp.release();
    }

    const grantRevokeApp=await app.connect();
    try {
      await grantRevokeApp.query("BEGIN");
      await grantRevokeApp.query(
        "SELECT set_config('app.user_id',$1,true),set_config('app.tenant_id','tenant-a',true),set_config('app.location_id','location-a',true)",
        [userA]
      );
      await grantRevokeApp.query(
        "INSERT INTO nodaltra_agent_authorization_grants(tenant_id,location_id,grant_id,version,agent_id,service_id,service_version,baseline_id,baseline_version,status,issued_by_actor_id,approved_by_actor_id,revoked_by_actor_id,expires_at,grant_json,created_by) " +
        "VALUES ('tenant-a','location-a',$1,3,$2,$3,1,$4,2,'revoked',$5,$6,$7,$8,$9::jsonb,$7)",
        [agentRevokedGrant.grantId,agentRevokedGrant.agentId,agentRevokedGrant.serviceId,
          agentRevokedGrant.baselineId,agentRevokedGrant.issuedByActorId,agentRevokedGrant.approvedByActorId,userA,
          agentRevokedGrant.expiresAt,JSON.stringify(agentRevokedGrant)]
      );
      await grantRevokeApp.query("COMMIT");
    } catch(error) {
      try { await grantRevokeApp.query("ROLLBACK"); } catch {}
      throw error;
    } finally {
      grantRevokeApp.release();
    }

    const agentReadApp = await app.connect();
    try {
      await agentReadApp.query("BEGIN");
      await agentReadApp.query(
        "SELECT set_config('app.user_id',$1,true),set_config('app.tenant_id','tenant-a',true),set_config('app.location_id','location-a',true)",
        [userA]
      );
      const grantHistory = await agentReadApp.query(
        "SELECT version,status FROM nodaltra_agent_authorization_grants WHERE grant_id='inventory_availability_read' ORDER BY version"
      );
      assert.deepEqual(grantHistory.rows.map(row=>[Number(row.version),row.status]),[[1,"pending"],[2,"active"],[3,"revoked"]]);
      assert.equal((await agentReadApp.query("SELECT reservation_id FROM nodaltra_agent_tool_call_reservations")).rowCount,1);
      await agentReadApp.query("SELECT set_config('app.location_id','location-a2',true)");
      assert.equal((await agentReadApp.query("SELECT grant_id FROM nodaltra_agent_authorization_grants")).rowCount,0,
        "another location in the same tenant cannot read agent grants");
      assert.equal((await agentReadApp.query("SELECT reservation_id FROM nodaltra_agent_tool_call_reservations")).rowCount,0,
        "another location in the same tenant cannot read tool reservations");
      await agentReadApp.query(
        "SELECT set_config('app.user_id',$1,true),set_config('app.tenant_id','tenant-b',true),set_config('app.location_id','location-b',true)",
        [userB]
      );
      assert.equal((await agentReadApp.query("SELECT grant_id FROM nodaltra_agent_authorization_grants")).rowCount,0,
        "another tenant cannot read agent grants");
      assert.equal((await agentReadApp.query("SELECT reservation_id FROM nodaltra_agent_tool_call_reservations")).rowCount,0,
        "another tenant cannot read tool reservations");
      await agentReadApp.query("COMMIT");
    } catch(error) {
      try { await agentReadApp.query("ROLLBACK"); } catch {}
      throw error;
    } finally {
      agentReadApp.release();
    }

    const agentTablePrivileges = await admin.query(
      "SELECT table_name,privilege,has_table_privilege('nodaltra_app','public.' || table_name,privilege) AS granted " +
      "FROM (VALUES ('nodaltra_agent_authorization_grants'),('nodaltra_agent_tool_call_reservations')) AS target(table_name) " +
      "CROSS JOIN (VALUES ('SELECT'),('INSERT'),('UPDATE'),('DELETE'),('TRUNCATE'),('REFERENCES'),('TRIGGER')) AS requested(privilege) " +
      "ORDER BY table_name,privilege"
    );
    assert.equal(agentTablePrivileges.rowCount,14);
    for(const row of agentTablePrivileges.rows) {
      assert.equal(row.granted,row.privilege==='SELECT'||row.privilege==='INSERT',
        row.table_name+' must grant only SELECT/INSERT to nodaltra_app');
    }
    const agentColumnAcl=await admin.query(
      "SELECT c.relname,a.attname,COALESCE(r.rolname,'PUBLIC') AS grantee,x.privilege_type " +
      "FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid " +
      "JOIN pg_namespace n ON n.oid=c.relnamespace CROSS JOIN LATERAL aclexplode(a.attacl) x " +
      "LEFT JOIN pg_roles r ON r.oid=x.grantee WHERE n.nspname='public' " +
      "AND c.relname=ANY($1) AND a.attnum>0 AND NOT a.attisdropped",
      [['nodaltra_agent_authorization_grants','nodaltra_agent_tool_call_reservations']]
    );
    assert.equal(agentColumnAcl.rowCount,0,'agent grant/reservation tables must have no direct column ACLs for any role or PUBLIC');
    await assert.rejects(
      () => admin.query("UPDATE nodaltra_agent_authorization_grants SET status='active' WHERE grant_id='inventory_availability_read' AND version=1"),
      error=>error.code==='55000'
    );
    await assert.rejects(
      () => admin.query("DELETE FROM nodaltra_agent_tool_call_reservations WHERE grant_id='inventory_availability_read'"),
      error=>error.code==='55000'
    );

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

    await admin.query("INSERT INTO nodaltra_role_permissions(tenant_id,role_id,permission_code) VALUES ('tenant-a',$1,'team.manage'),('tenant-a',$1,'field.intake.submit')",[reviewerRole]);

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
        const costWriter=await app.connect();
        try {
          await costWriter.query('BEGIN');
          await costWriter.query("SELECT set_config('app.user_id',$1,true),set_config('app.tenant_id','tenant-b',true),set_config('app.location_id','location-b',true)",[userB]);
          const costInsert=await costWriter.query(
            "INSERT INTO public.nodaltra_agro_cost_entries(tenant_id,location_id,cost_entry_id,production_lot_id,cost_code,description,record_basis,evidence_status,allocation_status,amount_minor,currency,occurred_on,source_ref,evidence_refs,idempotency_key,created_by) VALUES('tenant-b','location-b',$1,$2,'fertilizer','Fertilizante del ciclo','actual','declared','direct',125000,'MXN',DATE '2026-12-15','supplier-invoice:QRO-001','[\"folio:QRO-001\"]'::jsonb,'lot-cost-entry-0001',$3) RETURNING cost_entry_id",
            ['91000000-0000-4000-8000-000000000001',lotId,userB]
          );
          assert.equal(costInsert.rowCount,1);
          const v2CostEntryId='93000000-0000-4000-8000-000000000001';
          const v2AllocationId='94000000-0000-4000-8000-000000000001';
          const coverageAttestationId='95000000-0000-4000-8000-000000000001';
          const v2CostInsert=await costWriter.query(
            "INSERT INTO public.nodaltra_agro_cost_entries_v2(tenant_id,location_id,cost_entry_id,entry_type,domain,cost_code,record_basis,recognition_basis,incurred_at,amount_minor,currency,source_type,source_id,source_component,evidence_status,evidence,idempotency_key,request_sha256,actor_id) VALUES('tenant-b','location-b',$1,'cost','crop','fertilizer','actual','consumed_input',timestamptz '2026-12-15 12:00:00+00',25000,'MXN','manual','v2-manual-cost-001','primary','declared','[]'::jsonb,'v2-cost-entry-0001',repeat('c',64),$2) RETURNING cost_entry_id",
            [v2CostEntryId,userB]
          );
          assert.equal(v2CostInsert.rowCount,1);
          const v2AllocationInsert=await costWriter.query(
            "INSERT INTO public.nodaltra_agro_cost_allocations_v2(tenant_id,location_id,allocation_id,cost_entry_id,allocation_type,target_type,production_lot_id,allocated_amount_minor,allocation_method,idempotency_key,request_sha256,actor_id) VALUES('tenant-b','location-b',$1,$2,'allocation','production_lot',$3,25000,'direct','v2-cost-allocation-0001',repeat('d',64),$4) RETURNING allocation_id",
            [v2AllocationId,v2CostEntryId,lotId,userB]
          );
          assert.equal(v2AllocationInsert.rowCount,1);
          await costWriter.query("SAVEPOINT v2_cost_actor_spoof");
          await assert.rejects(
            ()=>costWriter.query(
              "INSERT INTO public.nodaltra_agro_cost_entries_v2(tenant_id,location_id,cost_entry_id,entry_type,domain,cost_code,record_basis,recognition_basis,incurred_at,amount_minor,currency,source_type,source_id,source_component,evidence_status,evidence,idempotency_key,request_sha256,actor_id) VALUES('tenant-b','location-b',$1,'cost','crop','seed','actual','consumed_input',now(),100,'MXN','manual','v2-forged-cost-001','primary','declared','[]'::jsonb,'v2-forged-entry-0001',repeat('e',64),$2)",
              ['93000000-0000-4000-8000-000000000002',userA]
            ),
            error=>error.message.includes("scope/actor mismatch")
          );
          await costWriter.query("ROLLBACK TO SAVEPOINT v2_cost_actor_spoof");
          await costWriter.query("RELEASE SAVEPOINT v2_cost_actor_spoof");
          const coverageCodes=['seed','fertilizer','crop_protection','feed','veterinary','medicine','breeding','labor','family_labor','water','energy','fuel','machinery_rental','machinery_depreciation','land_rent','land_opportunity','harvesting','packaging','sorting','storage','cold_storage','transport','commission','insurance','maintenance','financing','administration','other'];
          const coverageInsert=await costWriter.query(
            "INSERT INTO public.nodaltra_agro_cost_coverage_attestations(tenant_id,location_id,attestation_id,production_lot_id,coverage_status,cost_scope,period_start,period_end,included_cost_codes,excluded_cost_codes,evidence,note,idempotency_key,request_sha256,actor_id) VALUES('tenant-b','location-b',$1,$2,'complete','full_economic',DATE '2026-01-01',DATE '2026-12-31',$3::text[],'{}'::text[],'[\"manager-coverage-test\"]'::jsonb,'Cobertura integral de costos comprobada para prueba PostgreSQL.','v2-cost-coverage-0001',repeat('f',64),$4) RETURNING attestation_id",
            [coverageAttestationId,lotId,coverageCodes,userB]
          );
          assert.equal(coverageInsert.rowCount,1);
          assert.equal(Number((await costWriter.query("SELECT count(*) FROM public.nodaltra_agro_cost_entries_v2 WHERE cost_entry_id=$1",[v2CostEntryId])).rows[0].count),1);
          assert.equal(Number((await costWriter.query("SELECT count(*) FROM public.nodaltra_agro_cost_allocations_v2 WHERE production_lot_id=$1",[lotId])).rows[0].count),1);
          assert.equal(Number((await costWriter.query("SELECT count(*) FROM public.nodaltra_agro_cost_coverage_attestations WHERE production_lot_id=$1",[lotId])).rows[0].count),1);
          await costWriter.query("SAVEPOINT cost_entry_spoof");
          await assert.rejects(
            ()=>costWriter.query(
              "INSERT INTO public.nodaltra_agro_cost_entries(tenant_id,location_id,cost_entry_id,production_lot_id,cost_code,description,record_basis,evidence_status,allocation_status,amount_minor,currency,occurred_on,source_ref,evidence_refs,idempotency_key,created_by) VALUES('tenant-b','location-b',$1,$2,'seed','Actor spoof test','actual','declared','direct',100,'MXN',DATE '2026-12-15','spoof:entry','[]'::jsonb,'lot-cost-entry-forged',$3)",
              ['91000000-0000-4000-8000-000000000002',lotId,userA]
            ),
            error=>error.message.includes("author must match")
          );
          await costWriter.query("ROLLBACK TO SAVEPOINT cost_entry_spoof");
          await costWriter.query("RELEASE SAVEPOINT cost_entry_spoof");
          assert.equal(Number((await costWriter.query("SELECT count(*) FROM public.nodaltra_agro_cost_entries WHERE production_lot_id=$1",[lotId])).rows[0].count),1);
          await costWriter.query("SAVEPOINT cost_self_review");
          await assert.rejects(
            ()=>costWriter.query(
              "INSERT INTO public.nodaltra_agro_cost_reviews(tenant_id,location_id,cost_review_id,cost_entry_id,review_status,review_note,evidence_refs,idempotency_key,reviewed_by) VALUES('tenant-b','location-b',$1,$2,'verified','Self review must fail','[\"self-review\"]'::jsonb,'lot-cost-review-self',$3)",
              ['92000000-0000-4000-8000-000000000002','91000000-0000-4000-8000-000000000001',userB]
            ),
            error=>error.message.includes("different authorized actor")
          );
          await costWriter.query("ROLLBACK TO SAVEPOINT cost_self_review");
          await costWriter.query("RELEASE SAVEPOINT cost_self_review");
          await costWriter.query("SELECT set_config('app.user_id',$1,true)",[reviewerId]);
          await costWriter.query("SAVEPOINT cost_review_spoof");
          await assert.rejects(
            ()=>costWriter.query(
              "INSERT INTO public.nodaltra_agro_cost_reviews(tenant_id,location_id,cost_review_id,cost_entry_id,review_status,review_note,evidence_refs,idempotency_key,reviewed_by) VALUES('tenant-b','location-b',$1,$2,'rejected','Actor spoof review','[]'::jsonb,'lot-cost-review-forged',$3)",
              ['92000000-0000-4000-8000-000000000003','91000000-0000-4000-8000-000000000001',userB]
            ),
            error=>error.message.includes("reviewer must match")
          );
          await costWriter.query("ROLLBACK TO SAVEPOINT cost_review_spoof");
          await costWriter.query("RELEASE SAVEPOINT cost_review_spoof");
          await costWriter.query(
            "INSERT INTO public.nodaltra_agro_cost_reviews(tenant_id,location_id,cost_review_id,cost_entry_id,review_status,review_note,evidence_refs,idempotency_key,reviewed_by) VALUES('tenant-b','location-b',$1,$2,'verified','Factura cotejada con documento de compra','[\"reviewed-folio:QRO-001\"]'::jsonb,'lot-cost-review-0001',$3)",
            ['92000000-0000-4000-8000-000000000001','91000000-0000-4000-8000-000000000001',reviewerId]
          );
          assert.equal(Number((await costWriter.query("SELECT count(*) FROM public.nodaltra_agro_cost_reviews WHERE cost_entry_id=$1",['91000000-0000-4000-8000-000000000001'])).rows[0].count),1);
          await costWriter.query('COMMIT');
        } catch(error) { await costWriter.query('ROLLBACK'); throw error; }
        finally { costWriter.release(); }
        // Verify the immutable triggers after the writer transaction has committed
        // so the administrative connection can see and actually target the rows.
        const costAdmin=await admin.connect();
        try {
          await costAdmin.query('BEGIN');
          await costAdmin.query("SELECT set_config('app.tenant_id','tenant-b',true),set_config('app.location_id','location-b',true)");
          await costAdmin.query("SAVEPOINT cost_entry_immutable");
          await assert.rejects(
            ()=>costAdmin.query("UPDATE public.nodaltra_agro_cost_entries SET amount_minor=0 WHERE production_lot_id=$1",[lotId]),
            error=>error.message.includes("append-only")
          );
          await costAdmin.query("ROLLBACK TO SAVEPOINT cost_entry_immutable");
          await costAdmin.query("SAVEPOINT cost_review_immutable");
          await assert.rejects(
            ()=>costAdmin.query("UPDATE public.nodaltra_agro_cost_reviews SET review_note='tampered' WHERE cost_entry_id=$1",['91000000-0000-4000-8000-000000000001']),
            error=>error.message.includes("append-only")
          );
          await costAdmin.query("ROLLBACK TO SAVEPOINT cost_review_immutable");
          await costAdmin.query("SAVEPOINT v2_cost_entry_immutable");
          await assert.rejects(
            ()=>costAdmin.query("UPDATE public.nodaltra_agro_cost_entries_v2 SET amount_minor=0 WHERE cost_entry_id=$1",['93000000-0000-4000-8000-000000000001']),
            error=>error.message.includes("append-only")
          );
          await costAdmin.query("ROLLBACK TO SAVEPOINT v2_cost_entry_immutable");
          await costAdmin.query("SAVEPOINT v2_cost_allocation_immutable");
          await assert.rejects(
            ()=>costAdmin.query("UPDATE public.nodaltra_agro_cost_allocations_v2 SET allocated_amount_minor=1 WHERE allocation_id=$1",['94000000-0000-4000-8000-000000000001']),
            error=>error.message.includes("append-only")
          );
          await costAdmin.query("ROLLBACK TO SAVEPOINT v2_cost_allocation_immutable");
          await costAdmin.query("SAVEPOINT v2_cost_coverage_immutable");
          await assert.rejects(
            ()=>costAdmin.query("UPDATE public.nodaltra_agro_cost_coverage_attestations SET note='tampered' WHERE attestation_id=$1",['95000000-0000-4000-8000-000000000001']),
            error=>error.message.includes("append-only")
          );
          await costAdmin.query("ROLLBACK TO SAVEPOINT v2_cost_coverage_immutable");
          await costAdmin.query('ROLLBACK');
        } catch(error) {
          try { await costAdmin.query('ROLLBACK'); } catch {}
          throw error;
        } finally { costAdmin.release(); }
        const crossTenantCostReader=await app.connect();
        try {
          await crossTenantCostReader.query('BEGIN');
          await crossTenantCostReader.query("SELECT set_config('app.user_id',$1,true),set_config('app.tenant_id','tenant-a',true),set_config('app.location_id','location-a',true)",[userA]);
          assert.equal(Number((await crossTenantCostReader.query("SELECT count(*) FROM public.nodaltra_agro_cost_entries")).rows[0].count),0);
          assert.equal(Number((await crossTenantCostReader.query("SELECT count(*) FROM public.nodaltra_agro_cost_reviews")).rows[0].count),0);
          assert.equal(Number((await crossTenantCostReader.query("SELECT count(*) FROM public.nodaltra_agro_cost_entries_v2")).rows[0].count),0);
          assert.equal(Number((await crossTenantCostReader.query("SELECT count(*) FROM public.nodaltra_agro_cost_allocations_v2")).rows[0].count),0);
          assert.equal(Number((await crossTenantCostReader.query("SELECT count(*) FROM public.nodaltra_agro_cost_coverage_attestations")).rows[0].count),0);
          await crossTenantCostReader.query('COMMIT');
        } catch(error) { await crossTenantCostReader.query('ROLLBACK'); throw error; }
        finally { crossTenantCostReader.release(); }
        const sameTenantWrongLocationReader=await app.connect();
        try {
          await sameTenantWrongLocationReader.query('BEGIN');
          await sameTenantWrongLocationReader.query("SELECT set_config('app.user_id',$1,true),set_config('app.tenant_id','tenant-b',true),set_config('app.location_id','location-a',true)",[userB]);
          assert.equal(Number((await sameTenantWrongLocationReader.query("SELECT count(*) FROM public.nodaltra_agro_cost_entries_v2")).rows[0].count),0);
          assert.equal(Number((await sameTenantWrongLocationReader.query("SELECT count(*) FROM public.nodaltra_agro_cost_allocations_v2")).rows[0].count),0);
          assert.equal(Number((await sameTenantWrongLocationReader.query("SELECT count(*) FROM public.nodaltra_agro_cost_coverage_attestations")).rows[0].count),0);
          await sameTenantWrongLocationReader.query('COMMIT');
        } catch(error) { await sameTenantWrongLocationReader.query('ROLLBACK'); throw error; }
        finally { sameTenantWrongLocationReader.release(); }
        await admin.query(
          "INSERT INTO nodaltra_b2b_listings(tenant_id,location_id,listing_id,title,description,category,unit,price_minor,currency,minimum_quantity,available_quantity,region,status,published,created_by) VALUES ('tenant-b','location-b',$1,'Tomate','Tomate de lote trazable','crop','kg',2000,'MXN',10,100,'Querétaro','active',true,$2)",
          [listingId,userB]
        );
        await admin.query(
          "INSERT INTO nodaltra_agro_supply_offers(seller_tenant_id,seller_location_id,supply_offer_id,production_lot_id,listing_id,product_category,product_code,product_name,quantity_offered,quantity_available,minimum_quantity,quantity_unit,price_minor,currency,state_code,municipality_code,municipality_name,quality_status,status) VALUES ('tenant-b','location-b',$1,$2,$3,'crop','tomato','Tomate',100,100,10,'kg',2000,'MXN','MX-QRO','22-014','Querétaro','verified','published')",
          [offerId,lotId,listingId]
        );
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
        }catch(error){await livestockClient.query('ROLLBACK');throw error;}
        finally{livestockClient.release();}
    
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
