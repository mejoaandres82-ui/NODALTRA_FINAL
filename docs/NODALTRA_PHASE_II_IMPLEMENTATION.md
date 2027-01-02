# NODALTRA — Phase II Intelligence Engine Implementation Record

**Repository:** mejoaandres82-ui/NODALTRA_FINAL  
**Implementation branch:** feat/nodaltra-phase-ii-intelligence-engine-20261230  
**Base:** PR #134 HEAD def36b3ed3693a4c135c3fd1288b1514259e6095  
**Scope:** read-only Agro lot decision context, deterministic economic primitives and governed integration boundaries.  
**No merge, production deployment, production migration, secret modification, R2 activation or paid infrastructure change was performed.**

## 1. Verified dependency state before implementation

| Workstream | Actual GitHub state | Consequence |
|---|---|---|
| PR #134 — intelligence contracts and decision preflight | Open, draft, unmerged; latest HEAD checks passed | Phase II branch starts from its exact latest validated HEAD; PR #134 remains independently reviewable |
| PR #133 — producer cost ledger | Open, draft, unmerged; HEAD is based on PR #132 | Its API and migration are not imported or assumed present |
| PR #127–#130 | Open and unmerged; sequential security dependency chain | PR #133's dependency chain remains a merge prerequisite |
| PR #132 — Agro quality compatibility | Open, draft, unmerged; based on PR #130 | PR #133 is stacked above it, not standalone |

PR #133 includes important cost-ledger controls (append-only records, RLS, idempotency hashes, allocation and integer minor currency units). It also documents that a complete cost-per-saleable-unit calculation, B2B settlement and automatic net-price recommendation are not yet implemented. Phase II reuses its economic invariants as a compatibility target but does not copy its unmerged routes or migration.

## 2. Components implemented in this branch

### 2.1 Business Context Engine — partial, integrated for Agro lots

**New artifacts**
- packages/nodaltra-intelligence-engine/src/index.mjs
- apps/nodaltra-api/src/intelligence.mjs

**Reused**
- Existing authentication: requireUser.
- Existing tenant/location membership and permission verification: authorizeScope.
- Existing business-model module check: assertBusinessModelModule.
- Existing Agro lot, production-unit, cycle, quality-check and traceability ledgers.
- PR #134 validateAgentDecisionContext and evaluateDecisionGate.

**Behavior**
- GET /api/intelligence/agro/lots/:lotId/decision-context is authenticated and read-only.
- Tenant, actor and location are derived from session/scope authorization and are not trusted from client payload.
- NODALTRA uses opaque text identifiers for tenant and location. The context contract in PR #134 expects UUIDs, so the engine derives domain-separated SHA-256-based pseudonymous UUID-formatted identifiers for tenant, actor and location. Real identifiers are used only by the server for authentication, SQL and RLS; the LLM-facing context contains pseudonyms and one-way reference hashes.
- Organization context includes the business profile (industry, organizational structure, profile revision and enabled modules), authenticated membership reference hash and authorized permissions.
- The real database tenant/location keys are opaque text (`tenant-<uuid>`, `location-<uuid>`); PR #134 requires a UUID tenant field. The adapter derives a stable, domain-separated UUID-formatted SHA-256-derived pseudonymous tenant context identifier for the contract and preserves the real IDs separately as authenticated-scope facts. SQL authorization always uses the original text IDs; the derived UUID is never used for access control or database queries.
- SQL selects a lot only by authenticated tenant + location + lot ID.
- Lot facts include product identity, registered quantities, unit, origin geography, produced/harvest/best-before dates, lot and production-unit verification state, productive area/unit, crop/livestock cycle dates, planned/actual quantity, production system, planted/harvested area and traceability summary.
- Fact classifications distinguish declared product/operation attributes, system-derived ledger quantities/status and observed quality/traceability events.
- A canonical snapshot is SHA-256 hashed; its ID is deterministic for that snapshot.
- Operational ledger status is not represented as independent physical verification.

**Acceptance:** focused unit/integration-contract tests are included. Full production-like PostgreSQL RLS execution for this new endpoint has not been run in this branch.

### 2.2 Regulatory Intelligence — contract boundary only; operation evaluation blocked

**Reused**
- Accountant OS M26 rule version, official source hash, source verification and approval lifecycle.
- M27 source governance and freshness responsibilities.
- PR #134 decision gate.

**New**
- createM26OperationAssessmentRequest
- validateM26OperationAssessment
- requestM26OperationAssessment

**Verified limitation**
M26's existing evaluator reads onboarding_cases and business/tax profile snapshots. Its approved applicability paths are restricted; supported expression operators are eq and in, under an all conjunction. It does not currently evaluate an Agro lot sale with participants, destination, custody, transport, payment and operation-specific dates.

The adapter therefore returns not_configured unless an explicit transport is supplied. A positive response without approved rule versions, verified/fresh source records or the exact requested operation date is downgraded to review. This branch does not create legal obligations, seed statutory rules or imply that Mexico's federal/state/municipal corpus is covered.

**Acceptance:** contract, missing-field and fail-closed tests are included. Live M26 operation API integration and legal-professional review remain blocked by the missing operation evaluator/catalog boundary.

### 2.3 Economic Computation — deterministic primitive implemented; live ledger adapter blocked

**New**
- calculateAgroSaleEconomics with BigInt/integer-minor arithmetic.
- Distinct price bases: buyer offer, market quotation, published reference, seller ask, contracted, invoiced and collected.
- Comparability validation for product code, presentation, quality grade, geography, unit and currency.
- Direct/allocated/unallocated cost treatment; only actual, non-disputed, allocated costs enter known cost totals.
- Gross revenue, commission, net proceeds, production cost, margin and break-even calculations.
- Strict recommendation readiness: incomplete or non-firm/non-comparable inputs cannot produce a winning alternative.

**Reuse target**
PR #133's intended append-only cost event and allocation model. It is not imported because its dependency chain is not merged and its new tables/API are not in the current base.

**Not implemented yet**
- Live query of PR #133 cost rows and allocations.
- Full commercial-unit reconciliation across heterogeneous products.
- Actual SIAP/SIACON/SNIIM time-series matching to lot/product presentation.
- Sell-now vs wait distributions, storage deterioration and forecasts without validated data.
- B2B accepted quantity, deductions, invoice and collection reconciliation.

**Acceptance:** numeric golden tests for a documented example and invalid/mismatched inputs are included. The calculation package is deterministic but is not yet an API backed by the deployed cost ledger.

### 2.4 Acompaña — one read-only intelligence tool integrated

**Reused**
- Existing /api/agents/assist authentication and permission-derived tool allowlist.
- Existing bounded Workers AI execution loop and deterministic fallback.

**New**
- get_agro_lot_decision_context tool.
- Server-side reauthorization on each call with operations.read.
- Prompt constraint explaining that UNKNOWN is not legal authorization, the lot ledger is not independent physical verification, incomplete economics cannot choose a sale price, and indicative price is not an offer.

The Acompaña tool is limited to resolving one lot. It does not create offers, reserve stock, accept prices, open a contract or execute a sale.

**Acceptance:** tool allowlist tests are updated; engine logic is tested. Full model-in-the-loop workflow and live Worker execution are not claimed.

### 2.5 Specialized agents — domain contracts and bounded routing, not 15 autonomous runtimes

A versioned catalog defines the 15 requested specialists with domain scope, exact tool permissions, action levels and abstention conditions. routeSpecialists selects no more than four specialists for one approved intent. createSpecialistTask issues a bounded task envelope with context/fact/evidence references, exact permission-filtered tools, at most four tool calls and at most one retry. validateSpecialistResult rejects context mismatches, findings without authorized evidence, references outside the task, unassigned tools and L2+ action requests. This provides governed contracts and output validation; it does not instantiate 15 independent LLM runtimes or execute tools on its own.

### 2.6 M25 Decision Workbench — create-payload mapper only

toM25DecisionCaseDraft maps to the actual OpenAPI create contract: legal_entity_id, decision_type, question, source_refs, and optional transaction_id. If the authenticated context has no mapped legal entity, it returns needs_information. It does not invent the legal entity, call M25 or claim the richer detail contract has already been populated. The current M25 create API needs an explicit way to attach the enriched snapshot before the full case workflow can be called complete.

### 2.7 Service Discovery — candidate contract and lifecycle guard; signal aggregation remains unimplemented

New schema `service-opportunity-candidate.v1.schema.json` and `validateServiceOpportunityCandidate` enforce problem category, segment, providers/beneficiaries, participating actors, unique demand-evidence references, pseudonymized organization hashes, observation window, documented economic inputs, operational feasibility, legal review references, risks, success metrics and termination conditions. Multiple signals from one organization remain `single_organization_signal_only`; multiple organizations are still marked unvalidated. Candidate validation always returns `marketValidated: false`, `pilotApprovalPermitted: false` and `activationPermitted: false`.

`transitionServiceLifecycle` separately enforces legal + economic review before pilot approval, pilot validation evidence before validation, service-owner + human approval before enablement, and governance authority for suspension/retirement. No persistent candidate registry, cross-tenant signal aggregation, addressable-market estimator or autonomous activation is created in this branch.

### 2.8 Feedback and calibration — evaluation metrics only

measureForecastAccuracy calculates MAE, bias, WAPE and MAPE from supplied observations and labels validation mode/sample sufficiency. It never trains or updates models. Real outcome event collection, temporal backtesting across the target crops/species/regions and drift controls remain future integrations.

## 3. Specialist/operation coverage status

| Domain | Existing source reused | Phase II status |
|---|---|---|
| Agricultural lots | Agro lot and production-unit ledgers | Context snapshot integrated; no agronomic predictor |
| Quality and traceability | Quality checks and hashed trace events | Read-only summary included |
| Livestock | Existing herd/weight/feed/health/movement routes | Not yet connected to an end-to-end decision context |
| Cost intelligence | PR #133 cost-ledger design | Dependency boundary only; no live DB integration |
| Market prices | Existing read-only SIAP/SIACON/SNIIM-derived reference API | Existing Acompaña reference tools remain separate; no validated per-lot quote matching |
| Commercial negotiation / buyer demand | Existing public demand and marketplace APIs | No verified-buyer or negotiation workflow integration in this branch |
| Supplier | Existing procurement/network domain | No scoped specialist runtime |
| Logistics | Existing transport/route/shipment domain | No lot-sale route/cost E2E |
| Climate | NASA POWER / ET0 / MET Norway requested elsewhere | No predictive pipeline implemented in this branch |
| Regulatory | M26/M27 | M26 operation evaluator unavailable; UNKNOWN fail-closed |
| M25 | OpenAPI decision case contract | Payload mapper only |
| Service discovery | Problem-resolution package | Lifecycle guard only |
| Calibration | Historical operational outcomes | Metric functions only; no training |

## 4. Security and platform constraints

- No tenant ID or actor ID in user-provided request data is trusted as proof of access.
- Reads are scoped by tenant + location after authorizeScope.
- Acompaña only receives the tool when operations.read is present and re-checks authorization at tool invocation.
- No direct SQL is exposed to the LLM.
- No action above read/analyze is enabled by this integration.
- LLM cannot execute legal rules, alter cost rows, publish offers, reserve/commit inventory, sign, send payment or activate a service.
- External documents/source text remain evidence, not instructions.
- No migration or dependency with paid infrastructure is introduced.
- Restaurant/café/Koffein verticals remain out of scope.

## 5. Validation status

Focused tests in apps/nodaltra-api/test/intelligence-engine.test.mjs cover:
- Deterministic snapshot hash, pseudonymous tenant/actor/location identifiers, PostgreSQL DATE normalization, fact classification and fail-closed UNKNOWN handling.
- Tenant + location filtering in the lot resolver and denial without `operations.read`.
- BigInt minor-unit arithmetic, net proceeds, commission, margin and break-even price.
- Published-reference vs firm-offer semantics, documented cost evidence, verified source hash/freshness, counterparty/payment reliability and price comparability.
- Bounded specialist routing and rejection of cross-context evidence/tool/action escalation.
- Service lifecycle approval guards and service-candidate demand evidence classification.
- Forecast error metrics and minimum sample semantics.
- M26 request missing-information behavior, linked official source requirements and unapproved-rule downgrading.
- M25 payload mapping and missing legal entity.
- Decision pathway ordering.

The existing field-agent.test.mjs allowlist expectation is updated for the new read-only Acompaña tool.

**Latest GitHub validation:** workflow run `52832873929` on head `09aa074f316b244f680da7be99817b93d055ca6d` completed successfully. It passed the intelligence package syntax/schema/golden tests, API/Acompaña and resolver tests, business-model registry checks, Cloudflare Worker build and bundle budget. A PostgreSQL 17 service was started by the workflow, but the new resolver test uses a scoped test client; this does not constitute a live production RLS acceptance test. No production deployment or migration was run.

## 6. Acceptance decision

**The full Phase II definition of done is not yet met.** This branch delivers the first safe integrated slice: authenticated Agro lot context → provenance/classified facts → deterministic decision gate → Acompaña read-only tool, plus reusable economic and governance primitives.

The complete producer-sale flow remains blocked on:
1. M26 operation-specific evaluation and a professionally reviewed, source-backed rule catalog.
2. Integration of #133 after #127–#132 are reviewed/merged in their dependency order.
3. Mapping of authenticated NODALTRA organization/legal entity to Accountant OS M25 entity identity.
4. M25 API support to attach the enriched context and source/economic/rule detail.
5. A verified buyer offer or comparable market quote, matched on product, presentation, grade, unit, geography and time.
6. A complete lot-specific cost and logistics/commission/payment record.

Livestock and transport E2E flows, persistent service discovery/cross-tenant signal aggregation, live M27 source monitoring integration and validated predictive calibration are also not completed by this branch.

**Operational conclusion:** the system can explain what is known about a scoped lot and exactly why it cannot yet give a defensible sell/no-sell recommendation. It cannot claim legal permission to sell, verified price optimization or autonomous execution.
