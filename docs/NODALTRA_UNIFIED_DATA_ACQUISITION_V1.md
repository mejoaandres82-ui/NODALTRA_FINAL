# NODALTRA — Unified Data Acquisition v1

## Purpose

Unify discovery, authorization, capture, validation and attribution without replacing the producer's ERP, accounting platform, spreadsheet, sensors or existing processes.

This release adds a tenant-scoped acquisition catalog and an acquisition plan derived from the current operating baseline. It does not create connections, read credentials, write observations, create agent grants, enable model training or share data across tenants.

## Acquisition pathways

1. Official reference data: SIAP/SIACON agricultural and livestock annual series. The new SIAP municipal crop importer preserves 2003–2025 crop, variety, cycle, irrigation modality, measurement unit, municipality, areas, production, yield, PMR and value; it is not a substitute for current farm inventory, lot measurements or an executable market quote.
2. Climate evidence: NASA POWER daily gridded meteorology and MET Norway forecasts. Existing ingestion stays read-only and preserves modelled/forecast temporal semantics.
3. Owner systems: ERP, accounting, inventory and spreadsheet exports. Start with bounded read-only CSV; use API/OAuth connectors only after opaque secret references, source scope and owner approval exist.
4. Field observations: authenticated structured human observations, including crop stages, weights, quality checks, losses, health events and dispatch hand-offs. Declared, observed and documented evidence remain distinct.
5. Geospatial assets: Copernicus STAC for satellite/drone asset discovery and OGC API Features for parcel/site objects. A catalog item is not a verified field fact; cloud coverage, spatial resolution, acquisition date and geometry must be checked.
6. Sensors: OGC SensorThings API 2.0 for owner-controlled Things, Datastreams and Observations. NODALTRA v1 reads only; Tasking commands are out of scope.
7. Commercial context: SNIIM prices are assisted-capture only until a stable authorized machine interface is established. Every quote needs date, market, product grade, presentation, origin and unit before comparison.
8. Business-network discovery: INEGI DENUE can discover establishments. It must not be interpreted as current buyer demand, available inventory or consent to contact.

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
- INEGI BIE and DENUE remain owner-connection-required; tokens must remain secret references outside baselines and logs.
- SNIIM is not treated as a stable machine API; human-reviewed capture preserves market comparability fields.
- FAO WaPOR is excluded for Mexico because its published coverage is Africa and the Near East. Do not use it to fill gaps in Querétaro.

## API

- GET /api/intelligence/operating-system/data-acquisition/sources
- GET /api/intelligence/operating-system/baselines/:baselineId/acquisition-plan
- GET /api/agro/crop-production?state=MX-QRO&municipality=22-014&year=2025&limit=100&offset=0

The acquisition endpoints use the existing authenticated tenant/location scope and operating_system.baseline.read permission. The crop-production reference endpoint uses operations.read and bounded pagination. Public platform reference data is not a tenant system or a consent to disclose private farm data. The plan is a recommendation, not a grant. A private connection is identified as connected only when the baseline contains the exact source reference and the system is read-only and owner-confirmed/connected.

## Non-goals

No cross-tenant pooling, public producer profile, contact scraping, write-back to ERP/accounting systems, automatic buyer outreach, agent execution, satellite-derived yield claims, or unapproved third-party account access. R2 or paid storage are not introduced.

## Follow-on implementation order

1. Complete SIAP agricultural ingestion with an official versioned dataset and checksum-backed importer.
2. Add SNIIM reviewed capture and comparability checks.
3. Add INEGI BIE/DENUE adapters using owner-held credentials and bounded request scopes.
4. Add STAC catalog discovery and parcel intersection without storing large imagery.
5. Add SensorThings read-only adapter for stations/devices controlled by the organization.
6. Map ADAPT 2.0 subsets to internal crop/farm/operation contracts.
7. Add source-specific quality scoring, freshness monitors and conflict resolution to decision-context assembly.
