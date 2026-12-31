# NODALTRA Intelligence Contracts

Versioned, dependency-free contracts for service intelligence, owner-approved operating baselines, ongoing monitoring evidence, agent capability grants and bilateral network interconnection.

## Included

- Service Intelligence Profile v1: a versioned description of a service, its provider and beneficiary roles, activity, products, jurisdictions, variables, references to existing legal rules and knowledge sources, pathways, constraints, action levels and approval requirements.
- Agent Decision Context v1: a tenant-scoped snapshot of facts, evidence provenance, the result returned by the legal rules system, an economic assessment and required human approvals.
- A deterministic decision gate that returns blocked, needs_information, review_required, awaiting_human_approval or ready_for_human_decision.
- Operating System Baseline v1: owner-confirmed inventory of each customer's existing systems, critical pathways, operational metrics, read-only connector modes, monitoring SLOs, data policy and explicit consent.
- Operational Monitoring Observation v1 and trust-readiness evaluation: verify exact baseline/source/metric references, time windows, freshness, data completeness, critical anomalies, outcome evidence and owner confirmation. Trust is evidence-based, not an opaque score.
- Agent Authorization Grant v1: tenant-local, expiring, versioned grants by agent, service, system, pathway, resource, data class, purpose, tool, exact action and L0-L3 action level. Maker-checker approval, quotas and revocation metadata are required.
- Network Interconnection Consent v1: bilateral, purpose-bound, direction- and field-limited consent. Both organizations must first validate individual operating value. An interconnection never grants an agent a separate read permission.

## Architectural boundary

This package does not determine legal applicability, interpret laws, activate rules, calculate costs/prices/tax/eligibility/forecasts, or authorize an operation. It does not replace Accountant OS M26 (source and rule governance) or M25 (Decision Workbench), nor NODALTRA tenant authorization.

Legal results and economic calculations must be supplied by their authoritative existing components as versioned references. This package validates the shape and applies a fail-closed readiness gate. The canExecute result is always false. The new monitoring, agent-grant and interconnection functions are deterministic contract/preflight validators; they do not persist grants, connect external systems, count quotas, or replace per-request server authorization and PostgreSQL RLS. Their result must be revalidated and enforced by the real API on every tool invocation.

## Existing integration points

- Organization and industry profile: packages/nodaltra-business-models.
- Producer evidence and operational facts: packages/nodaltra-producer-evidence and Agro domain APIs.
- Legal source update governance: Accountant OS M27, specification/v4/Continuous_Update_Intelligence.md.
- Rule lifecycle and applicability: Accountant OS M26, apps/api/src/requirement-rules.ts and requirement-rule-api.ts.
- Economic calculations: Agro economic/network services and the producer cost-ledger workstream.
- Problem and intervention pathways: packages/nodaltra-problem-resolution.
- Human decision and approval: Accountant OS M25 Decision Workbench contracts and governance.
- AI tool orchestration: apps/nodaltra-api/src/field-agent.mjs.

Do not create a second rules engine or Decision Workbench. This package is the typed boundary between those systems, not their replacement.

## Trust-first operating sequence

1. **Baseline:** map the system the customer already uses, its owner, data classes, processes, pathways, units, metrics, controls and jurisdiction. No replacement or write connector is required.
2. **Owner approval and read-only monitoring consent:** the owner approves the versioned baseline, permitted purposes, data classes and retention reference. No connector starts monitoring until this is explicit.
3. **Monitor and explain:** collect read-only, timestamped observations with evidence; surface missing coverage, stale systems and anomalies. Do not silently correct source records or alter the customer's existing workflow.
4. **Prove individual value:** require the minimum observation window, coverage and freshness SLOs, critical anomaly resolution, measured outcome evidence against the approved baseline and owner review. Insufficient evidence stays in monitoring/review states.
5. **Grant an agent:** issue a separate maker-checker, expiring capability grant with exact scope, allowlisted tool/action, limited action level, record/result quotas and revocation metadata. A login or data connection is not an agent authorization.
6. **Interconnect only after bilateral approval:** both organizations must have independently validated value. The consent specifies purpose, direction, service version, resource types, shareable data classes, exact fields, record cap and expiry. Each organization's agent still needs its own tenant-local grant.

### Action levels

| Level | Delegation v1 | Meaning |
|---|---|---|
| L0 | Allowed | Discover system metadata and coverage. |
| L1 | Allowed | Read and analyze only scoped data. |
| L2 | Allowed | Prepare calculations, recommendations and drafts. No external effects. |
| L3 | Allowed only as a pending proposal | Stage a human-review task. No business action executes. |
| L4 | Not delegated in v1 | Any future reversible action needs its own separately approved capability and runtime. |
| L5 | Never delegated to an agent | Irreversible, legal, fiscal, financial or otherwise reserved action remains in a human-authorized workflow. |

The authorization contract is a preflight, not the runtime enforcement point. Before every tool call the API must re-derive tenant/location/actor from the session, verify membership and service scope, load the current grant/revocation state, atomically enforce quotas, check the exact tool/action and call the existing domain API under authorizeScope and RLS. A stale or unavailable policy fails closed.

### Scope by organization type

- **Producer:** field/cycle → harvest → weighing/quality → lot and availability → sale. Monitor yield, saleable share, loss rate, quality evidence, unit reconciliation and cost-per-commercial-unit inputs.
- **Buyer:** demand planning → product specification → supplier qualification → purchase/receiving → quality acceptance → settlement. Monitor fill rate, rejection rate, delivered cost, lead time and settlement exceptions.
- **Supplier:** catalog/availability → quotation → order acknowledgement → dispatch → delivery/invoice. Monitor quote validity, fill rate, OTIF, variance and documented lead times.
- **Carrier:** capacity/route → booking request → dispatch → custody/transit → proof of delivery. Monitor OTIF, transit time, loss/damage and temperature excursions where instrumented.
- **Warehouse/processor:** intake → weighing → grading → lot assignment → storage/transformation → dispatch. Monitor weight reconciliation, shrink, batch yield, storage conditions and turnaround.

These are pathway blueprints, not assertions that every connector or metric is already implemented. Each organization confirms the actual system, field, unit, source, cadence and baseline before monitoring begins.

## Check

Run: npm --prefix packages/nodaltra-intelligence-contracts run check

Requires Node.js >=22.13.0 and has no external runtime dependency.
