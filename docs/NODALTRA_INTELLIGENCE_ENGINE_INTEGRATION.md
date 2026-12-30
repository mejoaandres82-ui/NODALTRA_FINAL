# NODALTRA Intelligence Engine — integration map and implementation gates

**Assessment date:** 30 December 2026  
**Repository baseline inspected:** mejoaandres82-ui/NODALTRA_FINAL, main commit 0fc76e63f7324c4bb4f1806954c0e98bf37766e4.  
**Purpose:** translate the Intelligence, Regulatory & Economic Decision Engine specification into a safe integration path that reuses existing systems.

## 1. Architecture decision

NODALTRA must not introduce a second legal rules engine, a second source registry or a second Decision Workbench.

The responsibilities are separated as follows:

| Intelligence capability | Existing canonical component | Integration responsibility |
|---|---|---|
| Organization, industry and actor context | packages/nodaltra-business-models; authenticated tenant/location scope in NODALTRA API | Resolve a server-derived context snapshot; never trust client-supplied tenant or actor scope |
| Producer facts and evidence | packages/nodaltra-producer-evidence; Agro domain APIs | Preserve declared, observed, documentary, derived and forecast classifications |
| Source discovery, capture, versioning and freshness | Accountant OS M27 Continuous Update Intelligence | Supply provenance, source class, source hash, publication/effective dates and health |
| Legal rule authoring, verification, approval and applicability | Accountant OS M26 requirement rule engine | Evaluate versioned rules for the exact entity, activity, service, operation date and jurisdiction |
| Economic calculations | Agro economic/network APIs; producer cost-ledger workstream | Return reproducible calculation versions, assumptions, units and scenarios |
| Problem diagnosis and intervention pathways | packages/nodaltra-problem-resolution | Provide structured cases, causal hypotheses, interventions and measurements |
| LLM tool orchestration | apps/nodaltra-api/src/field-agent.mjs | Coordinate read-only tools and present grounded recommendations |
| Human decision and approval | Accountant OS M25 Decision Workbench | Persist high-impact decisions and enforce authority, segregation of duties and snapshot freshness |
| Cross-domain context and readiness boundary | packages/nodaltra-intelligence-contracts | Validate Service Intelligence Profile and Agent Decision Context; fail closed before recommendations |

The new contracts package is a shared interface, not a replacement implementation for these components.

## 2. Findings from the actual main branch

### 2.1 Agent runtime

The current field-agent implementation is Acompaña with a limited tool allowlist. It can consult agro-economic references, livestock references, public anonymized demand and the user's own field requests, and suggest a guided flow. It does not yet receive an integrated service-specific legal assessment, economic calculation ledger, complete operational context or M25 decision package. It must not be described as a complete multi-agent network.

Source: apps/nodaltra-api/src/field-agent.mjs and apps/nodaltra-api/src/index.mjs.

### 2.2 Legal rules engine

Accountant OS already has versioned requirement-rule drafting, source references with SHA-256 snapshots, source review, rule approval and applicability evaluation.

The present applicability evaluator is intentionally narrow:
- approved profile paths are limited to selected business and tax profile fields;
- supported applicability operators are eq and in;
- the expression supports an all-conjunction;
- the evaluator returns required, not_applicable or unknown.

This is not yet a full operation/service applicability engine. It does not currently expose a general operation snapshot with product, presentation, transformation, origin, destination, custody, transport, counterparties and money flow. Extending those dimensions must happen within M26's versioned rule governance, not in an LLM prompt or a parallel evaluator.

A critical boundary is explicit in the migration itself: the current rules are tenant-authored and no statutory requirements are seeded or inferred. Therefore, M26 is a governed tenant rule-authoring/evaluation foundation, not yet a centrally curated corpus of Mexican federal, state and municipal law. Its current onboarding evaluator selects approved rule versions by one exact jurisdiction code and an accounting cutover date, then evaluates only the onboarding business/tax snapshots. It does not yet resolve a federal-to-state-to-municipal hierarchy or the legal role of each participant in a service transaction.

The target architecture must keep three classes separate:

1. A platform-curated statutory and regulatory catalog, with official source artifacts, legal authority, jurisdiction hierarchy, publication/effective/expiry dates and professional approval.
2. Tenant-specific policies, contractual requirements and organization facts, which must not be mislabeled as statutory law.
3. Operation-specific applicability decisions, evaluated against the authenticated entity, activity, service, product, movement, counterparties, custody, transaction date and geography.

A new legal catalog must not silently seed binding rules. Every executable legal rule still requires a source-backed version, an explicit applicability model, independent review and tests. This PR only creates the contract boundary; it does not claim to have populated that legal corpus.

Sources: products/accountant-os/apps/api/src/requirement-rules.ts, requirement-rule-api.ts and specification/v4/migrations/0014_versioned_day_zero_requirement_rules.sql.

### 2.3 Source governance

Accountant OS M27 already defines source classes, temporal semantics and a governed update lifecycle: discover, capture, verify, normalize, diff, classify, scope, assess, package, test, approve, schedule, canary, monitor, remediate and close.

This means source retrieval and legal rule activation must remain separate. A newly captured document is not automatically an active legal rule.

Source: products/accountant-os/specification/v4/Continuous_Update_Intelligence.md.

### 2.4 Decision Workbench

Accountant OS M25 already defines a decision-case and approval boundary. The current OpenAPI create contract is intentionally small; its detail contract includes facts, missing facts, evidence references, rule references, checkpoint results, impact, alternatives, AI suggestion and authority requirements.

The intelligence integration should extend or populate this canonical M25 case, not create a second persisted decision-case system.

Sources: products/accountant-os/specification/v4/contracts/openapi.yaml and products/accountant-os/specification/assurance/decision-workbench-governance.md.

### 2.5 Economic computation

Agro economic reference APIs and the economic network are present. The producer cost ledger workstream is represented by open draft PR #133 and is not part of main at the inspected baseline. No integrated cost-per-saleable-unit, net-proceeds calculation, scenario comparison or model-calibration capability should be claimed as complete until its code is reviewed, merged and tested.

PR reference: https://github.com/mejoaandres82-ui/NODALTRA_FINAL/pull/133

### 2.6 Service discovery

The problem-resolution package represents problems and interventions. It is not yet a complete service lifecycle registry covering demand evidence, service economics, legal assessment, pilot approval, enablement, suspension and retirement. The Service Intelligence Profile in this package establishes the missing versioned contract; lifecycle workflows and persistence remain a separate implementation task.

## 3. Contracts introduced in this workstream

### Service Intelligence Profile v1

Describes one specific service, not merely an organization's industry:
- provider, beneficiary and participating actor roles;
- economic activity and product scope;
- country/state/municipal jurisdiction;
- references to M26 rule versions and governed knowledge sources;
- typed quantitative, qualitative, temporal, geospatial, categorical and documentary variables;
- units, capture methods, frequency, valid range and missing-data policy;
- pathway references, operational constraints, allowed action levels and required approvals;
- success metrics and termination conditions.

Legal rules and executable expressions are referenced, not copied into a service profile. One authoritative rule must not diverge across duplicate copies.

### Agent Decision Context v1

A server-scoped snapshot binds:
- tenant and actor identity;
- service version and jurisdiction;
- operation date and objective;
- sourced facts with their epistemic classification;
- evidence provenance, SHA-256, authority tier and freshness;
- the result and rule references returned by M26;
- calculation version, scenarios, assumptions and missing economic inputs;
- required human approvals and the actor's allowed action levels.

The context validator rejects unknown fields, malformed identities, unreferenced sources, invalid dates, unversioned rules and invalid numerical outputs.

### Deterministic decision gate

The gate:
- blocks when legal outcome is BLOCK or a blocking issue exists;
- does not treat UNKNOWN as ALLOW;
- requires review for missing legal facts, inactive/draft/rejected rules, unverified/stale legal sources or professional review;
- requests information when economic assessment is partial or insufficient;
- waits for human approval when approvals remain pending;
- only marks the case ready for a human decision when the legal assessment and required inputs are satisfactory;
- always returns canExecute=false.

The gate does not calculate legal or economic results. Those results must be generated by the canonical engines.

## 4. Gaps and dependencies that remain

| Priority | Gap | Required implementation | Dependency / acceptance |
|---|---|---|---|
| P0 | There is no centrally curated statutory rule corpus; current M26 rules are tenant-authored | Establish a platform-curated, source-backed federal/state/municipal rule catalog with separate tenant-policy overlays; require independent legal approval before a rule is executable | Verified official sources, jurisdiction precedence, legal reviewer approval, temporal and golden-case tests |
| P0 | M26 only evaluates a narrow business/tax profile | Add a versioned operation/service context and approved condition paths for activity, product, transformation, origin/destination, actor roles, custody, transport and operation date | Legal review, schema migration, positive and negative applicability tests |
| P0 | NODALTRA agent has no read-only legal assessment tool | Expose a tenant/entity-scoped read-only M26 assessment adapter; derive actor and tenant from authenticated session | No client-supplied tenant authority; tests for cross-tenant access and stale rules |
| P0 | Economic calculations are not yet unified in Acompaña | Connect the reviewed cost ledger and price comparison components; return calculation version, units, costs, scenarios and missing inputs | Review/merge cost ledger workstream; reconciliation and numerical golden tests |
| P1 | M25 case is not created from Acompaña analysis | Map Agent Decision Context into the canonical M25 Decision Workbench contract | Snapshot hash, idempotency, approver authority and stale-case tests |
| P1 | Service lifecycle persistence is absent | Create a service registry lifecycle with candidate, research, legal/economic review, pilot, enabled, suspended and retired transitions | Service owner approval and event audit |
| P1 | Service-specific agent contracts are incomplete | Add agent domain contracts and tool allowlists tied to service profiles and actor permissions | No free agent-to-agent tool access; read/write policy tests |
| P2 | Calibration feedback is not connected to outcomes | Reconcile recommendations against realized results by service, product, place, season and tenant | Out-of-time validation, privacy controls and sufficient historical data |

## 5. Non-negotiable controls

1. The authenticated server scope is the only authority for tenant, organization, location and actor identity.
2. M26 owns source verification and legal rule lifecycle. An LLM may draft or explain but cannot activate a rule.
3. Economic calculations are deterministic and versioned. The LLM may explain their outputs but cannot substitute invented calculations.
4. UNKNOWN, stale evidence, missing critical facts and unreviewed exceptions do not authorize operations.
5. M25 remains the human decision and approval boundary for material or reserved decisions.
6. L4/L5 actions must not be available to the assistant as ordinary tools.
7. No agent can publish offers, reserve inventory, amend agreed prices, create binding contracts, initiate payments or file tax returns unless a separately authorized workflow explicitly permits the action.
8. Private tenant data must not be used to train or disclose information to other tenants.
9. Prompts and fetched documents are untrusted input; rules, permission checks and deterministic gates remain server-side.
10. No production deploy, production migration, or merge is part of this contract workstream.

## 6. Validation plan

The contracts package has its own Node test suite and a dedicated CI workflow. Required tests cover:
- service profile validation and typed variables;
- explicit units for quantitative variables;
- tenant/actor identifiers and operation-date validity;
- source hashes, URLs, freshness and effective-date boundaries;
- source references from facts and rules;
- ALLOW, ALLOW_WITH_CONDITIONS, UNKNOWN, REVIEW_REQUIRED and BLOCK;
- draft/rejected rules and stale evidence;
- incomplete economic scenarios and missing inputs;
- pending/rejected approvals;
- immutable boundary: canExecute remains false.

The next integration PR should not be opened as a claim that all engine capabilities exist. It should first implement the M26 operation-context evaluation contract and expose its read-only result to the authenticated NODALTRA API. The economic and M25 adapters then consume the same Agent Decision Context.
