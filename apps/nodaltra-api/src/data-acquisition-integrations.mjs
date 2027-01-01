const STAC_SEARCH_URL = "https://stac.dataspace.copernicus.eu/v1/search";
const INEGI_BIE_BASE = "https://www.inegi.org.mx/app/api/indicadores/desarrolladores/jsonxml";
const INEGI_DENUE_BASE = "https://www.inegi.org.mx/app/api/denue/v1/consulta";
const ADAPT_COLLECTIONS = Object.freeze({
  catalog: ["growers","farms","fields","fieldBoundaries","crops","cropZones","products","devices","seasons"],
  documents: ["plans","recommendations","workOrders","workRecords","referenceLayers"]
});

function connectorError(code, message, status = 400) {
  return Object.assign(new Error(message), { code, status });
}
function configuredToken(token, code) {
  if (typeof token !== "string" || token.trim().length < 8 || token.length > 256) {
    throw connectorError(code, "El conector no está configurado. Falta la credencial privada de la fuente.", 503);
  }
  return token.trim();
}
function parseAllowlist(value, pattern, code) {
  const values = String(value || "").split(",").map(item => item.trim()).filter(Boolean);
  if (!values.length) throw connectorError(code, "La lista permitida del conector no está configurada.", 503);
  if (values.some(item => !pattern.test(item))) throw connectorError("INVALID_CONNECTOR_ALLOWLIST", "La lista permitida contiene identificadores no válidos.", 503);
  return new Set(values);
}
function validIsoDate(value, label) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw connectorError("INVALID_DATE", label + " debe usar YYYY-MM-DD.");
  }
  const parsed = new Date(value + "T00:00:00.000Z");
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw connectorError("INVALID_DATE", label + " no es una fecha válida.");
  }
  return parsed;
}
function safeBoundedInt(value, min, max, label, fallback) {
  const number = value == null || value === "" ? fallback : Number(value);
  if (!Number.isInteger(number) || number < min || number > max) {
    throw connectorError("INVALID_QUERY_LIMIT", label + " debe estar entre " + min + " y " + max + ".");
  }
  return number;
}
async function readJsonResponse(response, { maxBytes = 2_000_000, provider = "fuente externa" } = {}) {
  if (!response || !response.ok) {
    const status = response?.status || 0;
    if (status === 401 || status === 403) throw connectorError("UPSTREAM_AUTH_FAILED", provider + " rechazó la credencial configurada.", 502);
    if (status === 429) throw connectorError("UPSTREAM_RATE_LIMITED", provider + " limitó temporalmente las consultas.", 503);
    throw connectorError("UPSTREAM_UNAVAILABLE", provider + " no respondió correctamente.", 502);
  }
  const body = await response.text();
  if (body.length > maxBytes) throw connectorError("UPSTREAM_RESPONSE_TOO_LARGE", provider + " devolvió una respuesta mayor al límite permitido.", 502);
  try { return JSON.parse(body); }
  catch { throw connectorError("UPSTREAM_INVALID_JSON", provider + " devolvió un formato JSON inválido.", 502); }
}
async function boundedFetch(url, init, fetchImpl, provider) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    return await fetchImpl(url, { ...init, redirect: "error", signal: controller.signal });
  } catch {
    throw connectorError("UPSTREAM_TIMEOUT", "La consulta a " + provider + " falló o agotó su tiempo límite.", 504);
  } finally {
    clearTimeout(timeout);
  }
}

export function getInegiBieAllowedIndicatorIds(raw) {
  return parseAllowlist(raw, /^\d{6,16}$/, "INEGI_BIE_ALLOWLIST_REQUIRED");
}
export async function fetchInegiBieIndicator({
  indicatorId, geographyCode = "00", historical = true, token, allowedIndicatorIds, fetchImpl = fetch
} = {}) {
  const accessToken = configuredToken(token, "INEGI_BIE_NOT_CONFIGURED");
  const allowed = allowedIndicatorIds instanceof Set ? allowedIndicatorIds : getInegiBieAllowedIndicatorIds(allowedIndicatorIds);
  if (!(allowed instanceof Set) || allowed.size === 0) throw connectorError("INEGI_BIE_ALLOWLIST_REQUIRED", "La lista permitida de indicadores BIE está vacía.", 503);
  if (typeof indicatorId !== "string" || !/^\d{6,16}$/.test(indicatorId) || !allowed.has(indicatorId)) {
    throw connectorError("INEGI_INDICATOR_NOT_ALLOWED", "El indicador no está autorizado en la lista de indicadores de NODALTRA.", 403);
  }
  if (typeof geographyCode !== "string" || !/^(00|99|0[1-9]|[12]\d|3[0-2]|\d{5})$/.test(geographyCode)) {
    throw connectorError("INVALID_INEGI_GEOGRAPHY", "La clave geográfica debe ser nacional, estatal o municipal.");
  }
  if (typeof historical !== "boolean") throw connectorError("INVALID_HISTORY_MODE", "historical debe ser booleano.");
  const url = new URL(
    INEGI_BIE_BASE + "/INDICATOR/" + encodeURIComponent(indicatorId) + "/es/" +
    encodeURIComponent(geographyCode) + "/" + (historical ? "false" : "true") +
    "/BISE/2.0/" + encodeURIComponent(accessToken) + "?type=json"
  );
  const response = await boundedFetch(url.toString(), { method: "GET", headers: { accept: "application/json" } }, fetchImpl, "INEGI BIE");
  const payload = await readJsonResponse(response, { provider: "INEGI BIE" });
  const series = Array.isArray(payload?.Series) ? payload.Series : [];
  const selected = series.find(item => String(item?.INDICADOR) === indicatorId);
  if (!selected) throw connectorError("INEGI_INDICATOR_NOT_RETURNED", "INEGI no devolvió el indicador autorizado solicitado.", 502);
  const observations = Array.isArray(selected.OBSERVATIONS) ? selected.OBSERVATIONS : [];
  if (observations.length > 500) throw connectorError("INEGI_SERIES_TOO_LARGE", "La serie excede el límite de observaciones permitido.", 502);
  return {
    sourceCode: "INEGI_BIE", indicatorId, indicatorFrequency: selected.FREQ || null,
    topicCode: selected.TOPIC || null, unitCode: selected.UNIT || null,
    lastUpdated: selected.LASTUPDATE || null, geographyCode, historical,
    observations: observations.map(item => {
      const rawValue = item?.OBS_VALUE;
      const numeric = rawValue == null || rawValue === "" ? null : Number(rawValue);
      return {
        period: String(item?.TIME_PERIOD || ""),
        value: Number.isFinite(numeric) ? numeric : null,
        observationStatus: item?.OBS_STATUS == null ? null : String(item.OBS_STATUS),
        exception: item?.OBS_EXCEPTION == null ? null : String(item.OBS_EXCEPTION).slice(0, 80),
        geographyCode: item?.COBER_GEO == null ? null : String(item.COBER_GEO)
      };
    }),
    sourceUrl: "https://www.inegi.org.mx/servicios/api-indicadores/",
    credentialsExposed: false
  };
}

export function getInegiDenueAllowedActivityCodes(raw) {
  return parseAllowlist(raw, /^\d{6}$/, "INEGI_DENUE_ALLOWLIST_REQUIRED");
}
export function sanitizeInegiDenueEstablishment(record, { stateCode, municipalityCode } = {}) {
  if (!record || typeof record !== "object") return null;
  const parseCoordinate = value =>
    value == null || String(value).trim() === "" ? null : Number(value);
  const longitude = parseCoordinate(record.Longitud), latitude = parseCoordinate(record.Latitud);
  const id = String(record.Id || "").trim();
  if (!/^\d{1,18}$/.test(id)) return null;
  const roundApprox = value => Number.isFinite(value) ? Math.round(value * 100) / 100 : null;
  return {
    establishmentId: id,
    clee: typeof record.CLEE === "string" ? record.CLEE.slice(0, 24) : null,
    name: String(record.Nombre || "").trim().slice(0, 160),
    economicActivity: String(record.Clase_actividad || "").trim().slice(0, 180),
    employmentSizeBand: String(record.Estrato || "").trim().slice(0, 80),
    stateCode, municipalityCode,
    longitudeApprox: roundApprox(longitude), latitudeApprox: roundApprox(latitude),
    contactDetailsReturned: false, exactAddressReturned: false,
    purchasingIntentVerified: false, consentToContact: false
  };
}
export async function fetchInegiDenueByActivity({
  stateCode, municipalityCode, activityCode, start = 1, limit = 20,
  token, allowedActivityCodes, fetchImpl = fetch
} = {}) {
  const accessToken = configuredToken(token, "INEGI_DENUE_NOT_CONFIGURED");
  const allowed = allowedActivityCodes instanceof Set ? allowedActivityCodes : getInegiDenueAllowedActivityCodes(allowedActivityCodes);
  if (!(allowed instanceof Set) || allowed.size === 0) throw connectorError("INEGI_DENUE_ALLOWLIST_REQUIRED", "La lista permitida de clases DENUE está vacía.", 503);
  if (!/^(0[1-9]|[12]\d|3[0-2])$/.test(String(stateCode || ""))) {
    throw connectorError("INVALID_INEGI_STATE", "La clave estatal debe estar entre 01 y 32.");
  }
  if (!/^\d{3}$/.test(String(municipalityCode || ""))) {
    throw connectorError("INVALID_INEGI_MUNICIPALITY", "La clave municipal debe tener tres dígitos.");
  }
  if (!/^\d{6}$/.test(String(activityCode || "")) || !allowed.has(activityCode)) {
    throw connectorError("INEGI_ACTIVITY_NOT_ALLOWED", "La clase económica no está autorizada en la lista de NODALTRA.", 403);
  }
  const pageStart = safeBoundedInt(start, 1, 100_000, "start", 1);
  const pageSize = safeBoundedInt(limit, 1, 25, "limit", 20);
  const pageEnd = pageStart + pageSize - 1;
  const path = [
    "BuscarAreaAct", stateCode, municipalityCode, "0", "0", "0", "0", "0", "0",
    activityCode, "0", String(pageStart), String(pageEnd), "0", accessToken
  ].map(encodeURIComponent).join("/");
  const response = await boundedFetch(INEGI_DENUE_BASE + "/" + path, {
    method: "GET", headers: { accept: "application/json" }
  }, fetchImpl, "INEGI DENUE");
  const payload = await readJsonResponse(response, { provider: "INEGI DENUE", maxBytes: 1_000_000 });
  if (!Array.isArray(payload)) throw connectorError("INEGI_DENUE_INVALID_RESPONSE", "INEGI DENUE devolvió un esquema inesperado.", 502);
  if (payload.length > pageSize) throw connectorError("INEGI_DENUE_PAGE_TOO_LARGE", "INEGI DENUE devolvió más establecimientos que los solicitados.", 502);
  return {
    sourceCode: "INEGI_DENUE", stateCode, municipalityCode, activityCode,
    pageStart, pageSize, totalReturned: payload.length,
    establishments: payload.map(item => sanitizeInegiDenueEstablishment(item, { stateCode, municipalityCode })).filter(Boolean),
    sourceUrl: "https://www.inegi.org.mx/servicios/api-denue/",
    contactFieldsSuppressed: true, intentAndConsentVerified: false
  };
}

export function validateCopernicusStacSearch({ bbox, startDate, endDate, collection = "sentinel-2-l2a", limit = 20 } = {}) {
  if (!Array.isArray(bbox) || bbox.length !== 4 || bbox.some(value => !Number.isFinite(Number(value)))) {
    throw connectorError("INVALID_STAC_BBOX", "bbox requiere cuatro coordenadas WGS84.");
  }
  const [west, south, east, north] = bbox.map(Number);
  if (west < -180 || east > 180 || south < -90 || north > 90 || west >= east || south >= north) {
    throw connectorError("INVALID_STAC_BBOX", "bbox debe estar dentro de WGS84 y tener límites crecientes.");
  }
  if (east - west > 0.5 || north - south > 0.5) {
    throw connectorError("STAC_AREA_LIMIT_EXCEEDED", "La búsqueda se limita a áreas de 0.5 grados por lado.");
  }
  const start = validIsoDate(startDate, "startDate"), end = validIsoDate(endDate, "endDate");
  if (start > end || end > new Date() || end.getTime() - start.getTime() > 366 * 24 * 60 * 60 * 1000) {
    throw connectorError("INVALID_STAC_DATE_RANGE", "El intervalo debe ser válido, no futuro y de máximo 366 días.");
  }
  if (collection !== "sentinel-2-l2a") throw connectorError("STAC_COLLECTION_NOT_ALLOWED", "Solo está habilitada la colección Sentinel-2 L2A validada.");
  return {
    bbox: [west, south, east, north],
    datetime: startDate + "T00:00:00Z/" + endDate + "T23:59:59Z",
    collection, limit: safeBoundedInt(limit, 1, 25, "limit", 20)
  };
}
export async function searchCopernicusStac({
  bbox, startDate, endDate, collection = "sentinel-2-l2a", limit = 20, fetchImpl = fetch
} = {}) {
  const query = validateCopernicusStacSearch({ bbox, startDate, endDate, collection, limit });
  const response = await boundedFetch(STAC_SEARCH_URL, {
    method: "POST",
    headers: { accept: "application/geo+json, application/json", "content-type": "application/json" },
    body: JSON.stringify({ bbox: query.bbox, datetime: query.datetime, collections: [query.collection], limit: query.limit })
  }, fetchImpl, "Copernicus STAC");
  const payload = await readJsonResponse(response, { provider: "Copernicus STAC", maxBytes: 2_000_000 });
  const features = Array.isArray(payload?.features) ? payload.features : [];
  if (features.length > query.limit) throw connectorError("STAC_RESULT_LIMIT_EXCEEDED", "Copernicus devolvió más elementos que el límite solicitado.", 502);
  return {
    sourceCode: "COPERNICUS_STAC", collection: query.collection, bbox: query.bbox,
    totalReturned: features.length,
    items: features.map(feature => {
      const props = feature?.properties || {};
      const assets = feature?.assets && typeof feature.assets === "object" ? Object.entries(feature.assets) : [];
      const cloudCover = Number(props["eo:cloud_cover"] ?? props.cloud_cover);
      return {
        id: String(feature?.id || "").slice(0, 160),
        collection: String(feature?.collection || query.collection),
        acquiredAt: props.datetime || props.start_datetime || null,
        platform: props.platform || null,
        processingLevel: props["processing:level"] || null,
        gsd: Number.isFinite(Number(props.gsd)) ? Number(props.gsd) : null,
        cloudCoverPercent: Number.isFinite(cloudCover) ? cloudCover : null,
        geometry: feature?.geometry && typeof feature.geometry === "object" ? feature.geometry : null,
        assetSummary: assets.map(([key, asset]) => ({
          key: String(key).slice(0, 80), mediaType: asset?.type || null,
          roles: Array.isArray(asset?.roles) ? asset.roles.slice(0, 8) : []
        })),
        assetUrlsReturned: false, downloadStarted: false
      };
    }),
    sourceUrl: "https://stac.dataspace.copernicus.eu/v1/",
    imageryDownloaded: false
  };
}

function assertPublicApprovedOrigin(baseUrl, approvedOrigin) {
  let base, approved;
  try { base = new URL(baseUrl); approved = new URL(approvedOrigin); }
  catch { throw connectorError("INVALID_SENSORTHINGS_ENDPOINT", "La URL SensorThings configurada no es válida."); }
  const forbiddenHost = host =>
    host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") ||
    host.endsWith(".internal") || host.endsWith(".lan") || host.endsWith(".home") ||
    /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.startsWith("[");
  if (base.protocol !== "https:" || approved.protocol !== "https:" || base.origin !== approved.origin ||
      forbiddenHost(base.hostname.toLowerCase()) || base.username || base.password || base.search || base.hash) {
    throw connectorError("SENSORTHINGS_ORIGIN_NOT_APPROVED", "SensorThings requiere un origen HTTPS público previamente aprobado.", 403);
  }
  return base;
}
export async function fetchSensorThingsObservations({
  baseUrl, approvedOrigin, accessToken, startDateTime, endDateTime, limit = 100, fetchImpl = fetch
} = {}) {
  const base = assertPublicApprovedOrigin(baseUrl, approvedOrigin);
  const token = configuredToken(accessToken, "SENSORTHINGS_SECRET_NOT_CONFIGURED");
  const pageSize = safeBoundedInt(limit, 1, 100, "limit", 100);
  const start = Date.parse(startDateTime), end = Date.parse(endDateTime);
  if (typeof startDateTime !== "string" || typeof endDateTime !== "string" ||
      !Number.isFinite(start) || !Number.isFinite(end) || start > end || end > Date.now() ||
      end - start > 31 * 24 * 60 * 60 * 1000) {
    throw connectorError("INVALID_SENSORTHINGS_DATE_RANGE", "SensorThings requiere un intervalo válido de máximo 31 días.");
  }
  const url = new URL(base.toString().replace(/\/+$/, "") + "/Observations");
  url.searchParams.set("$top", String(pageSize));
  url.searchParams.set("$select", "@iot.id,phenomenonTime,result,resultTime");
  url.searchParams.set("$filter", "phenomenonTime ge " + new Date(start).toISOString() + " and phenomenonTime le " + new Date(end).toISOString());
  const response = await boundedFetch(url.toString(), {
    method: "GET", headers: { accept: "application/json", authorization: "Bearer " + token }
  }, fetchImpl, "SensorThings");
  const payload = await readJsonResponse(response, { provider: "SensorThings", maxBytes: 1_000_000 });
  const values = Array.isArray(payload?.value) ? payload.value : [];
  if (values.length > pageSize) throw connectorError("SENSORTHINGS_PAGE_TOO_LARGE", "SensorThings devolvió más observaciones que el límite solicitado.", 502);
  return {
    sourceCode: "OGC_SENSORTHINGS", totalReturned: values.length,
    observations: values.map(item => {
      const raw = item?.result;
      const result = typeof raw === "number" && Number.isFinite(raw) ? raw
        : typeof raw === "string" ? raw.slice(0, 160) : null;
      return {
        observationId: item?.["@iot.id"] == null ? null : String(item["@iot.id"]).slice(0, 100),
        phenomenonTime: item?.phenomenonTime || null, resultTime: item?.resultTime || null,
        result, temporalKind: "observed"
      };
    }),
    accessMode: "read_only", taskingCommandsEnabled: false, credentialsExposed: false
  };
}

export function validateAdaptDataset(dataset, { maxRecords = 100_000 } = {}) {
  if (!dataset || typeof dataset !== "object" || Array.isArray(dataset)) {
    throw connectorError("INVALID_ADAPT_ROOT", "El dataset ADAPT debe ser un objeto JSON.");
  }
  const version = dataset.rootSchemaVersion;
  if (typeof version !== "string" || !/^2\.0\.\d+$/.test(version)) {
    throw connectorError("UNSUPPORTED_ADAPT_VERSION", "NODALTRA admite ADAPT Standard 2.0.x; se recibió otra versión.");
  }
  if (!dataset.catalog || typeof dataset.catalog !== "object" || Array.isArray(dataset.catalog)) {
    throw connectorError("ADAPT_CATALOG_REQUIRED", "ADAPT Root requiere un Catalog.");
  }
  if (dataset.documents != null && (typeof dataset.documents !== "object" || Array.isArray(dataset.documents))) {
    throw connectorError("INVALID_ADAPT_DOCUMENTS", "Documents debe ser un objeto cuando está presente.");
  }
  const countCollections = (container, allowed) => {
    let total = 0;
    const counts = {};
    for (const key of allowed) {
      const value = container?.[key];
      if (value == null) continue;
      if (!Array.isArray(value)) throw connectorError("INVALID_ADAPT_COLLECTION", "La colección " + key + " debe ser una lista.");
      counts[key] = value.length;
      total += value.length;
    }
    return { counts, total };
  };
  const catalog = countCollections(dataset.catalog, ADAPT_COLLECTIONS.catalog);
  const documents = countCollections(dataset.documents || {}, ADAPT_COLLECTIONS.documents);
  const totalRecords = catalog.total + documents.total;
  if (totalRecords > maxRecords) throw connectorError("ADAPT_RECORD_LIMIT_EXCEEDED", "El dataset ADAPT supera el límite de registros por importación.");
  return {
    standard: "AgGateway ADAPT Standard", rootSchemaVersion: version,
    dataTypeDefinitionVersion: dataset.dataTypeDefinitionVersion || null,
    unitSystemVersion: dataset.unitSystemVersion || null,
    catalogCounts: catalog.counts, documentCounts: documents.counts, totalRecords,
    externalBinaryFilesImported: false, originalPayloadReturned: false
  };
}
