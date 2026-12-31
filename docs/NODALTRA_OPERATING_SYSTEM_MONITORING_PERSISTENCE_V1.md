# NODALTRA — Operating System Monitoring & Evidence Persistence v1

## Purpose and boundary

This slice persists the trust-first operating model for each customer before any network interconnection is enabled. NODALTRA maps a customer’s existing ERP, inventory, spreadsheets, scales, accounting, quality, logistics, sensors and manual controls into an owner-confirmed baseline. It then records read-only observations against one exact approved baseline version and preserves owner-reviewed outcome evidence.

This is **not** a new ERP and does not require a customer to replace their existing tools. The baseline describes the customer’s actual operating systems and activity pathways; it does not assume a universal process template.

## Repository implementation

- Migration: `044_operating_system_monitoring_governance.sql`.
- API module: `apps/nodaltra-api/src/operating-system-governance.mjs`.
- Mounted prefix: `/api/intelligence/operating-system`.
- Contract source: `packages/nodaltra-intelligence-contracts/src/index.mjs`.
- PostgreSQL tables:
  - `nodaltra_operating_system_baselines`
  - `nodaltra_operational_monitoring_observations`
  - `nodaltra_operating_outcome_assessments`

The tables are tenant-and-location scoped, have RLS enabled and forced, and accept only the runtime role’s explicit SELECT/INSERT privileges. UPDATE and DELETE are denied by privileges and append-only triggers. A changed baseline is a new version; an observation or owner assessment is a new record. Historical evidence is not overwritten.

## Lifecycle

1. The owner submits a baseline in `owner_review_pending`. The API binds tenant, location, owner and creation time from the authenticated session. Client-supplied tenant/location/actor identifiers are not authority.
2. The owner explicitly approves the baseline and grants monitoring consent for the declared purpose codes. The approval creates a new immutable approved version; it does not update the pending version.
3. A permitted owner or manager appends observations to the approved version. Each observation records source, system, pathway, observation time, server recording time, data completeness, availability, metric values with exact units, anomalies and evidence references.
4. NODALTRA recomputes readiness from the approved baseline, observation window, critical pathway coverage, freshness of observed and recorded times, data completeness, source availability, unresolved critical anomalies and measured outcomes.
5. Only the registered owner can submit the explicit outcome review. The API stamps the actor and time. It cannot be performed or approved by an agent.
6. The registered owner can suspend an approved baseline. Suspension appends a version with monitoring consent revoked; earlier evidence remains immutable.
6. The readiness endpoint reports the evidence-based status for the latest approved version. Observation history remains queryable across earlier versions; when the baseline changes, evidence is not silently carried into the new version. The readiness endpoint does not activate a network connection or grant an agent access.

## API surface

All routes require an authenticated user and the existing organization/location scope headers. Scope is checked with `authorizeScope`; the database RLS policies independently check the request scope, active membership, role binding and permission. All POST routes require the configured Origin and are covered by the global mutation rate limiter.

| Method | Route | Permission | Effect |
|---|---|---|---|
| GET | `/baselines` | `operating_system.monitoring.read` | Latest version of each baseline in the current scope |
| POST | `/baselines` | `operating_system.baseline.manage` | Append pending baseline version; requires `expectedVersion` (0 for new) |
| POST | `/baselines/:baselineId/approve` | `operating_system.baseline.manage` | Owner approves the exact pending version; appends approved version and grants read-only monitoring consent |
| POST | `/baselines/:baselineId/suspend` | `operating_system.baseline.manage` | Owner revokes monitoring consent; appends a suspended version with a reason |
| GET | `/baselines/:baselineId/observations` | `operating_system.monitoring.read` | Full observation history across baseline versions |
| POST | `/baselines/:baselineId/observations` | `operating_system.monitoring.write` | Append one observation to the exact latest approved version |
| POST | `/baselines/:baselineId/imports/csv` | `operating_system.monitoring.write` | Import a bounded CSV export into normalized read-only observations |

| GET | `/baselines/:baselineId/readiness` | `operating_system.monitoring.read` | Recompute trust readiness from persisted evidence |
| POST | `/baselines/:baselineId/outcome-review` | `operating_system.outcome.review` | Owner-attested outcome assessment; never an agent approval |

The baseline submission body is `{ expectedVersion, baseline }`. The API sets `version`, `tenantId`, `locationId`, `ownerActorId`, initial status and timestamps. The monitoring consent purpose list is preserved from the owner’s submission, but the status is forced to `not_granted` until the explicit approval endpoint.

Baseline approval requires the exact current `expectedVersion` and a non-empty purpose list. Suspension requires the owner, the exact current `expectedVersion` and a reason; it sets the newest version to `suspended` with consent `revoked`, so new observations are blocked. A later restart requires a new baseline rather than mutating the suspended record. The owner identity must match the user who owns the baseline. Approval appends a new version with `status=approved`, `monitoringConsent.status=granted`, and server-derived approval/consent timestamps.

Observation submission does not accept a client-provided tenant, location, actor or recording timestamp. The API derives scope from the authenticated context and sets `recordedAt` itself. Contract validation checks the exact baseline version, connected system, pathway references, allowed metrics, unit consistency and evidence references.

Outcome-review submission requires `expectedBaselineVersion`, at least one `outcomeEvidence` item, a `decision` of `confirmed` or `contested`, evidence references, and a written `ownerStatement` (10–1,500 characters) recording what the owner verified. The API derives `assessedByActorId`, `assessedAt`, `actorId` and `reviewedAt` from the authenticated owner. The statement is preserved in the immutable assessment record; the readiness engine receives only its contracted decision/identity/evidence fields.

## Role permissions

- **Owner:** baseline read/manage, monitoring read/write, outcome review.
- **Manager:** baseline read, monitoring read/write; cannot approve the baseline or confirm owner outcome.
- **Operator:** monitoring read only.
- **Viewer:** no operating-system governance permission by default.

The same permission codes are attached during the platform bootstrap for new organizations. Migration 044 also adds them to existing owner/manager/operator role records where those roles already exist.

## Identifier compatibility

NODALTRA’s live organization and location keys are text identifiers such as `tenant-<uuid>` and `location-<uuid>`. The intelligence contracts now validate these as stable, bounded tenant references. User/actor identities and approver identities remain UUIDs. This change avoids forcing identity migrations or substituting pseudonyms for the existing organization/location keys.

## First read-only file connector

The initial connector supports owner-confirmed spreadsheet exports through the authenticated CSV import route:
`POST /baselines/:baselineId/imports/csv`.

- CSV only; up to 32 KiB and 100 non-empty rows per batch.
- The user explicitly selects the registered file-ingest system, pathway, source reference, date column, metric-to-column mapping, delimiter and decimal separator.
- Timestamps must be ISO 8601 with timezone or `YYYY-MM-DD` (interpreted as the start of that UTC date); metric cells must be unambiguous finite numbers with no thousands separators.
- The import must target the latest approved baseline version and an owner-granted monitoring purpose.
- The server validates all rows and inserts the batch in one transaction. Duplicate file fingerprints are rejected; one invalid row or duplicate aborts the full batch.
- The raw file is processed in memory and discarded. The database stores normalized observations, per-row source references and a SHA-256 fingerprint, not the uploaded spreadsheet.
- Import idempotency is scoped to tenant, location, baseline/version, system, pathway, source and exact file contents. Re-importing the same file is blocked within that version/path; a later baseline version can be independently measured with the same export. Idempotency is scoped to tenant, location, baseline/version, system, pathway, source and exact file contents: the same file may be reimported only after a new baseline version or in a different registered operating path.
- The connector has read-only semantics and cannot update the customer's spreadsheet or ERP. It is a manual export/import adapter, not a scheduled synchronization or direct OAuth/API integration.
- A successful file upload attests the file was available at import time; it is not a continuous uptime measurement of the source system.

## Explicit non-capabilities in v1

This slice does **not** claim or enable:
- direct/live ERP, accounting, inventory, scale, sensor, spreadsheet, carrier or bank connectors. The CSV export/import adapter above is manual, bounded and read-only, not scheduled synchronization;
- scheduled external collection, automatic source polling, or alert/email/SMS dispatch. The authenticated operating-systems workspace shows persisted evidence and readiness, but it is not a real-time alerting/incident platform;
- storage or resolution of raw OAuth/API credentials (only opaque secret references may appear in a baseline);
- agent grants, tool invocation, quota counters, live revocation enforcement or autonomous business actions;
- bilateral interconnection, cross-tenant projections, marketplace exposure or agent access to another organization;
- price publication, purchasing, payments, inventory commitments, bookings, fiscal filings or other business side effects;
- production database migration or Worker deployment.

Observations can be recorded through the authenticated API, but the connector/collector plane is a separate next phase. Trust readiness remains informational and evidence-based; it does not authorize any further access by itself.

## Validation

The API CI verifies Hono module syntax, the operating-systems workspace and its role-specific templates, CSV parser/header/date handling, edge mutation rate limiting, authenticated route boundaries, Worker build and package tests. The PostgreSQL integration suite exercises migration 044, table RLS/FORCE RLS, scoped owner writes, tenant/location isolation, runtime-role privilege limits and append-only mutation rejection. The intelligence contracts suite verifies real NODALTRA prefixed organization/location identifiers as well as UUID actor identities.

A successful CI result validates these repository checks. It does not mean migration 044 has been applied to the hosted database or that production has been deployed.
