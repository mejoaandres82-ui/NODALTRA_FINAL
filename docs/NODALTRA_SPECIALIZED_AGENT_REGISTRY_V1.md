# NODALTRA — Specialized Agent Registry v1

**Repository:** mejoaandres82-ui/NODALTRA_FINAL  
**Branch:** feat/nodaltra-specialized-agent-registry-v1-20261231  
**Depends on:** PR #145 — Agent Grants & Runtime  
**Status:** server-authored catalog and grant compatibility gate; catalog-only specialties are not executable.

## 1. Objective

Represent each operating specialty as an explicit, versioned process profile instead of treating "the agent" as one generic assistant. Every profile defines:

- the business roles it supports;
- required source-system types and data classes;
- purposes for which observations may be processed;
- concrete activity and pathway sequences;
- variables that must be measured, with units and source evidence to be added by the implementation of each pathway;
- decision-support outputs;
- actions and decisions reserved for an authorized human;
- exact server-authored tool mappings, where one has actually been implemented;
- non-expansion boundaries.

The registry describes capabilities and prerequisites. It does not assert that a customer system is connected, that a variable has been measured, that a prediction is validated, or that an agent is ready to execute.

## 2. Registered specialties

| Agent ID | Specialty | Domain | v1 runtime state |
|---|---|---|---|
| crop_production | Producción agrícola | production | catalog only |
| livestock_operations | Operación pecuaria | livestock | catalog only |
| inventory_availability | Inventario y disponibilidad | inventory | one restricted L1 read tool mapped |
| quality_traceability | Calidad y trazabilidad | quality | catalog only |
| commercial_intelligence | Inteligencia comercial | commercial | catalog only |
| buyer_procurement | Abastecimiento y compras | procurement | catalog only |
| supplier_capacity | Capacidad de proveedores | supplier | catalog only |
| logistics_fulfillment | Logística y entregas | logistics | catalog only |
| economic_intelligence | Inteligencia económica regional | economic_intelligence | catalog only |
| fiscal_compliance | Control fiscal y documental | technical_assistance | catalog only |

Each specialty has multiple defined process pathways and concrete monitored-variable identifiers in packages/nodaltra-intelligence-contracts/src/agent-specialist-registry.mjs. Those identifiers are a measurement contract, not fabricated readings or hard-coded estimates. Implementations must bind each variable to a source, unit, observation frequency, validation rule, completeness/freshness threshold, evidence reference, and owner of the source before producing operational recommendations.

## 3. Current grantable capability

Only inventory_availability has a server-authored tool mapping in v1:

| Field | Exact value |
|---|---|
| System | nodaltra_agro_inventory |
| System type | nodaltra_native |
| Pathway | inventory_to_sale |
| Resource | lot_inventory_summary |
| Data class | inventory_availability |
| Purpose | operational_monitoring |
| Tool | get_agro_lot_decision_context |
| Action | inventory_read |
| Level | L1 |

The tool reads the current organization's own lot context. The existing grant runtime rechecks tenant/location, the current owner-approved operating baseline and monitoring consent, the exact service version, allowlisted action, expiry, quotas, and per-call evidence. The tool cannot write inventory, reserve stock, publish offers, confirm a sale, or book a shipment.

No default grants are issued. Creating a grant remains a separate owner-authorized operation; activation requires an independent authorized approver. Revocation is an append-only version. A profile's presence in the catalog does not authorize its tools.

## 4. Catalog-only specialties

The other nine profiles have empty tool mappings, grantable=false, runtimeStatus=catalog_only, and no runtime action ceiling. The server rejects attempts to grant or invoke them, including requests containing invented tool identifiers.

They become grantable only after all the relevant implementation gates pass:

1. **Process specification:** activity boundaries, state transitions, decision variables, units, temporal cadence, dependencies, exceptions, and responsible human roles are explicit.
2. **Evidence and engineering:** each variable has a documented source method, validation constraints, coverage/freshness targets, and an immutable evidence reference. Forecasts and derived values remain distinguishable from observed or declared values.
3. **Customer-system integration:** the owner identifies the system, read mode, source owner, credential reference, scope, and monitoring consent. Secrets are never stored in a profile or grant.
4. **Decision validation:** recommendations are back-tested or compared with measured outcomes and reviewed by the owner or relevant professional. No confidence or accuracy claim may be inferred from a schema existing.
5. **Tool implementation:** each tool is a server-authored mapping to one exact system, pathway, resource, data class, purpose, action, and action level. Tool arguments cannot expand that mapping.
6. **Security validation:** tenant/location RLS, grants, independent approval, expiry, quotas, audit evidence, revocation, and negative cross-tenant tests pass.
7. **Human authorization:** purchase, sale, pricing acceptance, transport dispatch, tax filings, medical/veterinary decisions, quality certification, and other legally or financially consequential actions remain subject to explicit human approval and separate workflows.

A specialty cannot be moved from catalog-only merely by changing grantable or runtimeStatus in a request. The server registry and runtime mapping must change in code and pass tests.

## 5. Authorization and data boundaries

All profiles explicitly set the following to false:

- business side effects;
- cross-tenant access;
- external disclosure;
- model training.

A private tool call requires all of these to agree: authenticated tenant/location, active grant, service ID/version, exact profile mapping, current approved baseline version, read-only system, registered pathway, authorized data class, consented purpose, exact action level, and quota. The grant is not a substitute for the caller's existing authorization or database RLS.

The v1 runtime executes only L1 read tools. L0 metadata discovery, L2 draft preparation, L3 proposals for human review, L4 reversible operations, and L5 irreversible or legally/financially reserved operations are not executable through this read runtime. L4/L5 are non-delegable in the grant contract. A future proposal or action workflow requires its own contract, human approval, audit, and tests; it is not enabled by adding a profile to the registry.

Interconnection remains a separate bilateral-consent capability. A tenant-local grant does not expose data to another organization. Both organizations must first validate individual operational value and explicitly approve a narrow, time-bounded data projection. Agent grants on each side remain separate.

## 6. API

- GET /api/agents/catalog — authenticated and scoped catalog; requires agent.grant.read.
- GET /api/agents/catalog/:agentId — one profile under the same authorization requirement.
- GET/POST /api/agents/governance/grants and the existing approve/revoke/history routes — separate grant lifecycle.

Catalog responses include defaultGrantsCreated=false. Read access to catalog metadata does not create or activate a grant.

## 7. Versioning and persistence

The registry is versioned server code plus a JSON Schema contract. v1 adds no database migration and writes no customer data merely by being read. Customer-specific baselines, monitoring observations, outcome evidence, grants, and tool-call evidence remain in the separate append-only PostgreSQL records introduced in the preceding PRs.

Changing the meaning or monitored-variable requirements of an existing service requires a new service version and compatibility review; do not silently change the meaning of an already approved grant.

## 8. Acceptance criteria

- Ten unique profiles validate and return detached copies to callers.
- Every profile declares processes, monitored-variable identifiers, decision outputs, human review gates, and explicit non-expansion boundaries.
- Exactly one profile is grantable in v1, and it can issue only the exact registered inventory L1 mapping.
- Catalog-only profiles reject grant and runtime attempts.
- A mismatched system, pathway, resource, data class, purpose, tool, action, service version, or baseline is denied.
- Catalog API requires an authenticated, authorized tenant/location scope and issues no grants.
- The existing API, Worker build, contract, Phase II, PostgreSQL/RLS/ACL and budget checks pass on the PR head.
- No merge, hosted migration, secret change, or deployment is part of this phase.

## 9. Out of scope

This phase does not activate predictive models, claim validated production/commercial recommendations, connect third-party ERP/accounting/transport systems, automate SAT/e.firma or filings, send offers, purchase/sell, dispatch transport, or enable cross-tenant exchange. Those are future gated implementations, not implied capabilities.
