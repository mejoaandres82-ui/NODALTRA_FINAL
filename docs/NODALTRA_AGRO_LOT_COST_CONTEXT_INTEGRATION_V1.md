# NODALTRA — Phase II lot-cost context integration v1

## Purpose

Connect the Phase II agricultural lot decision context to the tenant/location-scoped cost ledger without allowing estimates, unsupported allocations or incomplete coverage to become a net recommendation.

## Actual migration compatibility

The unified data-acquisition stack contains migration 051_agro_lot_cost_ledger.sql. That schema stores cost evidence directly against a production lot and uses an independent append-only review table. It does not contain the later allocation-based V2 shape from the separate PR #137 chain.

This branch therefore has two explicit read paths:

- Current stack: read the legacy lot-bound ledger and independent review rows. Create a deterministic legacy cost-context material from the lot, amounts, evidence state, reviewer state, currency and dates. Its digest participates in the Phase II snapshotHash, so a change to a recorded cost or review invalidates the previous decision context.
- V2-ready path: if the allocation and coverage tables are present, read append-only source entries, lot/cycle/unit allocations and reversal fingerprints, plus the lot's cost-coverage attestation. Repeated allocations of one source entry are aggregated before calculation; the unaggregated rows remain part of the context digest.

If the V2 relations or required columns are absent, the resolver falls back to the legacy reader. If the allocation read reaches its 1,000-row safety cap, or V2 coverage is unavailable, the context is incomplete and cannot enable economic recommendations.

## Decision gates

- agro.economics.read is a read-only capability seeded only for system owner and manager roles by migration 052. It does not grant cost capture, review, allocation, reversal or seller-offer administration.
- Seller offers remain behind operations.manage.
- A complete net recommendation requires an explicitly complete full_economic lot attestation, all relevant captured actual costs within the attested period, no actual cost concept classified as excluded, no parent cycle/unit allocations pending lot distribution, no mixed production-cost currencies and a complete allocation read.
- The engine does not convert currencies or infer zero for missing commercial deductions.
- With the current legacy schema, Phase II computes a reproducible legacy context digest but deliberately marks the cost context as legacy_schema. It does not expose net proceeds, net margin, break-even or a sale recommendation from that ledger.
- The context digest is not a substitute for the complete tenant/actor/permission/sources/lot snapshot. It is included in that snapshot so any change in cost evidence changes the full snapshotHash.

## Migration stack warning

PR #137 comes from a parallel stack whose migrations 049 and 051 describe different schemas from the 049–051 files in the unified data-acquisition stack. Those migrations must be reconciled and made additive before the two stacks are combined or deployed. This integration does not merge the divergent schemas, execute migrations against a hosted database, deploy a Worker or change production secrets.

## Verification scope

Tests cover:
- legacy schema fallback and cost/review mutation invalidating the full snapshot;
- V2 allocation hashing and tenant/location scoping;
- repeated allocations aggregated by source cost;
- incomplete coverage, excluded cost codes, out-of-period costs and parent allocations blocking net recommendations;
- mixed currencies blocking without implicit FX;
- agro.economics.read without operations.manage not exposing seller-offer administration.

## CI regression contract

API source-inspection tests assert that `agro.economics.read` controls private cost reads independently of `operations.manage`; seller-offer visibility remains controlled by `operations.manage`.
