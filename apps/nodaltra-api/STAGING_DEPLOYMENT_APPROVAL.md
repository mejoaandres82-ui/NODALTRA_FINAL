# NODALTRA isolated staging deployment authorization

- Authorization date: 2026-12-28
- Target: isolated `staging` environment only.
- Repository: `mejoaandres82-ui/NODALTRA_FINAL`
- Branch: `feat/nodaltra-field-evidence-integration-20261228`
- Pull request: #113 (must remain open and unmerged during this operation).
- Scope: run the gated staging workflow, including staging-only database preflight, encrypted backup, runtime-role setup, staging migrations, staging Hyperdrive provisioning, Worker deployment, and smoke checks.
- Explicit exclusions: no merge to `main`, no production database changes, no production Worker deployment, and no paid storage resources.

This file records the user's explicit authorization in the associated conversation on 2026-12-28. Workflow safeguards and preflight checks remain authoritative; a failed check must stop the deployment.
