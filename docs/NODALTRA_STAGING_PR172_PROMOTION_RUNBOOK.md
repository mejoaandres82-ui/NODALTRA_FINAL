# NODALTRA staging promotion gate — PR #172

## Purpose

This change installs a manually dispatched, staging-only migration path for the reviewed Agro cost, inventory and netback integration in PR #172. It does not merge PR #172, modify production, deploy a Worker, or change Cloudflare Hyperdrive.

The workflow is intentionally separate from the product PR. GitHub only exposes `workflow_dispatch` workflows from the default branch; this workflow must first be reviewed and merged to `main` by an authorized maintainer before it can be dispatched.

## Fixed target and guard conditions

- Repository: `mejoaandres82-ui/NODALTRA_FINAL`
- Product PR: `#172`
- Expected PR head branch: `feat/agro-cost-netback-v2-20270101`
- Current reviewed SHA at authoring: `7fe09171d21060186bef5acbe6fdc0ec3ac0e127`
- Only database target accepted by the workflow: Supabase project `xsiwxnjrfnnlujgfctsn` (`nodaltra-staging`)
- Migration chain expected from the current staging inspection: `061`, `062`, and `063` only.

The workflow blocks unless all of the following remain true:

1. It is dispatched from `main` with `confirm_staging_migrations=true`.
2. The supplied PR number is exactly 172 and the supplied full SHA exactly equals the live PR head SHA.
3. PR #172 remains open, unmerged, based on this repository's `main`, and uses the expected head branch.
4. The commit checks have completed with successful, neutral, or skipped conclusions; pending, failed, cancelled, or missing checks block execution.
5. The API and migration package suites pass again against the pinned PR commit.
6. The live read-only migration preflight is clean and reports exactly the three reviewed migrations as pending. Any extra pending migration, checksum conflict, unexpected history, or manual reconciliation blocks before backup or migration.
7. The two database connection secrets are different, both point to the exact staging project, and the pinned Supabase CA verifies.
8. The staging job reaches the GitHub `staging` environment. Configure required reviewers on that environment in repository settings if a second human approval is desired.

Immediately before the migration command, the workflow re-reads PR #172 and verifies the same open state, branch, repository and exact SHA. A branch update between tests and mutation therefore stops the run.

## Dispatch procedure (after this workflow PR is approved and merged)

In GitHub:

1. Open **Actions → NODALTRA staging migration gate for PR 172**.
2. Select **Run workflow** using branch `main`.
3. Set `target_pr` to `172`.
4. Set `expected_head_sha` to the exact current full 40-character head SHA shown on PR #172. The default is the SHA recorded above; replace it only if the PR has a newer, reviewed commit.
5. Set `confirm_staging_migrations` to `true` only when authorizing this staging database operation.
6. Complete the `staging` environment approval if repository environment protection requires it.

Do not put database URLs, passwords, API keys, or the age recipient into workflow inputs or chat. The existing GitHub environment secret/variable names are used without printing their values:

- `SUPABASE_STAGING_MIGRATION_DATABASE_URL`
- `SUPABASE_STAGING_BACKUP_DATABASE_URL`
- `NODALTRA_STAGING_BACKUP_AGE_RECIPIENT`

## Execution and acceptance

The workflow re-runs the API tests/build/bundle budget and migration package checks on the immutable PR SHA. It then:

- validates the staging-only endpoints and the pinned Supabase root CA;
- runs the read-only preflight and accepts only pending migrations 061–063;
- verifies the configured age recipient with a small encryption smoke test before opening the backup connection;
- creates a PostgreSQL 17 custom-format backup, encrypts it with the configured age recipient, and verifies its SHA-256 manifest;
- revalidates PR identity/SHA immediately before mutation;
- applies the repository's checksummed migration chain through the existing migration runner;
- requires a clean post-migration preflight with zero pending migrations;
- verifies migration ledger checksums, Agro RLS/FORCE RLS, internal trigger search paths, duplicate outbox-index removal, the `agro_input_storekeeper` assignment constraint, role template version 8, and least-privilege role permissions;
- uploads the encrypted pre-migration backup and manifest as a 14-day workflow artifact.

A failed preflight prevents backup and migration. A failed postflight leaves the encrypted pre-migration backup available for controlled recovery; it does not automatically restore or roll back unrelated state.

## Explicit exclusions

- No merge of product PR #172.
- No production database, Worker, Supabase project, or Hyperdrive mutation.
- No Cloudflare Worker deploy or secret/Hyperdrive provisioning.
- No paid storage or R2.
- No Restaurant OS reactivation.
- No automatic database restore.

Worker deployment is a separate release gate and must be considered only after the staging migration run is successful and independently validated.