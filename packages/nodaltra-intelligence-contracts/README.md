# NODALTRA Intelligence Contracts

Versioned, dependency-free contracts for service intelligence profiles and AI decision contexts.

## Included

- Service Intelligence Profile v1: a versioned description of a service, its provider and beneficiary roles, activity, products, jurisdictions, variables, references to existing legal rules and knowledge sources, pathways, constraints, action levels and approval requirements.
- Agent Decision Context v1: a tenant-scoped snapshot of facts, evidence provenance, the result returned by the legal rules system, an economic assessment and required human approvals.
- A deterministic decision gate that returns blocked, needs_information, review_required, awaiting_human_approval or ready_for_human_decision.

## Architectural boundary

This package does not determine legal applicability, interpret laws, activate rules, calculate costs/prices/tax/eligibility/forecasts, or authorize an operation. It does not replace Accountant OS M26 (source and rule governance) or M25 (Decision Workbench), nor NODALTRA tenant authorization.

Legal results and economic calculations must be supplied by their authoritative existing components as versioned references. This package validates the shape and applies a fail-closed readiness gate. The canExecute result is always false.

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

## Check

Run: npm --prefix packages/nodaltra-intelligence-contracts run check

Requires Node.js >=22.13.0 and has no external runtime dependency.
