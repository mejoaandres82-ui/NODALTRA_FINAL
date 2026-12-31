# NODALTRA — Agro product commercial specifications v1

## Purpose and boundary

This contract defines a versioned, product-code-specific description of a lot's commercial specification. It is used to determine whether two lots or a published lot and a market quote are comparable. It is not, by itself, a certification, an official grade standard, a sanitary finding, or a price recommendation.

Migration: `053_agro_product_commercial_specifications.sql`.

The v1 seed intentionally covers the eleven horticultural product codes already present in the SNIIM reference set in migration 021: tomate saladette, calabacita italiana, fresa importada, papa Alpha, cebolla bola, tomate verde, aguacate Hass, nopal, chile poblano, chile morrón and champiñón. Other product categories remain unsupported by this taxonomy until their product-specific schemas are reviewed and seeded. The schema loader must fail closed when no active schema exists.

## Required dimensions

Every v1 schema requires all eight dimensions below:

| Dimension | Representation | Comparability rule |
|---|---|---|
| `variety_code` | `{schemeCode, code}` | Exact issuer/scheme and code |
| `quality_grade_code` | `{schemeCode, code}` | Exact issuer/scheme and code |
| `calibre_code` | `{schemeCode, code}` | Exact issuer/scheme and code |
| `presentation_code` | Controlled code | Exact registered presentation |
| `net_content` | Decimal string plus unit | Exact unit; schema-defined decimal tolerance |
| `condition_code` | Controlled code | Exact conservation condition |
| `delivery_basis_code` | Controlled code | Exact commercial delivery basis |
| `delivery_point_code` | `{schemeCode, code}` | Exact market, warehouse or delivery-point identifier |

The initial controlled presentation values are BOX, SACK, MESH_SACK, PUNNET, BULK and LOOSE. Conservation values are AMBIENT, CHILLED and FROZEN. Delivery bases are FARM_GATE, WHOLESALE_MARKET, DELIVERED_TO_BUYER and EX_WAREHOUSE.

A free-text label is never an equivalence key. For example, “Primera” under one issuer or source does not equal “Primera” under another. The same restriction applies to cultivar, calibre, packaging and delivery point. Decimal content is retained as a decimal string; the API comparator uses scaled integer arithmetic rather than binary floating-point equality.

## Lot declaration and review

1. A producer or authorized operator declares a snapshot against the active schema for the lot's exact `product_category + product_code`.
2. The declaration records the evidence type, method, evidence reference, observation time, actor, idempotency key and request hash.
3. A different authorized identity records one immutable `verified` or `rejected` review. The declarer cannot review their own declaration.
4. A newer declaration does not edit the former snapshot. Only the latest snapshot with an independent `verified` review is projected to buyers, and only for an active published offer.

A producer declaration is not represented as a laboratory result or certificate unless that evidence type and a reference were supplied.

## Market quote mapping and review

The source quote's raw grade, presentation and price are preserved. A steward submits a normalized mapping as `pending_review`; a second identity appends a new `verified` or `rejected` revision. The original quote and prior mapping revisions remain unchanged.

The API refuses a second active pending mapping for the same quote and schema. An exact retry by the same steward is idempotent. A rejected mapping can be corrected by submitting a new revision; a verified mapping is not silently overwritten.

No raw quote is auto-mapped or auto-approved by this migration. New market quotes remain context-only until mapped and independently reviewed.

## Decision use

### B2B matching

A buyer's `commercialRequirements` are normalized against the active version for the exact product code. An offer is ineligible when a required dimension differs, the schema version differs, or verified lot evidence is missing. The match response includes separate commercial-spec exclusion reasons and dimension-level mismatches.

### Netback and market context

A market quote becomes `comparable` only when all of the following hold:

- product code, state, currency and normalized unit match;
- the latest lot specification is independently verified;
- the latest quote mapping is independently verified;
- all eight required dimensions match under that schema version; and
- the quote is not future-dated or stale under the existing freshness policy.

Even then, the quote is a price observed at its named market and delivery point. It is not converted into a farm-gate price, a realized settlement, or a recommended asking price. The current netback response intentionally keeps `priceComparison=null` and `useAsFarmGatePrice=false`; separate freight, commission, shrink, tax and contract adjustments require their own evidenced pathways.

## Runtime permission model

- Owner / manager: read, declare and verify.
- Quality inspector: read and verify only; cannot declare the snapshot that they review.
- Market mapping declaration and review use the same maker-checker rule.
- Lot snapshots, lot reviews and quote mappings are append-only. The database trigger, RLS, actor binding and permission checks are all enforced server-side.

The public offer projection omits tenant, location, production-lot and evidence-reference identifiers. It exposes only the public product schema and approved specification when a published offer is active.

## API surfaces

- `GET /api/agro/network/commercial-specification-lots`
- `GET /api/agro/network/product-specifications/:productCode?productCategory=crop`
- `GET /api/agro/network/lots/:lotId/commercial-specifications`
- `POST /api/agro/network/lots/:lotId/commercial-specifications`
- `POST /api/agro/network/lots/:lotId/commercial-specifications/:snapshotId/reviews`
- `GET /api/agro/network/reference/market-quote-spec-mappings`
- `POST /api/agro/network/reference/market-quote-spec-mappings/:quoteId`
- `POST /api/agro/network/reference/market-quote-spec-mappings/:quoteId/:schemaCode/:schemaVersion/reviews`

All writes require the existing authenticated scope, origin protection, least-privilege permission and append-only database constraints.
