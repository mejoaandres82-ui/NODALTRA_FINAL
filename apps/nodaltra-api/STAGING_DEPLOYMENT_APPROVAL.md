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
