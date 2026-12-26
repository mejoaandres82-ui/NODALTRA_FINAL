# M28 API and event contract

Ten M28 route paths are registered in `contracts/openapi.yaml` and assigned to module M28:

- `POST /onboarding/cases`
- `GET/PATCH /onboarding/cases/{caseId}`
- `GET/POST /onboarding/cases/{caseId}/requirements`
- `POST /onboarding/cases/{caseId}/opening-batches`
- `GET /onboarding/cases/{caseId}/reconciliations`
- `GET /onboarding/cases/{caseId}/readiness`
- `POST /onboarding/cases/{caseId}/activate`
- `GET/POST /onboarding/cases/{caseId}/registrations`
- `GET/POST /onboarding/cases/{caseId}/business-flows`
- `POST /onboarding/cases/{caseId}/business-flows/{flowId}/validate`

The M28 contract publishes/consumes 20 named event types covering case creation, obligation assessment, registration verification, requirement fulfillment, profile verification, framework approval, chart mapping, batch import/validation, reconciliation result, business-flow mapping/validation, operating-stack readiness, readiness block/approval, cutover approval, entity activation and first-period assurance. Events are at-least-once and require consumer idempotency.

All commands must check organization membership, legal entity scope, role, onboarding case state, idempotency key and audit context. Activation is a command guarded by all blocking readiness checks and a separate approval.
