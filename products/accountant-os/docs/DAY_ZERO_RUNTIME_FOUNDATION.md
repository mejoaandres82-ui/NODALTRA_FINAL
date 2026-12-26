# Day Zero runtime foundation — M28 first slice

**Status:** limited onboarding API implementation; not production onboarding or accounting automation.  
**Migrations:** 0012 (runtime least-privilege permissions) and 0013 (customer-managed trial-balance reference).  
**Authentication:** existing OIDC/JWKS API authentication plus verified organization membership and permission keys.  
**Data isolation:** explicit organization/entity ownership checks, PostgreSQL RLS/FORCE RLS and column-level grants.

## Implemented API surface

All routes are scoped under `/api/v1/orgs/{orgId}`.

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

## Security and authorization

Migration 0012 grants only the API operations needed for draft intake and read access. The runtime role cannot:
- mark requirements verified or waive them;
- approve a registration or mark it active;
- approve a business-flow mapping or assign its accounting target;
- approve/post opening balances;
- change the legal entity, accounting framework, case approval or activation fields;
- read/write the protected `onboarding.accounting_templates` catalog.

Database triggers enforce collecting/draft states even if an application request attempts a forbidden transition. Migrations 0012–0013 preserve tenant scope and do not add a broad table-level grant.

Evidence is represented by reference IDs. For customer-managed storage, the API does not fetch, download, hash, OCR, scan or copy the file bytes. A metadata reference hash is not treated as a file hash.

Snapshots are bounded JSON objects and reject credential-like keys and private-key PEM material. Never include e.firma/CSD private keys, passwords, tokens or provider credentials in profile or registration metadata.

## Explicitly not implemented

1. Automatic profile-specific legal/fiscal requirement generation and source-rule versioning.
2. Human review/verification/waiver endpoints and approval SoD enforcement at the service layer.
3. Day Zero field-level completeness and source-to-target mapping for the 80 nullable v4 source columns.
4. Trial-balance parsing/OCR, opening-line import, account mapping, auxiliary-ledger reconciliation, balanced-batch validation and posting.
5. A validated readiness rule engine and entity activation.
6. Operational registration connectors for SAT, IMSS, INFONAVIT, banks or municipalities.
7. Business-flow event execution, inbox/outbox consumers, mapping activation and posting.
8. Full browser/client/contador UI for the M28 flow and end-to-end tests with real OIDC.
9. Real backup-provider PITR and a restore exercise against a dedicated staging database.

Readiness therefore remains `blocked` until profile-specific requirements, checks and balanced reviewed opening data are provided. This release does not claim to calculate tax, file returns, create journal entries, pay vendors or activate a business.

## Verification

- Unit tests: `apps/api/test/onboarding-workflow.test.ts`.
- PostgreSQL permission assertions: `tests/postgres/onboarding-runtime-permissions.sql`.
- All migrations are applied in order to a clean PostgreSQL 17 instance by the root workflow `.github/workflows/nodaltra-imported-products.yml`.
- API typecheck and tests run in the same CI workflow.

No customer records should be entered until the dedicated database/Hyperdrive, real OIDC/CORS configuration, staging acceptance, privacy/security assessment and professional accounting review are complete.
