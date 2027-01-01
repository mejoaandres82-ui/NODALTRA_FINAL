# NODALTRA — canonical Agro migration-chain reconciliation v1

## Decision

Keep the 2026–2027 data-acquisition migrations 044–052 exactly as authored. Append the parallel Agro/security set as canonical migrations 053–060. Do not reuse historical numbers, replace a checksum, or rewrite an already-applied migration record.

## Canonical mapping

| Canonical migration | Source migration | Reconciliation |
|---|---|---|
| 053_role_template_version_and_minimum_privilege.sql | #137 / 044 | Exact SQL, number moved to avoid the 044 collision. |
| 054_resource_assignments_and_security_audit.sql | #137 / 045 | Exact SQL, new canonical number. |
| 055_procurement_maker_checker_and_audit_expansion.sql | #137 / 046 | Exact SQL, new canonical number. |
| 056_security_audit_operations_coverage.sql | #137 / 047 | Exact SQL, new canonical number. |
| 057_agro_quality_public_evidence.sql | #137 / 048 | Exact SQL, new canonical number. |
| 058_agro_cost_source_ledger_v2.sql | #137 / 049 | Append-only cost V2; table names are suffixed _v2. |
| 059_agro_input_inventory_ledger.sql | #137 / 050 | Inventory ledger retained; its cost-source and allocation FKs/functions target the _v2 tables. |
| 060_agro_cost_coverage_attestations.sql | #137 / 051 | Exact SQL; unique coverage table, after V2 tables exist. |

The original data-acquisition chain remains:
- 044 monitoring governance;
- 045 agent grants and read-tool quotas;
- 046 weather ingestion;
- 047 SIAP municipal reference;
- 048 SNIIM reviewed quotes;
- 049 INEGI BIE allowlisted series;
- 050 DENUE sanitized establishments;
- 051 legacy lot-bound cost entries and independent reviews;
- 052 scoped agro.economics.read permission.

The manifest now has one canonical filename for every numeric version 001–060. migration-preflight.test.mjs asserts the contiguous sequence and exact eight-file reconciliation tail.

## Legacy/V2 coexistence

The legacy table public.nodaltra_agro_cost_entries and its review table public.nodaltra_agro_cost_reviews are not renamed, dropped, rewritten, or backfilled. Their historical data, independent reviewer evidence, identity guards, append-only triggers and tenant/location RLS remain intact.

The V2 source and typed-allocation tables are:
- public.nodaltra_agro_cost_entries_v2;
- public.nodaltra_agro_cost_allocations_v2.

The coverage table is public.nodaltra_agro_cost_coverage_attestations.

The API adapter reads:
1. V2 allocations, reversals and typed target facts when V2 is installed;
2. legacy lot-bound entries and independent reviews in parallel;
3. the lot's append-only cost coverage attestation when the V2 chain is present.

Both ledger generations and both review/allocation histories are incorporated into one economic context SHA-256. A mutation, reversal, new review, change of allocation, or change to the attestation changes the full Phase II snapshot.

If V2 is not installed, legacy costs continue to be visible to an authorized reader and continue to invalidate the snapshot. The resolver explicitly marks versionedLedgerAvailable=false and Phase II emits append_only_cost_allocation_ledger_required. It does not compute full net margin, break-even or sale recommendations from legacy records alone.

If either cost ledger read is unavailable or reaches its safety cap, the economic decision remains blocked. Mixed currencies, excluded or out-of-period costs, pending cycle/unit allocations, incomplete coverage and missing commercial deductions also remain blocking conditions.

## Privilege and RLS model

All three V2/coverage relations enable and FORCE row-level security, with tenant and location derived from the authorized transaction settings. Runtime access is SELECT/INSERT only; no UPDATE, DELETE or TRUNCATE. The migration runner's append-only allowlist explicitly includes all new relations.

The PostgreSQL integration test creates legacy and V2 cost records side-by-side for the same production lot, appends an independent legacy review, creates a V2 lot allocation and full-economic attestation, then verifies:
- runtime SELECT/INSERT grants and absence of UPDATE/DELETE;
- actor identity checks on V2 source inserts;
- append-only triggers on V2 source, V2 allocation and coverage records;
- tenant isolation for V2 entries, allocations and attestations;
- legacy read compatibility and Phase II snapshot invalidation.

## Operational boundary

This branch changes repository SQL files, migration manifest, code and tests only. It does not run migrations against a hosted database, rewrite Supabase migration history, deploy a Worker, change production secrets, create paid infrastructure or enable R2.

Before any future hosted rollout, the read-only preflight must inspect nodaltra_schema_migrations and Supabase managed history. Existing conflicting 044–051 records must be reconciled by checksum and actual SQL. No UPDATE/DELETE to migration history and no --fake application is permitted.
