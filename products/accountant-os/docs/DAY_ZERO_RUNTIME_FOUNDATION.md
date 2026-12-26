# Day Zero runtime foundation — M28 first slice

**Status:** limited onboarding API implementation; not production onboarding or accounting automation.  
**Migrations:** 0012–0013 (runtime least-privilege intake and customer-managed trial-balance reference) and 0014 (source-backed, versioned requirement rules).  
**Authentication:** existing OIDC/JWKS API authentication plus verified organization membership and permission keys.  
**Data isolation:** explicit organization/entity ownership checks, PostgreSQL RLS/FORCE RLS and column-level grants.

## Implemented API surface

All onboarding routes are scoped under `/api/v1/orgs/{orgId}`. The separately authenticated public-reference route `GET /api/v1/fiscal/mx/2026/rule-pack` returns the non-operative Mexico fiscal 2026 candidate pack; it does not require tenant membership and contains no customer data.

| Route | Methods | Current behavior |
|---|---|---|
| `/onboarding/cases` | POST | Creates a collecting Day Zero case for an active legal entity after framework matching. |
| `/onboarding/cases/{caseId}` | GET, PATCH | Reads or edits the permitted draft/collecting profile fields. Entity, framework, status, approval and activation are immutable. |
| `/onboarding/cases/{caseId}/requirements` | GET, POST | Reads already configured requirements; submits customer-managed document reference IDs to a specific requirement. It does not generate requirements or verify evidence. |
| `/onboarding/cases/{caseId}/opening-batches` | POST | Creates a draft opening source batch, referencing either an accepted internal document with matching SHA-256 or a customer-managed reference. It does not parse or import lines. |
| `/onboarding/cases/{caseId}/reconciliations` | GET | Reads existing migration reconciliation evidence for the case. |
| `/onboarding/cases/{caseId}/readiness` | GET | Evaluates configured requirements, readiness checks, opening batches and flow mappings. Missing rules/data fail closed. |
| `/onboarding/cases/{caseId}/activate` | POST | Intentionally returns 409 `DAY_ZERO_ACTIVATION_DISABLED`; it cannot activate an entity or accounting book. |
| `/onboarding/cases/{caseId}/registrations` | GET, POST | Reads or records metadata for external registrations in `not_started` / `in_progress` only. It cannot mark them verified/active or accept credentials/private keys. |
| `/onboarding/cases/{caseId}/business-flows` | GET, POST | Reads or creates draft mappings for known business-flow categories; no account is inferred or assigned. |
| `/onboarding/cases/{caseId}/business-flows/{flowId}/validate` | POST | Read-only structural validation; it never approves, activates or executes a mapping. |
| `/onboarding/requirement-rules` | GET, POST | Lists tenant-owned rule versions or creates a draft version. A rule is not operational until a source is independently verified and a separate reviewer approves the version. |
| `/onboarding/requirement-rules/{versionId}/sources/{sourceId}/review` | POST | Verifies or rejects an official source citation. The author cannot verify their own source. |
| `/onboarding/requirement-rules/{versionId}/submit` | POST | Freezes a draft and sends it to independent review; at least one verified source is required. |
| `/onboarding/requirement-rules/{versionId}/decision` | POST | Approves or rejects a submitted rule. The author cannot decide their own version. |
| `/onboarding/cases/{caseId}/requirements/evaluate` | POST | Evaluates approved tenant rules for the case jurisdiction and cutover date. Missing profile values produce `unknown`; the Mexico 2026 source pack is not auto-imported or approved. |

## Security and authorization

Migrations 0012–0014 grant only the API operations needed for draft intake, read access, source verification and rule decisions. Rule authorship, source verification and final approval are three separate duties:
- the author may create and submit a draft;
- a second user must verify an official source citation and its captured SHA-256 snapshot;
- a third user, distinct from both author and source verifier, must approve/reject the submitted version;
- submitted and approved rule content is immutable; a change creates a new version;
- source and approval history is append-only from the API runtime.
The runtime role still cannot:
- mark requirement evidence verified or waive a requirement;
- approve a registration or mark it active;
- approve a business-flow mapping or assign its accounting target;
- approve/post opening balances;
- change the legal entity, accounting framework, case approval or activation fields;
- read/write the protected `onboarding.accounting_templates` catalog.

Database triggers enforce collecting/draft states and two-person rule/source review even if an application request attempts a forbidden transition. The applicability DSL is deliberately limited to `all` conditions over an allowlist of profile fields with `eq` and `in`; it does not execute SQL, JavaScript, regular expressions or arbitrary expressions. Only HTTPS `*.gob.mx` sources are accepted. Migrations 0012–0015 preserve tenant scope and use column-level grants rather than broad writes. Migration 0015 allows only the exact official INEGI host(s), in addition to HTTPS *.gob.mx, for UMA citations.

Evidence is represented by reference IDs. For customer-managed storage, the API does not fetch, download, hash, OCR, scan or copy the file bytes. A metadata reference hash is not treated as a file hash.

Snapshots are bounded JSON objects and reject credential-like keys and private-key PEM material. Never include e.firma/CSD private keys, passwords, tokens or provider credentials in profile or registration metadata.

## Explicitly not implemented

1. No statutory rules are active in the tenant Day Zero engine. Separate read-only informational packs list Mexico 2026 RFA 1.1–1.13 candidates and selected CFF/RMF/Anexo 29 controls, plus 2027 LISR/LIF/UMA candidates in `docs/MEXICO_FISCAL_BASELINE_2026.md` and `docs/MEXICO_FISCAL_BASELINE_2027.md`. None are preloaded into tenant rule sets. Each tenant must create a candidate version from archived official source bytes and pass independent source verification plus third-person professional approval; the platform does not provide legal opinions.
2. Profile-specific evaluation supports only the allowlisted fields and `all` + `eq`/`in` predicates. More complex applicability, conditional timelines, exceptions and cross-module calculations are not implemented.
3. A source SHA-256 is supplied by the author and checked by a separate human reviewer against the cited public authority. The system does not crawl the authority, fetch legal text or attest that a source is current.
4. Evidence verification and waiver endpoints are not implemented; submitted evidence remains pending professional verification.
5. Day Zero field-level completeness and source-to-target mapping for the 80 nullable v4 source columns remain incomplete.
6. Trial-balance parsing/OCR, opening-line import, account mapping, auxiliary-ledger reconciliation, balanced-batch validation and posting remain unavailable.
7. The broader readiness engine, professional sign-off and entity activation remain incomplete; activation still returns 409.
8. Operational registration connectors for SAT, IMSS, INFONAVIT, banks or municipalities are not implemented.
9. Business-flow event execution, inbox/outbox consumers, mapping activation and posting are not implemented.
10. Full browser/client/contador UI for the M28 flow and end-to-end tests with real OIDC are not implemented.
11. Real backup-provider PITR and a restore exercise against a dedicated staging database remain outstanding.

Readiness remains `blocked` when no approved source-backed rules exist for the case jurisdiction, required profile fields are missing (`unknown`), evidence is unverified, readiness checks are absent, or opening balances are not reconciled and reviewed. This release does not claim to calculate tax, file returns, create journal entries, pay vendors or activate a business.

## Verification

- Unit tests: `apps/api/test/onboarding-workflow.test.ts`, `apps/api/test/requirement-rules.test.ts` and `apps/api/test/mx-fiscal-2026.test.ts`.
- Static package invariants: `tools/validate_mx_fiscal_pack.py`; API contract validation includes `specification/extensions/mx-fiscal-2026.openapi.yaml`.
- PostgreSQL permission assertions: `tests/postgres/onboarding-runtime-permissions.sql` and `tests/postgres/requirement-rule-engine.sql`.
- All migrations are applied in order to a clean PostgreSQL 17 instance by the root workflow `.github/workflows/nodaltra-imported-products.yml`.
- API typecheck and tests run in the same CI workflow.

No customer records should be entered until the dedicated database/Hyperdrive, real OIDC/CORS configuration, staging acceptance, privacy/security assessment and professional accounting review are complete.
