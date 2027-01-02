# NODALTRA Intelligence Engine — Phase II

Dependency-free domain engine for governed agricultural and livestock decision support.

## Runtime responsibilities

- Build reproducible Agent Decision Context snapshots from authenticated Agro lot records.
- Apply the existing PR #134 contract validator and fail-closed decision gate.
- Calculate lot-sale economics using BigInt, integer minor-currency units and fixed-point quantities.
- Keep buyer offers, published references, seller asking prices, contracted prices and realized prices distinct.
- Reject non-comparable price observations and incomplete cost ledgers as recommendation inputs.
- Define bounded contracts and routing metadata for 15 domain specialists; issue task envelopes and validate results against scoped fact/evidence references, exact tools and L0/L1 action ceilings.
- Validate evidence-backed service-opportunity candidate profiles and guard lifecycle transitions with evidence and approval conditions.
- Measure prediction errors on supplied holdout samples without training or mutating models.
- Define explicit request/response boundaries for a future M26 operation evaluator and the existing M25 create-case contract.
- Pseudonymize real NODALTRA tenant, actor and location identifiers before they enter the LLM-facing context.

## API integration

apps/nodaltra-api/src/intelligence.mjs exposes the read-only authenticated route:

GET /api/intelligence/agro/lots/:lotId/decision-context

The handler derives tenant and actor identity from the authenticated session and validates organization/location permissions with the existing authorizeScope implementation. It does not accept tenant or actor identifiers from the request body.

Acompaña receives get_agro_lot_decision_context only when the authorized membership includes operations.read. The tool only reads the selected tenant/location's lot, quality and traceability records.

## Calculation semantics

Money is represented as integer minor currency units. Quantities use up to six decimal places. Each alternative must match product code, presentation, quality grade, geography, currency and commercial unit to be comparable. Costs must be actual, assigned and not disputed to enter the known-cost total; documented and declared costs remain separate. A published market reference is not treated as a firm buyer offer.

recommendationReady is true only if the available cost and price records satisfy the package's completeness rules. A calculation does not grant authority to offer, reserve, contract or sell.

## Important limits

- This package does not provide a centrally curated Mexican statutory corpus.
- M26 currently exposes onboarding-case evaluation, not an operation/lot evaluator. The adapter returns not_configured without an injected transport.
- PR #133 contains the proposed producer cost ledger but is still a draft stacked on unmerged PRs #127–#132. This package does not import or assume its database tables are on main.
- M25's present create contract accepts legal entity, decision type, question and source references. This package maps that payload but does not call M25 or fabricate the richer detail resource.
- Specialist entries are contracts and bounded routing rules, not 15 independent LLM runtimes. Task envelopes bind exact tools, fact/evidence references and L0/L1 output limits.
- Service-opportunity validation classifies demand evidence but never marks the market as validated or enables a candidate.
- Service lifecycle checks are deterministic transition guards, not a persisted service registry or autonomous activation mechanism.
- Forecast metrics evaluate supplied observations; this package does not train, recalibrate or deploy predictive models.
- The lot snapshot describes NODALTRA's operational ledger; it is not independent proof of physical existence, certification or counterparty identity.

Run npm run check from this package to syntax-check the engine and execute its focused tests.
