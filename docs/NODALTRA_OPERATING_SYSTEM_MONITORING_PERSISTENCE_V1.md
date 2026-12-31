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
| GET | `/baselines` | `operating_system.baseline.read` | Latest version of each baseline in the current scope |
| POST | `/baselines` | `operating_system.baseline.manage` | Append pending baseline version; requires `expectedVersion` (0 for new) |
| POST | `/baselines/:baselineId/approve` | `operating_system.baseline.manage` | Owner approves the exact pending version; appends approved version and grants read-only monitoring consent |
| POST | `/baselines/:baselineId/suspend` | `operating_system.baseline.manage` | Owner revokes monitoring consent; appends a suspended version with a reason |
| GET | `/baselines/:baselineId/observations` | `operating_system.monitoring.read` | Full observation history across baseline versions |
| POST | `/baselines/:baselineId/observations` | `operating_system.monitoring.write` | Append one observation to the exact latest approved version |
| GET | `/baselines/:baselineId/readiness` | `operating_system.monitoring.read` | Recompute trust readiness from persisted evidence |
| POST | `/baselines/:baselineId/outcome-review` | `operating_system.outcome.review` | Owner-attested outcome assessment; never an agent approval |

The baseline submission body is `{ expectedVersion, baseline }`. The API sets `version`, `tenantId`, `locationId`, `ownerActorId`, initial status and timestamps. The monitoring consent purpose list is preserved from the owner’s submission, but the status is forced to `not_granted` until the explicit approval endpoint.

Baseline approval requires the exact current `expectedVersion` and a non-empty purpose list. Suspension requires the owner, the exact current `expectedVersion` and a reason; it sets the newest version to `suspended` with consent `revoked`, so new observations are blocked. A later restart requires a new baseline rather than mutating the suspended record. The owner identity must match the user who owns the baseline. Approval appends a new version with `status=approved`, `monitoringConsent.status=granted`, and server-derived approval/consent timestamps.

Observation submission does not accept a client-provided tenant, location, actor or recording timestamp. The API derives scope from the authenticated context and sets `recordedAt` itself. Contract validation checks the exact baseline version, connected system, pathway references, allowed metrics, unit consistency and evidence references.

Outcome-review submission requires `expectedBaselineVersion`, at least one `outcomeEvidence` item, a `decision` of `confirmed` or `contested`, and owner evidence references. The API derives `assessedByActorId`, `assessedAt`, `actorId` and `reviewedAt` from the authenticated owner.

## Role permissions

- **Owner:** baseline read/manage, monitoring read/write, outcome review.
- **Manager:** baseline read, monitoring read/write; cannot approve the baseline or confirm owner outcome.
- **Operator:** baseline read and monitoring read only; no baseline management, observation writes or owner review.
- **Viewer:** no operating-system governance permission by default.

The same permission codes are attached during the platform bootstrap for new organizations. Migration 044 also adds them to existing owner/manager/operator role records where those roles already exist.

## Identifier compatibility

NODALTRA’s live organization and location keys are text identifiers such as `tenant-<uuid>` and `location-<uuid>`. The intelligence contracts now validate these as stable, bounded tenant references. User/actor identities and approver identities remain UUIDs. This change avoids forcing identity migrations or substituting pseudonyms for the existing organization/location keys.

## Explicit non-capabilities in v1

This slice does **not** claim or enable:
- live ERP, accounting, inventory, scale, sensor, spreadsheet, carrier or bank connectors;
- scheduled external collection, automatic source polling or an operational dashboard/alert delivery system;
- storage or resolution of raw OAuth/API credentials (only opaque secret references may appear in a baseline);
- agent grants, tool invocation, quota counters, live revocation enforcement or autonomous business actions;
- bilateral interconnection, cross-tenant projections, marketplace exposure or agent access to another organization;
- price publication, purchasing, payments, inventory commitments, bookings, fiscal filings or other business side effects;
- production database migration or Worker deployment.

Observations can be recorded through the authenticated API, but the connector/collector plane is a separate next phase. Trust readiness remains informational and evidence-based; it does not authorize any further access by itself.

## Validation

The API CI verifies Hono module syntax, edge mutation rate limiting, authenticated route boundaries, Worker build and package tests. The PostgreSQL integration suite exercises migration 044, table RLS/FORCE RLS, scoped owner writes, tenant/location isolation, runtime-role privilege limits and append-only mutation rejection. The intelligence contracts suite verifies real NODALTRA prefixed organization/location identifiers as well as UUID actor identities.

A successful CI result validates these repository checks. It does not mean migration 044 has been applied to the hosted database or that production has been deployed.

## Owner and operations console

The authenticated application includes a dedicated **Mi operación** workspace. It renders only when the selected membership has baseline-read or monitoring-read permission.

- The owner can create a process baseline, review it, explicitly approve and consent, submit a human outcome review, or suspend/revoke monitoring. Each command is checked again by the API against the active membership, scope and owner actor.
- The manager can read the declared systems and record manual observations but cannot approve/revoke the baseline or attest owner outcomes.
- The operator can view baselines, readiness and observation history; it receives no write or approval controls.
- Each baseline maps one primary operating process, one existing system and one metric/control at a time. A different process gets a separate baseline ID, so its metrics and evidence are not mixed. Later versions can expand the mapping contract without silently overwriting old evidence.
- The initial observation workflow is explicitly manual and marked `declared`. It does not claim a live integration, sensor feed or automated collection.
