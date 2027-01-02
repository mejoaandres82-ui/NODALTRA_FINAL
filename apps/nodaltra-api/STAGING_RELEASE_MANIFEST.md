# NODALTRA staging-only Worker release

- Source main commit: `359d33e8ff3ec078ac1a9ec56dbf88464e6e6fc8`
- Agro integration: PR #175 (merged)
- Dedicated staging release path: PR #177 (merged)
- Target: `https://nodaltra-api-staging.nodaltra-mx.workers.dev`
- Database: existing Supabase project `nodaltra-staging`
- Database ledger: migrations 061, 062, 063 and 064 already recorded

This marker requests a Worker-only deployment to the isolated staging environment.
It does not apply SQL migrations, create or restore backups, change database secrets, or deploy to production.
