#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import { parse } from "csv-parse/sync";

export const SIAP_AGRICULTURAL_SOURCE_CODE = "SIAP_AGRICOLA_MUNI";
export const SIAP_AGRICULTURAL_SOURCE_URL = "https://nube.agricultura.gob.mx/datosAbiertos/Agricola.php";
export const SIAP_AGRICULTURAL_DOWNLOAD_URL = "https://nube.agricultura.gob.mx/index.php?ANIO=2025&view=10AE434F-A2158368-A120BC5A-EDF4AFAA";

const STATE_CODES = new Map([
  [1,"AGS"],[2,"BCN"],[3,"BCS"],[4,"CAM"],[5,"COA"],[6,"COL"],[7,"CHP"],[8,"CHH"],
  [9,"CMX"],[10,"DUR"],[11,"GUA"],[12,"GRO"],[13,"HID"],[14,"JAL"],[15,"MEX"],[16,"MIC"],
  [17,"MOR"],[18,"NAY"],[19,"NLE"],[20,"OAX"],[21,"PUE"],[22,"QRO"],[23,"ROO"],[24,"SLP"],
  [25,"SIN"],[26,"SON"],[27,"TAB"],[28,"TAM"],[29,"TLA"],[30,"VER"],[31,"YUC"],[32,"ZAC"]
]);

const normalizeHeader = value => String(value ?? "").replace(/^\uFEFF/,"")
  .normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]/g,"");

function valueOf(record, aliases) {
  const fields = new Map(Object.entries(record).map(([key,value]) => [normalizeHeader(key),value]));
  for (const alias of aliases) {
    const key = normalizeHeader(alias);
    if (fields.has(key)) return fields.get(key);
  }
  return undefined;
}
function requiredText(record, aliases, label) {
  const value = valueOf(record, aliases);
  if (value === undefined || String(value).trim() === "") throw new Error("Falta el campo " + label + ".");
  return String(value).normalize("NFC").trim();
}
function optionalText(record, aliases) {
  const value = valueOf(record, aliases);
  return value === undefined || String(value).trim() === "" ? null : String(value).normalize("NFC").trim();
}
export function parseSiapNumber(value) {
  if (value === null || value === undefined || String(value).trim() === "") return null;
  let raw = String(value).trim().replace(/[\s$]/g,"").replace(/[^0-9,.-]/g,"");
  if (!raw || raw === "-" || raw === ".") return null;
  const comma = raw.lastIndexOf(","), dot = raw.lastIndexOf(".");
  if (comma >= 0 && dot >= 0) raw = comma > dot ? raw.replace(/\./g,"").replace(",",".") : raw.replace(/,/g,"");
  else if (comma >= 0) raw = raw.length - comma - 1 <= 2 ? raw.replace(",",".") : raw.replace(/,/g,"");
  const number = Number(raw);
  return Number.isFinite(number) ? number : null;
}
const slug = value => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g,"")
  .toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,80) || "sin-especificar";
const nonNegative = (value,label) => {
  const parsed = parseSiapNumber(value);
  if (parsed !== null && parsed < 0) throw new Error(label + " no puede ser negativo.");
  return parsed;
};
function codeOrSlug(record, aliases, labelText) {
  return optionalText(record, aliases) || slug(labelText);
}

export function mapSiapAgriculturalRow(record, { sourceSha256 = null, valueScale = 1000, sourceUrl = SIAP_AGRICULTURAL_SOURCE_URL, sourceRow = null } = {}) {
  if (!record || typeof record !== "object" || Array.isArray(record)) throw new TypeError("La fila SIAP debe ser un objeto.");
  const agriculturalYear = Math.trunc(parseSiapNumber(valueOf(record,["AnioAgricola","AñoAgricola","Anio Agricola","Año Agrícola","Anio","AnioAgr"])) ?? 0);
  if (agriculturalYear < 2003 || agriculturalYear > 2025) throw new Error("Año agrícola fuera de cobertura municipal SIAP 2003–2025: " + agriculturalYear + ".");
  const stateNumber = Math.trunc(parseSiapNumber(valueOf(record,["CveEstado","CveEnt","CveEntidad","IdEstado"])) ?? 0);
  const municipalityNumber = Math.trunc(parseSiapNumber(valueOf(record,["CveMpio","CveMunicipio","CveMpioInegi","IdMunicipio"])) ?? 0);
  const stateCode = STATE_CODES.get(stateNumber);
  if (!stateCode) throw new Error("Clave de entidad SIAP no reconocida: " + stateNumber + ".");
  if (municipalityNumber < 1 || municipalityNumber > 999) throw new Error("Clave municipal SIAP fuera de rango.");
  const stateName = requiredText(record,["Estado","NomEstado","Entidad"],"Estado");
  const municipalityName = requiredText(record,["Municipio","NomMunicipio"],"Municipio");
  const cropName = requiredText(record,["Cultivo","NomCultivo"],"Cultivo");
  const unitName = requiredText(record,["UnidadMedida","Unidad","UnidadProduccion"],"UnidadMedida");
  const cycleName = requiredText(record,["Ciclo","CicloAgricola"],"Ciclo");
  const modalityName = requiredText(record,["Modalidad","ModalidadHidrica","ModalidadHídrica"],"Modalidad");
  const productionVolume = nonNegative(valueOf(record,["Produccion","VolumenProduccion","Volumen"]),"Produccion");
  if (productionVolume === null) throw new Error("Produccion es obligatoria.");
  const sownArea = nonNegative(valueOf(record,["Sembrada","SuperficieSembrada"]),"Sembrada");
  const harvestedArea = nonNegative(valueOf(record,["Cosechada","SuperficieCosechada"]),"Cosechada");
  const damagedArea = nonNegative(valueOf(record,["Siniestrada","SuperficieSiniestrada"]),"Siniestrada");
  const yieldPerHa = nonNegative(valueOf(record,["Rendimiento","Rend"]),"Rendimiento");
  const averageRuralPrice = nonNegative(valueOf(record,["Pmr","PMR","PrecioMedioRural"]),"PMR");
  const sourceValueThousands = nonNegative(valueOf(record,["Valor","ValorProduccion","ValorProducción"]),"Valor");
  const ddrCode = optionalText(record,["CveDDR","CveDdr","CveDistrito"]);
  const ddrLabel = optionalText(record,["DDR","Distrito","NomDDR"]);
  const caderCode = optionalText(record,["CveCader","CveCADER"]);
  const caderLabel = optionalText(record,["Cader","CADER","NomCader"]);
  const varietyName = optionalText(record,["Variedad","NomVariedad"]) || "";
  const cropCode = codeOrSlug(record,["CveCultivo","CveProducto","IdCultivo"],cropName);
  const varietyCode = codeOrSlug(record,["CveVariedad","CveVar","IdVariedad"],varietyName);
  const unitCode = optionalText(record,["CveUnidad","CveUnidadMedida","IdUnidad"]) || slug(unitName);
  const cycleCode = codeOrSlug(record,["CveCiclo","IdCiclo"],cycleName);
  const modalityCode = codeOrSlug(record,["CveModa","CveModalidad","IdModalidad"],modalityName);
  const municipalityCode = String(stateNumber).padStart(2,"0") + "-" + String(municipalityNumber).padStart(3,"0");
  const dimensions = [agriculturalYear,stateCode,municipalityCode,ddrCode || "",caderCode || "",cropCode,varietyCode,unitCode,cycleCode,modalityCode];
  const recordKey = createHash("sha256").update(JSON.stringify(dimensions)).digest("hex");
  return {
    source_code:SIAP_AGRICULTURAL_SOURCE_CODE,
    agricultural_year:agriculturalYear,
    geography_code:"MX-" + stateCode,
    geography_label:stateName,
    state_code:"MX-" + stateCode,
    municipality_code:municipalityCode,
    municipality_label:municipalityName,
    ddr_code:ddrCode,
    ddr_label:ddrLabel,
    cader_code:caderCode,
    cader_label:caderLabel,
    crop_code:cropCode,
    crop_name:cropName,
    variety_code:varietyCode,
    variety_name:varietyName,
    measurement_unit_code:unitCode,
    production_unit:unitName,
    cycle_code:cycleCode,
    cycle_name:cycleName,
    modality_code:modalityCode,
    modality_name:modalityName,
    sown_area_ha:sownArea,
    harvested_area_ha:harvestedArea,
    damaged_area_ha:damagedArea,
    production_volume:productionVolume,
    yield_per_ha:yieldPerHa,
    average_rural_price_mxn:averageRuralPrice,
    price_unit:averageRuralPrice === null ? null : "MXN/" + unitName,
    production_value_source_thousand_mxn:sourceValueThousands,
    production_value_mxn:sourceValueThousands === null ? null : Math.round(sourceValueThousands * valueScale * 100) / 100,
    record_key:recordKey,
    source_sha256:sourceSha256,
    observation_status:"official",
    source_url:sourceUrl,
    notes:"Cierre anual municipal SIAP. El campo Valor fuente se interpreta en miles de MXN y se conserva también convertido a MXN; PMR conserva la unidad publicada.",
    metadata:{
      source_file_sha256:sourceSha256,
      source_row:sourceRow,
      value_scale_from_thousand_mxn:valueScale,
      source_dimensions:{ddrCode,ddrLabel,caderCode,caderLabel,cropCode,varietyCode,unitCode,cycleCode,modalityCode},
      source_metric_units:{area:"ha",production:unitName,yield:unitName + "/ha",price:"MXN/" + unitName}
    }
  };
}

function detectDelimiter(line) {
  return [",",";","\t","|"].map(delimiter => ({delimiter,count:line.split(delimiter).length}))
    .sort((a,b) => b.count-a.count)[0].delimiter;
}
export function parseSiapAgriculturalCsv(csvText, options = {}) {
  if (typeof csvText !== "string" || csvText.trim().length < 50) throw new TypeError("El archivo SIAP agrícola está vacío o es demasiado pequeño.");
  const firstLine = csvText.replace(/^\uFEFF/,"").split(/\r?\n/,1)[0];
  const delimiter = options.delimiter || detectDelimiter(firstLine);
  const records = parse(csvText,{columns:true,bom:true,delimiter,skip_empty_lines:true,trim:true,relax_column_count:true});
  if (!records.length) throw new Error("El CSV SIAP agrícola no contiene filas.");
  const headers = Object.keys(records[0]).map(normalizeHeader);
  const has = (...names) => names.some(name => headers.includes(normalizeHeader(name)));
  if (!has("AnioAgricola","AñoAgricola","Anio Agricola","Año Agrícola","Anio","AnioAgr")
    || !has("CveEstado","CveEnt","CveEntidad","IdEstado")
    || !has("CveMpio","CveMunicipio","CveMpioInegi","IdMunicipio")
    || !has("Estado","NomEstado","Entidad")
    || !has("Municipio","NomMunicipio")
    || !has("Cultivo","NomCultivo")
    || !has("UnidadMedida","Unidad","UnidadProduccion")
    || !has("Ciclo","CicloAgricola")
    || !has("Modalidad","ModalidadHidrica","ModalidadHídrica")
    || !has("Produccion","VolumenProduccion","Volumen")) {
    throw new Error("El CSV no coincide con el diccionario SIAP agrícola esperado (AñoAgricola, CveEstado, CveMpio, Cultivo, UnidadMedida, Ciclo, Modalidad y Produccion).");
  }
  const rows = [], rejected = [];
  for (let index=0; index<records.length; index++) {
    try { rows.push(mapSiapAgriculturalRow(records[index],{...options,sourceRow:index+2})); }
    catch (error) { rejected.push({line:index+2,reason:error.message}); }
  }
  const uniqueKeys = new Set();
  for (const row of rows) {
    if (uniqueKeys.has(row.record_key)) rejected.push({line:null,reason:"Dimensión agrícola duplicada dentro del mismo archivo: "+row.record_key});
    uniqueKeys.add(row.record_key);
  }
  return {rows,rejected,rowsSeen:records.length,delimiter,headers,years:[...new Set(rows.map(row=>row.agricultural_year))].sort((a,b)=>a-b)};
}

async function insertRows(client, rows) {
  const columns = [
    "source_code","agricultural_year","geography_code","geography_label","state_code","municipality_code","municipality_label",
    "ddr_code","ddr_label","cader_code","cader_label","crop_code","crop_name","variety_code","variety_name",
    "measurement_unit_code","production_unit","cycle_code","cycle_name","modality_code","modality_name",
    "sown_area_ha","harvested_area_ha","damaged_area_ha","production_volume","yield_per_ha","average_rural_price_mxn",
    "price_unit","production_value_source_thousand_mxn","production_value_mxn","record_key","source_sha256",
    "observation_status","source_url","notes","metadata"
  ];
  for (let offset=0; offset<rows.length; offset+=250) {
    const batch = rows.slice(offset,offset+250), values = [], tuples = [];
    for (const row of batch) {
      const fields = columns.map(column => row[column]);
      fields[35] = JSON.stringify(row.metadata);
      const start = values.length;
      values.push(...fields);
      tuples.push("(" + fields.map((_,index) => "$" + (start+index+1) + (index===35 ? "::jsonb" : "")).join(",") + ")");
    }
    const sql = "INSERT INTO public.nodaltra_agro_ref_crop_production (" + columns.join(",") + ") VALUES " + tuples.join(",") +
      " ON CONFLICT (source_code,agricultural_year,geography_code,municipality_code,record_key) DO UPDATE SET " +
      "geography_label=EXCLUDED.geography_label,state_code=EXCLUDED.state_code,municipality_label=EXCLUDED.municipality_label," +
      "ddr_code=EXCLUDED.ddr_code,ddr_label=EXCLUDED.ddr_label,cader_code=EXCLUDED.cader_code,cader_label=EXCLUDED.cader_label," +
      "crop_name=EXCLUDED.crop_name,variety_name=EXCLUDED.variety_name,production_unit=EXCLUDED.production_unit," +
      "sown_area_ha=EXCLUDED.sown_area_ha,harvested_area_ha=EXCLUDED.harvested_area_ha,damaged_area_ha=EXCLUDED.damaged_area_ha," +
      "production_volume=EXCLUDED.production_volume,yield_per_ha=EXCLUDED.yield_per_ha," +
      "average_rural_price_mxn=EXCLUDED.average_rural_price_mxn,price_unit=EXCLUDED.price_unit," +
      "production_value_source_thousand_mxn=EXCLUDED.production_value_source_thousand_mxn," +
      "production_value_mxn=EXCLUDED.production_value_mxn,source_sha256=EXCLUDED.source_sha256," +
      "source_url=EXCLUDED.source_url,notes=EXCLUDED.notes,metadata=EXCLUDED.metadata,imported_at=now()";
    await client.query(sql,values);
  }
}

export async function importSiapAgriculturalFile({
  file,
  databaseUrl=process.env.NODALTRA_AGRO_INGEST_DATABASE_URL,
  valueScale=Number(process.env.SIAP_AGRICULTURAL_VALUE_SCALE || 1000),
  dryRun=false,
  minimumRows=Number(process.env.SIAP_AGRICULTURAL_MINIMUM_ROWS || 1000)
} = {}) {
  if (!file) throw new TypeError("Debes indicar --file=<ruta.csv>.");
  if (!Number.isFinite(valueScale) || valueScale <= 0) throw new TypeError("SIAP_AGRICULTURAL_VALUE_SCALE debe ser positivo.");
  const buffer = await readFile(file);
  if (buffer.byteLength < 1000) throw new Error("El archivo SIAP agrícola es menor a 1 KB; se rechaza por seguridad.");
  const sourceSha256 = createHash("sha256").update(buffer).digest("hex");
  const parsed = parseSiapAgriculturalCsv(buffer.toString("utf8"),{sourceSha256,valueScale});
  if (parsed.rowsSeen < minimumRows) throw new Error("El archivo SIAP agrícola tiene menos filas que el mínimo esperado: "+parsed.rowsSeen+" < "+minimumRows+".");
  if (parsed.rejected.length) {
    const sample = parsed.rejected.slice(0,10).map(item => "línea "+(item.line || "duplicada")+": "+item.reason).join("; ");
    throw new Error("Carga cancelada: "+parsed.rejected.length+"/"+parsed.rowsSeen+" filas rechazadas. "+sample);
  }
  if (dryRun) return {
    dryRun:true,sourceSha256,sourceBytes:buffer.byteLength,rowsSeen:parsed.rowsSeen,
    rowsLoaded:parsed.rows.length,rowsRejected:0,years:parsed.years,valueScale
  };
  if (!databaseUrl) throw new Error("Falta NODALTRA_AGRO_INGEST_DATABASE_URL (rol dedicado).");
  const {Pool} = await import("pg");
  const pool = new Pool({connectionString:databaseUrl,max:2,connectionTimeoutMillis:10000,application_name:"nodaltra-siap-agricultural-ingest"});
  const client = await pool.connect();
  let runId = null;
  try {
    await client.query("SET ROLE nodaltra_agro_ingest");
    const prior = await client.query("SELECT run_id,status FROM public.nodaltra_agro_ref_ingestion_runs WHERE source_code=$1 AND source_sha256=$2 LIMIT 1",[SIAP_AGRICULTURAL_SOURCE_CODE,sourceSha256]);
    if (prior.rows[0]?.status === "succeeded") return {skipped:true,reason:"El mismo SHA-256 ya se importó correctamente.",sourceSha256,runId:prior.rows[0].run_id};
    const referenceYear = Math.max(...parsed.years);
    const created = await client.query(
      "INSERT INTO public.nodaltra_agro_ref_ingestion_runs (source_code,reference_year,source_sha256,source_bytes,rows_seen,rows_loaded,rows_rejected,status,metadata) " +
      "VALUES ($1,$2,$3,$4,$5,0,0,'running',$6::jsonb) " +
      "ON CONFLICT (source_code,source_sha256) DO UPDATE SET status='running',rows_seen=EXCLUDED.rows_seen,rows_loaded=0,rows_rejected=0,started_at=now(),completed_at=NULL,error_summary='',metadata=EXCLUDED.metadata RETURNING run_id",
      [SIAP_AGRICULTURAL_SOURCE_CODE,referenceYear,sourceSha256,buffer.byteLength,parsed.rowsSeen,JSON.stringify({
        valueScale,downloadUrl:SIAP_AGRICULTURAL_DOWNLOAD_URL,sourceUrl:SIAP_AGRICULTURAL_SOURCE_URL,
        years:parsed.years,ingestionSchema:"siap-agricultural-municipal-v1"
      })]
    );
    runId = created.rows[0].run_id;
    await client.query("BEGIN");
    try { await insertRows(client,parsed.rows); await client.query("COMMIT"); }
    catch (error) { await client.query("ROLLBACK"); throw error; }
    await client.query("UPDATE public.nodaltra_agro_ref_ingestion_runs SET status='succeeded',rows_loaded=$2,rows_rejected=0,completed_at=now(),error_summary='' WHERE run_id=$1",[runId,parsed.rows.length]);
    return {runId,sourceSha256,sourceBytes:buffer.byteLength,rowsSeen:parsed.rowsSeen,rowsLoaded:parsed.rows.length,rowsRejected:0,years:parsed.years};
  } catch (error) {
    if (runId) try { await client.query("UPDATE public.nodaltra_agro_ref_ingestion_runs SET status='failed',completed_at=now(),error_summary=$2 WHERE run_id=$1",[runId,error.message.slice(0,2000)]); } catch {}
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

function parseArgs(argv) {
  const result = {file:null,dryRun:false};
  for (const argument of argv) {
    if (argument === "--dry-run") result.dryRun = true;
    else if (argument.startsWith("--file=")) result.file = argument.slice(7);
    else if (!argument.startsWith("--")) throw new Error("Argumento no reconocido: "+argument);
  }
  return result;
}
async function main() {
  const result = await importSiapAgriculturalFile(parseArgs(process.argv.slice(2)));
  process.stdout.write(JSON.stringify(result,null,2)+"\n");
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => {
    process.stderr.write("[SIAP agricultural import] "+error.message+"\n");
    process.exitCode = 1;
  });
}
