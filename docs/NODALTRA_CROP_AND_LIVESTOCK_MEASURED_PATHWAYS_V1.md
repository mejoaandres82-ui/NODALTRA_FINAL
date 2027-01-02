# NODALTRA — Crop and Livestock Measured Pathways v1

**Repository:** mejoaandres82-ui/NODALTRA_FINAL  
**Branch:** feat/nodaltra-crop-livestock-pathways-v1-20261231  
**Depends on:** PR #146 — Specialized Agent Registry  
**Runtime status:** authenticated read-only analysis over owner-authorized observations; both specialists remain catalog-only and non-grantable.

## 1. Purpose

Implement explicit measurement contracts and deterministic calculations for two initial agricultural specialties:

- crop production, using maize as the first measured crop pathway;
- livestock operations, using a bovine cohort as the first measured pathway.

The goal is to make pathway measurements auditable and comparable before predictive models are considered. The engine does not infer missing observations, invent reference coefficients, prescribe agronomic/veterinary actions, or create a business transaction.

The new capability reuses the append-only operating-system observation ledger. No parallel database, hosted migration, new paid service, or new default agent grant is introduced.

## 2. Tenant authorization and persistence

The template endpoint is:

GET /api/intelligence/operating-system/production-pathways

It requires an authenticated tenant/location context and operating_system.baseline.read. It returns server-authored pathway templates and their method references. Template systems have connectionStatus=discovered; the response explicitly says that no system is connected and no grant has been created.

The read-only analyzer is:

GET /api/intelligence/operating-system/baselines/:baselineId/production-analysis

It requires operating_system.monitoring.read. It reads the latest baseline and the observations for its exact tenant, location, baseline ID and baseline version. It does not accept tenant, location, actor, source-system or authorization identifiers from query/body data.

Observations continue to use the existing:

- POST /api/intelligence/operating-system/baselines/:baselineId/observations
- GET /api/intelligence/operating-system/baselines/:baselineId/observations

The owner must approve the baseline and grant the read-only monitoring purpose before observations are accepted. Each observation must reference a registered system, pathway, metric, unit, source and evidence. The analyzers consume only observations whose healthStatus is healthy and whose data completeness and source availability meet the minimum thresholds declared in that owner-approved baseline. Degraded or below-threshold observations are excluded rather than used to produce a current calculation. The database remains tenant/location isolated, append-only, and evidence-linked.

## 3. Typed monitoring evidence

The baseline metric contract now supports valueType:

- number — finite numeric readings;
- category — a value from the exact allowedValues list;
- text — bounded text such as a cohort or instrument identifier;
- date — ISO calendar date;
- boolean — explicit true/false.

Existing metrics default to number, preserving compatibility with prior numeric-only baselines. Non-numeric or categorical observe_only metrics cannot be submitted as improvement/target evidence. Numerical outcome evaluation still requires a numeric metric with an approved baseline and target/range.

No placeholder values, target thresholds or reference readings are seeded by the template. A metric with no measured data remains missing.

## 4. Maize production

### 4.1 Field-observed phenological stage

maize_phenological_stage uses the stages VE, V1–V20, VT and R1–R6. It is a categorical observation, not a date-based estimate. The record must cite the field inspection evidence and observer.

The pathway deliberately does not infer stage from days after sowing. Cultivar, temperature, management and local conditions affect development; a calendar shortcut would create false precision.

### 4.2 Plant stand density

Required measurements:

- maize_stand_count_plants — live plants counted in the physical sample, unit plants;
- maize_stand_sample_area_m2 — exact measured sample area, unit m2.

Both readings must share an evidence reference prefixed sample:. The calculation is:

plants/ha = observed live plant count / sampled area in m2 × 10,000

The result describes that sample. It is not automatically an estimate for the entire parcel unless the sampling design and representativeness are separately validated.

### 4.3 Harvested grain yield standardized to 14% moisture

Required measurements in one harvest_sample: group:

- maize_grain_mass_kg — net shelled grain mass, unit kg;
- maize_harvest_sample_area_m2 — actual harvested sample area, unit m2;
- maize_grain_moisture_pct — measured grain moisture, percent wet basis.

The calculation first obtains dry matter mass, then converts to mass at 14% moisture:

dry matter kg = wet grain kg × (1 − measured moisture % / 100)

grain kg at 14% moisture = dry matter kg / 0.86

yield kg/ha at 14% = grain kg at 14% / sample area m2 × 10,000

The mass, area and moisture must share the same sample identifier, period and evidence chain. The calculation normalizes an observed sample; it does not forecast total harvest or certify a transaction.

### 4.4 Reference evapotranspiration and standard crop ET

maize_reference_et0_mm_day must be sourced from a documented FAO-56 Penman–Monteith implementation or a documented weather provider that uses the method. The direct formula is exposed only when all of the required terms are supplied: net radiation, soil heat flux, mean air temperature, 2 m wind speed, saturation and actual vapor pressure, the slope of the saturation vapor-pressure curve, and the psychrometric constant.

maize_crop_coefficient_kc must be classified as documented, cite both a source and a versioned crop/phenological profile, and be paired with maize_kc_stage_code for the same climate-day evidence reference. The documented Kc stage must equal the latest field-observed maize phenological stage and remain within the baseline freshness SLO. ETo must also carry a source evidence reference. If field stage, Kc stage, ETo provenance or freshness do not align, ETc is not calculated.

The standard-condition calculation is:

ETc = Kc × ETo

This is not measured actual evapotranspiration, crop water stress, net irrigation requirement, irrigation scheduling, or an instruction to apply water. The service must abstain when ETo, Kc provenance, stage alignment or source evidence is missing.

## 5. Bovine cohort pathway

### 5.1 Average daily gain

Required measurements in one period: and cohort: group:

- bovine_growth_cohort_id — stable cohort identifier;
- bovine_start_weight_kg and bovine_end_weight_kg — average live weight at two dates;
- bovine_start_scale_id and bovine_end_scale_id — the same identified scale;
- bovine_start_weighing_protocol and bovine_end_weighing_protocol — the same defined protocol.

The formula is:

ADG kg/head/day = (ending cohort average live weight − starting cohort average live weight) / elapsed days

If cohort identity, scale, weighing protocol or dates differ, the analyzer does not calculate ADG. In particular, it does not compare as_fed and pre_feed (or other different fill/shrink conditions) as if directly comparable.

### 5.2 Dry-matter intake and feed-to-gain

Required measurements in the same cohort and exact period: group:

- bovine_feed_cohort_id;
- bovine_feed_offered_kg_as_fed;
- bovine_feed_refused_kg_as_fed;
- bovine_feed_dry_matter_fraction — documented laboratory/assay result as a fraction from 0 to 1;
- bovine_animal_days — exact sum of animals present by day, including entries/exits;
- bovine_deaths_count.

The calculations are:

consumed dry matter kg = (offered as-fed kg − refused as-fed kg) × dry-matter fraction

DMI kg DM/head/day = consumed dry matter kg / animal-days

feed-to-gain kg DM/kg gain = DMI per head/day / ADG

Feed offered, refusals, dry-matter fraction, animal-days, deaths and weights must relate to the same cohort and period. The analyzer does not substitute as-fed mass for dry matter, opening head count × days for exact animal-days, or unrelated weight periods.

### 5.3 Mortality incidence

mortality per 1,000 animal-days = deaths / animal-days × 1,000

This is a descriptive incidence measure for the submitted cohort/period. It does not infer cause of death, diagnose a disease or authorize veterinary treatment.

## 6. Evidence grouping and source semantics

All calculations consume persisted observations and require shared evidence grouping:

| Evidence prefix | Purpose |
|---|---|
| sample: | same field sample for plant count and sample area |
| harvest_sample: | same harvested grain, area and moisture sample |
| climate_day: | same meteorological day for ETo, Kc and stage alignment |
| source: | source supporting ETo method or Kc reference |
| kc_profile: | versioned crop/phenological Kc profile |
| cohort: | stable animal cohort identity |
| period: | same time interval for weights, feed, animal-days and mortality |

The evidence reference is an immutable pointer, not a free-form claim. Each deployed connector must preserve the source's original timestamp, unit, geography, method, source URL/reference and retrieval/recording times. The existing monitoring observation retains sourceRef, metric classification, measuredAt and evidenceRefs. Declared, observed, documented, derived, forecast and hypothesis values must remain distinguishable.

## 7. Output and safety gates

Both pathway analyzers return:

- exact tenant/location and baseline ID/version;
- calculations with units, calculation-code and input metric IDs;
- source/evidence references;
- missing information and methodological limitations;
- predictionEnabled=false;
- runtimeGrantable=false;
- executableActions=[].

The output is an L1 read-only analysis. It does not create a grant, enable a private tool, change an inventory record, create a production instruction, recommend an irrigation dose, formulate or change animal feed, make a veterinary diagnosis, purchase inputs, publish a price, accept a sale or dispatch transport.

Crop and livestock remain catalog-only until their connectors, source ownership, evidence capture, real outcomes and separate security validation are complete.

## 8. Method references

1. FAO, Crop Evapotranspiration — Guidelines for Computing Crop Water Requirements, Chapter 4, FAO Penman–Monteith reference evapotranspiration: https://www.fao.org/4/x0490e/x0490e08.htm
2. FAO, Crop Evapotranspiration, Chapter 5, crop evapotranspiration under standard conditions (ETc = Kc × ETo): https://www.fao.org/4/X0490E/x0490e0a.htm
3. INIFAP / Revista Mexicana de Ciencias Agrícolas, Estimación de rendimiento del maíz mediante tratamientos de imágenes obtenidas por Sentinel 2: caso de Las Arenas, Acambay, DOI: https://doi.org/10.29312/remexca.v16i3.3636. The study's model is not generalized or reused as a production forecast by this implementation.
4. University of Nebraska–Lincoln Extension, Market Beef Performance Measures and Values, G2095, revised January 2023: https://extensionpubs.unl.edu/publication/g2095/2023/html/view
5. National Academies of Sciences, Engineering, and Medicine, Nutrient Requirements of Dairy Cattle, 8th revised edition, 2021: https://www.ncbi.nlm.nih.gov/books/NBK600615/

The references inform method selection and interpretation. They do not supply a universal crop coefficient, field yield target, cattle performance target, veterinary protocol or Mexican local operating baseline.

## 9. Acceptance

- Numeric-only baseline metrics remain backward compatible.
- Typed category/text/date/boolean readings are validated against their declared metric type; categorical readings must be in the metric's allowlist.
- Observe-only metrics cannot be promoted into owner outcome evidence as target improvements.
- Maize stand density, 14% grain-yield normalization and standard ETc are reproducible from same-sample/source evidence.
- Bovine ADG, DMI, feed-to-gain and mortality incidence require the same cohort and evidence period; incomparable weighings abstain.
- The API reads only the authorized tenant/location's latest baseline and observations.
- Crop/livestock profiles remain catalog-only and non-grantable; no default grants, cross-tenant access, external disclosure, model training, writes or executable actions are introduced.
- Contract tests, engine tests, API tests, Worker build/budget, Phase II and PostgreSQL/RLS/ACL checks pass on the exact PR head.
- No hosted migration, secret change, merge or deployment is part of this phase.
