# NODALTRA staging-only Worker release

- Source main commit: `cdf67673196250dbf149cb811bc0fb740104e5e0`
- Producer-first interface and process atlas: PR #178 (merged; CI passed)
- Dedicated staging release sync: PR #179 (merged)
- Target: `https://nodaltra-api-staging.nodaltra-mx.workers.dev`
- Database: existing Supabase project `nodaltra-staging`
- Database ledger: migrations 061, 062, 063 and 064 already recorded

This marker requests a Worker-only deployment to the isolated staging environment.
It does not apply SQL migrations, create or restore backups, change database secrets, or deploy to production.
