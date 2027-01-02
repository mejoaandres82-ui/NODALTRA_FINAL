# NODALTRA Agro Cost, Inventory and Netback Integration V2

Status: code-only integration branch from main HEAD `e2e3fc1630d611730f90a636a56f2bb7891c07af`.
Operational scope: repository changes and CI only. No hosted migration, staging data write, Worker deployment, production secret, or production change is performed by this branch.

## Canonical persistence boundary

The historical lot-bound ledger remains unchanged:
- `public.nodaltra_agro_cost_entries`
- `public.nodaltra_agro_cost_reviews`

New auditable cost capture and typed allocations use only:
- `public.nodaltra_agro_cost_entries_v2`
- `public.nodaltra_agro_cost_allocations_v2`
- `public.nodaltra_agro_cost_coverage_attestations`

The V2 names are the canonical relations created by migrations 058 and 060. Input inventory movements bridge to V2; they do not create a second unsuffixed source ledger.

## Price-floor safeguards

The netback engine calculates only from actual V2 costs allocated to a production lot and requires a complete, period-bounded cost coverage attestation. It blocks mixed currencies, parent-level costs not allocated to the lot, missing cost allocation, currency mismatch and incomplete coverage.

Any actual costs still present in the historical lot-bound ledger block the price-floor decision until they are explicitly reconciled to V2. This prevents omitting or double-counting existing history. Market quotes are not farm-gate prices or realized cash. Target-margin price is a mathematical scenario only and never publishes an offer or executes a sale.

## Authorization

Role template version 8 preserves the existing operating-system, agent-governance, resource-assignment and maker-checker permissions. Owner and manager receive the Agro cost/economics and inventory permissions. Three narrower system roles are added for cost capture, input stores and inventory control. Operator and viewer remain without these privileges.

Migration 063 appends to the canonical manifest. Migrations 044-062 and their checksums remain untouched.

## Validation

CI must pass API syntax/build, deterministic unit tests, migration continuity and PostgreSQL RLS/append-only/role ACL tests. Hosted SQL migration and all deploy jobs remain disabled pending separate staging authorization.


## Purchase receipt to Agro inventory bridge

Accepted purchase-order lines linked to an Agro input item create an immutable Agro supplier lot and a receipt movement in the same database transaction as the goods receipt. Supplier lot code, manufacture/expiry dates, storage location, inspection outcome and certificate reference are preserved. Partial accepted/rejected lines are quarantined; full rejection creates no inventory. Lot/batch and expiry requirements are enforced by the existing input-item contract.

The `agro_input_storekeeper` role receives only `procurement.assigned.read` and `agro.inventory.receive` in addition to inventory read/issue. The receiving endpoint rejects non-Agro lines under that permission and checks the active purchase-order assignment for the current membership. Procurement managers retain their existing broader permission path.
