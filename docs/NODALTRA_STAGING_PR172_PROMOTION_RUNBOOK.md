# NODALTRA staging promotion gate — PR #172

## Purpose

This change installs a staging-only migration path for the reviewed Agro cost, inventory and netback integration in PR #172. It supports both a manually dispatched run and a one-shot, explicit merge-marker run. It does not merge PR #172, modify production, deploy a Worker, or change Cloudflare Hyperdrive.

The workflow is intentionally separate from the product PR. GitHub exposes `workflow_dispatch` from the default branch; the operational workflow must first be reviewed and merged to `main`. For the one-shot execution path, only the merge commit title containing the exact token `[STAGING-PR172-MIGRATE]` triggers a staging run. Other pushes to `main` are no-ops.

## Fixed target and guard conditions

- Repository: `mejoaandres82-ui/NODALTRA_FINAL`
- Product PR: `#172`
- Expected PR head branch: `feat/agro-cost-netback-v2-20270101`
- Current reviewed SHA at authoring: `7fe09171d21060186bef5acbe6fdc0ec3ac0e127`
- Only database target accepted by the workflow: Supabase project `xsiwxnjrfnnlujgfctsn` (`nodaltra-staging`)
- Migration chain expected from the current staging inspection: `061`, `062`, and `063` only.

The workflow blocks unless all of the following remain true:

1. It runs on `main` and is explicitly authorized either by `workflow_dispatch` with `confirm_staging_migrations=true` or by the exact one-shot commit title token `[STAGING-PR172-MIGRATE]` on a push to `main`.
2. The supplied PR number is exactly 172 and the supplied full SHA exactly equals the live PR head SHA.
3. PR #172 remains open, unmerged, based on this repository's `main`, and uses the expected head branch.
4. The commit checks have completed with successful, neutral, or skipped conclusions; pending, failed, cancelled, or missing checks block execution.
5. The API and migration package suites pass again against the pinned PR commit.
6. The live read-only migration preflight is clean and reports exactly the three reviewed migrations as pending. Any extra pending migration, checksum conflict, unexpected history, or manual reconciliation blocks before backup or migration.
7. The two database connection secrets are different, both point to the exact staging project, and the pinned Supabase CA verifies.
8. The staging job reaches the GitHub `staging` environment. Configure required reviewers on that environment in repository settings if a second human approval is desired.

Immediately before the migration command, the workflow re-reads PR #172 and verifies the same open state, branch, repository and exact SHA. A branch update between tests and mutation therefore stops the run.

## Execution procedure

After this workflow PR is approved and merged, either use **Actions → NODALTRA staging migration gate for PR 172 → Run workflow** on `main`, set `target_pr=172`, provide the current full 40-character product PR head SHA, and set `confirm_staging_migrations=true`, or use the one-shot commit title token `[STAGING-PR172-MIGRATE]` for the authorized merge that installs this workflow. The current reviewed product SHA is the input default; replace it only when the product PR has a newer reviewed commit. The `staging` environment approval applies to either path when required by repository settings.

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

## One-shot merge-marker behavior

The workflow also subscribes to pushes to `main` that modify only this workflow file. Jobs run only when the push commit message contains `[STAGING-PR172-MIGRATE]`; all other pushes are no-ops. The exact product PR #172 and full head SHA are still revalidated against GitHub before the checks, staging preflight, backup and migration. This token is a one-time release authorization, not a bypass for any of the safety checks.

## Explicit exclusions

- No merge of product PR #172.
- No production database, Worker, Supabase project, or Hyperdrive mutation.
- No Cloudflare Worker deploy or secret/Hyperdrive provisioning.
- No paid storage or R2.
- No Restaurant OS reactivation.
- No automatic database restore.

Worker deployment is a separate release gate and must be considered only after the staging migration run is successful and independently validated.