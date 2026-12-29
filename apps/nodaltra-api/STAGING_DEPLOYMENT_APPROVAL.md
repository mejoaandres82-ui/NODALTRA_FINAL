# NODALTRA isolated staging deployment authorization

- Authorization date: 2026-12-28
- Target: isolated `staging` environment only.
- Repository: `mejoaandres82-ui/NODALTRA_FINAL`
- Branch: `feat/nodaltra-field-evidence-integration-20261228`
- Pull request: #113 (must remain open and unmerged during this operation).
- Scope: run the gated staging workflow, including staging-only database preflight, encrypted backup, runtime-role setup, staging migrations, staging Hyperdrive provisioning, Worker deployment, and smoke checks.
- Explicit exclusions: no merge to `main`, no production database changes, no production Worker deployment, and no paid storage resources.

This file records the user's explicit authorization in the associated conversation on 2026-12-28. Workflow safeguards and preflight checks remain authoritative; a failed check must stop the deployment.


## Re-authorized execution after TLS correction

- Authorization remains limited to the isolated staging environment.
- The first deployment attempt stopped at read-only preflight with `SELF_SIGNED_CERT_IN_CHAIN` and reported `mutation_performed: false`.
- The workflow now verifies the pinned Supabase Root 2021 CA and enforces `sslmode=verify-full` for migration and backup connections.
- The corrected workflow passed its CI verification on commit `d3af8135d23f7dc53ea2000ec56b7481cc9899d3`.
- This commit re-triggers the originally authorized staging-only deployment. It does not authorize merging the PR or changing production.


## Authorized staging retry after migration-history reconciliation

- User authorization remains limited to the isolated `staging` environment.
- The Supabase TLS verification, migration-history reconciliation and CI tests are now green.
- Exact existing SQL matches were confirmed for managed migrations 022, 025 and 032 after normalizing the final newline; old restaurant history entries are preserved as recognized external history and are not re-applied.
- Existing staging checks confirmed zero rows in business model profiles and catalog items; the scope migration can fail closed if future out-of-scope rows are found.
- This commit re-triggers only the gated `staging` workflow. No merge to `main`, production database changes or production Worker deployment are authorized.


## Retry approved staging deployment after exact legacy history reconciliation

- Authorization: user-approved isolated staging deployment, reiterated through this commit marker.
- Latest staging verification: run 52434409373 succeeded on `d5ed35b18df4c2a33e3e0ba87dad877370a14bab`.
- Migration preflight reconciliation explicitly recognizes superseded history only when a separate exact current SQL record exists. The inverse case is covered by a test and still blocks.
- No staging migration or resource change took place during verification-only runs.
- This marker authorizes the gated workflow for the `staging` environment only. Do not merge this PR or change any production Worker, database or Hyperdrive configuration.


## Authorized staging retry after age PQ compatibility correction

- User authorization remains limited to the isolated staging environment.
- Latest verification run 52435114736 completed successfully on `5031e65f638de591ceb98f2a500439259a75a395`.
- The staging runner now installs official age v1.4.0 from the upstream release, verifies its published SHA-256 digest, and tests encryption to the configured post-quantum recipient before attempting the database backup.
- Previous attempt stopped at backup encryption before runtime role creation, database migration, Hyperdrive provisioning, or Worker deployment.
- This commit retriggers the approved `staging` workflow only. No production changes or PR merge are authorized.


## Approved staging retry after runtime-role SQL typing fix

- User's existing explicit authorization remains scoped to staging only.
- Verification run 52435613648 completed successfully on `81c9977371053f1204ab10f6dee799fc32950076`; the three PR workflows also passed.
- Runtime role bootstrap statements now explicitly cast formatting parameters to text. The equivalent CREATE ROLE and ALTER ROLE format expressions were tested read-only against staging.
- Earlier attempt generated and uploaded the encrypted staging backup, then rolled back the role bootstrap transaction on SQLSTATE 42P18. Read-only inspection confirmed no `nodaltra_staging_runtime` role was created and `nodaltra_app` retained its restricted attributes.
- This commit retriggers only the guarded staging workflow. No production changes or PR merge are authorized.


## Approved staging retry after identity-separated runtime verification

- User's existing authorization remains exclusively for isolated `staging` deployment.
- Verification run 52436329097 passed completely on `c59fdaf4236d3eff6d3e20e570f5f09a6b55c040`; all three PR workflows also passed.
- Staging database now has the reconciled migrations through `043_producer_voice_evidence.sql`; runtime role `nodaltra_staging_runtime` is LOGIN, NOSUPERUSER, NOBYPASSRLS, NOCREATEDB, NOCREATEROLE and only member of `nodaltra_app`.
- The 11 required problem-resolution, field-intake and producer-evidence tables were independently read-checked for RLS, FORCE RLS, and at least one policy. Runtime reads/inserts were checked without granting access to `supabase_migrations`.
- Verification script now uses the administrative connection only for migration-ledger inspection and the least-privilege runtime connection for RLS/grant checks.
- Earlier staging attempt stopped after migrations because the verifier incorrectly queried the protected `supabase_migrations` schema with the runtime role. No Hyperdrive or Worker was created in that attempt.
- This commit re-triggers the gated workflow to finish staging Hyperdrive provisioning and Worker deployment. No production resource changes and no PR merge are authorized.


## Approved staging retry after Supabase-managed role rotation safeguard

- User's existing authorization remains exclusively for isolated staging deployment.
- Verification run 52437160106 succeeded on `91e4e6f21202b8ff0e81090c66a6b338024263e3`; the three PR workflows also passed.
- The existing runtime role was verified to have no owned objects, no active sessions, only the expected `nodaltra_app` membership granted by `postgres`, and no elevated flags. The previous verifier failure did not create Hyperdrive or deploy the Worker.
- Supabase's Postgres logs show that role password alteration is blocked as a privileged-role operation; the bootstrap now safely removes and recreates only this unused staging role after the strict checks, in one transaction. It never elevates the role, and any failed guard aborts the transaction.
- This commit retriggers only the guarded staging workflow. No production change and no PR merge are authorized.


## Re-authorized staging deployment after runtime preflight fix

- The user's existing explicit authorization is still limited to isolated staging.
- Staging database contains the complete migration ledger: 46 historical/current entries, including all 10 migrations 034–043; required field/evidence tables are present with RLS and FORCE RLS.
- The dedicated `nodaltra_staging_runtime` role was created and verified as LOGIN/INHERIT, NOSUPERUSER, NOBYPASSRLS, without ownership of protected objects, and as a member only of `nodaltra_app`.
- The previous attempt stopped only because the post-migration verifier probed `supabase_migrations`, an administrative schema intentionally inaccessible to the runtime verification path. The runtime-only preflight now checks only the NODALTRA ledger; a regression test enforces this separation.
- Latest verification run 52438368652 and all three PR workflows completed successfully on `5f7b192140d256cf8541d460aa4efeb63779ba70`.
- This marker retries the gated staging workflow. No merge to `main`, production database changes, or production Worker deployment are authorized.
