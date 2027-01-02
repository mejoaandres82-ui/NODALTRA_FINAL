# NODALTRA staging-only Worker release

- Source main commit: `57f25ae2b3b312412aefa448b48b6b533bef6549`
- Producer-first interface and navigation: PR #178 (merged; CI passed)
- Live process diagrams and contextual operational help: PR #180 (merged; 314 API tests passed)
- Isolated staging port: PR #182 (merged)
- Target: `https://nodaltra-api-staging.nodaltra-mx.workers.dev`
- Database: existing Supabase project `nodaltra-staging`
- Database ledger: migrations 061, 062, 063 and 064 already recorded

This marker requests a Worker-only deployment to the isolated staging environment.
It does not apply SQL migrations, create or restore backups, change database secrets, or deploy to production.
