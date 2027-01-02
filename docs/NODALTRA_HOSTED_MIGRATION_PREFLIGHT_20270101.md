# NODALTRA — hosted migration preflight evidence

Date: 2027-01-01 (read-only inspection).
Repository baseline: PR #151 migration manifest, 001–060.

## Scope and method

Inspected two active Supabase PostgreSQL 17.12 projects:
- `nodaltra-staging` (`xsiwxnjrfnnlujgfctsn`).
- Connected production target (`upjnqzfwujoebzwekpiw`).

Read-only inputs:
- Supabase project metadata and managed migration listing.
- `public.nodaltra_schema_migrations` (version, checksum, applied timestamp).
- `supabase_migrations.schema_migrations` (version and name).
- `information_schema`, `pg_class`, `pg_policies`, role metadata, and `has_table_privilege` checks for the migration targets.
- The exact migration files and the `inspectMigrationPlan` checksum/alias rules on this PR branch.

No DDL, DML, `apply_migration`, `runMigrations`, checksum rewrite, migration-history update, deployment, or secret mutation was performed.

## Application migration ledger

| Measure | nodaltra-staging | Connected production target |
|---|---:|---:|
| `nodaltra_schema_migrations` records | 46 | 43 |
| Canonical migration versions present | 001–043 (43) | 001–043 (43) |
| Canonical checksums compatible with current SQL | 43/43 | 43/43 |
| Legacy ledger aliases | 3 recognized | 0 |

All 43 canonical records are compatible with the repository's migration SQL. For the production target, migrations 001–013 use CRLF checksums; the runtime's `isMigrationChecksumCompatible` explicitly accepts CRLF, BOM, and BOM+CRLF variants. These are not SQL-content checksum blockers. Migrations 014–043 match the normalized current SQL.

Staging's three additional app-ledger aliases are checksum-verified:
- `015_business_model_profiles.sql` → the retained legacy file of the same name.
- `016_operational_catalog_and_public_menu.sql` → the retained legacy file of the same name.
- `021_agro_reference_data_permissions.sql` → `024_agro_reference_data_permissions.sql`.

All three are recognized by `LEGACY_LEDGER_FILES` / `LEDGER_ALIASES`; none needs deletion or rewrite.

## Supabase-managed migration history

| Measure | nodaltra-staging | Connected production target |
|---|---:|---:|
| `supabase_migrations.schema_migrations` records | 50 | 1 |
| Names recognized by current runtime rules | 50/50 | 1/1 |
| Unexpected managed-history names | 0 | 0 |

The production record `nodaltra_live_project_rls_and_function_search_path_hardening` is included in `EXTERNAL_MANAGED_HISTORY_NAMES`. Staging's additional names are covered by canonical stems, `MANAGED_NAME_ALIASES`, or the explicit external-history allowlist. The managed history is not interchangeable with the application-owned `nodaltra_schema_migrations` table; no attempt was made to synchronize or rewrite either history.

## Reconstructed migration-plan result

Using the current branch's 60-file `MIGRATION_FILES` manifest, the database ledger rows above, the verified legacy aliases, and the runtime's recognized managed-history names, the read-only preflight outcome is:

| Status | nodaltra-staging | Connected production target |
|---|---:|---:|
| Canonical migrations applied | 43 | 43 |
| Pending migrations | 17 (044–060) | 17 (044–060) |
| Checksum incompatibilities | 0 | 0 |
| Unexpected ledger entries | 0 | 0 |
| Unexpected Supabase history | 0 | 0 |
| Manual reconciliation blockers | 0 | 0 |

This is a reconstruction from the live read-only inputs and the same runtime rules, not an execution of `inspectMigrationPlan` through a privileged application connection. It does not authorize or perform the pending migrations.

## Actual schema and privilege state

Both databases have the base reference relations `nodaltra_agro_ref_sources`, `nodaltra_agro_ref_indicators`, `nodaltra_agro_ref_ingestion_runs`, and `nodaltra_agro_ref_market_quotes`. The existing market-quote table has RLS and FORCE RLS enabled; `nodaltra_app` has SELECT but not INSERT, UPDATE, or DELETE.

Evidence gaps confirmed in both projects:
- SNIIM migration 048 fields `source_sha256`, `source_record_id`, `reviewed_at`, `reviewed_by_hash`, and `review_status` are absent from `nodaltra_agro_ref_market_quotes` (0/5 present). The reviewed SNIIM source code is not registered.
- BIE migration 049 policies `nodaltra_agro_bie_ingest_insert` and `nodaltra_agro_bie_ingest_update` are absent; `INEGI_BIE_API` is not registered. `nodaltra_agro_ingest` exists as NOLOGIN/NOBYPASSRLS, but currently has SELECT only on indicators, not INSERT/UPDATE.
- SIAP migration 047 relation `nodaltra_agro_ref_crop_production` is absent; its source code is not registered.
- DENUE migration 050 relation `nodaltra_agro_ref_establishments` is absent; its source code is not registered.
- Cost migration 051 relations `nodaltra_agro_cost_entries` and `nodaltra_agro_cost_reviews` are absent.
- Monitoring/agent/weather additions from 044–046 are absent.
- The 058 V2 cost tables, 059 input-inventory tables, and 060 cost-coverage attestations are absent.

These findings agree with 044–060 being pending; there is no evidence that these migrations were partially applied outside the recorded ledger.

## Safe rollout sequence

1. Keep PR #151 in draft and preserve the current read-only evidence.
2. Review and merge the dependent PR chain in order (#149 → #150 → #151); do not cherry-pick or apply a later migration set alone.
3. After explicit authorization, run the exact runtime preflight against staging from the reviewed release artifact, then apply only 044–060 there.
4. Verify table/column creation, BIE/SNIIM/SIAP/DENUE source registrations, `nodaltra_agro_ingest` grants and policies, RLS/FORCE RLS, append-only protections, and Phase II contracts in staging.
5. Promote the same reviewed migration artifact to production only after staging verification and an explicit production approval.

Never update/delete rows in either migration history to make versions appear synchronized. Keep the 13 production CRLF-compatible checksums as recorded; do not normalize or rewrite them.
