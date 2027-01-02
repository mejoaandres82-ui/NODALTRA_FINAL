# NODALTRA — Unified Data Acquisition v1

## Purpose

Unify discovery, authorization, capture, validation and attribution without replacing the producer's ERP, accounting platform, spreadsheet, sensors or existing processes.

This release adds a tenant-scoped acquisition catalog and an acquisition plan derived from the current operating baseline. It does not create connections, read credentials, write observations, create agent grants, enable model training or share data across tenants.

## Acquisition pathways

1. Official reference data: SIAP/SIACON agricultural and livestock annual series. The new SIAP municipal crop importer preserves 2003–2025 crop, variety, cycle, irrigation modality, measurement unit, municipality, areas, production, yield, PMR and value; it is not a substitute for current farm inventory, lot measurements or an executable market quote.
2. Climate evidence: NASA POWER daily gridded meteorology and MET Norway forecasts. Existing ingestion stays read-only and preserves modelled/forecast temporal semantics.
3. Owner systems: ERP, accounting, inventory and spreadsheet exports. Start with bounded read-only CSV; use API/OAuth connectors only after opaque secret references, source scope and owner approval exist.
4. Field observations: authenticated structured human observations, including crop stages, weights, quality checks, losses, health events and dispatch hand-offs. Declared, observed and documented evidence remain distinct.
5. Geospatial assets: Copernicus STAC for Sentinel-2 L2A metadata discovery and OGC API Features for parcel/site objects. STAC searches are tied to owner-approved geospatial sites in the baseline; arbitrary browser-supplied bounding boxes are not forwarded. A catalog item is not a verified field fact; cloud coverage, spatial resolution, acquisition date and geometry must be checked.
6. Sensors: OGC SensorThings API 2.0 for owner-controlled Things, Datastreams and Observations. NODALTRA v1 reads only; the endpoint is tenant/location/system-scoped and requires baseline consent plus an exact secret-registry match. Tasking commands are out of scope.
7. Commercial context: SNIIM prices use human-reviewed CSV capture; NODALTRA does not assume a stable machine API. Every quote needs date, market, product grade, presentation, origin, unit, range and modal price before comparison. MXN/kg normalization is calculated only for known mass units.
8. Business-network discovery: INEGI DENUE can discover establishments through an allowlisted six-digit SCIAN activity code and a bounded municipal query. The response suppresses phone, email, exact street address and personal contact details. A directory record is not current buyer demand, available inventory or consent to contact.

## Source quality gates

Every connector must declare publisher, official URL, dataset, source identity, jurisdiction, geographic and temporal resolution, cadence, authentication mode, permitted data classes, license/terms, source schema, units, freshness expectations and limitations.

Before persistence or use by a decision model:
- validate shape, source identity, timestamps, units and geography;
- preserve published time separately from retrieval and measurement time;
- preserve observed, declared, documented, derived, modelled and forecast labels;
- store source URL/record reference and SHA-256 when a retrievable file is ingested;
- reject incomplete critical batches rather than writing partially interpreted rows;
- deduplicate using stable source identity and temporal keys;
- mark stale, degraded, missing and conflicting information instead of silently filling gaps;
- keep raw payloads out of logs and avoid collecting personal or credential fields without a separately approved workflow.

## Standards selected

- OGC SensorThings API 2.0: interoperable time-series observations and sensor context, including human-collected field observations.
- STAC 1.1.0: catalog and query structure for satellite, drone, raster and other spatiotemporal assets.
- OGC API Features: geographic features and parcel/site collections using a web API pattern.
- AgGateway ADAPT Standard 2.0: agricultural production data exchange using JSON, GeoParquet and GeoTIFF.

## Mexico-specific source policy

- SIACON carries historical annual agricultural series; the selected public municipal SIAP CSV covers definitive figures 2003–2025. These are separate datasets and must not be collapsed into one coverage claim.
- SIAP agricultural municipal data has a versioned PostgreSQL reference table, SHA-256 idempotent importer and scheduled dry-run-before-write workflow. This branch adds the pipeline; no claim is made that a production dataset has already been loaded.
- SIAP livestock annual closure remains on its existing official CSV pipeline.
- INEGI BIE and DENUE have bounded read adapters. BIE series and DENUE SCIAN classes use server-side allowlists; the DENUE monthly capture path persists only sanitized public directory fields under the dedicated ingestion role. Credentials remain server-side.
- SNIIM reviewed capture now has migration 048, SHA-256 provenance, reviewer hash, idempotent importer and a dedicated `nodaltra_agro_ingest` writer policy. It remains manual: no automated SNIIM scraping is enabled.
- FAO WaPOR is excluded for Mexico because its published coverage is Africa and the Near East. Do not use it to fill gaps in Querétaro.

## API

- GET /api/intelligence/operating-system/data-acquisition/sources
- GET /api/intelligence/operating-system/baselines/:baselineId/acquisition-plan
- GET /api/agro/crop-production?state=MX-QRO&municipality=22-014&year=2025&limit=100&offset=0

The acquisition endpoints use the existing authenticated tenant/location scope and operating_system.baseline.read permission. The crop-production reference endpoint uses operations.read and bounded pagination. Public platform reference data is not a tenant system or a consent to disclose private farm data. The plan is a recommendation, not a grant. A private connection is identified as connected only when the baseline contains the exact source reference and the system is read-only and owner-confirmed/connected.

## Implemented connector routes and activation controls

### INEGI BIE
- `GET /api/agro/inegi/indicators/:indicatorId?geography=22014&historical=true`
- Worker secrets: `INEGI_BIE_TOKEN` and `INEGI_BIE_ALLOWED_INDICATORS` (comma-separated indicator IDs).
- The route uses `operations.read`; the connector rejects indicators outside the allowlist and limits series to 500 observations.

#### Automated reference-series persistence
- Workflow: `.github/workflows/nodaltra-inegi-bie-ingestion.yml`, scheduled monthly and also manually triggerable.
- Importer: `node scripts/import-inegi-bie-series.mjs --dry-run`; production write mode uses the same command without `--dry-run`.
- Required GitHub Actions secrets in the `staging` environment: `INEGI_BIE_TOKEN`, `INEGI_BIE_SERIES_CONFIG_JSON`, and `NODALTRA_STAGING_AGRO_INGEST_DATABASE_URL`. The workflow runs a target allowlist before downloading or writing and accepts only project `xsiwxnjrfnnlujgfctsn`.
- The JSON secret must contain a curated array of series objects with `indicatorId`, `indicatorCode`, `indicatorName`, `geographyCode`, `geographyLabel`, `unit`, `periodFrequency` (`annual`, `monthly`, or `quarterly`), `sourceFrequencyCode`, `sourceUnitCode`, `sourceUnitMultiplier`, `variationBasis`, `referenceBase`, `observationStatus`, and `observationStatusMap` (an explicit map from every returned `OBS_STATUS` code to `official`, `preliminary`, or `estimate`). There are no default indicator IDs; each ID and its meaning must be reviewed before allowlisting.
- The importer preserves the raw `TIME_PERIOD`, published update date, frequency, unit metadata, observation status/exception, geographic source code and response SHA-256. Any unrecognized `OBS_STATUS` code fails closed rather than being labelled official by assumption; duplicate indicator IDs or destination codes are rejected. Observations without numeric values are counted as skipped in the ingestion ledger and are not imputed. It requires the returned `FREQ`, `UNIT` and `UNIT_MULT` to match the allowlist exactly; it parses period bounds using the configured frequency, so an ambiguous code such as `2026/1` is never guessed as a month or quarter. Source values are retained without implicit multiplication, so the configured `unit` label must reflect the exact published multiplier.
- Writes target `nodaltra_agro_ref_indicators` only under `SET ROLE nodaltra_agro_ingest`; the application role retains SELECT only. The import-run ledger is idempotent by source SHA-256. The new data is visible through the existing read-only agro-economic intelligence query and appears in the baseline acquisition plan after the first successful load.
- Missing secrets cause the scheduled job to skip safely. A dry-run must validate the complete series batch before any database write. This branch adds the pipeline but does not claim that the production database has already been migrated or populated.

### INEGI DENUE
- Live search endpoint: `GET /api/agro/inegi/denue?municipality=22014&activity=431130&start=1&limit=20`.
- Persisted reference endpoint: `GET /api/agro/inegi/denue/reference?municipality=22014&activity=431130&limit=25&offset=0`. It requires an authenticated member with `operations.read`; it returns only sanitized, persisted fields.
- Acompaña tool: `get_denue_establishment_reference`, exposed only when the active member has `agro.reference.read` or `operations.read`. It calls the same persisted query with bounded page size, never creates a tool grant, and cannot initiate outreach or transactions.
- Worker secrets for live search: `INEGI_DENUE_TOKEN` and `INEGI_DENUE_ALLOWED_ACTIVITY_CODES` (six-digit SCIAN classes).
- Monthly reference workflow: `.github/workflows/nodaltra-inegi-denue-ingestion.yml`; importer: `node scripts/import-inegi-denue.mjs --dry-run` followed by the same command without `--dry-run`.
- The initial versioned capture scope covers municipality `22014` (Querétaro, including Santiago de Querétaro) and the approved agro-food/input classes in SCIAN México 2023: `431121`, `431122`, `431123`, `431130`, `431140`, `431150`, `431160`, `434111`, and `434112`. It can be replaced with the operator-reviewed `INEGI_DENUE_CAPTURE_SCOPE_JSON` secret.
- API paging is 25 establishments per request, at most 40 pages (1,000 rows) per municipality/class scope and 50,000 rows per run. A scope that reaches the cap is labelled `capped_at_maximum_pages`; it is not represented as complete coverage.
- PostgreSQL migration: `050_inegi_denue_establishments.sql`. The writer switches to `nodaltra_agro_ingest`; the API runtime has SELECT only. The table retains the DENUE ID, CLEE, establishment name, SCIAN class, employment band, municipality, rounded coordinates, retrieval time and page/record SHA-256 provenance.
- The schema deliberately has no columns for telephone, email, exact street address or legal name. The importer's raw API response is never persisted. A directory record is not a verified buyer, demand, inventory, solvency or permission to contact.
- Required GitHub Actions environment secrets in `staging`: `INEGI_DENUE_TOKEN` and `NODALTRA_STAGING_AGRO_INGEST_DATABASE_URL`. The workflow validates the exact staging project before any data request or write. Optional override: `INEGI_DENUE_CAPTURE_SCOPE_JSON`. Without the two required secrets, scheduled ingestion safely skips.

### Copernicus STAC
- `GET /api/intelligence/operating-system/baselines/:baselineId/geospatial-sites/:siteId/stac-search?start=2026-01-01&end=2026-01-31&limit=20`
- Current endpoint: `https://stac.dataspace.copernicus.eu/v1/`; collection: `sentinel-2-l2a`.
- The baseline must include a geospatial site with a WGS84 bbox no larger than 0.5 degrees per side, owner confirmation, `externalDisclosureAcknowledged=true`, purpose `geospatial_catalog_search`, and a registered `public_api_read` Copernicus system.
- The request sends only the baseline-approved bbox. At most 25 feature metadata results are returned. Signed asset URLs are suppressed and no raster imagery is downloaded.

### OGC SensorThings
- `GET /api/intelligence/operating-system/baselines/:baselineId/systems/:systemId/sensor-observations?start=2026-12-01T00:00:00Z&end=2026-12-02T00:00:00Z&limit=100`
- Worker secret: `SENSORTHINGS_CONNECTIONS_JSON`, keyed exactly by `tenantId:locationId:systemId` and containing `baseUrl`, `approvedOrigin` and `accessToken`.
- The baseline must be approved, have current monitoring consent, and register that exact system with source `ogc_sensorthings`, `read_only` access and `operational_metric` data class.
- Requests are restricted to the approved HTTPS origin, max 31 days and 100 observations. Tasking is not implemented; this route performs no persistence.

### SNIIM reviewed capture
- Run `node scripts/import-sniim-reviewed-quotes.mjs --file=<reviewed.csv> --dry-run` from `packages/nodaltra-postgres-command-ledger` to validate a reviewed CSV before writes.
- For persistence, configure `NODALTRA_AGRO_INGEST_DATABASE_URL` and `NODALTRA_SNIIM_REVIEWER_ACTOR_ID`; the importer switches to `nodaltra_agro_ingest` and stores only a SHA-256 of the reviewer UUID.
- Required fields include source date, publication time, market, product, origin, grade, presentation, presentation quantity/unit, min/max/modal price, source URL/record ID and an explicit human-review attestation.
- Do not normalize counts, pieces, boxes or other non-mass units to MXN/kg. The raw presentation and unit always remain available.

### AgGateway ADAPT 2.0
- `validateAdaptDataset()` validates the Root 2.0.x manifest, Catalog and optional Documents with a record-count limit.
- This implementation is a structural validator only. GeoParquet/GeoTIFF imports, ZIP extraction, write-back and automatic inventory/production mapping are not enabled.

## Worker secrets required for live private connectors

| Secret | Purpose |
|---|---|
| `INEGI_BIE_TOKEN` | INEGI BIE API token |
| `INEGI_BIE_ALLOWED_INDICATORS` | Exact approved BIE indicator IDs for the query endpoint |
| `INEGI_BIE_SERIES_CONFIG_JSON` | Curated JSON allowlist mapping official indicator IDs to unit, frequency, geography and semantic contract |
| `INEGI_DENUE_TOKEN` | INEGI DENUE API token |
| `INEGI_DENUE_ALLOWED_ACTIVITY_CODES` | Exact approved six-digit SCIAN activity classes |
| `INEGI_DENUE_CAPTURE_SCOPE_JSON` | Optional override for the versioned monthly municipal capture scopes |
| `SENSORTHINGS_CONNECTIONS_JSON` | Tenant/location/system-specific HTTPS origin and bearer token registry |
| `NODALTRA_STAGING_AGRO_INGEST_DATABASE_URL` | Staging-only PostgreSQL ingestion identity, restricted to project `xsiwxnjrfnnlujgfctsn` |
| `NODALTRA_SNIIM_REVIEWER_ACTOR_ID` | Actor identity whose hash is retained as reviewer provenance |

`INEGI_DENUE_CAPTURE_SCOPE_JSON` is optional; without it, the versioned Querétaro municipality scope (22014) and nine curated SCIAN Mexico 2023 classes are used. The scheduled SIAP, INEGI BIE and DENUE workflows read only `NODALTRA_STAGING_AGRO_INGEST_DATABASE_URL` from the GitHub `staging` environment. A validator rejects any host/user/project other than the authorized staging project before a download, dry-run or write begins. If the staging secret or other allowlisted credentials are absent, the scheduled workflow skips; it never falls back to a generic database secret. Local/manual importer invocations still accept `NODALTRA_AGRO_INGEST_DATABASE_URL`, which operators must point to the staging connection for any test or rollout. No credentials are written to baselines, API responses, source logs or migration files.

## Remaining connector work

1. Curate and configure the first approved INEGI BIE indicator IDs and semantic mappings for crop, livestock, input-cost and destination-market context; the ingestion pipeline now exists, but IDs are intentionally not guessed or enabled by default.
2. Configure actual tenant SensorThings endpoints only after the owner registers the system and confirms the approved origin.
3. Add spatial geometry intersection against owner-approved parcels, then assess cloud mask, acquisition date, pixel resolution and seasonal validity before producing any derived agronomic feature.
4. Add ADAPT 2.0 collection mapping with explicit unit conversion and lineage tests before allowing any data into operational ledgers.
5. Add freshness monitors, source health and source-to-observation reconciliation for each connector, including stale/capped DENUE coverage signals.


## Source evidence quality and reconciliation v1

The economic-intelligence endpoint now includes an `evidenceAssessment` snapshot assembled from SIAP municipal crop closure, human-reviewed SNIIM captures, explicitly allowlisted INEGI BIE series, and sanitized DENUE directory records. It is read-only and does not persist a second copy of public data.

### Quality model

Policy: `agro-evidence-policy-v1`.

Each observation score has five visible components (total 100 points): provenance (25), semantic integrity (25), temporal fitness (25), geographic fit (15), and completeness (10). Provenance rewards an approved official HTTPS publisher and SHA-256 lineage; SNIIM additionally requires human review evidence. Semantic scoring preserves official/preliminary/estimate status and the original unit. Scores are technical evidence-integrity indicators, not statistical confidence, probability of sale, or confidence that a commercial decision will succeed.

Operational freshness windows are explicit and versioned:
- SNIIM: fresh up to 3 days; aging up to 7 days; older records are stale. An unreviewed legacy quote is labelled `unreviewed` regardless of its observation date.
- DENUE: fresh up to 45 days; aging up to 90 days.
- BIE: windows derive from the declared observation-period span: monthly up to 45/75 days, quarterly 135/180 days, annual 550/730 days (fresh/aging).
- SIAP municipal closure is labelled historical context by agricultural year, not current inventory. Its annual PMR remains in the original source unit.

These thresholds are operational triage rules for this version, not claims of statistical validation. The API exposes the policy version and scoring note so consumers can interpret the output.

### Reconciliation and agent decision gates

- SIAP and SNIIM are not numerically reconciled until a curated product-code crosswalk and explicit alignment of unit, geography, period, origin, grade, presentation, and commercial stage exist. The current response reports this as blocked and does not manufacture a price spread.
- Contradiction checks remain `not_assessed_without_comparable_pairs`. NODALTRA does not claim that no contradictions exist merely because no valid pair is available.
- A fresh, human-reviewed SNIIM record can be used only as a dated wholesale-market reference. The price-recommendation gate remains `reference_only` until the tenant's verified costs, current lot quantity/quality, destination and delivery cost, and current buyer demand or binding offer are present.
- DENUE remains establishment discovery only. It can never verify a buyer, purchase intent, inventory, solvency, or contact consent.
- SIAP remains annual historical supply/rural-price context, not live farm stock or a short-term yield forecast.
- Acompaña receives the assessment with the source evidence and is instructed not to recommend a price when the gate is `blocked` or `reference_only`.

The authenticated economic workspace renders each source status and technical score. If migrations 047 or 050 have not reached the database yet, the API reports `schema_migration_pending` for that source and continues returning the other available intelligence. If migration 048 is pending, the legacy SNIIM query remains readable but records are classified as unreviewed and cannot pass the current-price gate.


## Lot-level economic evidence and private cost ledger v1

This implementation connects the public reference plane to each authorized lot decision context while preserving the tenant's private operating data boundary.

### Private cost ledger

- Migration: `051_agro_lot_cost_ledger.sql`.
- Tables: `nodaltra_agro_cost_entries` and `nodaltra_agro_cost_reviews`.
- Every cost entry is bound by composite tenant, location and production-lot keys. It stores category, description, actual/estimated/budget/forecast basis, declared/disputed capture status, direct/allocated/unallocated state, allocation method, amount in integer minor units, currency, date, source reference and bounded evidence references.
- A capture cannot self-declare as `documented`. It starts as declared or disputed. A second authorized actor must append a `verified` or `rejected` review event with a separate evidence reference; a reviewer cannot verify their own captured expense.
- Both tables use FORCE RLS with the selected `app.tenant_id` and `app.location_id`. The runtime can SELECT/INSERT only; UPDATE, DELETE and TRUNCATE are revoked and database triggers reject mutation. Database identity guards require `created_by` and `reviewed_by` to match `app.user_id`, and reject self-review. No public/API role can read the tables. Both cost capture and review reads require `operations.manage`; lot contexts for `operations.read` members omit cost entries and internal seller asking prices entirely.
- Endpoints under `/api/agro/network`:
  - `GET /lots/:lotId/costs` — private cost ledger for the active tenant/location.
  - `POST /lots/:lotId/costs` — append a cost capture with idempotency key.
  - `POST /lots/:lotId/costs/:costEntryId/reviews` — append a review as a different authorized actor.
- The user interface exposes cost capture and independent review from each lot card. A review form appears only to a member with `operations.manage` who is not the original cost author. It records document references/identifiers only; no files are uploaded to paid storage. Read-only members see public market/demand evidence but receive an explicit permission message for private costs and seller asking prices.

### Decision-context assembly

`GET /api/intelligence/agro/lots/:lotId/decision-context` now assembles, within one authorized tenant/location transaction:
- lot inventory/status, declared presentation/quality attributes, quality checks and traceability;
- lot cost entries and the latest review event for each cost;
- the producer's own offers, explicitly labelled as seller asking prices (not buyer bids);
- public, anonymized buyer-demand requests with exact product/category, unit, destination state and currency alignment, shown separately as target-price signals. Their target price is not an offer, contract or verified buyer commitment;
- SNIIM records only when product name, state and currency match, retaining origin, grade, presentation, observation date and review provenance;
- SIAP historical municipal crop rows only when state, municipality and crop name match exactly.

The economic context hash changes when cost, offer or public-reference evidence changes. If migrations 047, 048 or 051 are missing, the resolver reports the relevant source as migration-pending and continues returning available evidence instead of failing the lot context. Each input remains separately labelled. DENUE is deliberately not used as proof of demand or buyer identity.

### Fail-closed financial calculation

The lot resolver invokes the existing deterministic `calculateAgroSaleEconomics()` engine. The engine does not infer equivalence from similar names or convert SNIIM's `SNIIM:<code>` product identity into the tenant's own product code. Until a curated product crosswalk exists, such a reference is visible but not numerically comparable to the lot.

A reference quote is not a firm buyer offer. Seller asking prices are not buyer demand. The context cannot mark the economic decision as complete unless the price is comparable and firm, the counterparty and payment reliability are verified, all actual costs are documented and allocated, and commission, loss, storage, logistics, financing and other selling-cost terms are explicitly recorded (including a documented zero). Public buyer demand remains a non-binding signal; a target price from an anonymous public request is never counted as a buyer offer. Missing cost terms produce gross-only reference calculations; net proceeds, net margin and break-even price remain null.

Legal assessment remains `UNKNOWN` until the operation-specific M26 adapter and approved ruleset exist. No recommendation or external action is authorized by this change. Acompaña remains an explanatory/read-only assistant and cannot create offers, contact buyers, execute transactions or change accounting/ERP records.

## Non-goals

No cross-tenant pooling, public producer profile, contact scraping, write-back to ERP/accounting systems, automatic buyer outreach, agent execution, satellite-derived yield claims, or unapproved third-party account access. R2 or paid storage are not introduced.

## Follow-on implementation order

1. Configure the reviewed BIE series JSON and migration 049 runtime secrets; configure the DENUE token and migration 050 ingest database secret to activate the monthly municipal directory capture. The initial Querétaro scope and SCIAN catalog are versioned in the repository.
2. Add owner-approved SensorThings connector configurations for systems already operated by each organization.
3. Add spatial intersection and quality scoring for STAC imagery; do not infer yield or crop condition from asset metadata alone.
4. Map ADAPT 2.0 subsets into crop/farm/operation contracts with explicit unit conversion and immutable source lineage.
5. Add source-specific quality scoring, freshness monitors and conflict resolution to decision-context assembly.


### Costos y prorrateo de lote

La migración 051 conserva dos ledgers append-only con RLS/ FORCE RLS por tenant y sucursal. La persona capturista solo puede guardar el costo como declarado o disputado; una segunda persona autorizada debe cotejar una referencia y emitir la revisión verificada/rechazada. El servidor y el trigger de PostgreSQL impiden que el mismo actor capture y verifique el mismo registro.

El cálculo de un volumen remanente distribuye los costos vinculados al lote según `cantidad disponible / cantidad originalmente producida`. No imputa todo el gasto histórico a la fracción restante. Costos sin asignación, disputados, estimados, presupuestados o pronosticados quedan fuera del costo documentado. El sistema omite margen neto y punto de equilibrio mientras no existan los seis componentes de venta explícitos por alternativa.
