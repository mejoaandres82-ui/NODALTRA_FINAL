/**
 * Domain validation for the append-only Agro cost ledger.
 * All amounts are integer minor currency units; all cost calculations use
 * database arithmetic, never floating-point money values.
 */
import { createHash } from "node:crypto";

const COST_CODES = new Set([
  "seed","fertilizer","crop_protection","feed","veterinary","medicine","breeding",
  "labor","family_labor","water","energy","fuel","machinery_rental",
  "machinery_depreciation","land_rent","land_opportunity","harvesting",
  "packaging","sorting","storage","cold_storage","transport","commission",
  "insurance","maintenance","financing","administration","other"
]);
const DOMAINS = new Set(["crop","livestock","shared","postharvest"]);
const BASIS = new Set(["actual","estimated","budget","forecast"]);
const RECOGNITION = new Set([
  "consumed_input","service_received","capital_service","imputed_labor",
  "opportunity_cost","financing_cost"
]);
const SOURCES = new Set(["manual","external_document","feed_record"]);
const EVIDENCE = new Set(["declared","documented","disputed"]);
const EVIDENCE_TYPES = new Set(["invoice","receipt","work_log","measurement","photo_reference","laboratory_report","certificate","feed_record","reversal_reason","other"]);
const UNITS = new Set([
  "kg","g","mg","t","l","ml","m3","ha","m2","h","day","animal_day",
  "kWh","unit","piece","sack","bale","box","head","liter","other"
]);
const TARGET_TYPES = new Set([
  "production_unit","production_cycle","production_lot","herd_batch","animal"
]);
const METHODS = new Set([
  "direct","productive_area","animal_days","consumed_quantity",
  "harvested_quantity","measured_hours","machine_hours","energy_kwh","manual_weighted"
]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const IDEMPOTENCY = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{11,179}$/;
const MONEY = /^(?:0|[1-9][0-9]*)$/;
const DECIMAL = /^(?:0|[1-9][0-9]*)(?:\.[0-9]{1,6})?$/;

const errorCodeName=name=>String(name).trim().replace(/[^A-Za-z0-9]+/g,"_").replace(/^_+|_+$/g,"").toUpperCase();
function fail(code,message) {
  const error=new TypeError(message);
  error.code=code;
  return error;
}
function record(value,name) {
  if(!value||typeof value!=="object"||Array.isArray(value))throw fail("INVALID_"+errorCodeName(name),name+" debe ser un objeto.");
  return value;
}
function onlyKeys(value,allowed,name) {
  const unknown=Object.keys(value).filter(key=>!allowed.has(key));
  if(unknown.length)throw fail("UNKNOWN_"+errorCodeName(name)+"_FIELD",name+" contiene campos no permitidos: "+unknown.join(", ")+".");
}
function text(value,name,max,{optional=false}={}) {
  if(optional&&(value===undefined||value===null||value===""))return null;
  if(typeof value!=="string"||!value.trim()||value.trim().length>max)throw fail("INVALID_"+errorCodeName(name),name+" no válido.");
  return value.trim();
}
function decimal(value,name,{positive=true}={}) {
  const normalized=typeof value==="number"&&Number.isFinite(value)?String(value):value;
  if(typeof normalized!=="string"||!DECIMAL.test(normalized)||(positive&&Number(normalized)<=0))throw fail("INVALID_"+errorCodeName(name),name+" debe ser una cantidad decimal positiva con hasta seis decimales.");
  return normalized;
}
function uuid(value,name) {
  if(typeof value!=="string"||!UUID.test(value))throw fail("INVALID_"+errorCodeName(name),"Identificador "+name+" no válido.");
  return value;
}
function integerMinor(value,name="amountMinor") {
  const normalized=typeof value==="number"&&Number.isSafeInteger(value)?String(value):value;
  if(typeof normalized!=="string"||!MONEY.test(normalized)||BigInt(normalized)<=0n||BigInt(normalized)>BigInt(Number.MAX_SAFE_INTEGER))throw fail("INVALID_"+errorCodeName(name),name+" debe ser un entero positivo en unidades menores.");
  return normalized;
}
function currency(value) {
  const normalized=value??"MXN";
  if(typeof normalized!=="string"||! /^[A-Z]{3}$/.test(normalized))throw fail("INVALID_CURRENCY","Moneda ISO 4217 no válida.");
  return normalized;
}
export function validateAgroCostIdempotencyKey(value) {
  if(typeof value!=="string"||!IDEMPOTENCY.test(value))throw fail("INVALID_IDEMPOTENCY_KEY","idempotencyKey debe tener entre 12 y 180 caracteres seguros.");
  return value;
}
function isoDate(value,name,{allowNull=false}={}) {
  if((value===null||value===undefined||value==="")&&allowNull)return null;
  if(typeof value!=="string")throw fail("INVALID_"+errorCodeName(name),name+" debe ser una fecha ISO.");
  const parsed=new Date(value);
  if(!Number.isFinite(parsed.getTime()))throw fail("INVALID_"+errorCodeName(name),name+" no es una fecha válida.");
  return parsed.toISOString();
}
export function normalizeAgroCostEvidence(value,max=8192) {
  const input=value??[];
  if(!Array.isArray(input)||input.length>20)throw fail("INVALID_EVIDENCE","evidence debe ser una lista de hasta 20 referencias.");
  const normalized=input.map((item,index)=>{
    if(!item||typeof item!=="object"||Array.isArray(item))throw fail("INVALID_EVIDENCE_ITEM","Cada referencia de evidencia debe ser un objeto.");
    const allowed=new Set(["type","reference","sha256","observedAt","method"]);
    const unknown=Object.keys(item).filter(key=>!allowed.has(key));
    if(unknown.length)throw fail("UNKNOWN_EVIDENCE_FIELD","La evidencia contiene campos no permitidos: "+unknown.join(", ")+".");
    const type=text(item.type,"evidenceType",40);
    if(!EVIDENCE_TYPES.has(type))throw fail("INVALID_EVIDENCE_TYPE","El tipo de evidencia no está en el catálogo v1.");
    const reference=item.reference==null?null:text(item.reference,"evidenceReference",240);
    const sha256=item.sha256==null?null:text(item.sha256,"evidenceSha256",64);
    if(sha256!==null&&!/^[a-f0-9]{64}$/i.test(sha256))throw fail("INVALID_EVIDENCE_HASH","sha256 de evidencia no es válido.");
    const observedAt=item.observedAt==null?null:isoDate(item.observedAt,"evidenceObservedAt");
    const method=item.method==null?null:text(item.method,"evidenceMethod",180);
    if(reference===null&&sha256===null)throw fail("EVIDENCE_REFERENCE_REQUIRED","Cada evidencia requiere folio o hash.");
    return {type,reference,sha256,observedAt,method};
  });
  const encoded=JSON.stringify(normalized);
  if(new TextEncoder().encode(encoded).byteLength>max)throw fail("EVIDENCE_TOO_LARGE","evidence supera el límite permitido.");
  return normalized;
}
export function canonicalAgroCostJson(value) {
  if(Array.isArray(value))return "["+value.map(canonicalAgroCostJson).join(",")+"]";
  if(value&&typeof value==="object")return "{"+Object.keys(value).sort().map(key=>JSON.stringify(key)+":"+canonicalAgroCostJson(value[key])).join(",")+"}";
  return JSON.stringify(value);
}
export function hashAgroCostRequest(value) {
  return createHash("sha256").update(canonicalAgroCostJson(value)).digest("hex");
}

export function normalizeAgroCostEntry(input) {
  const value=record(input,"cost entry");
  onlyKeys(value,new Set([
    "domain","costCode","recordBasis","recognitionBasis","incurredAt",
    "servicePeriodStart","servicePeriodEnd","quantity","quantityUnit",
    "amountMinor","currency","sourceType","sourceId","sourceComponent",
    "evidenceStatus","evidence","idempotencyKey"
  ]),"cost entry");
  if(!DOMAINS.has(value.domain))throw fail("INVALID_COST_DOMAIN","domain no está habilitado.");
  if(!COST_CODES.has(value.costCode))throw fail("INVALID_COST_CODE","costCode no está habilitado.");
  if(!BASIS.has(value.recordBasis))throw fail("INVALID_COST_BASIS","recordBasis no está habilitado.");
  if(!RECOGNITION.has(value.recognitionBasis))throw fail("INVALID_RECOGNITION_BASIS","recognitionBasis no está habilitado.");
  if(!SOURCES.has(value.sourceType))throw fail("INVALID_COST_SOURCE","sourceType no está habilitado para captura.");
  if(!EVIDENCE.has(value.evidenceStatus??"declared"))throw fail("INVALID_EVIDENCE_STATUS","evidenceStatus no está habilitado.");
  if(value.domain==="crop"&&["feed","veterinary","medicine","breeding","animal_days"].includes(value.costCode))throw fail("COST_CODE_DOMAIN_MISMATCH","costCode no corresponde al dominio crop.");
  if(value.domain==="livestock"&&["seed","fertilizer","crop_protection","harvesting"].includes(value.costCode))throw fail("COST_CODE_DOMAIN_MISMATCH","costCode no corresponde al dominio livestock.");
  const incurredAt=isoDate(value.incurredAt,"incurredAt");
  if(value.recordBasis==="actual"&&new Date(incurredAt).getTime()>Date.now()+300000)throw fail("FUTURE_COST_DATE","Un costo real no puede tener una fecha efectiva futura.");
  const quantity=value.quantity===undefined||value.quantity===null?null:decimal(value.quantity,"quantity");
  const quantityUnit=value.quantityUnit==null?null:text(value.quantityUnit,"quantityUnit",40);
  if((quantity===null)!==(quantityUnit===null))throw fail("COST_QUANTITY_UNIT_REQUIRED","quantity y quantityUnit deben proporcionarse juntos.");
  if(quantityUnit&&!UNITS.has(quantityUnit))throw fail("UNSUPPORTED_COST_UNIT","quantityUnit no está en el catálogo v1.");
  const servicePeriodStart=value.servicePeriodStart?isoDate(value.servicePeriodStart,"servicePeriodStart").slice(0,10):null;
  const servicePeriodEnd=value.servicePeriodEnd?isoDate(value.servicePeriodEnd,"servicePeriodEnd").slice(0,10):null;
  if(servicePeriodStart&&servicePeriodEnd&&servicePeriodEnd<servicePeriodStart)throw fail("INVALID_COST_SERVICE_PERIOD","El fin del periodo no puede ser anterior al inicio.");
  if(value.recordBasis==="actual"&&new Date(incurredAt).getTime()>Date.now()+300000)throw fail("INVALID_ACTUAL_COST_DATE","La fecha de un costo real no puede ser futura.");
  if(value.sourceType==="feed_record"&&(value.domain!=="livestock"||value.costCode!=="feed"||value.recognitionBasis!=="consumed_input"||value.sourceComponent!=="direct_uninventoried"))throw fail("INVALID_FEED_COST_MAPPING","feed_record requiere dominio livestock, código feed, consumo y confirmación directa fuera de inventario.");
  const evidence=normalizeAgroCostEvidence(value.evidence);
  if((value.evidenceStatus??"declared")==="documented"&&evidence.length===0)throw fail("DOCUMENTED_EVIDENCE_REQUIRED","Un costo marcado como documentado requiere al menos una referencia de evidencia.");
  return Object.freeze({
    domain:value.domain,
    costCode:value.costCode,
    recordBasis:value.recordBasis,
    recognitionBasis:value.recognitionBasis,
    incurredAt,
    servicePeriodStart,
    servicePeriodEnd,
    quantity,
    quantityUnit,
    amountMinor:integerMinor(value.amountMinor),
    currency:currency(value.currency),
    sourceType:value.sourceType,
    sourceId:text(value.sourceId,"sourceId",180),
    sourceComponent:text(value.sourceComponent??"primary","sourceComponent",80),
    evidenceStatus:value.evidenceStatus??"declared",
    evidence,
    idempotencyKey:validateAgroCostIdempotencyKey(value.idempotencyKey)
  });
}

export function normalizeAgroCostAllocation(input) {
  const value=record(input,"allocation");
  onlyKeys(value,new Set([
    "targetType","targetId","allocatedAmountMinor","allocationMethod",
    "driverValue","driverUnit","allocationPeriodStart","allocationPeriodEnd",
    "formulaVersion","allocationNote","idempotencyKey"
  ]),"allocation");
  if(!TARGET_TYPES.has(value.targetType))throw fail("INVALID_COST_TARGET_TYPE","targetType no está habilitado.");
  const targetId=uuid(value.targetId,"targetId");
  if(!METHODS.has(value.allocationMethod))throw fail("INVALID_ALLOCATION_METHOD","allocationMethod no está habilitado.");
  const driverValue=value.driverValue==null?null:decimal(value.driverValue,"driverValue");
  const driverUnit=value.driverUnit==null?null:text(value.driverUnit,"driverUnit",40);
  if((driverValue===null)!==(driverUnit===null))throw fail("ALLOCATION_DRIVER_REQUIRED","driverValue y driverUnit deben proporcionarse juntos.");
  if(value.allocationMethod==="direct"&&driverValue!==null)throw fail("DIRECT_ALLOCATION_HAS_DRIVER","Una asignación directa no usa driver.");
  if(value.allocationMethod!=="direct"&&driverValue===null)throw fail("ALLOCATION_DRIVER_REQUIRED","El método seleccionado requiere driver.");
  const start=value.allocationPeriodStart?isoDate(value.allocationPeriodStart,"allocationPeriodStart").slice(0,10):null;
  const end=value.allocationPeriodEnd?isoDate(value.allocationPeriodEnd,"allocationPeriodEnd").slice(0,10):null;
  if(start&&end&&end<start)throw fail("INVALID_ALLOCATION_PERIOD","El fin del periodo no puede ser anterior al inicio.");
  const formulaVersion=value.formulaVersion??1;
  if(!Number.isInteger(formulaVersion)||formulaVersion<1||formulaVersion>1000)throw fail("INVALID_FORMULA_VERSION","formulaVersion no es válida.");
  return Object.freeze({
    targetType:value.targetType,
    targetId,
    allocatedAmountMinor:integerMinor(value.allocatedAmountMinor,"allocatedAmountMinor"),
    allocationMethod:value.allocationMethod,
    driverValue,
    driverUnit,
    allocationPeriodStart:start,
    allocationPeriodEnd:end,
    formulaVersion,
    allocationNote:text(value.allocationNote??"","allocationNote",500,{optional:true}),
    idempotencyKey:validateAgroCostIdempotencyKey(value.idempotencyKey)
  });
}


/**
 * Split one cost across lots using each lot's ORIGINAL produced quantity.
 * Losses and current available stock are intentionally not allocation drivers.
 * Largest-remainder rounding conserves every minor currency unit exactly.
 */
export function calculateAgroCostProration(amountMinor, lots) {
  const amountText = typeof amountMinor === "number" && Number.isSafeInteger(amountMinor)
    ? String(amountMinor) : amountMinor;
  if (typeof amountText !== "string" || !/^[1-9][0-9]*$/.test(amountText)) {
    throw fail("INVALID_PRORATION_AMOUNT", "amountMinor debe ser un entero positivo en unidades menores.");
  }
  const amount = BigInt(amountText);
  if (amount > 9223372036854775807n) {
    throw fail("PRORATION_AMOUNT_TOO_LARGE", "El importe supera el límite bigint del ledger.");
  }
  if (!Array.isArray(lots) || lots.length < 2 || lots.length > 500) {
    throw fail("INVALID_PRORATION_LOTS", "El prorrateo requiere entre dos y 500 lotes.");
  }
  const scale = 1000000n;
  const normalized = lots.map((lot, index) => {
    if (!lot || typeof lot !== "object" || Array.isArray(lot)) {
      throw fail("INVALID_PRORATION_LOT", "Cada lote debe ser un objeto.");
    }
    const productionLotId = uuid(lot.productionLotId, "productionLotId");
    const raw = typeof lot.quantityProduced === "number" && Number.isFinite(lot.quantityProduced)
      ? String(lot.quantityProduced) : lot.quantityProduced;
    if (typeof raw !== "string" || !DECIMAL.test(raw)) {
      throw fail("INVALID_ORIGINAL_LOT_VOLUME", "quantityProduced debe ser una cantidad decimal original con hasta seis decimales.");
    }
    const [whole, fraction = ""] = raw.split(".");
    const quantityMicros = BigInt(whole) * scale + BigInt((fraction + "000000").slice(0, 6));
    if (quantityMicros <= 0n) {
      throw fail("INVALID_ORIGINAL_LOT_VOLUME", "Cada lote debe tener producción original positiva.");
    }
    const quantityUnit = text(lot.quantityUnit, "quantityUnit", 40);
    if (!UNITS.has(quantityUnit)) throw fail("UNSUPPORTED_PRORATION_UNIT", "La unidad del volumen original no está habilitada.");
    return {
      productionLotId, quantityMicros, quantityUnit,
      quantityProduced: whole + "." + (fraction + "000000").slice(0, 6),
      inputIndex: index
    };
  });
  if (new Set(normalized.map(item => item.productionLotId)).size !== normalized.length) {
    throw fail("DUPLICATE_PRORATION_LOT", "Un lote no puede aparecer más de una vez en el mismo prorrateo.");
  }
  const units = new Set(normalized.map(item => item.quantityUnit));
  if (units.size !== 1) throw fail("PRORATION_UNIT_MISMATCH", "No se pueden prorratear lotes con unidades físicas distintas.");
  const totalVolume = normalized.reduce((sum, item) => sum + item.quantityMicros, 0n);
  const shares = normalized.map(item => {
    const numerator = amount * item.quantityMicros;
    return {
      ...item,
      allocatedAmountMinor: numerator / totalVolume,
      remainder: numerator % totalVolume
    };
  });
  let unallocatedMinor = amount - shares.reduce((sum, item) => sum + item.allocatedAmountMinor, 0n);
  const remainderOrder = [...shares].sort((a, b) => {
    if (a.remainder === b.remainder) return a.productionLotId.localeCompare(b.productionLotId);
    return a.remainder > b.remainder ? -1 : 1;
  });
  for (let i = 0; unallocatedMinor > 0n; i++, unallocatedMinor--) {
    remainderOrder[i].allocatedAmountMinor += 1n;
  }
  const formatQuantity = value => {
    const whole = value / scale;
    const fraction = (value % scale).toString().padStart(6, "0");
    return whole.toString() + "." + fraction;
  };
  return {
    allocationBasis: "original_quantity_produced",
    totalOriginalProductionQuantity: formatQuantity(totalVolume),
    quantityUnit: normalized[0].quantityUnit,
    totalAmountMinor: amount.toString(),
    allocations: shares
      .sort((a, b) => a.productionLotId.localeCompare(b.productionLotId))
      .map(item => ({
        productionLotId: item.productionLotId,
        originalQuantityProduced: item.quantityProduced,
        quantityUnit: item.quantityUnit,
        allocatedAmountMinor: item.allocatedAmountMinor.toString()
      }))
  };
}
