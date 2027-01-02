# NODALTRA — Agent Grants & Runtime Enforcement v1

## Purpose and security boundary

This slice turns the Agent Authorization Grant contract into a persisted, tenant/location-scoped capability that the API checks at the tool boundary. A model prompt, role name, login, baseline approval or database connection does not itself authorize an agent tool.

The grant is bound to one exact owner-approved Operating System Baseline ID and version. A newer baseline version, suspension, retirement or revoked monitoring consent invalidates the old grant for the next invocation. Grant terms are immutable; a changed scope requires a new grant.

V1 does not authorize L4/L5 actions, commercial side effects, cross-tenant access, data disclosure or model training. A successful preflight can authorize only the exact read-only tool registered by the API. L3 remains a pending human-review proposal, not an execution capability.

## Repository implementation

- Migration: `045_agent_grants_and_tool_call_quotas.sql`.
- API module: `apps/nodaltra-api/src/agent-governance.mjs`.
- Mounted prefix: `/api/agents/governance`.
- Contract/schema: `packages/nodaltra-intelligence-contracts`.
- Tables:
  - `nodaltra_agent_authorization_grants`: immutable, versioned grant history.
  - `nodaltra_agent_tool_call_reservations`: successful per-call quota evidence; stores request metadata and measured record/byte counts, never tool payloads.

Both tables use tenant/location RLS + FORCE RLS and append-only triggers. `nodaltra_app` receives only SELECT/INSERT after the central runtime ACL reconciliation. The API still derives actor, tenant and location from the authenticated session and `authorizeScope`.

## Grant lifecycle

1. An owner creates a new pending grant. The API fixes tenant, location, issuer, initial version and status. The submitted grant must name the exact baseline ID/version and explicit agent, service, system, pathway, resource, data class, purpose, tool, action, action level and quotas.
2. A different authenticated manager or owner approves the pending grant. The next immutable version becomes active. The database trigger independently enforces maker-checker separation; the API cannot override it.
3. An owner revokes an active grant by appending a new version with a reason. The previous version remains as history. A revoked grant ID cannot be reopened; issue a new grant for a new authorization.
4. Before every registered private tool invocation, the API loads the latest grant version and latest baseline, verifies active consent and exact scope, serializes the grant's advisory lock, re-reads grant/revocation state, and checks quotas.
5. A successful read is measured and its reservation is inserted in the same database transaction. Concurrent invocations for the same grant serialize on the transaction advisory lock, preventing parallel calls from overspending the run/hour budget. A failed tool transaction does not leave a successful-call reservation.
6. Tool handler work must use the same transaction client and be read-only. The helper rejects an unregistered scope, stale or revoked grant, missing permission, excessive record count or result bytes. The caller must not wrap a side-effecting function in this helper.

## Exact v1 tool registry

The first private customer-data tool wired to this runtime is the producer lot decision context:

| Dimension | Exact registered value |
|---|---|
| Agent | `inventory_availability` |
| Service/version | `agro_inventory_monitoring@1` |
| System | `nodaltra_agro_inventory` |
| Pathway | `inventory_to_sale` |
| Resource | `lot_inventory_summary` |
| Data class | `inventory_availability` |
| Purpose | `operational_monitoring` |
| Tool | `get_agro_lot_decision_context` |
| Action | `inventory_read` |
| Level | `L1` |

An owner-approved baseline must explicitly include that system, pathway, data class and purpose before such a grant can be issued. The tool remains unavailable until a separate maker-checker grant is active. The approved baseline must mark the system access mode `read_only`.

Acompaña's public/anonymized buyer-demand and official economic/livestock reference reads retain their existing narrow RBAC checks; they do not read private tenant records. The `get_my_field_requests` tool remains self-scoped to the authenticated actor. These tools are not claimed to be governed by a baseline-bound agent grant in this first integration. They must be separately registered before an autonomous specialist may use them under this capability model.

## API

All endpoints require the existing authenticated user, Origin protection on POST, tenant/location scope and the global mutation rate limiter.

| Method | Route | Permission | Effect |
|---|---|---|---|
| GET | `/grants` | `agent.grant.read` | Latest grant version per grant ID in current scope |
| GET | `/grants/:grantId/history` | `agent.grant.read` | Immutable grant history |
| POST | `/grants` | `agent.grant.manage` | Create pending grant; body includes `expectedVersion: 0` and `grant` |
| POST | `/grants/:grantId/approve` | `agent.grant.approve` | Maker-checker approval of exact pending version |
| POST | `/grants/:grantId/revoke` | `agent.grant.revoke` | Append revocation of exact active version with reason |

The tool execution permission is separate: `agent.grant.execute`. It permits an authenticated member to invoke only a tool covered by a currently active grant in the same tenant and location.

## Atomic quotas and audit evidence

Each successful call is bounded by:
- `maxToolCallsPerRun`
- `maxCallsPerHour`
- `maxRecordsPerRead`
- `maxResultBytes`

The API checks current usage under a grant-specific transaction advisory lock. After a read-only handler returns, it measures the result and appends a reservation record—even when the measured result is over a record/byte limit and is therefore withheld from the agent—containing the grant/version, run, actor, service, system, pathway, resource, purpose, tool/action, action level, record count, byte count and timestamp. No customer result body, prompt, credential or token is stored in the reservation table.

A call fails closed if the grant/baseline is missing, stale, expired, revoked, suspended, out of scope, over quota, or the policy lookup is unavailable.

## Role permissions

- **Owner:** read/manage/approve/revoke grants and execute separately approved agent tools.
- **Manager:** read/approve grants and execute separately approved agent tools; cannot issue or revoke them by default.
- **Operator:** may execute a separately approved tool; cannot manage or approve grants.
- **Viewer:** no agent permission by default.

Migration 045 attaches these permission codes to existing owner/manager/operator role records. New organizations receive matching defaults during platform bootstrap.

## Deliberate non-capabilities

- No grant is created by default and no agent is activated for a customer by this migration.
- No live ERP/sensor/OAuth connector or scheduler is added.
- No writes to inventory, offers, prices, orders, purchase orders, settlements, payments or logistics.
- No L4/L5 delegation, financial/fiscal/legal execution or irreversible action.
- No cross-tenant lookup, sharing, marketplace exposure or interconnection.
- No model training or external disclosure.
- No production/staging migration, Worker deploy, secret change or merge.

This implementation wires only the explicitly listed read-only lot-context tool to grant enforcement. Other customer-data tools must receive their own server-authored mapping and tests before being exposed to a specialized agent.
