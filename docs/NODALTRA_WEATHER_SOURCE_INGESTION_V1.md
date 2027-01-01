# NODALTRA — Owner-authorized weather source ingestion v1

**Repository:** `mejoaandres82-ui/NODALTRA_FINAL`  
**Branch:** `feat/nodaltra-weather-source-ingestion-v1-20261230`  
**Depends on:** PR #147 — Measured maize and bovine production pathways  
**Runtime:** read-only public-provider collection; append-only tenant/location observations  
**Providers:** NASA POWER Daily API and MET Norway Locationforecast v2

## 1. Purpose and boundary

This layer supplies weather evidence to an owner-approved agricultural operating baseline. It does not read a private farm ERP, a sensor bus, an irrigation controller, or a government login. It does not infer that a public gridded product is a weather station at the parcel.

The provider data have separate temporal semantics:

- **NASA POWER Daily:** gridded, analysis-ready daily meteorological and solar data. The adapter labels records `temporalKind=modelled`. Daily values are not parcel-sensor observations.
- **MET Norway Locationforecast:** provider-issued forecast periods. The adapter labels records `temporalKind=forecast`, stores the source issue timestamp as `observedAt`, and stores the period timestamp as `validAt`.
- **Field scouting and Kc:** continue to be owner-entered or imported as their own evidence. The public weather adapters never invent crop coefficients or phenological stages.

Only a source-linked, complete NASA POWER meteorology set can produce the deterministic FAO-56 daily ETo estimate. The crop pathway can calculate standard ETc only when the separately documented Kc profile and latest field-observed stage match the same climate day and freshness SLO. A MET Norway forecast is never used as ETo and cannot produce an irrigation instruction.

## 2. Owner configuration and geospatial disclosure

The approved baseline must contain:

- a `public_api_read`, `read_only` weather system named `nodaltra_public_meteorology`;
- registered provider references `nasa_power_daily` and/or `met_norway_locationforecast`;
- `geospatial_location` in the owner's permitted data classes;
- a weather site with latitude, longitude, whole-metre elevation, explicit provider allowlist, `externalDisclosureAcknowledged=true`, and confirmation by the baseline owner;
- current monitoring consent covering `operational_monitoring`;
- the corresponding weather system and crop pathways connected to the baseline.

The provider receives only the site latitude/longitude (MET Norway coordinates rounded to four decimal places) and, for MET Norway, the ground elevation in metres. No owner name, RFC, email, phone, inventory, prices, crop records, credentials, or tenant identifiers are sent to weather providers.

A new baseline or changed site is not silently accepted by the scheduled collector. The provider list, coordinate disclosure and current consent are rechecked against the exact latest baseline before an observation can be appended.

## 3. Provider contracts

### 3.1 NASA POWER Daily

Endpoint:

`GET https://power.larc.nasa.gov/api/temporal/daily/point`

The adapter requests the `RE` meteorological/solar community parameters:

- `T2M_MAX` — daily maximum temperature at 2 m;
- `T2M_MIN` — daily minimum temperature at 2 m;
- `T2MDEW` — daily dew-point temperature at 2 m;
- `WS10M` — wind speed at 10 m;
- `ALLSKY_SFC_SW_DWN` — all-sky surface shortwave downward radiation.

The request explicitly sets `time-standard=UTC`; the API's daily default is local solar time. The request window is limited to seven days and ends two days before collection time to avoid relying on the current incomplete daily interval. The adapter never requests more than 20 parameters or more than 31 calendar days in one request.

NASA POWER documents the Daily API as analysis-ready solar/meteorological time series. Meteorological and solar products retain their own source grid resolutions; do not interpret the requested coordinates as a station measurement. Meteorological model products are on a coarser grid than some solar products. Missing values such as `-999` are rejected and reduce completeness; they are never imputed.

### 3.2 FAO-56 daily Penman–Monteith from NASA POWER

The adapter derives the following inputs:

1. Mean air temperature from `T2M_MAX` and `T2M_MIN`.
2. Actual vapour pressure from the dew-point temperature `T2MDEW`.
3. Saturation vapour pressure from the daily maximum/minimum temperatures.
4. Slope of the saturation vapour pressure curve at mean temperature.
5. Extraterrestrial radiation from latitude and day-of-year.
6. Clear-sky radiation from extraterrestrial radiation and site elevation.
7. Incoming shortwave radiation converted from kWh/m²/day to MJ/m²/day (`× 3.6`).
8. Net shortwave and net longwave radiation, then net radiation.
9. Wind speed at 10 m adjusted logarithmically to 2 m; the FAO-56 0.5 m/s daily lower bound is applied.
10. Atmospheric pressure and psychrometric constant from site elevation.

The complete FAO-56 daily Penman–Monteith equation is then evaluated. Incomplete or physically inconsistent inputs cause abstention. No temperature-only ETo substitute, default Kc, yield forecast or irrigation schedule is produced.

The stored output metric is `maize_reference_et0_mm_day`, classified `derived`, with `temporalKind=modelled`. The raw input parameters are retained as `modelled` metrics in the same `climate_day:` evidence group.

### 3.3 MET Norway Locationforecast v2

Endpoint:

`GET https://api.met.no/weatherapi/locationforecast/2.0/compact`

The adapter preserves:

- `properties.meta.updated_at` as forecast issue time;
- each `timeseries[].time` as forecast validity time;
- instantaneous temperature, relative humidity and wind;
- next-hour precipitation and probability when provided.

The service publishes a global forecast up to nine days. Outside the Nordic region its data are updated every six hours; identical requests must not be repeated more often than every three hours. Requests use a unique NODALTRA User-Agent with an identifying application URL, include integer site elevation, and round coordinates to at most four decimal places to support provider caching.

Cloudflare invokes the Worker at minute 17 every six hours in UTC. This avoids exact-hour scheduling and gives the global forecast enough time to refresh. A separate five-hour database guard prevents duplicate/manual calls from bypassing the provider cadence. NASA POWER is queried at most once per 24-hour period per site.

MET Norway data must be attributed. Stored responses identify “Data from MET Norway” and the source URL; the provider lists NLOD 2.0 and Creative Commons Attribution 4.0 as applicable licenses.

## 4. Persistence, idempotence and isolation

All observations reuse `nodaltra_operational_monitoring_observations`. No parallel customer metrics database or storage product is introduced.

The scheduler does not set `app.user_id` to impersonate an owner and does not disable RLS in application code. It uses two narrowly-scoped PostgreSQL SECURITY DEFINER capabilities:

- `nodaltra_weather_ingestion_targets()` — returns a minimized baseline snapshot and only sites whose owner disclosure, source allowlist, current version, active status, consent and read-only weather-system binding pass.
- `nodaltra_append_weather_observation(...)` — appends only the whitelisted NASA POWER modelled crop-water metrics or MET Norway forecast metrics for the exact latest owner-consented baseline/site/provider.

Only `nodaltra_app` can execute these two functions. The runtime receives neither general cross-tenant SELECT/INSERT privileges nor an owner-impersonation switch. The normal authenticated API continues to use the existing membership permission checks and RLS context.

Observations are append-only. Deterministic IDs are derived from the baseline/site/provider/time/value identity, and the table's unique key makes identical replays idempotent. New forecast issue times remain distinct records. If the baseline version changes or consent is revoked, the SQL append function refuses the old target.

Provider polling cadence is protected independently of the observation ledger through the private `nodaltra_weather_ingestion_checkpoints` table. The table stores the last attempt, next allowed time, last success and outcome for each tenant/location/baseline/site/provider key. Runtime code cannot read or write this table directly; it can only:

- claim a polling slot through `nodaltra_claim_weather_source_slot(...)`, which atomically checks the latest approved owner consent and reserves a 24-hour NASA or five-hour MET interval;
- finish a claim through `nodaltra_finish_weather_source_slot(...)`, passing the baseline version captured at reservation time; a stale completion cannot modify a slot that now belongs to a newer version.

The same reservation is shared by cron and manual collection. Failed provider calls still consume the polling interval; a failed request cannot be hammered through repeated manual clicks or simultaneous Worker invocations. Baseline revisions, claims, appends and completions serialize through one tenant/location/baseline advisory key. Finishing is additionally constrained to the exact `baseline_version` stored by the reservation, so a delayed response from an older collection cannot mark a newer version's slot successful or failed. Migration 046 replaces the version-append trigger body so baseline revisions acquire this same lock.

A source response is validated as a batch and all of its period observations are appended in one PostgreSQL transaction. NASA's recent daily rows form one bounded batch; MET Norway's returned forecast periods form one separate bounded batch. This avoids opening a new database transaction/connection for every forecast period and prevents partial persistence of a single provider response.

The SQL ingestion actor is the fixed NODALTRA system actor `00000000-0000-4000-8000-000000000046`; provider identity remains in `sourceRef` and the source/site/collector evidence references.

## 5. Runtime entry points

Owner-requested synchronization:

`POST /api/intelligence/operating-system/baselines/:baselineId/weather-ingestion`

This endpoint requires `operating_system.monitoring.write`, the exact tenant/location scope, an approved baseline and the registered baseline owner. It applies the same provider intervals as the scheduler.

Scheduled synchronization:

- Cloudflare Cron: `17 */6 * * *` (UTC).
- Reads only the minimized owner-consented target snapshot from the SQL capability.
- Runs per-site NASA and MET Norway collection only when each source is due.
- Persists through the same append function as the owner-requested endpoint.
- Logs only aggregate target/insert/duplicate counts and error codes, not coordinates or provider payloads.

Status and analysis remain available from the existing read-only production-analysis endpoint. The scheduled collector does not execute a specialist agent, create an agent grant, call an external business API, share another tenant's data, or cause a business side effect.

## 6. Failure behaviour

| Condition | Behaviour |
|---|---|
| No approved baseline, revoked consent, or unconfirmed site | No provider request; no observation |
| Provider not in owner allowlist | No request |
| MET Norway User-Agent not configured | Provider collection fails closed |
| Provider 4xx/5xx or invalid JSON | No observations from that provider; error code recorded in run summary |
| NASA sentinel or missing required meteorology | Missing input remains missing; ETo abstains; observation is degraded if retained |
| MET forecast field absent | Optional field omitted; no synthetic precipitation/probability value |
| Stale baseline version or owner consent | SQL append returns false; the old target cannot write |
| Repeated response or cron/manual replay | Unique observation ID makes the append a no-op |
| Forecast arrives | Stored as `forecast` with separate issue/valid timestamps; never treated as observed weather |

## 7. Explicit non-goals

This version does not provide a farm weather station, soil moisture sensor, parcel-scale forecast guarantee, actual evapotranspiration, crop water stress diagnosis, Kc estimation, net irrigation requirement, irrigation order, yield prediction, drought insurance assessment, or automatic agronomic action. It is a source-provenance and evidence-ingestion layer to strengthen the owner's individual monitoring history before predictive models or inter-company connections are considered.
