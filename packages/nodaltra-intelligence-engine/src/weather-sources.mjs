import { calculateFao56ReferenceEt0 } from "./production-pathways.mjs";

const DAY_MS = 86_400_000;
const NASA_BASE = "https://power.larc.nasa.gov/api/temporal/daily/point";
const NASA_PARAMETERS = Object.freeze([
  "T2M_MAX",
  "T2M_MIN",
  "T2MDEW",
  "WS10M",
  "ALLSKY_SFC_SW_DWN"
]);

function fail(code, message) {
  throw Object.assign(new TypeError(message), { code });
}
function finite(value, field, min = -Infinity, max = Infinity) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) {
    fail("INVALID_WEATHER_VALUE", field + " no contiene un valor numérico válido.");
  }
  return value;
}
function isoDate(value, field) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)
    || new Date(value + "T00:00:00.000Z").toISOString().slice(0, 10) !== value) {
    fail("INVALID_WEATHER_DATE", field + " debe ser una fecha real YYYY-MM-DD.");
  }
  return value;
}
function parseDayKey(value) {
  if (!/^\d{8}$/.test(value)) return null;
  const normalized = value.slice(0, 4) + "-" + value.slice(4, 6) + "-" + value.slice(6, 8);
  try { return isoDate(normalized, "NASA POWER date"); } catch { return null; }
}
function saturationVaporPressureKpa(temperatureC) {
  return 0.6108 * Math.exp(17.27 * temperatureC / (temperatureC + 237.3));
}
function extraterrestrialRadiationMjM2Day(latitudeDegrees, dayOfYear) {
  const latitude = latitudeDegrees * Math.PI / 180;
  const dr = 1 + 0.033 * Math.cos(2 * Math.PI * dayOfYear / 365);
  const solarDeclination = 0.409 * Math.sin(2 * Math.PI * dayOfYear / 365 - 1.39);
  const sunsetAngle = Math.acos(Math.max(-1, Math.min(1, -Math.tan(latitude) * Math.tan(solarDeclination))));
  return (24 * 60 / Math.PI) * 0.0820 * dr * (
    sunsetAngle * Math.sin(latitude) * Math.sin(solarDeclination)
    + Math.cos(latitude) * Math.cos(solarDeclination) * Math.sin(sunsetAngle)
  );
}

/**
 * NASA POWER daily point values are gridded analysis-ready products, not field-station readings.
 * Solar radiation arrives in kWh m-2 day-1 and is converted explicitly to MJ m-2 day-1.
 */
export function buildNasaPowerDailyUrl({ site, startDate, endDate } = {}) {
  if (!site || typeof site !== "object") fail("WEATHER_SITE_REQUIRED", "Se requiere un sitio meteorológico autorizado.");
  const latitude = finite(site.latitude, "site.latitude", -90, 90);
  const longitude = finite(site.longitude, "site.longitude", -180, 180);
  const start = isoDate(startDate, "startDate");
  const end = isoDate(endDate, "endDate");
  if (end < start || Date.parse(end) - Date.parse(start) > 30 * DAY_MS) {
    fail("INVALID_WEATHER_RANGE", "NASA POWER admite aquí una ventana histórica de hasta 31 días.");
  }
  const url = new URL(NASA_BASE);
  url.search = new URLSearchParams({
    parameters: NASA_PARAMETERS.join(","),
    community: "RE",
    longitude: String(longitude),
    latitude: String(latitude),
    start: start.replaceAll("-", ""),
    end: end.replaceAll("-", ""),
    format: "JSON",
    "time-standard": "UTC"
  }).toString();
  return url.toString();
}

export function parseNasaPowerDailyPayload(payload, { site } = {}) {
  if (!payload || typeof payload !== "object" || !payload.properties
    || !payload.properties.parameter || typeof payload.properties.parameter !== "object") {
    fail("NASA_POWER_RESPONSE_INVALID", "La respuesta de NASA POWER no contiene properties.parameter.");
  }
  const parameters = payload.properties.parameter;
  const dateKeys = Object.keys(parameters.T2M_MAX || {}).filter(key => parseDayKey(key)).sort();
  if (dateKeys.length === 0) fail("NASA_POWER_DATA_EMPTY", "NASA POWER no devolvió días con datos.");
  const rows = [];
  for (const key of dateKeys) {
    const read = name => {
      const value = parameters[name]?.[key];
      return typeof value === "number" && Number.isFinite(value) && value !== -999 ? value : null;
    };
    const row = {
      date: parseDayKey(key),
      tmaxC: read("T2M_MAX"),
      tminC: read("T2M_MIN"),
      dewpointC: read("T2MDEW"),
      windSpeed10mMps: read("WS10M"),
      solarRadiationKwhM2Day: read("ALLSKY_SFC_SW_DWN")
    };
    const required = [row.tmaxC,row.tminC,row.dewpointC,row.windSpeed10mMps,row.solarRadiationKwhM2Day];
    row.missingFields = [
      ...(row.tmaxC === null ? ["T2M_MAX"] : []),
      ...(row.tminC === null ? ["T2M_MIN"] : []),
      ...(row.dewpointC === null ? ["T2MDEW"] : []),
      ...(row.windSpeed10mMps === null ? ["WS10M"] : []),
      ...(row.solarRadiationKwhM2Day === null ? ["ALLSKY_SFC_SW_DWN"] : [])
    ];
    row.dataCompletenessPercent = required.filter(value => value !== null).length / required.length * 100;
    row.eto0 = row.missingFields.length === 0
      ? calculateNasaPowerDailyFao56Eto(row, site)
      : null;
    rows.push(row);
  }
  return rows;
}

/** Daily FAO-56 Penman–Monteith; refuses incomplete/sentinel data rather than imputing inputs. */
export function calculateNasaPowerDailyFao56Eto(row, site) {
  if (!row || !site) fail("WEATHER_INPUT_REQUIRED", "Se requiere un registro diario completo y el sitio autorizado.");
  const tmax = finite(row.tmaxC, "T2M_MAX", -80, 60);
  const tmin = finite(row.tminC, "T2M_MIN", -80, 60);
  const dew = finite(row.dewpointC, "T2MDEW", -80, 60);
  const wind10 = finite(row.windSpeed10mMps, "WS10M", 0, 50);
  const solarKwh = finite(row.solarRadiationKwhM2Day, "ALLSKY_SFC_SW_DWN", 0, 20);
  const latitude = finite(site.latitude, "site.latitude", -90, 90);
  const elevation = finite(site.elevationMeters, "site.elevationMeters", -500, 6000);
  if (tmax < tmin) fail("NASA_POWER_TEMPERATURE_ORDER_INVALID", "T2M_MAX no puede ser menor que T2M_MIN.");
  if (dew > tmax) fail("NASA_POWER_DEWPOINT_INVALID", "El punto de rocío no puede superar T2M_MAX.");
  const day = isoDate(row.date, "row.date");
  const dayOfYear = Math.floor((Date.parse(day + "T00:00:00.000Z") - Date.UTC(Number(day.slice(0,4)),0,1)) / DAY_MS) + 1;
  const ra = extraterrestrialRadiationMjM2Day(latitude, dayOfYear);
  const rs = solarKwh * 3.6;
  const rso = (0.75 + 0.00002 * elevation) * ra;
  if (!(ra > 0) || !(rso > 0)) fail("NASA_POWER_RADIATION_INVALID", "La radiación extraterrestre o de cielo despejado no es físicamente válida.");
  const relativeShortwave = Math.max(0.3, Math.min(1, rs / rso));
  const netShortwave = (1 - 0.23) * rs;
  const actualVaporPressure = saturationVaporPressureKpa(dew);
  const netLongwave = 4.903e-9
    * ((Math.pow(tmax + 273.16, 4) + Math.pow(tmin + 273.16, 4)) / 2)
    * (0.34 - 0.14 * Math.sqrt(actualVaporPressure))
    * (1.35 * relativeShortwave - 0.35);
  const netRadiation = netShortwave - netLongwave;
  const meanTemperature = (tmax + tmin) / 2;
  const saturationVaporPressure = (
    saturationVaporPressureKpa(tmax) + saturationVaporPressureKpa(tmin)
  ) / 2;
  if (actualVaporPressure > saturationVaporPressure) {
    fail("NASA_POWER_VAPOR_PRESSURE_INVALID", "El punto de rocío implica vapor real superior a la saturación media.");
  }
  const slope = 4098 * saturationVaporPressureKpa(meanTemperature)
    / Math.pow(meanTemperature + 237.3, 2);
  const pressure = 101.3 * Math.pow((293 - 0.0065 * elevation) / 293, 5.26);
  const psychrometricConstant = 0.000665 * pressure;
  const windAdjustment = 4.87 / Math.log(67.8 * 10 - 5.42);
  const rawWind2m = wind10 * windAdjustment;
  // FAO-56 recommends limiting daily u2 to at least 0.5 m/s under very calm conditions.
  const wind2m = Math.max(0.5, rawWind2m);
  const result = calculateFao56ReferenceEt0({
    netRadiationMjM2Day: netRadiation,
    soilHeatFluxMjM2Day: 0,
    meanTemperatureC: meanTemperature,
    windSpeed2mMps: wind2m,
    saturationVaporPressureKpa: saturationVaporPressure,
    actualVaporPressureKpa: actualVaporPressure,
    slopeSaturationVaporPressureCurveKpaC: slope,
    psychrometricConstantKpaC: psychrometricConstant
  });
  return {
    value: result.value,
    unit: "mm/day",
    calculationCode: "FAO56_DAILY_PM_FROM_NASA_POWER_GRIDDED_METEOROLOGY_V1",
    methodReferenceId: "FAO56_PM_ET0",
    inputs: {
      tmaxC: tmax, tminC: tmin, dewpointC: dew,
      windSpeed10mMps: wind10, windSpeed2mMps: wind2m,
      solarRadiationKwhM2Day: solarKwh, solarRadiationMjM2Day: rs,
      extraterrestrialRadiationMjM2Day: ra, clearSkyRadiationMjM2Day: rso,
      netShortwaveRadiationMjM2Day: netShortwave,
      netLongwaveRadiationMjM2Day: netLongwave,
      netRadiationMjM2Day: netRadiation,
      actualVaporPressureKpa: actualVaporPressure,
      saturationVaporPressureKpa: saturationVaporPressure,
      pressureKpa: pressure,
      psychrometricConstantKpaC: psychrometricConstant,
      windFloorApplied: rawWind2m < 0.5,
      dayOfYear
    }
  };
}

export function parseMetNorwayLocationforecast(payload, { maximumPeriods = 120 } = {}) {
  const properties = payload?.properties;
  const updatedAt = properties?.meta?.updated_at;
  if (typeof updatedAt !== "string" || !Number.isFinite(Date.parse(updatedAt))) {
    fail("MET_NORWAY_RESPONSE_INVALID", "El pronóstico no declara properties.meta.updated_at válido.");
  }
  if (!Array.isArray(properties.timeseries)) fail("MET_NORWAY_TIMESERIES_MISSING", "El pronóstico no contiene properties.timeseries.");
  const periods = properties.timeseries.slice(0, Math.max(1, Math.min(120, maximumPeriods)));
  const rows = [];
  for (const item of periods) {
    if (typeof item?.time !== "string" || !Number.isFinite(Date.parse(item.time))) continue;
    const instant = item.data?.instant?.details || {};
    const next1 = item.data?.next_1_hours || {};
    const precipitation = next1.details?.precipitation_amount;
    const probability = next1.details?.probability_of_precipitation
      ?? next1.summary?.probability_of_precipitation;
    const values = {
      airTemperatureC: instant.air_temperature,
      relativeHumidityPct: instant.relative_humidity,
      windSpeedMps: instant.wind_speed,
      precipitationNext1hMm: precipitation,
      probabilityPrecipitationNext1hPct: probability
    };
    for (const key of ["airTemperatureC","relativeHumidityPct","windSpeedMps"]) {
      if (typeof values[key] !== "number" || !Number.isFinite(values[key])) {
        fail("MET_NORWAY_FORECAST_CORE_METRIC_MISSING", "El pronóstico omitió temperatura, humedad relativa o viento en un periodo.");
      }
    }
    finite(values.relativeHumidityPct, "relativeHumidityPct", 0, 100);
    finite(values.windSpeedMps, "windSpeedMps", 0, 100);
    if (values.precipitationNext1hMm != null) finite(values.precipitationNext1hMm, "precipitationNext1hMm", 0, 1000);
    if (values.probabilityPrecipitationNext1hPct != null) finite(values.probabilityPrecipitationNext1hPct, "probabilityPrecipitationNext1hPct", 0, 100);
    rows.push({ validAt: new Date(item.time).toISOString(), sourceUpdatedAt: new Date(updatedAt).toISOString(), ...values });
  }
  if (rows.length === 0) fail("MET_NORWAY_FORECAST_EMPTY", "No hay periodos de pronóstico válidos.");
  return rows;
}

export async function fetchNasaPowerDaily({ site, startDate, endDate, fetchImpl = fetch, signal } = {}) {
  const url = buildNasaPowerDailyUrl({ site, startDate, endDate });
  const response = await fetchImpl(url, { method: "GET", headers: { accept: "application/json" }, signal });
  if (!response?.ok) fail("NASA_POWER_HTTP_ERROR", "NASA POWER devolvió HTTP " + (response?.status ?? "desconocido") + ".");
  return { url, payload: await response.json() };
}

export async function fetchMetNorwayLocationforecast({ site, fetchImpl = fetch, signal, userAgent } = {}) {
  if (!site || typeof site !== "object") fail("WEATHER_SITE_REQUIRED", "Se requiere un sitio meteorológico autorizado.");
  if (typeof userAgent !== "string" || userAgent.length < 12 || userAgent.length > 240
    || !/NODALTRA|nodaltra/i.test(userAgent) || !/https?:\/\//i.test(userAgent)) {
    fail("MET_NORWAY_USER_AGENT_REQUIRED", "MET Norway requiere un User-Agent único de NODALTRA que identifique la aplicación mediante una URL de contacto.");
  }
  const altitude = finite(site.elevationMeters, "site.elevationMeters", -500, 6000);
  if (!Number.isInteger(altitude)) fail("MET_NORWAY_ALTITUDE_INTEGER_REQUIRED", "MET Norway altitude debe ser entero en metros.");
  const latitude = Number(finite(site.latitude, "site.latitude", -90, 90).toFixed(4));
  const longitude = Number(finite(site.longitude, "site.longitude", -180, 180).toFixed(4));
  const url = new URL("https://api.met.no/weatherapi/locationforecast/2.0/compact");
  url.search = new URLSearchParams({
    lat: String(latitude),
    lon: String(longitude),
    altitude: String(altitude)
  }).toString();
  const response = await fetchImpl(url.toString(), {
    method: "GET",
    headers: { accept: "application/json", "user-agent": userAgent },
    signal
  });
  if (!response?.ok) fail("MET_NORWAY_HTTP_ERROR", "MET Norway devolvió HTTP " + (response?.status ?? "desconocido") + ".");
  return { url: url.toString(), payload: await response.json() };
}
