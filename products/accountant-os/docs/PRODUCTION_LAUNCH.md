# Production launch readiness — NODALTRA Accounting OS

**Repository:** `mejoaandres82-ui/NODALTRA_FINAL`  
**Product root:** `products/accountant-os/`  
**API:** `products/accountant-os/apps/api/` → Cloudflare Worker `nodaltra-accounting-api`  
**Portal:** `products/accountant-os/apps/portal/` → static HTTPS hosting  
**Current release class:** no-object-storage customer-managed document references; not a complete accounting product.

Staging deployment is documented separately in [STAGING_SETUP.md](STAGING_SETUP.md). It uses its own synthetic-data database, Hyperdrive, API Worker and portal Worker; it must never reuse the shared NODALTRA database.

## 1. Active storage decision

**Cloudflare R2 is intentionally outside the active scope and is not a launch prerequisite.** The company will not provision a bucket, bind R2, or incur object-storage charges until revenue or a dedicated budget justifies it.

The current document workflow:
- Customer keeps the original file in its own Google Drive, OneDrive, SharePoint, Dropbox or Box.
- Accountant OS stores a tenant-scoped reference URL and metadata only.
- The API never fetches, downloads, proxies, scans, previews or copies the original file.
- The accountant opens the external provider and confirms that access is restricted to authorized people.
- Reference status begins as `pending_review`.
- The old binary upload endpoint responds with `410 BINARY_UPLOAD_DISABLED`.

A customer-managed link can itself grant access. Do not use public “anyone with the link” sharing. Share with named users or a controlled group, use least privilege, and treat the stored URL as sensitive. Access revocation must be done in the customer's file provider.

This mode avoids a separate object-storage bill. It does **not** remove the need for a database for tenants, permissions, references and audit.

## 2. What is implemented

- OIDC/JWKS authentication and server-side organization membership/permission checks.
- PostgreSQL migrations 0001–0014, including security/runtime, M27, M28, customer-managed references, one-link client intake, notifications, Agro draft ingestion and additive v4 source reconciliation.
- Reference registration with HTTPS/provider allowlist, tenant validation, legal-entity check, idempotency, audit and outbox.
- Permission-aware document workbench listing and detail, including external references.
- Tenant RLS for external reference records.
- PostgreSQL 17 migration, schema, RLS, tenant-isolation, permission and append-only audit tests.
- API TypeScript/unit tests and portal TypeScript/build workflow.
- Portal with OIDC/PKCE, organization/entity selection, document references, filters/pagination, one-time client invitations, a seven-item checklist, task-linked submissions and staff acceptance/correction actions.
- Static portal responses set CSP, frame-denial, nosniff, permissions and referrer headers; the production build renders `connect-src` to the exact configured HTTPS API and OIDC origins.
- Root-level manual Cloudflare deployment workflows (`.github/workflows/deploy-accounting-staging.yml` and `.github/workflows/deploy-accounting-api.yml`) with dedicated Hyperdrive/database and OIDC/CORS preflight; no R2 check or binding.

Client onboarding retains the existing invitation/checklist portal. M28 now has a limited API runtime foundation for Day Zero cases, evidence references, opening-source drafts, registration metadata, draft business-flow mappings and fail-closed readiness. The API now evaluates tenant-authored, source-backed requirement rules after independent source verification and approval. It does not ship a preloaded legal/tax obligation catalog, fetch legal text, determine statutory law by AI, verify submitted client evidence, import trial-balance lines, reconcile opening balances, approve business-flow mappings or activate an entity. The activation endpoint intentionally returns 409. M27 still has no runtime handlers. The 80 original-v4 M28 fields from migration 0011 remain nullable with no backfill. See `docs/DAY_ZERO_RUNTIME_FOUNDATION.md` for exact endpoint scope and limitations. Journal posting, tax calculation/submission, payroll and bank integrations remain unimplemented.

## 3. Deployment requirements (still required)

### GitHub Environment secrets

| Secret | Purpose |
|---|---|
| `CLOUDFLARE_API_TOKEN` | Scoped token for Worker deployment and Hyperdrive reads |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare account identifier |
| `ACCOUNTING_DATABASE_URL` | Direct TLS Postgres URL for checksummed migrations |

Never commit these values or paste them into GitHub issues.

### GitHub Environment variables

| Variable | Required value |
|---|---|
| `ACCOUNTING_HYPERDRIVE_ID` | ID of dedicated Hyperdrive named `nodaltra-accounting-postgres` |
| `OIDC_ISSUER` | Real HTTPS identity-provider issuer |
| `OIDC_AUDIENCE` | Exact access-token audience |
| `OIDC_JWKS_URL` | HTTPS JWKS endpoint |
| `CORS_ORIGINS` | Exact HTTPS portal origins; wildcard rejected |
| `WORKER_BASE_URL` | Exact HTTPS API Worker origin |
| `PORTAL_BASE_URL` | Exact HTTPS origin of the deployed production portal Worker/domain |
| `VITE_OIDC_CLIENT_ID` | Public OIDC SPA client identifier |
| `VITE_OIDC_REDIRECT_URI` | Exactly `PORTAL_BASE_URL/auth/callback` |
| `VITE_OIDC_POST_LOGOUT_REDIRECT_URI` | Exactly `PORTAL_BASE_URL` |
| `VITE_OIDC_SCOPE` | Optional; defaults to `openid profile email` |
| `VITE_OIDC_RESOURCE` | Optional provider-specific resource parameter |

### Required infrastructure

1. Provision a separate PostgreSQL database for Accounting OS. Do not reuse another product's database or the shared `nodaltra-postgres` configuration.
2. Create a dedicated login role named `nodaltra_accounting_login` with `LOGIN INHERIT`, `NOSUPERUSER`, `NOCREATEDB`, `NOCREATEROLE`, `NOREPLICATION` and `NOBYPASSRLS`. Never make `nodaltra_api_runtime` a login role; migrations create it as `NOLOGIN`.
3. Create dedicated Hyperdrive named `nodaltra-accounting-postgres` with TLS enabled and origin user `nodaltra_accounting_login`. The production workflow grants that login membership in `nodaltra_api_runtime` after migrations.
4. Verify the direct migration URL resolves to the same database host/port/name as Hyperdrive; the migration URL uses an administrative migration identity, Hyperdrive uses the least-privilege application login.
5. Configure a real OIDC provider and register the portal as a public SPA client using Authorization Code + PKCE.
6. Deploy the portal static build to an HTTPS origin and add that exact origin to API CORS.
7. Configure the GitHub Environment `production` and protected secrets/variables.
8. Provision the first organization, legal entity and initial staff identities through a controlled administrative procedure; client membership is then created by the one-time invitation workflow.

**No R2 bucket, R2 binding, R2 token permission or R2 spend is needed for this release mode.**

**Active root workflows:** `.github/workflows/deploy-accounting-staging.yml`, `.github/workflows/deploy-accounting-api.yml`, and `.github/workflows/deploy-accounting-portal.yml`. The API must be deployed and ready before publishing the portal. Each workflow is manual, requires a false-by-default confirmation input and uses the staging/production GitHub Environment; no deploy is started by ordinary CI.


## 4. What the active root-level deployment workflows do

GitHub recognizes the deploy workflows at the repository root: `.github/workflows/deploy-accounting-staging.yml` and `.github/workflows/deploy-accounting-api.yml`. The similarly named files under `products/accountant-os/.github/workflows/` are retained as imported source history; GitHub does not execute workflows from nested product folders. Both active workflows are manual (`workflow_dispatch`), require an explicit boolean confirmation, and use protected GitHub Environments. Deploy in this order: (1) deploy API and verify `/health/ready`; (2) deploy the static portal; (3) confirm the portal root and `/auth/callback` probes pass. The portal deploy reuses the same protected `production` Environment and verifies that its origin is included in API `CORS_ORIGINS`.

1. Validates Cloudflare access and the dedicated Hyperdrive configuration.
2. Confirms the migration URL matches the Hyperdrive origin/database and requires TLS.
3. Validates OIDC issuer/JWKS and exact HTTPS CORS origins.
4. Renders the Wrangler configuration without printing secrets.
5. Runs API typecheck and tests, then Wrangler dry-run.
6. Applies ordered migrations to a new dedicated empty database with SHA-256 migration checksums.
7. Deploys the Worker and checks `/health/live` and `/health/ready`.
8. The separate root workflow `.github/workflows/deploy-accounting-portal.yml` builds and publishes the static portal after API readiness, then probes the portal root and OIDC callback. Its production Environment must use the exact portal/API origins and callback URLs.

The migration step refuses to bootstrap a non-empty, untracked database or modify checksums of already-applied migrations.

## 5. File reference security boundaries

- Supported hosts are limited to Google Drive, OneDrive, SharePoint, Dropbox and Box.
- Only HTTPS URLs are accepted; credentials embedded in the URL, custom ports and fragments are rejected.
- The API does not make outbound HTTP requests to the link. This avoids SSRF and avoids copying data from the customer's provider.
- Full source URLs are returned only from the authorized detail endpoint, not the list response, audit events, outbox or analytics.
- Links may contain provider-issued share tokens. Treat them as sensitive credentials.
- The customer must restrict access to named users/groups. Accountant OS does not verify provider ACLs or guarantee the file remains available.
- The external file is not malware-scanned or content-validated by Accountant OS.

## 6. Release gates — actual current state

### Completed in GitHub

- [x] Import original Blueprint v4 (80 files) and Trust & Integrity (26 files); both ZIPs and all 106 file hashes are recorded and were verified 108/108 from a clean remote checkout. Both original static validators pass.
- [x] Reconcile OpenAPI v4 to 98 paths / 105 operations and assign all routes to exactly one module; the source parity validator runs in CI.
- [x] Reconcile M27/M28 schema additively. Migration 0011 restores `accounting_templates`, 80 source fields and nine indexes without destructive replacement or speculative backfill.
- [x] Run migrations 0001–0013 on clean PostgreSQL 17 with schema, RLS, tenant-isolation, audit, Agro idempotency and source-reconciliation assertions.
- [x] Run a synthetic PostgreSQL 17 backup/restore round trip in CI and verify the restored schema, RLS and v4 fields.

### Still blocked on dedicated infrastructure / owner-controlled configuration

- [ ] Provision a dedicated PostgreSQL database and dedicated Hyperdrive named `nodaltra-accounting-postgres`; never reuse a shared NODALTRA database.
- [ ] Configure GitHub Environment `staging` secrets and variables for the dedicated database, Cloudflare, OIDC issuer/audience/JWKS, portal/API origins and verified email claims.
- [ ] Complete the first isolated staging deploy and end-to-end synthetic acceptance: staff login → invite client → client login → entity-scoped checklist → customer-managed file reference → staff review/correction → audit and in-app notices.
- [ ] Run a restore drill against the actual staging database and document recovery time, data loss window and operator procedure.
- [ ] Configure the independent production GitHub Environment, dedicated PostgreSQL/Hyperdrive, production OIDC and exact CORS origins; then run a separately approved production preflight.
- [ ] Complete security review/pentest, incident response, access and retention policy review, monitoring, alert ownership and privacy/processor review.

### Product functionality not yet implemented

- [x] Implement initial M28 Day Zero API handlers with tenant/role checks and draft-only/fail-closed state transitions.
- [x] Implement a configurable versioned requirement-rule lifecycle: official-source citations, three-person segregation between author/source verifier/final approver, immutable versions, and deterministic evaluation against allowlisted profile fields. No statutory rule catalog is preloaded; each tenant must provide and professionally validate its own rules.
- [ ] Build the complete M28 human workflow for evidence verification, waivers, readiness checks, opening-balance import/reconciliation and activation. M27 runtime handlers remain unimplemented.
- [ ] Define field-level source mapping, validation and mandatory-input rules for the 80 nullable M28 fields before any onboarding workflow writes them. No guessed values or zero-balance backfills.
- [ ] Have a qualified professional validate each tenant-authored legal/fiscal rule against the applicable official publication and its effective dates. The platform verifies review workflow and citation metadata; it does not certify legal interpretation.
- [ ] Complete golden accounting scenarios, posting/close controls and review by qualified accounting professionals.
- [ ] Implement OCR/document content validation and approved SAT/CFDI/bank/IMSS connectors only after licensing, security and official-provider access are approved.

**No customer data, real accounting postings, tax submissions or production automations may be used until these gates are closed.** The green CI run validates the code paths exercised by CI; it does not certify accounting accuracy, tax compliance, regulatory conformity or production readiness.

Future R2 or another object-storage provider is a separate business decision requiring an approved budget, a documented storage adapter, malware scanning, retention/deletion policy and a new release gate. It is not part of the current product path.

**Release rule:** a green CI run validates the tested code paths only. It does not certify accounting correctness, tax compliance, security posture or production readiness.

## 7. One-link client intake workflow

Migration `0008_client_invitation_and_intake_automation.sql` adds a tenant-scoped one-time invitation, client membership and document-request checklist.

- Accountant creates an invitation for one exact email address and one legal entity.
- API generates a cryptographically random 256-bit token, stores only its SHA-256 hash and returns the raw token once. It expires after seven days and can be redeemed once.
- Client must authenticate through OIDC with the exact invited email and `email_verified=true`; the redemption function assigns the least-privilege `client_portal` role with explicit legal-entity scopes.
- Seven starter requirements are created automatically. Each client submission must be tied to an open task, match its legal entity and expected document type, and use a supported customer-managed HTTPS link.
- The accountant reviews each submitted task and accepts it or asks for a correction with a written reason. Events are written to audit and outbox.
- The UI provides copy-link and WhatsApp share actions. **No outbound email or WhatsApp Business sender is configured.** The scheduled in-app due-date and review notification engine is documented in section 8; the outbox is not an external message delivery receipt.
- The workflow confirms checklist receipt/review only. It does not inspect file content, validate CFDI/SAT data, run OCR, confirm provider ACLs, post journals or file taxes.

Treat the invitation URL as a one-time credential. Share it only with the invited email address. Do not place it in public tickets, group chats or shared channels. The API stores only the token hash, but the URL in the accountant's browser and messaging history remains sensitive.

## 8. In-app due-date and review escalation engine

Migration `0009_client_notification_escalation_engine.sql` adds a recipient-scoped notification inbox and an idempotent scheduled dispatcher. The API Worker is configured with a Cron Trigger (`*/15 * * * *`). The scheduled handler calls `platform.dispatch_due_client_notifications(250)` through the dedicated Hyperdrive binding.

- Client reminders: due within 24 hours, deadline reached, and overdue at 1, 3 and 7 days.
- Staff escalations: same-day due, overdue at 1, 3 and 7 days.
- Review queue: submissions awaiting staff review at 1, 3 and 7 days.
- Notifications are persisted per recipient with a deduplication key; a repeated cron run does not duplicate a reminder.
- The dispatcher runs as `nodaltra_worker_runtime`, a non-login, non-superuser role with `NOBYPASSRLS`. A narrow RLS policy permits that role to read only the task/membership data needed by the definer function. API users can read their own notifications and update only `read_at`.
- Portal inbox refreshes on organization load and once per minute while the tab is visible.
- No email, SMS or WhatsApp Business adapter is configured. Do not describe an in-app notice as an external message or delivery receipt.

Staging acceptance: create a synthetic overdue task and a synthetic submission waiting for review; run the scheduled dispatcher twice; verify 1/3/7-day reminder rows exist once per recipient; verify client cannot see staff rows and staff cannot see client rows; verify read-state updates only affect the current user. Confirm the Cron Trigger is active after deploy. See [NOTIFICATION_ENGINE_OPERATING_MODEL.md](NOTIFICATION_ENGINE_OPERATING_MODEL.md).
