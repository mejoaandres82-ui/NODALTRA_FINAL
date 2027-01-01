const freeze = value => {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) freeze(child);
  }
  return value;
};

const SOURCE_CATALOG = freeze([
  { sourceId:"siap_siacon_agricultural_annual", sourceScope:"platform_reference", sourceCode:"SIAP_SIACON", name:"SIAP / SIACON — series agrícolas históricas", publisher:"Servicio de Información Agroalimentaria y Pesquera (SIAP), Secretaría de Agricultura", dataset:"Series oficiales históricas y agregados de producción agrícola; no equivale a inventario de una unidad productiva", sourceUrl:"https://www.gob.mx/agricultura/dgsiap/acciones-y-programas/produccion-agricola-404122", official:true, status:"partial_reference_loaded", domain:"production", integrationMode:"file_ingest", systemType:"government_portal", authMode:"public_download", cadence:"annual", temporalResolution:"annual", geographicResolution:["municipal","state","national"], countryCoverage:["MX"], applicableActivities:["crop_production","wholesale_sale"], dataClasses:["operational_metric","product_catalog"], variables:["planted_area","harvested_area","damaged_area","production","yield","average_rural_price","production_value"], limitations:["Los indicadores 2025 preexistentes son snapshots parciales, no una ingestión completa de la serie municipal. La nueva carga municipal SIAP 2003–2025 vive en una fuente separada."], priority:1 },
  { sourceId:"siap_agricultural_municipal", sourceScope:"platform_reference", sourceCode:"SIAP_AGRICOLA_MUNI", name:"SIAP — cierre municipal de producción agrícola", publisher:"Servicio de Información Agroalimentaria y Pesquera (SIAP), Secretaría de Agricultura", dataset:"Cifras definitivas municipales 2003–2025 por cultivo, variedad, ciclo, modalidad hídrica y unidad", sourceUrl:"https://nube.agricultura.gob.mx/datosAbiertos/Agricola.php", downloadUrl:"https://nube.agricultura.gob.mx/index.php?ANIO=2025&view=10AE434F-A2158368-A120BC5A-EDF4AFAA", coveragePeriod:"2003-2025", official:true, status:"ingestion_pipeline_ready", domain:"production", integrationMode:"file_ingest", systemType:"government_portal", authMode:"public_download", cadence:"annual", temporalResolution:"annual", geographicResolution:["municipal","state","district"], countryCoverage:["MX"], applicableActivities:["crop_production","wholesale_sale"], dataClasses:["operational_metric","product_catalog"], variables:["crop","variety","agricultural_year","cycle","irrigation_modality","sown_area_ha","harvested_area_ha","damaged_area_ha","production_volume","yield_per_ha","average_rural_price","production_value_mxn"], limitations:["Cierre anual histórico; no representa existencias actuales, disponibilidad de lote ni una cotización ejecutable. La PMR conserva unidad comercial fuente y Valor se normaliza desde miles de MXN."], priority:1 },
  { sourceId:"siap_livestock_municipal_annual", sourceScope:"platform_reference", sourceCode:"SIAP_PECUARIO_MUNI", name:"SIAP — cierre pecuario municipal", publisher:"SIAP, Secretaría de Agricultura", dataset:"Cierre anual municipal de producción pecuaria", sourceUrl:"https://nube.agricultura.gob.mx/datosAbiertos/Pecuario.php", official:true, status:"ingestion_pipeline_ready", domain:"production", integrationMode:"file_ingest", systemType:"government_portal", authMode:"public_download", cadence:"annual", temporalResolution:"annual", geographicResolution:["municipal","state","national"], countryCoverage:["MX"], applicableActivities:["livestock_production","wholesale_sale"], dataClasses:["operational_metric","product_catalog"], variables:["species","product","production_volume","average_rural_price","production_value","slaughtered_animals","weight"], limitations:["Referencia histórica anual; no sustituye registros de hato, animales o lotes."], priority:1 },
  { sourceId:"nasa_power_daily", name:"NASA POWER — meteorología diaria de punto", publisher:"NASA Langley Research Center / POWER", dataset:"Daily gridded meteorological parameters", sourceUrl:"https://power.larc.nasa.gov/docs/services/api/temporal/daily/", official:true, status:"integrated", domain:"weather", integrationMode:"public_api_read", systemType:"government_portal", authMode:"public_no_key", cadence:"daily", temporalResolution:"daily", geographicResolution:["gridded_point"], countryCoverage:["*"], applicableActivities:["crop_production","livestock_production"], dataClasses:["operational_metric","geospatial_location"], variables:["air_temperature","dew_point","relative_humidity","wind_speed","solar_radiation","precipitation","reference_eto"], limitations:["Datos modelados/grillados; no equivalen a estación meteorológica ni sensor de suelo."], priority:1 },
  { sourceId:"met_norway_locationforecast", name:"MET Norway — pronóstico por ubicación", publisher:"Norwegian Meteorological Institute", dataset:"Locationforecast compact forecast time series", sourceUrl:"https://api.met.no/weatherapi/locationforecast/2.0/documentation", official:true, status:"integrated", domain:"weather", integrationMode:"public_api_read", systemType:"government_portal", authMode:"identified_user_agent", cadence:"five_hours", temporalResolution:"hourly_to_six_hourly", geographicResolution:["coordinate"], countryCoverage:["*"], applicableActivities:["crop_production","livestock_production"], dataClasses:["operational_metric","geospatial_location"], variables:["air_temperature","relative_humidity","wind_speed","precipitation","forecast_issue_time","forecast_valid_time"], limitations:["Pronóstico, nunca reclasificado como observación; requiere User-Agent identificable."], priority:1 },
  { sourceId:"inegi_bie_api", sourceScope:"platform_reference", name:"INEGI — Banco de Indicadores", publisher:"Instituto Nacional de Estadística y Geografía", dataset:"Indicadores económicos, demográficos y territoriales oficiales", sourceUrl:"https://www.inegi.org.mx/servicios/api_indicadores.html", official:true, status:"platform_connection_required", domain:"economic_context", integrationMode:"api_read", systemType:"government_portal", authMode:"platform_api_token_reference", cadence:"source_defined", temporalResolution:"indicator_defined", geographicResolution:["national","state","municipal_where_available"], countryCoverage:["MX"], applicableActivities:["crop_production","livestock_production","wholesale_sale","wholesale_procurement","agricultural_supply","agricultural_transport"], dataClasses:["operational_metric"], variables:["economic_indicators","employment","prices_and_indices_where_available","population"], limitations:["Series y detalle geográfico varían por indicador; token solo como referencia opaca de secreto."], priority:2 },
  { sourceId:"inegi_denue_api", sourceScope:"platform_reference", name:"INEGI — Directorio Estadístico Nacional de Unidades Económicas", publisher:"Instituto Nacional de Estadística y Geografía", dataset:"Directorio georreferenciado de establecimientos económicos", sourceUrl:"https://www.inegi.org.mx/servicios/api_denue.html", official:true, status:"platform_connection_required", domain:"market_network", integrationMode:"api_read", systemType:"government_portal", authMode:"platform_api_token_reference", cadence:"monthly", temporalResolution:"snapshot", geographicResolution:["coordinate","municipal","state"], countryCoverage:["MX"], applicableActivities:["wholesale_sale","wholesale_procurement","agricultural_supply","agricultural_transport"], dataClasses:["operational_metric","geospatial_location"], variables:["establishment_activity","establishment_size_class","municipality_code","establishment_location"], excludedFields:["telephone","email","street_address","personal_contact_details"], limitations:["Captura mensual acotada a clases agroalimentarias y de insumos SCIAN México 2023 aprobadas; ampliar municipios y clases requiere un cambio de alcance explícito.","Solo candidatos de establecimiento; excluir teléfonos, correos, direcciones exactas y datos de contacto. No demuestra demanda, inventario, solvencia ni consentimiento de contacto."], priority:2 },
  { sourceId:"sniim_market_prices", sourceScope:"platform_reference", sourceCode:"SNIIM_REVIEWED_CAPTURE", name:"SNIIM — precios mayoristas agroalimentarios", publisher:"Secretaría de Economía, Sistema Nacional de Información e Integración de Mercados", dataset:"Boletines y observaciones públicas de precios de mercado", sourceUrl:"https://www.economia-sniim.gob.mx/", official:true, status:"assisted_capture_only", domain:"market_prices", integrationMode:"manual_attestation", systemType:"government_portal", authMode:"public_web_review", cadence:"source_defined", temporalResolution:"market_observation", geographicResolution:["market","city","state"], countryCoverage:["MX"], applicableActivities:["wholesale_sale","wholesale_procurement"], dataClasses:["commercial_quote","product_specification"], variables:["market","product","presentation","origin","minimum_price","maximum_price","modal_price","observation_date"], limitations:["Captura revisada por persona; conservar mercado, presentación, unidad, origen y fecha. No comparar calidades o unidades distintas."], priority:1 },
  { sourceId:"copernicus_stac", sourceScope:"platform_reference", sourceCode:"COPERNICUS_STAC", name:"Copernicus Data Space — catálogo STAC", publisher:"Unión Europea / Copernicus Data Space Ecosystem", dataset:"Activos satelitales y geoespaciales espaciotemporales", sourceUrl:"https://documentation.dataspace.copernicus.eu/APIs/STAC.html", official:true, status:"public_api_available", domain:"geospatial", integrationMode:"api_read", systemType:"government_portal", authMode:"public_no_key", cadence:"satellite_overpass", temporalResolution:"scene", geographicResolution:["parcel_intersection","raster_grid"], countryCoverage:["*"], applicableActivities:["crop_production","livestock_production"], dataClasses:["geospatial_location","operational_metric"], variables:["asset_metadata","acquisition_time","cloud_cover","spatial_footprint","spectral_asset_links","derived_vegetation_indices_when_available"], limitations:["Un elemento STAC no es una verdad de campo; revisar nubosidad, resolución, fecha, geometría y píxeles mixtos."], priority:2 },
  { sourceId:"ogc_sensorthings", name:"OGC SensorThings API 2.0 — estaciones y observaciones", publisher:"Open Geospatial Consortium", dataset:"Observaciones, sensores, Things, Datastreams y observaciones bajo control del propietario", sourceUrl:"https://www.ogc.org/standards/sensorthings/", official:true, status:"owner_connection_required", domain:"field_sensors", integrationMode:"api_read", systemType:"sensor", authMode:"owner_endpoint_and_secret_reference", cadence:"device_defined", temporalResolution:"observation", geographicResolution:["sensor_location","field_site"], countryCoverage:["*"], applicableActivities:["crop_production","livestock_production"], dataClasses:["operational_metric","geospatial_location"], variables:["soil_moisture","soil_temperature","air_temperature","humidity","water_level","flow","custom_observations"], limitations:["Solo lectura; conservar Datastream, ObservedProperty, unidad, tiempo y FeatureOfInterest; no emitir comandos Tasking."], priority:1 },
  { sourceId:"adapt_farm_data_package", name:"AgGateway ADAPT Standard 2.0 — intercambio de datos agrícolas", publisher:"AgGateway", dataset:"Paquete agrícola JSON, GeoParquet y GeoTIFF", sourceUrl:"https://adaptstandard.org/", official:false, status:"owner_file_required", domain:"farm_systems", integrationMode:"file_ingest", systemType:"spreadsheet", authMode:"owner_supplied_export", cadence:"owner_defined", temporalResolution:"operation", geographicResolution:["field","machine","farm"], countryCoverage:["*"], applicableActivities:["crop_production","livestock_production"], dataClasses:["operational_metric","geospatial_location","product_catalog"], variables:["grower","farm","field","crop_zone","operation","product","machine","material","spatial_attributes"], limitations:["Importar solo subconjunto soportado por adaptador versionado; archivo permanece bajo control de la organización."], priority:2 },
  { sourceId:"owner_csv_exports", name:"Exportaciones CSV de ERP, Excel o sistema contable", publisher:"Sistema elegido por la organización", dataset:"Exportaciones operativas autorizadas por el propietario", sourceUrl:null, official:false, status:"available", domain:"customer_operations", integrationMode:"file_ingest", systemType:"spreadsheet", authMode:"owner_supplied_file", cadence:"owner_defined", temporalResolution:"record_defined", geographicResolution:["tenant_location","farm","lot"], countryCoverage:["*"], applicableActivities:["crop_production","livestock_production","wholesale_sale","wholesale_procurement","agricultural_supply","agricultural_transport","agricultural_storage"], dataClasses:["operational_metric","inventory_availability","product_specification","quality_summary"], variables:["production","inventory","quality","merma","orders","deliveries","weights","cost_summaries_when_separately_authorized"], limitations:["Solo lectura; CSV limitado; sin macros, fórmulas, escritura de retorno ni retención del archivo original."], priority:1 },
  { sourceId:"owner_manual_field_observations", name:"Registro humano de campo", publisher:"Productor u operador autorizado por la organización", dataset:"Mediciones, inspecciones, eventos y declaraciones estructuradas", sourceUrl:null, official:false, status:"available", domain:"field_evidence", integrationMode:"manual_attestation", systemType:"manual", authMode:"authenticated_actor", cadence:"event_driven", temporalResolution:"event", geographicResolution:["owner_selected_site","lot","animal_group"], countryCoverage:["*"], applicableActivities:["crop_production","livestock_production","agricultural_storage","agricultural_transport"], dataClasses:["operational_metric","quality_summary","inventory_availability"], variables:["phenological_stage","sample_measurement","weight","health_event","loss","quality_check","delivery_handoff"], limitations:["Distinguir declarado y observado; capturar actor, tiempo y evidencia; segunda revisión para hechos críticos o sensibles."], priority:1 },
  { sourceId:"fao_wapor", name:"FAO WaPOR — productividad del agua", publisher:"Food and Agriculture Organization of the United Nations", dataset:"Productos derivados de teledetección para agua y productividad del suelo", sourceUrl:"https://www.fao.org/aquastat/en/geospatial-information/wapor/", official:true, status:"out_of_coverage", domain:"water_productivity", integrationMode:"api_read", systemType:"government_portal", authMode:"public_catalog", cadence:"daily_or_tenday", temporalResolution:"daily_to_tenday", geographicResolution:["250m","100m","30m_in_selected_pilot_areas"], countryCoverage:["AF","DZ","AO","BJ","BF","BI","CM","TD","CI","CD","DJ","EG","ER","ET","GA","GM","GH","GN","GW","IQ","JO","KE","LB","LS","LR","LY","MG","MW","ML","MR","MA","MZ","NA","NE","NG","OM","PK","PS","QA","RW","SA","SN","SL","SO","ZA","SS","SD","SY","TZ","TG","TN","UG","AE","YE","ZM","ZW"], applicableActivities:["crop_production"], dataClasses:["operational_metric","geospatial_location"], variables:["actual_evapotranspiration","reference_evapotranspiration","biomass","water_productivity","land_cover"], limitations:["Sin cobertura publicada para México o Querétaro; no extrapolar ni rellenar datos faltantes."], priority:5 }
]);

const STANDARDS = Object.freeze([
  { standardId:"ogc-sensorthings-2.0", name:"OGC SensorThings API 2.0", role:"Observaciones y mediciones de sensores y encuestas humanas", url:"https://docs.ogc.org/is/23-019/23-019.html" },
  { standardId:"ogc-stac-1.1", name:"STAC 1.1.0", role:"Catálogo de activos satelitales, drones, ráster y datos espaciotemporales", url:"https://docs.ogc.org/cs/25-004/25-004.html" },
  { standardId:"ogc-api-features-1.0", name:"OGC API Features", role:"Objetos geográficos, parcelas y colecciones espaciales", url:"https://www.ogc.org/standards/ogcapi-features/" },
  { standardId:"adapt-2.0", name:"AgGateway ADAPT Standard 2.0", role:"Intercambio de información de producción agrícola", url:"https://adaptstandard.org/" }
]);
const clone = value => structuredClone(value);
const intersects = (left, right) => left.some(value => right.includes(value));
const coversCountry = (source, countryCode) => source.countryCoverage.includes("*") || source.countryCoverage.includes(countryCode);

export function getDataAcquisitionCatalog({ countryCode = "MX" } = {}) {
  const normalizedCountry = String(countryCode || "MX").trim().toUpperCase();
  return {
    schemaVersion:1,
    catalogVersion:"2027-01-01.1",
    countryCode:normalizedCountry,
    standards:clone(STANDARDS),
    sources:SOURCE_CATALOG.map(source => ({
      ...clone(source),
      coverageForRequestedCountry:coversCountry(source, normalizedCountry),
      recommended:coversCountry(source, normalizedCountry) && source.status !== "out_of_coverage"
    }))
  };
}

export function buildDataAcquisitionPlan(baseline, { catalog = SOURCE_CATALOG } = {}) {
  if (!baseline || typeof baseline !== "object" || Array.isArray(baseline)) {
    throw Object.assign(new TypeError("El baseline operativo es obligatorio."), { code:"BASELINE_REQUIRED" });
  }
  const countryCode = String(baseline.jurisdiction?.countryCode || "MX").toUpperCase();
  const activities = baseline.businessProfile?.activityCodes || [];
  const systems = Array.isArray(baseline.systems) ? baseline.systems : [];
  const permittedDataClasses = baseline.dataPolicy?.permittedDataClasses || [];
  const consentGranted = baseline.monitoringConsent?.status === "granted" && ["approved","monitoring"].includes(baseline.status);
  const matches = catalog.filter(source =>
    source.applicableActivities.includes("all") || intersects(source.applicableActivities, activities)
  );
  const recommendations = matches.map(source => {
    const covered = coversCountry(source, countryCode);
    if (source.sourceScope === "platform_reference") {
      let status, nextAction;
      if (!covered || source.status === "out_of_coverage") {
        status = "out_of_coverage";
        nextAction = "No utilizar en esta jurisdicción. No rellenar datos faltantes con esta fuente.";
      } else if (source.status === "assisted_capture_only") {
        status = "platform_capture_required";
        nextAction = "La observación pública requiere una captura revisada; cada fila debe incluir plaza, fecha, producto, presentación, unidad, origen, rango y precio frecuente.";
      } else if (source.status === "public_api_available") {
        status = "platform_connector_available";
        nextAction = "El catálogo STAC público permite búsquedas acotadas de metadatos; no descarga imágenes ni demuestra rendimiento de campo.";
      } else if (source.status === "partial_reference_loaded") {
        status = "platform_reference_partial";
        nextAction = "Usar solo las series que consten en el ledger y respetar sus periodos y cobertura; no asumir que existe la serie histórica completa.";
      } else if (source.status === "platform_connection_required") {
        status = "platform_connection_required";
        nextAction = "Configurar el conector de plataforma y su referencia de secreto en el entorno seguro de NODALTRA.";
      } else {
        status = "platform_reference_pending";
        nextAction = "La fuente está registrada y el adaptador preparado; confirmar una importación completa y válida antes de ofrecer resultados.";
      }
      const blockers = [];
      if (status === "out_of_coverage") blockers.push("SOURCE_OUT_OF_GEOGRAPHIC_COVERAGE");
      if (status === "platform_reference_pending") blockers.push("PLATFORM_INGESTION_NOT_VERIFIED");
      if (status === "platform_capture_required") blockers.push("HUMAN_REVIEWED_CAPTURE_REQUIRED");
      if (status === "platform_capture_required") blockers.push("HUMAN_REVIEWED_CAPTURE_REQUIRED");
      if (status === "platform_connection_required") blockers.push("PLATFORM_CREDENTIAL_REQUIRED");
      return {
        sourceId:source.sourceId, sourceCode:source.sourceCode || null, sourceScope:source.sourceScope,
        name:source.name, domain:source.domain, priority:source.priority, status,
        integrationMode:source.integrationMode, systemType:source.systemType,
        dataClasses:[...source.dataClasses],
        gates:{geographicCoverage:covered,activityApplicable:true,ownerConsent:null,dataPolicyClasses:true,platformManaged:true,ingestionVerified:status === "platform_reference_partial"},
        blockers,
        authorized:status === "platform_reference_partial" || status === "platform_connector_available",
        automaticCollectionEnabled:false, crossTenantSharingEnabled:false, modelTrainingEnabled:false,
        tenantDataAccessRequiresPermission:"operations.read",
        nextAction, limitations:[...source.limitations], excludedFields:[...(source.excludedFields || [])],
        sourceUrl:source.sourceUrl, downloadUrl:source.downloadUrl || null, coveragePeriod:source.coveragePeriod || null
      };
    }
    const systemsForSource = systems.filter(system => (system.sourceRefs || []).includes(source.sourceId));
    const activeSystems = systemsForSource.filter(system =>
      system.accessMode === "read_only"
      && system.integrationMode === source.integrationMode
      && system.systemType === source.systemType
      && ["connected","owner_confirmed"].includes(system.connectionStatus)
      && source.dataClasses.every(dataClass => (system.dataClasses || []).includes(dataClass))
    );
    const missingPolicyClasses = source.dataClasses.filter(dataClass => !permittedDataClasses.includes(dataClass));
    const missingSystemClasses = systemsForSource.flatMap(system =>
      source.dataClasses.filter(dataClass => !(system.dataClasses || []).includes(dataClass))
    );
    const systemClassesCovered = systemsForSource.some(system =>
      source.dataClasses.every(dataClass => (system.dataClasses || []).includes(dataClass))
    );
    const sourceConfigured = systemsForSource.length > 0;
    const systemConfigurationMatches = systemsForSource.some(system =>
      system.integrationMode === source.integrationMode && system.systemType === source.systemType && system.accessMode === "read_only"
    );
    const systemOwnerConfirmed = systemsForSource.some(system => ["owner_confirmed","connected"].includes(system.connectionStatus));
    const gates = {
      geographicCoverage:covered,
      activityApplicable:true,
      ownerConsent:consentGranted,
      dataPolicyClasses:missingPolicyClasses.length === 0,
      sourceConfigured,
      integrationModeMatches:systemConfigurationMatches,
      systemDataClasses:systemClassesCovered,
      ownerConfirmed:systemOwnerConfirmed,
      sourceUsable:source.status !== "out_of_coverage"
    };
    const blockers = [];
    if (!covered || source.status === "out_of_coverage") blockers.push("SOURCE_OUT_OF_GEOGRAPHIC_COVERAGE");
    if (!consentGranted) blockers.push("OWNER_CONSENT_REQUIRED");
    if (missingPolicyClasses.length) blockers.push("DATA_POLICY_CLASSES_NOT_AUTHORIZED");
    if (!sourceConfigured) blockers.push("SOURCE_NOT_REGISTERED_IN_BASELINE");
    if (sourceConfigured && !systemConfigurationMatches) blockers.push("SYSTEM_INTEGRATION_MISMATCH");
    if (sourceConfigured && !systemClassesCovered) blockers.push("SYSTEM_DATA_CLASSES_INCOMPLETE");
    if (sourceConfigured && !systemOwnerConfirmed) blockers.push("OWNER_CONFIRMATION_REQUIRED");
    let status, nextAction;
    if (!covered || source.status === "out_of_coverage") {
      status = "out_of_coverage";
      nextAction = "No utilizar en esta jurisdicción. No rellenar datos faltantes con esta fuente.";
    } else if (missingPolicyClasses.length || (sourceConfigured && !systemClassesCovered)) {
      status = "data_policy_review_required";
      nextAction = "El propietario debe revisar y autorizar las clases de datos requeridas en la política y el sistema.";
    } else if (!consentGranted) {
      status = "owner_consent_required";
      nextAction = "Revisar y aprobar finalidad y alcance de monitoreo; no se realizará conexión.";
    } else if (source.status === "assisted_capture_only") {
      status = "owner_reviewed_capture";
      nextAction = "Consultar el boletín y capturar con mercado, presentación, unidad, origen y fecha.";
    } else if (activeSystems.length && systemOwnerConfirmed) {
      status = "connected_read_only";
      nextAction = "Fuente declarada en un sistema compatible de solo lectura y confirmada por el propietario; monitorizar calidad y vigencia.";
    } else if (systemsForSource.length) {
      status = "owner_confirmation_required";
      nextAction = "El propietario debe corregir el tipo/modalidad de integración, clases de datos y confirmar la conexión.";
    } else {
      status = source.authMode === "owner_supplied_file" || source.authMode === "owner_supplied_export" ? "owner_file_required"
        : source.authMode === "authenticated_actor" ? "owner_or_operator_capture" : "owner_connection_required";
      nextAction = source.integrationMode === "public_api_read" ? "Registrar el sistema y confirmar el proveedor; la API pública solo podrá leerse después de autorización."
        : source.integrationMode === "file_ingest" ? "Registrar el sistema y cargar una exportación del propietario mediante importación validada."
        : source.integrationMode === "manual_attestation" ? "Habilitar captura estructurada por actor autorizado; clasificar como declarado u observado."
        : "Registrar sistema, endpoint y referencia opaca de secreto; validar contrato antes de conectar.";
    }
    return {
      sourceId:source.sourceId, sourceScope:source.sourceScope || "tenant_owned", name:source.name, domain:source.domain, priority:source.priority,
      status, integrationMode:source.integrationMode, systemType:source.systemType,
      dataClasses:[...source.dataClasses], gates, blockers,
      authorized:status === "connected_read_only",
      automaticCollectionEnabled:false, crossTenantSharingEnabled:false, modelTrainingEnabled:false,
      nextAction, limitations:[...source.limitations], excludedFields:[...(source.excludedFields || [])], sourceUrl:source.sourceUrl
    };
  });
  recommendations.sort((a,b) => a.priority-b.priority || a.name.localeCompare(b.name,"es"));
  const statusCounts = recommendations.reduce((result,item) => {
    result[item.status]=(result[item.status]||0)+1;
    return result;
  },{});
  return {
    schemaVersion:1, catalogVersion:"2027-01-01.1",
    baselineId:baseline.baselineId, baselineVersion:baseline.version, countryCode, consentGranted,
    recommendationCount:recommendations.length, statusCounts,
    executionPolicy:{connectionsCreated:false,credentialsRead:false,observationsWritten:false,agentGrantsCreated:false,businessActionsExecuted:false},
    recommendations
  };
}

export function validateAcquisitionEvidenceMetadata(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw Object.assign(new TypeError("Los metadatos de evidencia deben ser un objeto."), { code:"INVALID_EVIDENCE_METADATA" });
  }
  const allowed = new Set(["sourceId","sourceUrl","sourceSha256","sourceRecordId","retrievedAt","publishedAt","licenseRef","temporalKind","geographicResolution","unitRef"]);
  const unknown = Object.keys(input).filter(key => !allowed.has(key));
  if (unknown.length) throw Object.assign(new TypeError("Metadatos contienen campos no permitidos: "+unknown.join(", ")), { code:"UNKNOWN_EVIDENCE_METADATA_FIELD" });
  const source = SOURCE_CATALOG.find(item => item.sourceId === input.sourceId);
  if (!source) throw Object.assign(new TypeError("La fuente no existe en el catálogo de NODALTRA."), { code:"UNKNOWN_DATA_SOURCE" });
  if (input.sourceUrl != null) {
    let url, registered;
    try {
      url = new URL(input.sourceUrl);
      if (source.sourceUrl) registered = new URL(source.sourceUrl);
    } catch { throw Object.assign(new TypeError("sourceUrl debe ser una URL HTTPS válida."), { code:"INVALID_SOURCE_URL" }); }
    if (url.protocol !== "https:") throw Object.assign(new TypeError("Solo se permiten URLs HTTPS en procedencia."), { code:"SOURCE_URL_HTTPS_REQUIRED" });
    if (!registered || (url.hostname !== registered.hostname && !url.hostname.endsWith("." + registered.hostname))) {
      throw Object.assign(new TypeError("sourceUrl debe pertenecer al dominio de la fuente registrada."), { code:"SOURCE_URL_HOST_NOT_ALLOWED" });
    }
  }
  if (input.sourceSha256 != null && !/^[a-f0-9]{64}$/i.test(input.sourceSha256)) {
    throw Object.assign(new TypeError("sourceSha256 debe ser SHA-256 hexadecimal de 64 caracteres."), { code:"INVALID_SOURCE_SHA256" });
  }
  for (const field of ["retrievedAt","publishedAt"]) {
    if (input[field] != null && (typeof input[field] !== "string" || !Number.isFinite(Date.parse(input[field])))) {
      throw Object.assign(new TypeError(field+" debe ser fecha ISO válida."), { code:"INVALID_EVIDENCE_TIMESTAMP" });
    }
  }
  if (input.temporalKind != null && !["observed","declared","documented","derived","modelled","forecast"].includes(input.temporalKind)) {
    throw Object.assign(new TypeError("temporalKind no pertenece a las clases de evidencia admitidas."), { code:"INVALID_EVIDENCE_TEMPORAL_KIND" });
  }
  return {
    sourceId:source.sourceId, sourceUrl:input.sourceUrl || source.sourceUrl,
    sourceSha256:input.sourceSha256?.toLowerCase() || null,
    sourceRecordId:typeof input.sourceRecordId === "string" ? input.sourceRecordId.trim().slice(0,180) || null : null,
    retrievedAt:input.retrievedAt || null, publishedAt:input.publishedAt || null,
    licenseRef:typeof input.licenseRef === "string" ? input.licenseRef.trim().slice(0,120) || null : null,
    temporalKind:input.temporalKind || "documented",
    geographicResolution:typeof input.geographicResolution === "string" ? input.geographicResolution.trim().slice(0,80) || null : null,
    unitRef:typeof input.unitRef === "string" ? input.unitRef.trim().slice(0,80) || null : null
  };
}

export function getDataAcquisitionStandards() {
  return clone(STANDARDS);
}
