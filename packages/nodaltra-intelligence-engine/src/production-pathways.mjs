import { validateOperatingSystemBaseline } from "../../nodaltra-intelligence-contracts/src/index.mjs";

const DAY_MS = 86_400_000;
const CODE = /^[a-z][a-z0-9_.-]{1,63}$/;
const MAIZE_STAGES = Object.freeze([
  "VE", ...Array.from({length:20},(_,i)=>"V"+(i+1)), "VT", "R1", "R2", "R3", "R4", "R5", "R6"
]);

const METHOD_REFERENCES = Object.freeze([
  {
    referenceId:"NASA_POWER_DAILY_GRID_V1",
    authority:"NASA POWER",
    title:"Daily API — Solar and Meteorological Analysis-Ready Data",
    url:"https://power.larc.nasa.gov/docs/services/api/temporal/daily/",
    method:"Daily gridded T2M_MAX, T2M_MIN, T2MDEW, WS10M and ALLSKY_SFC_SW_DWN; solar energy is converted from kWh/m²/day to MJ/m²/day before the FAO-56 balance.",
    limitation:"This is a spatial grid analysis product, not an on-site weather station or field sensor; parameter resolutions differ and regional representativeness must be reviewed."
  },
  {
    referenceId:"MET_NORWAY_LOCATIONFORECAST_V2",
    authority:"MET Norway",
    title:"Locationforecast API v2",
    url:"https://api.met.no/weatherapi/locationforecast/2.0/documentation",
    method:"Provider-issued global forecast time series with a separate issue timestamp and valid time; forecasts remain distinct from historical weather and FAO-56 ETo input.",
    limitation:"Forecasts are not observations or validated irrigation recommendations; use requires attribution, an identifiable User-Agent, caching and provider rate-limit compliance."
  },
  {
    referenceId:"FAO56_PM_ET0",
    authority:"FAO",
    title:"Crop Evapotranspiration — Guidelines for Computing Crop Water Requirements, Chapter 4",
    url:"https://www.fao.org/4/x0490e/x0490e08.htm",
    method:"FAO Penman–Monteith reference evapotranspiration from complete meteorological inputs.",
    limitation:"The engine accepts ETo only when calculated by a documented source or by the complete FAO-56 parameter equation. Temperature-only shortcuts are not substituted."
  },
  {
    referenceId:"FAO56_KC_ETC",
    authority:"FAO",
    title:"Crop Evapotranspiration — Guidelines for Computing Crop Water Requirements, Chapter 5",
    url:"https://www.fao.org/4/X0490E/x0490e0a.htm",
    method:"ETc = Kc × ETo under standard crop and soil-water conditions.",
    limitation:"This is standard-condition crop evapotranspiration, not measured actual evapotranspiration, crop water stress, or an irrigation instruction."
  },
  {
    referenceId:"INIFAP_MAIZE_YIELD_14",
    authority:"INIFAP / Revista Mexicana de Ciencias Agrícolas",
    title:"Estimación de rendimiento del maíz mediante tratamientos de imágenes obtenidas por Sentinel 2: caso de Las Arenas, Acambay",
    url:"https://doi.org/10.29312/remexca.v16i3.3636",
    method:"Field-sampled maize grain yield standardized to 14% grain moisture.",
    limitation:"The reported satellite calibration is specific to its study region, years, fields and drought conditions; it is not transferred as a general prediction model."
  },
  {
    referenceId:"UNL_BEEF_PERFORMANCE_2023",
    authority:"University of Nebraska–Lincoln Extension",
    title:"Market Beef Performance Measures and Values, G2095 (revised January 2023)",
    url:"https://extensionpubs.unl.edu/publication/g2095/2023/html/view",
    method:"Average daily gain = (ending live weight − starting live weight) / elapsed days; feed-to-gain = daily dry-matter intake / average daily gain.",
    limitation:"Cattle performance varies by breed, maturity, diet, health, environment and weighing protocol. The reference formulas do not establish a universal target for a Mexican producer."
  },
  {
    referenceId:"NASEM_DAIRY_GROWTH_2021",
    authority:"National Academies of Sciences, Engineering, and Medicine",
    title:"Nutrient Requirements of Dairy Cattle, Eighth Revised Edition, Chapter 11",
    url:"https://www.ncbi.nlm.nih.gov/books/NBK600615/",
    method:"Growth definitions and cautions concerning gut fill, diet and animal type.",
    limitation:"Dairy heifer equations are not interchangeable with beef finishing cohorts or other species."
  }
]);

function fail(code, message) {
  throw Object.assign(new TypeError(message), {code});
}
function finite(value, field, minimum = -Infinity, maximum = Infinity) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < minimum || value > maximum) {
    fail("INVALID_PRODUCTION_MEASUREMENT", field + " debe ser un número finito entre " + minimum + " y " + maximum + ".");
  }
  return value;
}
function metric(metricId, description, unit, valueType, measurementMethod, criticality = "medium", allowedValues = []) {
  return {
    metricId, description, unit, direction:"observe_only",
    valueType, allowedValues,
    baselineValue:null, targetValue:null, minimumValue:null, maximumValue:null,
    criticality, measurementMethod
  };
}
function control(controlId, ownerRole, requirement, criticality = "high") {
  return {controlId,ownerRole,requirement,criticality};
}

const cropSystem = {
  systemId:"nodaltra_agro_production",
  systemType:"nodaltra_native",
  displayName:"NODALTRA — Registro de producción agrícola",
  ownerRole:"producer",
  integrationMode:"native_read",
  accessMode:"read_only",
  credentialReference:null,
  sourceRefs:["nodaltra_agro_production"],
  dataClasses:["operational_metric","inventory_availability","quality_summary"],
  criticality:"high",
  expectedIntervalMinutes:1440,
  connectionStatus:"discovered"
};

const weatherSystem = {
  systemId:"nodaltra_public_meteorology",
  systemType:"other",
  displayName:"Fuentes meteorológicas públicas — NASA POWER / MET Norway",
  ownerRole:"producer",
  integrationMode:"public_api_read",
  accessMode:"read_only",
  credentialReference:null,
  sourceRefs:["nasa_power_daily","met_norway_locationforecast"],
  dataClasses:["operational_metric","geospatial_location"],
  criticality:"high",
  expectedIntervalMinutes:360,
  connectionStatus:"discovered"
};

const livestockSystem = {
  systemId:"nodaltra_agro_livestock",
  systemType:"nodaltra_native",
  displayName:"NODALTRA — Registro de producción pecuaria",
  ownerRole:"producer",
  integrationMode:"native_read",
  accessMode:"read_only",
  credentialReference:null,
  sourceRefs:["nodaltra_agro_livestock"],
  dataClasses:["operational_metric","inventory_availability","product_specification","quality_summary"],
  criticality:"high",
  expectedIntervalMinutes:1440,
  connectionStatus:"discovered"
};

const cropPathways = [
  {
    pathwayId:"crop_cycle_monitoring",
    activityCode:"crop_cycle_monitoring",
    displayName:"Seguimiento del ciclo de maíz",
    systemRefs:[cropSystem.systemId],
    participantRoles:["producer","seller"],
    dataClasses:["operational_metric"],
    criticality:"high",
    expectedIntervalMinutes:10080,
    metrics:[
      metric("maize_phenological_stage","Etapa de desarrollo observada del maíz.","stage_code","category","Field scouting by a named observer; record the actual VE, Vn, VT or R1–R6 stage.", "high", MAIZE_STAGES),
      metric("maize_stand_count_plants","Plantas vivas contadas dentro de una muestra de área medida.","plants","number","Count living plants in a georeferenced or clearly identified sample plot."),
      metric("maize_stand_sample_area_m2","Área física exacta de la muestra usada para el conteo de plantas.","m2","number","Measure sample plot dimensions; area must be greater than zero.")
    ],
    controlPoints:[
      control("maize_stage_scouting","producer","Registrar observador, fecha y evidencia de la inspección; no inferir la etapa por días desde la siembra."),
      control("maize_stand_sampling","producer","Registrar el área real de muestreo y el método de selección de la muestra.")
    ]
  },
  {
    pathwayId:"crop_water_demand",
    activityCode:"crop_water_demand",
    displayName:"Referencia de demanda hídrica del cultivo",
    systemRefs:[cropSystem.systemId,weatherSystem.systemId],
    participantRoles:["producer","professional_reviewer"],
    dataClasses:["operational_metric"],
    criticality:"high",
    expectedIntervalMinutes:1440,
    metrics:[
      metric("maize_weather_tmax_c","Temperatura máxima diaria de la cuadrícula NASA POWER.","degC","number","NASA POWER T2M_MAX. Analysis-ready gridded value; not a local field-station measurement."),
      metric("maize_weather_tmin_c","Temperatura mínima diaria de la cuadrícula NASA POWER.","degC","number","NASA POWER T2M_MIN. Analysis-ready gridded value; not a local field-station measurement."),
      metric("maize_weather_dewpoint_c","Punto de rocío medio diario de la cuadrícula NASA POWER.","degC","number","NASA POWER T2MDEW; preserve source date and model/grid provenance."),
      metric("maize_weather_wind_10m_mps","Velocidad media diaria del viento a 10 m.","m/s","number","NASA POWER WS10M; transformed to 2 m using the FAO-56 logarithmic profile."),
      metric("maize_weather_solar_radiation_kwh_m2_day","Radiación solar global diaria descendente.","kWh/m2/day","number","NASA POWER ALLSKY_SFC_SW_DWN; convert ×3.6 to MJ/m2/day for the FAO-56 energy balance."),
      metric("maize_reference_et0_mm_day","ETo diaria FAO-56 Penman–Monteith derivada de meteorología diaria NASA POWER completa.","mm/day","number","FAO-56 daily Penman–Monteith using T2M_MAX, T2M_MIN, T2MDEW, WS10M, ALLSKY_SFC_SW_DWN, site coordinates/elevation and explicit unit conversions; retain raw input provenance."),
      metric("maize_crop_coefficient_kc","Coeficiente Kc seleccionado para el cultivo, etapa y condiciones documentadas.","dimensionless","number","Stage-specific coefficient from a cited agronomic profile; do not infer or default a Kc."),
      metric("maize_kc_stage_code","Etapa fenológica a la que corresponde el Kc documentado.","stage_code","category","Must match the field-observed stage; cite the coefficient profile.", "high", MAIZE_STAGES)
    ],
    controlPoints:[
      control("et0_method_and_source","professional_reviewer","Verificar estación, periodo, unidad, método y cobertura meteorológica."),
      control("maize_kc_source_and_stage","professional_reviewer","Verificar fuente, cultivar/sistema, etapa fenológica y vigencia del coeficiente Kc.")
    ]
  },
  {
    pathwayId:"maize_harvest_sampling",
    activityCode:"harvest_readiness",
    displayName:"Muestreo físico de cosecha y rendimiento a 14% de humedad",
    systemRefs:[cropSystem.systemId],
    participantRoles:["producer","seller","warehouse_operator"],
    dataClasses:["operational_metric","quality_summary","inventory_availability"],
    criticality:"high",
    expectedIntervalMinutes:10080,
    metrics:[
      metric("maize_grain_mass_kg","Masa neta de grano desgranado de la muestra, no masa de mazorcas con olote.","kg","number","Calibrated scale; record the net shelled-grain mass and a unique sample reference."),
      metric("maize_harvest_sample_area_m2","Área de la parcela o muestra cosechada para estimación de rendimiento.","m2","number","Measure the actual sampled area in square metres."),
      metric("maize_grain_moisture_pct","Humedad de grano medida en la misma muestra de masa y área.","% wet basis","number","Grain moisture meter or laboratory result; include calibration/evidence reference.")
    ],
    controlPoints:[
      control("harvest_sample_chain","producer","La masa, el área y la humedad deben compartir el mismo identificador de muestra y la misma fecha de muestreo."),
      control("grain_moisture_instrument","professional_reviewer","Conservar evidencia del equipo, calibración o método de laboratorio y unidad de humedad.")
    ]
  }
];

const weatherForecastPathway = {
  pathwayId:"meteorological_forecast_monitoring",
  activityCode:"meteorological_forecast_monitoring",
  displayName:"Pronóstico meteorológico separado de mediciones de campo",
  systemRefs:[weatherSystem.systemId],
  participantRoles:["producer","professional_reviewer"],
  dataClasses:["operational_metric","geospatial_location"],
  criticality:"medium",
  expectedIntervalMinutes:360,
  metrics:[
    metric("weather_forecast_air_temperature_c","Temperatura del aire pronosticada para validAt.","degC","number","MET Norway Locationforecast instant.details.air_temperature; classification forecast."),
    metric("weather_forecast_relative_humidity_pct","Humedad relativa pronosticada para validAt.","%","number","MET Norway Locationforecast instant.details.relative_humidity; classification forecast."),
    metric("weather_forecast_wind_speed_mps","Velocidad del viento pronosticada para validAt.","m/s","number","MET Norway Locationforecast instant.details.wind_speed; classification forecast."),
    metric("weather_forecast_precipitation_next_1h_mm","Precipitación pronosticada para la siguiente hora.","mm","number","MET Norway Locationforecast next_1_hours.details.precipitation_amount; forecast-only."),
    metric("weather_forecast_precipitation_probability_next_1h_pct","Probabilidad pronosticada de precipitación para la siguiente hora.","%","number","MET Norway Locationforecast next_1_hours probability field; forecast-only.")
  ],
  controlPoints:[
    control("weather_forecast_temporal_separation","producer","Preservar issued_at y validAt; nunca convertir un pronóstico en observación ni usarlo como ETo medida."),
    control("weather_forecast_provider_limits","professional_reviewer","Mantener User-Agent identificable, atribución CC BY 4.0, caché y límite mínimo de tres horas por consulta idéntica.")
  ]
};

const livestockPathways = [
  {
    pathwayId:"livestock_cycle_monitoring",
    activityCode:"livestock_cycle_monitoring",
    displayName:"Seguimiento de crecimiento de cohorte bovina",
    systemRefs:[livestockSystem.systemId],
    participantRoles:["producer","warehouse_operator"],
    dataClasses:["operational_metric","inventory_availability"],
    criticality:"high",
    expectedIntervalMinutes:10080,
    metrics:[
      metric("bovine_growth_cohort_id","Identificador estable de la cohorte o lote usada para medir crecimiento.","cohort_ref","text","Use the same owner-maintained cohort identifier for start and end measurements."),
      metric("bovine_start_weight_kg","Peso vivo promedio inicial de la cohorte, medido.","kg live weight","number","Weigh the same defined cohort on the identified scale and protocol."),
      metric("bovine_end_weight_kg","Peso vivo promedio final de la cohorte, medido.","kg live weight","number","Weigh the same defined cohort on the same scale and protocol."),
      metric("bovine_start_scale_id","Identificador del equipo de pesaje usado al inicio.","scale_ref","text","Use equipment ID from the scale register."),
      metric("bovine_end_scale_id","Identificador del equipo de pesaje usado al final.","scale_ref","text","Must equal the start scale ID for directly comparable weights."),
      metric("bovine_start_weighing_protocol","Condición protocolaria del pesaje inicial.","protocol_code","category","Select the exact weighing condition used.", "high", ["as_fed","pre_feed","shrunk"]),
      metric("bovine_end_weighing_protocol","Condición protocolaria del pesaje final.","protocol_code","category","Must equal the start weighing protocol.", "high", ["as_fed","pre_feed","shrunk"])
    ],
    controlPoints:[
      control("bovine_cohort_identity","producer","Mantener composición, entradas, salidas y bajas de la cohorte trazables entre pesajes."),
      control("bovine_weight_comparability","professional_reviewer","No comparar peso inicial reducido con peso final lleno ni escalas/protocolos distintos.")
    ]
  },
  {
    pathwayId:"livestock_feed_efficiency",
    activityCode:"livestock_feed_efficiency",
    displayName:"Consumo de alimento y eficiencia de conversión de cohorte bovina",
    systemRefs:[livestockSystem.systemId],
    participantRoles:["producer","professional_reviewer"],
    dataClasses:["operational_metric"],
    criticality:"high",
    expectedIntervalMinutes:1440,
    metrics:[
      metric("bovine_feed_cohort_id","Identificador de cohorte a la que pertenece el consumo de alimento.","cohort_ref","text","Must match the cohort used for start/end live-weight observations."),
      metric("bovine_feed_offered_kg_as_fed","Alimento total ofrecido a la cohorte durante el periodo.","kg as-fed","number","Aggregate weigh-back of feed offered across the stated period."),
      metric("bovine_feed_refused_kg_as_fed","Alimento total rechazado o no consumido en el mismo periodo.","kg as-fed","number","Aggregate refusals in the same cohort and period; use the same feed basis."),
      metric("bovine_feed_dry_matter_fraction","Fracción de materia seca del alimento o dieta del periodo.","fraction","number","Laboratory analysis or documented feed assay; enter 0–1, not percent."),
      metric("bovine_animal_days","Suma exacta de animales presentes por día durante el periodo.","animal_days","number","Sum daily head counts; do not approximate as opening stock times days when entries/exits occur."),
      metric("bovine_deaths_count","Número de muertes registradas en la cohorte durante el mismo periodo.","head","number","Owner-maintained animal event record; never infer a cause of death.")
    ],
    controlPoints:[
      control("feed_balance_period","producer","Feed offered, refusals, dry matter, animal-days and deaths must cover the identical cohort and period."),
      control("dry_matter_evidence","professional_reviewer","Use documented dry-matter analysis; wet/as-fed mass is not dry-matter intake.")
    ]
  }
];

const BLUEPRINTS = Object.freeze({
  crop_production: {
    schemaVersion:1,
    agentId:"crop_production",
    serviceId:"agro_crop_production_monitoring",
    serviceVersion:1,
    lifecycleStatus:"catalog_only",
    runtimeGrantable:false,
    system:cropSystem,
    supportingSystems:[weatherSystem],
    pathways:[...cropPathways,weatherForecastPathway],
    supportedCalculations:["maize_stand_density_plants_ha","maize_grain_yield_kg_ha_at_14pct","maize_standard_crop_evapotranspiration_mm_day"]
  },
  livestock_operations: {
    schemaVersion:1,
    agentId:"livestock_operations",
    serviceId:"agro_livestock_cycle_monitoring",
    serviceVersion:1,
    lifecycleStatus:"catalog_only",
    runtimeGrantable:false,
    system:livestockSystem,
    pathways:livestockPathways,
    supportedCalculations:["bovine_average_daily_gain_kg_day","bovine_feed_to_gain_kg_dm_per_kg_gain","bovine_mortality_per_1000_animal_days"]
  }
});

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}
function safeBaseline(baseline, specialtyId) {
  if (!baseline || typeof baseline !== "object" || Array.isArray(baseline)) fail("PRODUCTION_BASELINE_REQUIRED","Se requiere un baseline de operación.");
  validateOperatingSystemBaseline(baseline);
  if (!["approved","monitoring"].includes(baseline.status) || baseline.monitoringConsent?.status !== "granted") {
    fail("PRODUCTION_MONITORING_NOT_AUTHORIZED","El baseline no está aprobado o el consentimiento de monitoreo no está vigente.");
  }
  if (specialtyId === "crop_production" && !baseline.pathways.some(item=>BLUEPRINTS.crop_production.pathways.some(p=>p.pathwayId===item.pathwayId))) {
    fail("CROP_PATHWAY_NOT_REGISTERED","El baseline no contiene un pathway de producción agrícola registrado.");
  }
  if (specialtyId === "livestock_operations" && !baseline.pathways.some(item=>BLUEPRINTS.livestock_operations.pathways.some(p=>p.pathwayId===item.pathwayId))) {
    fail("LIVESTOCK_PATHWAY_NOT_REGISTERED","El baseline no contiene un pathway pecuario registrado.");
  }
  return baseline;
}
function allReadings(observations, pathwayIds, systemId, baseline) {
  return (Array.isArray(observations)?observations:[])
    .filter(observation =>
      observation
      && observation.tenantId===baseline.tenantId
      && observation.baselineId===baseline.baselineId
      && Number(observation.baselineVersion)===Number(baseline.version)
      && (Array.isArray(systemId) ? systemId.includes(observation.systemId) : observation.systemId===systemId)
      && pathwayIds.includes(observation.pathwayId)
      && observation.healthStatus==="healthy"
      && Number(observation.dataCompletenessPercent)>=baseline.monitoringPolicy.minimumDataCompletenessPercent
      && Number(observation.sourceAvailabilityPercent)>=baseline.monitoringPolicy.minimumSourceAvailabilityPercent
    )
    .flatMap(observation=>(Array.isArray(observation.metrics)?observation.metrics:[]).map(metric=>({
      ...metric,
      observationId:observation.observationId,
      pathwayId:observation.pathwayId,
      systemId:observation.systemId,
      sourceRef:observation.sourceRef,
      temporalKind:observation.temporalKind || "observed",
      validAt:observation.validAt || null,
      recordedAt:observation.recordedAt,
      observedAt:metric.observedAt || observation.observedAt,
      observationEvidenceRefs:observation.evidenceRefs || []
    })));
}
function evidenceToken(reading, prefix) {
  return (reading.evidenceRefs || []).find(ref=>typeof ref==="string"&&ref.startsWith(prefix)) || null;
}
function latestReadingsByMetric(readings) {
  const map = new Map();
  for (const reading of readings) {
    const current=map.get(reading.metricId);
    if (!current
      || Date.parse(reading.observedAt)>Date.parse(current.observedAt)
      || (Date.parse(reading.observedAt)===Date.parse(current.observedAt)
        && Date.parse(reading.recordedAt || 0)>Date.parse(current.recordedAt || 0))) {
      map.set(reading.metricId,reading);
    }
  }
  return map;
}
function commonEvidenceGroup(readings, metricIds, prefix) {
  const byId=new Map();
  for (const metricId of metricIds) {
    const candidates=readings.filter(reading=>reading.metricId===metricId && evidenceToken(reading,prefix));
    byId.set(metricId,candidates);
  }
  const candidateTokens=[...new Set([...byId.values()].flat().map(reading=>evidenceToken(reading,prefix)))];
  const valid=[];
  for (const token of candidateTokens) {
    const selected={};
    let complete=true;
    for (const metricId of metricIds) {
      const reading=byId.get(metricId).filter(item=>evidenceToken(item,prefix)===token)
        .sort((a,b)=>{
          const observedDelta=Date.parse(b.observedAt)-Date.parse(a.observedAt);
          return observedDelta || Date.parse(b.recordedAt || 0)-Date.parse(a.recordedAt || 0);
        })[0];
      if (!reading) {complete=false;break;}
      selected[metricId]=reading;
    }
    if (complete) valid.push({token,selected,latestAt:Math.max(...Object.values(selected).map(item=>Date.parse(item.observedAt)))});
  }
  valid.sort((a,b)=>b.latestAt-a.latestAt);
  return valid[0] || null;
}
function numericReading(reading, metricId, classification = "observed") {
  if (!reading || typeof reading.value!=="number" || !Number.isFinite(reading.value)) return null;
  if (classification && reading.classification!==classification) return null;
  return reading.value;
}
function categoryReading(reading, metricId, classification = "observed") {
  if (!reading || typeof reading.value!=="string") return null;
  if (classification && reading.classification!==classification) return null;
  return reading.value;
}
function resultBase(specialtyId, baseline, status, extras = {}) {
  return {
    schemaVersion:1,
    specialtyId,
    tenantId:baseline.tenantId,
    locationId:baseline.locationId,
    baselineId:baseline.baselineId,
    baselineVersion:baseline.version,
    status,
    actionLevel:"L1",
    executableActions:[],
    businessSideEffects:false,
    crossTenantAccess:false,
    generatedAt:new Date().toISOString(),
    methodReferences:METHOD_REFERENCES.map(({referenceId,authority,title,url})=>({referenceId,authority,title,url})),
    ...extras
  };
}

/** Crop methods return measurements and deterministic ratios, never a yield forecast. */
export function evaluateMaizeProductionPathway({baseline,observations}={}) {
  baseline=safeBaseline(baseline,"crop_production");
  const system=baseline.systems.find(item=>item.systemId===cropSystem.systemId);
  const weatherBaselineSystem=baseline.systems.find(item=>item.systemId===weatherSystem.systemId);
  const hasConfirmedWeatherSite=(baseline.weatherSites || []).length>0
    &&weatherBaselineSystem
    &&["owner_confirmed","connected","degraded"].includes(weatherBaselineSystem.connectionStatus);
  const readingSystemIds=[cropSystem.systemId,...(hasConfirmedWeatherSite?[weatherSystem.systemId]:[])];
  const readings=allReadings(observations,cropPathways.map(item=>item.pathwayId),readingSystemIds,baseline);
  const pathwayIds=cropPathways.map(item=>item.pathwayId);
  const latest=latestReadingsByMetric(readings);
  const calculated=[];
  const missingInformation=[];
  const limitations=[
    "El catálogo y las fórmulas no verifican físicamente la parcela, el conteo, la masa ni la identidad del instrumento.",
    "La densidad de plantas y el rendimiento muestreado son estimaciones de la muestra; no se extrapolan como una predicción validada de toda la parcela sin diseño de muestreo representativo.",
    "El rendimiento a 14% es una normalización de humedad, no un pronóstico de cosecha ni una garantía comercial."
  ];

  const stageReading=latest.get("maize_phenological_stage");
  const stage=categoryReading(stageReading,"maize_phenological_stage");
  if (stage) calculated.push({
    metricId:"maize_phenological_stage",
    value:stage,
    unit:"stage_code",
    observedAt:stageReading.observedAt,
    evidenceRefs:stageReading.evidenceRefs,
    calculationCode:"FIELD_SCOUTING_OBSERVATION"
  });
  else missingInformation.push("Etapa fenológica de maíz observada por inspección de campo y con evidencia.");

  const standGroup=commonEvidenceGroup(readings,["maize_stand_count_plants","maize_stand_sample_area_m2"],"sample:");
  if (standGroup) {
    const count=numericReading(standGroup.selected.maize_stand_count_plants,"maize_stand_count_plants");
    const area=numericReading(standGroup.selected.maize_stand_sample_area_m2,"maize_stand_sample_area_m2");
    if (count!==null&&area!==null&&Number.isInteger(count)&&count>0&&area>0) {
      calculated.push({
        metricId:"maize_stand_density_plants_ha",
        value:count/area*10000,
        unit:"plants/ha",
        observedAt:new Date(standGroup.latestAt).toISOString(),
        evidenceRefs:[standGroup.token,...new Set(Object.values(standGroup.selected).flatMap(item=>item.evidenceRefs||[]))],
        calculationCode:"PLANTS_COUNT_DIVIDED_BY_SAMPLE_AREA_TIMES_10000",
        inputMetricIds:["maize_stand_count_plants","maize_stand_sample_area_m2"]
      });
    } else missingInformation.push("Conteo de plantas y área de muestra positiva, medidos en el mismo sampleRef.");
  } else missingInformation.push("Muestra emparejada: plantas vivas contadas y área exacta (evidenceRef sample:...).");

  const harvestGroup=commonEvidenceGroup(readings,[
    "maize_grain_mass_kg","maize_harvest_sample_area_m2","maize_grain_moisture_pct"
  ],"harvest_sample:");
  if (harvestGroup) {
    const mass=numericReading(harvestGroup.selected.maize_grain_mass_kg,"maize_grain_mass_kg");
    const area=numericReading(harvestGroup.selected.maize_harvest_sample_area_m2,"maize_harvest_sample_area_m2");
    const moisture=numericReading(harvestGroup.selected.maize_grain_moisture_pct,"maize_grain_moisture_pct");
    if (mass!==null&&area!==null&&moisture!==null&&mass>=0&&area>0&&moisture>=0&&moisture<100) {
      const dryGrainKg=mass*(1-moisture/100);
      const grainAt14PctKg=dryGrainKg/0.86;
      calculated.push({
        metricId:"maize_grain_yield_kg_ha_at_14pct",
        value:grainAt14PctKg/area*10000,
        unit:"kg/ha at 14% moisture",
        observedAt:new Date(harvestGroup.latestAt).toISOString(),
        evidenceRefs:[harvestGroup.token,...new Set(Object.values(harvestGroup.selected).flatMap(item=>item.evidenceRefs||[]))],
        calculationCode:"WET_GRAIN_MASS_TIMES_DRY_MATTER_FRACTION_DIVIDED_BY_0_86_AND_SAMPLE_AREA",
        inputMetricIds:["maize_grain_mass_kg","maize_harvest_sample_area_m2","maize_grain_moisture_pct"],
        normalizedMoisturePct:14
      });
    } else missingInformation.push("Masa neta de grano, área cosechada y humedad válida de la misma muestra harvest_sample:.");
  } else missingInformation.push("Muestra de cosecha emparejada: masa neta de grano, área y humedad en el mismo harvest_sample:.");

  const waterGroup=commonEvidenceGroup(readings,[
    "maize_reference_et0_mm_day","maize_crop_coefficient_kc","maize_kc_stage_code"
  ],"climate_day:");
  if (waterGroup) {
    const et0Reading=waterGroup.selected.maize_reference_et0_mm_day;
    const et0=numericReading(et0Reading,"maize_reference_et0_mm_day",null);
    const et0SourceKindAllowed=et0Reading.classification==="observed"
      ||(et0Reading.classification==="derived"&&et0Reading.temporalKind==="modelled");
    const kc=numericReading(waterGroup.selected.maize_crop_coefficient_kc,"maize_crop_coefficient_kc","documented");
    const kcStage=categoryReading(waterGroup.selected.maize_kc_stage_code,"maize_kc_stage_code","documented");
    const et0Refs=waterGroup.selected.maize_reference_et0_mm_day.evidenceRefs||[];
    const stageRefs=waterGroup.selected.maize_crop_coefficient_kc.evidenceRefs||[];
    const hasEt0Source=et0Refs.some(ref=>ref.startsWith("source:"));
    const hasKcSource=stageRefs.some(ref=>ref.startsWith("source:"));
    const hasProfile=stageRefs.some(ref=>ref.startsWith("kc_profile:"));
    const climateTimestamp=waterGroup.latestAt;
    const stageFreshnessMs=baseline.monitoringPolicy.freshnessSloMinutes*60*1000;
    const climateStageReading=readings
      .filter(item=>item.metricId==="maize_phenological_stage"
        &&item.classification==="observed"
        &&Date.parse(item.observedAt)<=climateTimestamp
        &&climateTimestamp-Date.parse(item.observedAt)<=stageFreshnessMs)
      .sort((a,b)=>{
        const observedDelta=Date.parse(b.observedAt)-Date.parse(a.observedAt);
        return observedDelta || Date.parse(b.recordedAt || 0)-Date.parse(a.recordedAt || 0);
      })[0] || null;
    const climateStage=categoryReading(climateStageReading,"maize_phenological_stage");
    const stageAgeMs=climateStageReading
      ?climateTimestamp-Date.parse(climateStageReading.observedAt)
      :Number.POSITIVE_INFINITY;
    const stageAligned=!!climateStage&&!!kcStage&&kcStage===climateStage
      &&stageAgeMs>=0&&stageAgeMs<=stageFreshnessMs;
    if (et0!==null&&et0SourceKindAllowed&&kc!==null&&kcStage&&et0>=0&&et0<=20&&kc>0&&kc<=2.5
      &&hasEt0Source&&hasKcSource&&hasProfile&&stageAligned) {
      calculated.push({
        metricId:"maize_standard_crop_evapotranspiration_mm_day",
        value:et0*kc,
        unit:"mm/day",
        observedAt:new Date(waterGroup.latestAt).toISOString(),
        evidenceRefs:[waterGroup.token,...new Set([
          ...Object.values(waterGroup.selected).flatMap(item=>item.evidenceRefs||[]),
          ...(climateStageReading?.evidenceRefs || [])
        ])],
        calculationCode:"ETC_STANDARD_EQUALS_KC_TIMES_FAO56_ETO",
        inputMetricIds:["maize_reference_et0_mm_day","maize_crop_coefficient_kc","maize_kc_stage_code","maize_phenological_stage"],
        kcStageCode:kcStage,
        fieldObservedStageCode:climateStage,
        meteorologicalInputKind:et0Reading.temporalKind || "observed",
        interpretation:"ETc bajo condiciones estándar; no es ET real, estrés hídrico ni lámina neta de riego. Si ETo proviene de NASA POWER, representa una estimación derivada de una cuadrícula regional, no un sensor en la parcela."
      });
    } else missingInformation.push("ETo con fuente, Kc documentado, perfil Kc versionado y etapa fenológica observada coincidente y vigente deben compartir el climate_day:.");
  } else missingInformation.push("ETo, Kc y etapa del Kc vinculados al mismo climate_day:.");

  const systemConnected=system&&["connected","owner_confirmed","degraded"].includes(system.connectionStatus);
  if (!systemConnected) limitations.push("El sistema nativo no está confirmado/conectado en el baseline; los resultados son históricos o de captura manual, no monitoreo automático.");
  if (calculated.length===0) missingInformation.push("Aún no hay un conjunto de mediciones con evidencia suficiente para calcular métricas del ciclo.");
  const status=calculated.length===0?"insufficient":missingInformation.length===0?"complete":"partial";
  return resultBase("crop_production",baseline,status,{
    processPathways:pathwayIds,
    calculations:calculated,
    missingInformation,
    limitations,
    predictionEnabled:false,
    runtimeGrantable:false
  });
}

/** Bovine cohort metrics require matched periods, animal-days and comparable weight protocols. */
export function evaluateBovineProductionPathway({baseline,observations}={}) {
  baseline=safeBaseline(baseline,"livestock_operations");
  const readings=allReadings(observations,livestockPathways.map(item=>item.pathwayId),livestockSystem.systemId,baseline);
  const calculated=[];
  const missingInformation=[];
  const limitations=[
    "El F:G se calcula con materia seca y animal-días de la misma cohorte/periodo; no uses masa as-fed como si fuera materia seca.",
    "El peso vivo puede variar por llenado digestivo. Solo se compara cuando la báscula y el protocolo inicial/final coinciden.",
    "Los resultados no diagnostican enfermedad, prescriben dietas ni establecen metas universales de ganancia para todas las razas o etapas."
  ];

  const weightGroup=commonEvidenceGroup(readings,[
    "bovine_growth_cohort_id","bovine_start_weight_kg","bovine_end_weight_kg",
    "bovine_start_scale_id","bovine_end_scale_id",
    "bovine_start_weighing_protocol","bovine_end_weighing_protocol"
  ],"period:");
  let cohort=null;
  let adg=null;
  let weightDays=null;
  if (weightGroup) {
    const selected=weightGroup.selected;
    cohort=selected.bovine_growth_cohort_id.value;
    const sameCohort=Object.values(selected).every(item=>(item.evidenceRefs||[]).some(ref=>ref==="cohort:"+cohort));
    const start=numericReading(selected.bovine_start_weight_kg,"bovine_start_weight_kg");
    const end=numericReading(selected.bovine_end_weight_kg,"bovine_end_weight_kg");
    const startScale=selected.bovine_start_scale_id.value;
    const endScale=selected.bovine_end_scale_id.value;
    const startProtocol=selected.bovine_start_weighing_protocol.value;
    const endProtocol=selected.bovine_end_weighing_protocol.value;
    const startTime=Date.parse(selected.bovine_start_weight_kg.observedAt);
    const endTime=Date.parse(selected.bovine_end_weight_kg.observedAt);
    weightDays=(endTime-startTime)/DAY_MS;
    const protocolsMatch=typeof startProtocol==="string"&&startProtocol===endProtocol&&startProtocol!=="unknown";
    const scalesMatch=typeof startScale==="string"&&startScale.length>0&&startScale===endScale;
    if (sameCohort&&start!==null&&end!==null&&start>0&&end>=0&&endTime>startTime&&protocolsMatch&&scalesMatch) {
      adg=(end-start)/weightDays;
      calculated.push({
        metricId:"bovine_average_daily_gain_kg_day",
        value:adg,
        unit:"kg live weight/head/day",
        observedAt:new Date(endTime).toISOString(),
        evidenceRefs:[weightGroup.token,...new Set(Object.values(selected).flatMap(item=>item.evidenceRefs||[]))],
        calculationCode:"ENDING_COHORT_AVERAGE_WEIGHT_MINUS_STARTING_COHORT_AVERAGE_WEIGHT_DIVIDED_BY_ELAPSED_DAYS",
        inputMetricIds:["bovine_start_weight_kg","bovine_end_weight_kg"],
        cohortId:cohort,
        elapsedDays:weightDays,
        weighingProtocol:startProtocol,
        scaleId:startScale
      });
    } else {
      missingInformation.push("ADG requiere la misma cohorte, misma báscula, mismo protocolo de pesaje y dos pesos con timestamps distintos.");
      adg=null;
    }
  } else missingInformation.push("Pesos inicial/final, cohorte, báscula y protocolo deben compartir un evidenceRef period: y un cohort:.");

  const feedGroup=commonEvidenceGroup(readings,[
    "bovine_feed_cohort_id","bovine_feed_offered_kg_as_fed","bovine_feed_refused_kg_as_fed",
    "bovine_feed_dry_matter_fraction","bovine_animal_days","bovine_deaths_count"
  ],"period:");
  if (feedGroup) {
    const selected=feedGroup.selected;
    const feedCohort=selected.bovine_feed_cohort_id.value;
    const sameCohort=Object.values(selected).every(item=>(item.evidenceRefs||[]).some(ref=>ref==="cohort:"+feedCohort));
    const offered=numericReading(selected.bovine_feed_offered_kg_as_fed,"bovine_feed_offered_kg_as_fed");
    const refused=numericReading(selected.bovine_feed_refused_kg_as_fed,"bovine_feed_refused_kg_as_fed");
    const dmFraction=numericReading(selected.bovine_feed_dry_matter_fraction,"bovine_feed_dry_matter_fraction","documented");
    const animalDays=numericReading(selected.bovine_animal_days,"bovine_animal_days");
    const deaths=numericReading(selected.bovine_deaths_count,"bovine_deaths_count");
    if (!sameCohort || (cohort&&feedCohort!==cohort)) {
      missingInformation.push("Los registros de alimento y pesajes no pertenecen a la misma cohorte.");
    } else if (weightGroup && feedGroup.token!==weightGroup.token) {
      missingInformation.push("El balance de alimento y los pesajes no cubren el mismo periodo.");
    } else if (offered!==null&&refused!==null&&dmFraction!==null&&animalDays!==null&&deaths!==null
      &&offered>=refused&&refused>=0&&dmFraction>0&&dmFraction<=1&&animalDays>0
      &&Number.isInteger(deaths)&&deaths>=0) {
      const consumedDryMatterKg=(offered-refused)*dmFraction;
      const dmiKgPerHeadDay=consumedDryMatterKg/animalDays;
      calculated.push({
        metricId:"bovine_dry_matter_intake_kg_head_day",
        value:dmiKgPerHeadDay,
        unit:"kg DM/head/day",
        observedAt:new Date(feedGroup.latestAt).toISOString(),
        evidenceRefs:[feedGroup.token,...new Set(Object.values(selected).flatMap(item=>item.evidenceRefs||[]))],
        calculationCode:"OFFERED_MINUS_REFUSED_TIMES_DRY_MATTER_FRACTION_DIVIDED_BY_ANIMAL_DAYS",
        inputMetricIds:["bovine_feed_offered_kg_as_fed","bovine_feed_refused_kg_as_fed","bovine_feed_dry_matter_fraction","bovine_animal_days"]
      });
      calculated.push({
        metricId:"bovine_mortality_per_1000_animal_days",
        value:deaths/animalDays*1000,
        unit:"deaths/1000 animal-days",
        observedAt:new Date(feedGroup.latestAt).toISOString(),
        evidenceRefs:[feedGroup.token,...new Set(Object.values(selected).flatMap(item=>item.evidenceRefs||[]))],
        calculationCode:"DEATHS_DIVIDED_BY_ANIMAL_DAYS_TIMES_1000",
        inputMetricIds:["bovine_deaths_count","bovine_animal_days"]
      });
      if (adg!==null&&adg>0&&cohort===feedCohort) {
        calculated.push({
          metricId:"bovine_feed_to_gain_kg_dm_per_kg_gain",
          value:dmiKgPerHeadDay/adg,
          unit:"kg DM/kg live-weight gain",
          observedAt:new Date(Math.max(feedGroup.latestAt,weightGroup?.latestAt||0)).toISOString(),
          evidenceRefs:[feedGroup.token,weightGroup.token,...new Set([...Object.values(selected).flatMap(item=>item.evidenceRefs||[]),...Object.values(weightGroup.selected).flatMap(item=>item.evidenceRefs||[])])],
          calculationCode:"DRY_MATTER_INTAKE_PER_HEAD_DAY_DIVIDED_BY_AVERAGE_DAILY_GAIN",
          inputMetricIds:["bovine_feed_offered_kg_as_fed","bovine_feed_refused_kg_as_fed","bovine_feed_dry_matter_fraction","bovine_animal_days","bovine_start_weight_kg","bovine_end_weight_kg"]
        });
      } else {
        missingInformation.push("El índice feed-to-gain requiere ADG positivo de la misma cohorte y periodo.");
      }
    } else {
      missingInformation.push("El periodo debe tener ofrecido, rechazo, materia seca documentada (0–1), animal-días exactos y muertes registradas.");
    }
  } else missingInformation.push("Los registros de alimento, materia seca, animal-días y muertes deben compartir period: y cohort:.");

  const status=calculated.length===0?"insufficient":missingInformation.length===0?"complete":"partial";
  return resultBase("livestock_operations",baseline,status,{
    processPathways:livestockPathways.map(item=>item.pathwayId),
    calculations:calculated,
    missingInformation,
    limitations,
    predictionEnabled:false,
    runtimeGrantable:false
  });
}

export function getProductionPathwayBlueprints() {
  return clone(BLUEPRINTS);
}

export function getProductionMethodReferences() {
  return clone(METHOD_REFERENCES);
}

export function calculateMaizeGrainYieldAt14Pct({grainMassKg,sampleAreaM2,grainMoisturePct}={}) {
  finite(grainMassKg,"grainMassKg",0);
  finite(sampleAreaM2,"sampleAreaM2",Number.MIN_VALUE);
  finite(grainMoisturePct,"grainMoisturePct",0,99.999);
  const dryMatterMassKg=grainMassKg*(1-grainMoisturePct/100);
  const massAt14PctKg=dryMatterMassKg/0.86;
  return {
    value:massAt14PctKg/sampleAreaM2*10000,
    unit:"kg/ha at 14% moisture",
    calculationCode:"WET_GRAIN_MASS_TIMES_DRY_MATTER_FRACTION_DIVIDED_BY_0_86_AND_SAMPLE_AREA",
    targetMoisturePct:14
  };
}

export function calculateFao56ReferenceEt0({
  netRadiationMjM2Day,soilHeatFluxMjM2Day,meanTemperatureC,windSpeed2mMps,
  saturationVaporPressureKpa,actualVaporPressureKpa,
  slopeSaturationVaporPressureCurveKpaC,psychrometricConstantKpaC
}={}) {
  const rn=finite(netRadiationMjM2Day,"netRadiationMjM2Day",-100,100);
  const g=finite(soilHeatFluxMjM2Day,"soilHeatFluxMjM2Day",-100,100);
  const t=finite(meanTemperatureC,"meanTemperatureC",-80,60);
  const u2=finite(windSpeed2mMps,"windSpeed2mMps",0,50);
  const es=finite(saturationVaporPressureKpa,"saturationVaporPressureKpa",0,20);
  const ea=finite(actualVaporPressureKpa,"actualVaporPressureKpa",0,20);
  const delta=finite(slopeSaturationVaporPressureCurveKpaC,"slopeSaturationVaporPressureCurveKpaC",0,5);
  const gamma=finite(psychrometricConstantKpaC,"psychrometricConstantKpaC",0,2);
  if(ea>es) fail("ACTUAL_VAPOR_PRESSURE_EXCEEDS_SATURATION","La presión real de vapor no puede exceder la presión de saturación en este cálculo.");
  if(t+273<=0) fail("INVALID_MEAN_TEMPERATURE","La temperatura media absoluta debe ser positiva.");
  const numerator=0.408*delta*(rn-g)+gamma*(900/(t+273))*u2*(es-ea);
  const denominator=delta+gamma*(1+0.34*u2);
  if(denominator<=0) fail("INVALID_ET0_DENOMINATOR","Los parámetros meteorológicos no producen un denominador FAO-56 positivo.");
  const et0=Math.max(0,numerator/denominator);
  return {
    value:et0,
    unit:"mm/day",
    calculationCode:"FAO56_PENMAN_MONTEITH_DAILY",
    methodReferenceId:"FAO56_PM_ET0",
    inputs:{
      netRadiationMjM2Day:rn,soilHeatFluxMjM2Day:g,meanTemperatureC:t,windSpeed2mMps:u2,
      saturationVaporPressureKpa:es,actualVaporPressureKpa:ea,
      slopeSaturationVaporPressureCurveKpaC:delta,psychrometricConstantKpaC:gamma
    }
  };
}

export function calculateMaizeStandardCropEtc({referenceEt0MmDay,cropCoefficientKc}={}) {
  const et0=finite(referenceEt0MmDay,"referenceEt0MmDay",0,20);
  const kc=finite(cropCoefficientKc,"cropCoefficientKc",Number.MIN_VALUE,2.5);
  return {
    value:et0*kc,
    unit:"mm/day",
    calculationCode:"ETC_STANDARD_EQUALS_KC_TIMES_FAO56_ETO",
    methodReferenceId:"FAO56_KC_ETC",
    interpretation:"ETc bajo condiciones estándar. No representa ET real, estrés hídrico ni la lámina neta de riego."
  };
}
