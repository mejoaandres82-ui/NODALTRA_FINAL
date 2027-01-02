import { createHash, randomUUID } from "node:crypto";
import { HttpInputError } from "./http.mjs";
import { hashAgroCostRequest, validateAgroCostIdempotencyKey } from "./agro-costs.mjs";

const CATEGORIES=new Set(["seed","fertilizer","crop_protection","feed","veterinary_medicine","veterinary_supply","packaging","substrate","fuel","other"]);
const DOMAINS=new Set(["crop","livestock","shared"]),UNITS=new Set(["g","kg","ml","l","unit"]);
const POLICIES=new Set(["fifo","fefo"]),STORAGE=new Set(["ambient","dry","cool","cold","frozen","hazardous","segregated","other"]);
const TARGETS=Object.freeze({production_unit:"production_unit_id",production_cycle:"production_cycle_id",production_lot:"production_lot_id",herd_batch:"herd_batch_id",animal:"animal_id"});
const COST_CODES=Object.freeze({seed:"seed",fertilizer:"fertilizer",crop_protection:"crop_protection",feed:"feed",veterinary_medicine:"medicine",veterinary_supply:"veterinary",packaging:"packaging",substrate:"other",fuel:"fuel",other:"other"});
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DECIMAL=/^(?:0|[1-9][0-9]*)(?:\.[0-9]{1,6})?$/;
const fail=(code,message,status=400)=>{throw new HttpInputError(code,message,status);};
const hash=value=>createHash("sha256").update(String(value)).digest("hex");
const keyFor=(prefix,...parts)=>prefix+":"+hash(parts.join(":")).slice(0,40);
const text=(v,n,max,{optional=false}={})=>{if(optional&&(v==null||v===""))return null;if(typeof v!=="string"||!v.trim()||v.trim().length>max)fail("INVALID_"+n.toUpperCase().replace(/[^A-Z0-9]+/g,"_"),n+" no válido.");return v.trim();};
const dec=(v,n)=>{const x=typeof v==="number"&&Number.isFinite(v)?String(v):v;if(typeof x!=="string"||!DECIMAL.test(x)||Number(x)<=0)fail("INVALID_"+n.toUpperCase(),n+" debe ser decimal positivo de hasta seis posiciones.");return x;};
const id=(v,n)=>{if(typeof v!=="string"||!UUID.test(v))fail("INVALID_"+n.toUpperCase(),"Identificador "+n+" no válido.");return v;};
const stamp=(v)=>{const d=v==null?new Date():new Date(v);if(!Number.isFinite(d.getTime()))fail("INVALID_OCCURRED_AT","Fecha del movimiento no válida.");if(d.getTime()>Date.now()+300000)fail("FUTURE_OCCURRED_AT","El evento no puede registrarse con fecha futura.");return d.toISOString();};
const minor=(v,n,{zero=false}={})=>{if(!Number.isSafeInteger(v)||v<(zero?0:1))fail("INVALID_"+n.toUpperCase(),n+" debe ser entero en unidades menores.");return v;};
const scaled=v=>{const [w,f=""]=String(v).split(".");return BigInt(w)*1000000n+BigInt((f+"000000").slice(0,6));};
const scaledText=v=>{const n=v<0n?-v:v,whole=n/1000000n,fraction=(n%1000000n).toString().padStart(6,"0").replace(/0+$/,"");return (v<0n?"-":"")+whole+(fraction?"."+fraction:"");};
const proRata=(total,part,balance)=>{if(balance<=0n||part<0n||part>balance)fail("INVALID_STOCK_VALUE","Saldo físico o valor del lote no válido.",409);const amount=BigInt(total);if(part===balance)return amount;return (amount*part+balance/2n)/balance;};
export function calculateAgroInputIssueValue(balanceQuantity,balanceValueMinor,issueQuantity){
 const balance=scaled(balanceQuantity),issue=scaled(issueQuantity);
 return proRata(balanceValueMinor,issue,balance).toString();
}
const purchaseValue=(quantity,unitMinor)=>{
  const [whole,fraction=""]=String(unitMinor).split(".");
  const priceScaled=BigInt(whole)*10000n+BigInt((fraction+"0000").slice(0,4));
  const value=(scaled(quantity)*priceScaled+5000000000n)/10000000000n;
  if(value>BigInt(Number.MAX_SAFE_INTEGER))fail("AMOUNT_TOO_LARGE","El valor de recepción supera el límite seguro.");
  return Number(value);
};
export function calculateAgroInputReceiptValue(purchaseQuantity,unitPriceMinor){
 return String(purchaseValue(purchaseQuantity,unitPriceMinor));
}

function normalizeTarget(type,value){
  if(!TARGETS[type])fail("INVALID_PRODUCTION_TARGET","Selecciona unidad, ciclo, lote, hato o animal.");
  return {type,id:id(value,"targetId"),column:TARGETS[type]};
}
async function validateTarget(client,tenantId,locationId,target,itemDomain){
  const statements={
    production_unit:"SELECT unit_type AS context FROM public.nodaltra_agro_production_units WHERE tenant_id=$1 AND location_id=$2 AND production_unit_id=$3",
    production_cycle:"SELECT cycle_type AS context FROM public.nodaltra_agro_production_cycles WHERE tenant_id=$1 AND location_id=$2 AND production_cycle_id=$3",
    production_lot:"SELECT product_category AS context FROM public.nodaltra_agro_lots WHERE tenant_id=$1 AND location_id=$2 AND production_lot_id=$3",
    herd_batch:"SELECT 'livestock'::text AS context FROM public.nodaltra_agro_herd_batches WHERE tenant_id=$1 AND location_id=$2 AND herd_batch_id=$3",
    animal:"SELECT 'livestock'::text AS context FROM public.nodaltra_agro_animals WHERE tenant_id=$1 AND location_id=$2 AND animal_id=$3"
  };
  const r=await client.query(statements[target.type],[tenantId,locationId,target.id]);
  if(!r.rowCount)fail("PRODUCTION_TARGET_NOT_FOUND","El destino productivo no existe en esta sucursal.",404);
  const value=r.rows[0].context;
  const targetDomain=target.type==="herd_batch"||target.type==="animal"||
    ["livestock","apiculture","aquaculture"].includes(value)||
    ["livestock","dairy","eggs","honey","aquaculture","feed"].includes(value)||
    ["ranch","dairy","poultry_house","feedlot","aquaculture_farm","apiary"].includes(value)
      ?"livestock":
    value==="crop"||["farm","greenhouse","orchard"].includes(value)
      ?"crop":"shared";
  if(itemDomain!=="shared"&&targetDomain!==itemDomain)
    fail("INPUT_TARGET_DOMAIN_MISMATCH","El dominio del insumo no coincide con el destino productivo.",409);
  return targetDomain;
}
const itemSelect='input_item_id AS "inputItemId",item_code AS "itemCode",name,description,input_category AS "inputCategory",domain,base_unit AS "baseUnit",issue_policy AS "issuePolicy",requires_supplier_batch AS "requiresSupplierBatch",expiry_required AS "expiryRequired",storage_class AS "storageClass",active_ingredient AS "activeIngredient",formulation,concentration,product_registration_reference AS "productRegistrationReference",variety_or_hybrid AS "varietyOrHybrid",nutrient_grade AS "nutrientGrade",species_target AS "speciesTarget",production_stage AS "productionStage",withdrawal_days AS "withdrawalDays",status';
const lotBalanceSql=String.raw`SELECT l.input_lot_id AS "inputLotId",l.lot_code AS "lotCode",l.input_item_id AS "inputItemId",
 l.supplier_lot_code AS "supplierLotCode",l.manufactured_on AS "manufacturedOn",l.expires_on AS "expiresOn",
 l.received_at AS "receivedAt",l.storage_area AS "storageArea",l.purchase_quantity::text AS "purchaseQuantity",
 l.purchase_unit AS "purchaseUnit",l.quantity_received::text AS "quantityReceived",l.base_unit AS "baseUnit",
 l.acquisition_value_minor::text AS "acquisitionValueMinor",l.currency,l.initial_status AS "initialStatus",
 COALESCE(b.quantity,0)::text AS "quantityAvailable",COALESCE(b.value,0)::text AS "valueAvailableMinor",
 COALESCE(se.status,l.initial_status) AS "status"
FROM public.nodaltra_agro_input_lots l
LEFT JOIN LATERAL (
 SELECT sum(m.quantity_delta)::numeric(20,6) AS quantity,sum(m.value_delta_minor)::numeric(24,0) AS value
 FROM public.nodaltra_agro_input_movements m
 WHERE m.tenant_id=l.tenant_id AND m.location_id=l.location_id AND m.input_lot_id=l.input_lot_id
) b ON true
LEFT JOIN LATERAL (
 SELECT e.status FROM public.nodaltra_agro_input_lot_status_events e
 WHERE e.tenant_id=l.tenant_id AND e.location_id=l.location_id AND e.input_lot_id=l.input_lot_id
 ORDER BY e.occurred_at DESC,e.status_event_id DESC LIMIT 1
) se ON true`;

export function normalizeAgroInputItem(v){
 if(!v||typeof v!=="object"||Array.isArray(v))fail("INVALID_INPUT_ITEM","Artículo debe ser un objeto.");
 const allowed=new Set(["itemCode","name","description","inputCategory","domain","baseUnit","issuePolicy","requiresSupplierBatch","expiryRequired","storageClass","activeIngredient","formulation","concentration","productRegistrationReference","varietyOrHybrid","nutrientGrade","speciesTarget","productionStage","withdrawalDays"]);
 const unknown=Object.keys(v).filter(k=>!allowed.has(k));if(unknown.length)fail("UNKNOWN_INPUT_ITEM_FIELD","Campos no permitidos: "+unknown.join(", "));
 if(!CATEGORIES.has(v.inputCategory)||!DOMAINS.has(v.domain)||!UNITS.has(v.baseUnit)||!POLICIES.has(v.issuePolicy??"fifo")||!STORAGE.has(v.storageClass??"ambient"))fail("INVALID_INPUT_CLASSIFICATION","Clasificación de insumo no válida.");
 const domainOk=(["seed","fertilizer","crop_protection","substrate"].includes(v.inputCategory)&&["crop","shared"].includes(v.domain))||(["feed","veterinary_medicine","veterinary_supply"].includes(v.inputCategory)&&["livestock","shared"].includes(v.domain))||(["packaging","fuel","other"].includes(v.inputCategory)&&DOMAINS.has(v.domain));
 if(!domainOk)fail("INPUT_ITEM_DOMAIN_MISMATCH","Categoría no corresponde al dominio.");
 for(const k of ["requiresSupplierBatch","expiryRequired"])if(v[k]!==undefined&&typeof v[k]!=="boolean")fail("INVALID_"+k.toUpperCase(),k+" debe ser booleano.");
 if(v.expiryRequired===true&&v.requiresSupplierBatch!==true)fail("EXPIRY_REQUIRES_SUPPLIER_BATCH","Caducidad obligatoria requiere lote del proveedor.");
 const days=v.withdrawalDays==null?null:v.withdrawalDays;if(days!==null&&(!Number.isInteger(days)||days<0||days>3650))fail("INVALID_WITHDRAWAL_DAYS","Periodo de retiro no válido.");
 return {itemCode:text(v.itemCode,"itemCode",80),name:text(v.name,"name",180),description:text(v.description??"","description",1200,{optional:true})??"",inputCategory:v.inputCategory,domain:v.domain,baseUnit:v.baseUnit,issuePolicy:v.issuePolicy??"fifo",requiresSupplierBatch:v.requiresSupplierBatch??false,expiryRequired:v.expiryRequired??false,storageClass:v.storageClass??"ambient",activeIngredient:text(v.activeIngredient,"activeIngredient",180,{optional:true}),formulation:text(v.formulation,"formulation",120,{optional:true}),concentration:text(v.concentration,"concentration",120,{optional:true}),productRegistrationReference:text(v.productRegistrationReference,"productRegistrationReference",120,{optional:true}),varietyOrHybrid:text(v.varietyOrHybrid,"varietyOrHybrid",160,{optional:true}),nutrientGrade:text(v.nutrientGrade,"nutrientGrade",120,{optional:true}),speciesTarget:text(v.speciesTarget,"speciesTarget",120,{optional:true}),productionStage:text(v.productionStage,"productionStage",120,{optional:true}),withdrawalDays:days};
}
export async function createAgroInputItem(client,{tenantId,locationId,userId,input}){
 const i=normalizeAgroInputItem(input);
 const r=await client.query(
  `INSERT INTO public.nodaltra_agro_input_items(tenant_id,location_id,input_item_id,item_code,name,description,input_category,domain,base_unit,issue_policy,requires_supplier_batch,expiry_required,storage_class,active_ingredient,formulation,concentration,product_registration_reference,variety_or_hybrid,nutrient_grade,species_target,production_stage,withdrawal_days,created_by)
  VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23) RETURNING `+itemSelect,
  [tenantId,locationId,randomUUID(),i.itemCode,i.name,i.description,i.inputCategory,i.domain,i.baseUnit,i.issuePolicy,i.requiresSupplierBatch,i.expiryRequired,i.storageClass,i.activeIngredient,i.formulation,i.concentration,i.productRegistrationReference,i.varietyOrHybrid,i.nutrientGrade,i.speciesTarget,i.productionStage,i.withdrawalDays,userId]
 );
 return r.rows[0];
}
export async function listAgroInputItems(client,{tenantId,locationId}){
 const r=await client.query("SELECT "+itemSelect+",created_at AS \"createdAt\",updated_at AS \"updatedAt\" FROM public.nodaltra_agro_input_items WHERE tenant_id=$1 AND location_id=$2 ORDER BY status,input_category,name LIMIT 500",[tenantId,locationId]);
 return r.rows;
}
export async function listAgroInputLots(client,{tenantId,locationId,inputItemId=null,includeEmpty=false}){
 const r=await client.query(lotBalanceSql+String.raw` WHERE l.tenant_id=$1 AND l.location_id=$2 AND ($3::uuid IS NULL OR l.input_item_id=$3) AND ($4::boolean=true OR COALESCE(b.quantity,0)>0) ORDER BY l.expires_on ASC NULLS LAST,l.received_at,l.input_lot_id LIMIT 1000`,[tenantId,locationId,inputItemId,includeEmpty]);
 return r.rows;
}
export async function createAgroInputLotFromReceipt(client,{tenantId,locationId,userId,purchaseOrderId,purchaseOrderLineId,receiptId,receiptLineId,inspectionStatus}){
 const r=await client.query(
  `SELECT l.agro_input_item_id AS "inputItemId",l.agro_input_quantity_per_purchase_unit::text AS "conversionFactor",l.agro_input_base_unit_snapshot AS "baseUnit",
   l.purchase_unit AS "purchaseUnit",rr.accepted_quantity::text AS "acceptedQuantity",rr.unit_cost_minor::text AS "receiptUnitCostMinor",
   rr.supplier_lot_code AS "supplierLotCode",rr.manufactured_on AS "manufacturedOn",rr.expires_on AS "expiresOn",
   rr.storage_area AS "storageArea",rr.certificate_reference AS "certificateReference",rr.inspection_status AS "inspectionStatus",
   p.supplier_id AS "supplierId",p.currency
  FROM public.nodaltra_purchase_order_lines l
  JOIN public.nodaltra_purchase_orders p ON p.tenant_id=l.tenant_id AND p.location_id=l.location_id AND p.purchase_order_id=l.purchase_order_id
  JOIN public.nodaltra_goods_receipt_lines rr ON rr.tenant_id=l.tenant_id AND rr.location_id=l.location_id AND rr.purchase_order_id=l.purchase_order_id AND rr.purchase_order_line_id=l.line_id
  WHERE l.tenant_id=$1 AND l.location_id=$2 AND l.purchase_order_id=$3 AND l.line_id=$4 AND rr.receipt_id=$5 AND rr.receipt_line_id=$6`,
  [tenantId,locationId,purchaseOrderId,purchaseOrderLineId,receiptId,receiptLineId]
 );
 if(!r.rowCount||!r.rows[0].inputItemId)fail("AGRO_INPUT_PURCHASE_LINE_NOT_FOUND","Línea no vinculada a artículo Agro.",409);
 const x=r.rows[0];if(x.inspectionStatus==="rejected"||Number(x.acceptedQuantity)<=0)fail("AGRO_INPUT_RECEIPT_NOT_ACCEPTED","Cantidad rechazada no genera existencias.",409);
 const item=await client.query("SELECT requires_supplier_batch,expiry_required FROM public.nodaltra_agro_input_items WHERE tenant_id=$1 AND location_id=$2 AND input_item_id=$3 AND status='active'",[tenantId,locationId,x.inputItemId]);
 if(!item.rowCount)fail("AGRO_INPUT_ITEM_INACTIVE","Artículo de insumo inexistente o inactivo.",409);
 if(item.rows[0].requires_supplier_batch&&!x.supplierLotCode)fail("SUPPLIER_LOT_REQUIRED","Lote de proveedor obligatorio.");
 if(item.rows[0].expiry_required&&!x.expiresOn)fail("INPUT_EXPIRY_REQUIRED","Fecha de caducidad obligatoria.");
 const baseQty=(scaled(x.acceptedQuantity)*scaled(x.conversionFactor)+500000n)/1000000n;
 const acquisitionValue=purchaseValue(x.acceptedQuantity,x.receiptUnitCostMinor);
 const lotId=randomUUID(),movementId=randomUUID(),lotCode="AI-"+new Date().toISOString().slice(0,10).replace(/-/g,"")+"-"+lotId.slice(0,8).toUpperCase();
 const initialStatus=x.inspectionStatus==="quarantined"?"quarantined":"available";
 await client.query(
  `INSERT INTO public.nodaltra_agro_input_lots(tenant_id,location_id,input_lot_id,lot_code,input_item_id,supplier_id,receipt_id,receipt_line_id,purchase_order_id,purchase_order_line_id,supplier_lot_code,manufactured_on,expires_on,storage_area,purchase_quantity,purchase_unit,quantity_per_purchase_unit,quantity_received,base_unit,acquisition_value_minor,currency,initial_status,certificate_reference,created_by)
  VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24)`,
  [tenantId,locationId,lotId,lotCode,x.inputItemId,x.supplierId,receiptId,receiptLineId,purchaseOrderId,purchaseOrderLineId,x.supplierLotCode,x.manufacturedOn,x.expiresOn,x.storageArea,x.acceptedQuantity,x.purchaseUnit,x.conversionFactor,scaledText(baseQty),x.baseUnit,acquisitionValue,x.currency.trim(),initialStatus,x.certificateReference,userId]
 );
 const requestHash=hashAgroCostRequest({receiptId,receiptLineId,lotId,baseQuantity:scaledText(baseQty),acquisitionValue});
 await client.query(
  `INSERT INTO public.nodaltra_agro_input_movements(tenant_id,location_id,movement_id,input_lot_id,movement_type,quantity_delta,value_delta_minor,currency,source_type,source_id,source_component,reference_note,idempotency_key,request_sha256,actor_id)
  VALUES($1,$2,$3,$4,'receipt',$5,$6,$7,'goods_receipt_line',$8,'accepted','Recepción aceptada',$9,$10,$11)`,
  [tenantId,locationId,movementId,lotId,scaledText(baseQty),acquisitionValue,x.currency.trim(),receiptLineId,keyFor("agro-input-receipt",receiptId,receiptLineId),requestHash,userId]
 );
 return {inputLotId:lotId,lotCode,quantityReceived:scaledText(baseQty),baseUnit:x.baseUnit,acquisitionValueMinor:acquisitionValue,currency:x.currency.trim(),status:initialStatus,movementId};
}
async function selectAvailableLots(client,{tenantId,locationId,inputItemId,inputLotId,lotIds,issuePolicy}){
 const order=issuePolicy==="fefo"?"l.expires_on ASC NULLS LAST,l.received_at,l.input_lot_id":"l.received_at,l.input_lot_id";
 const sql=lotBalanceSql+String.raw` WHERE l.tenant_id=$1 AND l.location_id=$2 AND l.input_item_id=$3
  AND ($4::uuid IS NULL OR l.input_lot_id=$4)
  AND ($5::uuid[] IS NULL OR l.input_lot_id=ANY($5::uuid[]))
  AND COALESCE(b.quantity,0)>0 AND COALESCE(se.status,l.initial_status)='available'
  AND (l.expires_on IS NULL OR l.expires_on>=current_date)
 ORDER BY `+order;
 const r=await client.query(sql,[tenantId,locationId,inputItemId,inputLotId,lotIds]);
 return r.rows;
}
export async function issueAgroInput(client,{tenantId,locationId,userId,inputItemId,input,now=new Date()}){
 const allowed=new Set(["quantity","inputLotId","targetType","targetId","occurredAt","idempotencyKey","note"]);
 const unknown=Object.keys(input||{}).filter(k=>!allowed.has(k));if(unknown.length)fail("UNKNOWN_CONSUMPTION_FIELD","Campos de consumo no permitidos: "+unknown.join(", "));
 const key=validateAgroCostIdempotencyKey(input.idempotencyKey),quantity=dec(input.quantity,"quantity"),requested=scaled(quantity);
 const target=normalizeTarget(input.targetType,input.targetId),occurredAt=stamp(input.occurredAt??now.toISOString()),note=text(input.note,"note",500,{optional:true}),inputLotId=input.inputLotId?id(input.inputLotId,"inputLotId"):null;
 const occurredAtInput=input.occurredAt??null;
 const requestHash=hashAgroCostRequest({tenantId,locationId,inputItemId,quantity,targetType:target.type,targetId:target.id,occurredAt:occurredAtInput,note,inputLotId});
 await client.query("SELECT pg_advisory_xact_lock(hashtextextended('nodaltra_agro_input_idempotency:'||$1||':'||$2||':'||$3,0))",[tenantId,locationId,key]);
 const prior=await client.query("SELECT movement_id AS \"movementId\",input_lot_id AS \"inputLotId\",quantity_delta::text AS \"quantityDelta\",value_delta_minor::text AS \"valueDeltaMinor\",cost_entry_id AS \"costEntryId\",request_sha256 AS \"requestSha256\" FROM public.nodaltra_agro_input_movements WHERE tenant_id=$1 AND location_id=$2 AND movement_type='consumption' AND source_type='consumption_request' AND source_id=$3 ORDER BY created_at,movement_id",[tenantId,locationId,key]);
 if(prior.rowCount){if(prior.rows.some(row=>row.requestSha256!==requestHash))fail("IDEMPOTENCY_CONFLICT","La clave ya se usó para otro consumo.",409);return{replayed:true,movements:prior.rows};}
 const ir=await client.query("SELECT input_category,domain,base_unit,issue_policy,status FROM public.nodaltra_agro_input_items WHERE tenant_id=$1 AND location_id=$2 AND input_item_id=$3",[tenantId,locationId,inputItemId]);
 if(!ir.rowCount||ir.rows[0].status!=="active")fail("AGRO_INPUT_ITEM_NOT_FOUND","Artículo de insumo inexistente o inactivo.",404);
 const item=ir.rows[0];
 const targetDomain=await validateTarget(client,tenantId,locationId,target,item.domain);
 const initial=await selectAvailableLots(client,{tenantId,locationId,inputItemId,inputLotId,lotIds:null,issuePolicy:item.issue_policy});
 if(!initial.length)fail("AGRO_INPUT_STOCK_UNAVAILABLE","No hay lotes elegibles para este consumo.",409);
 for(const lot of initial)await client.query("SELECT pg_advisory_xact_lock(hashtextextended('nodaltra_agro_input_lot:'||$1||':'||$2||':'||$3::text,0))",[tenantId,locationId,lot.inputLotId]);
 const lots=await selectAvailableLots(client,{tenantId,locationId,inputItemId,inputLotId,lotIds:initial.map(x=>x.inputLotId),issuePolicy:item.issue_policy});
 const total=lots.reduce((sum,x)=>sum+scaled(x.quantityAvailable),0n);
 if(total<requested)fail("INSUFFICIENT_AGRO_INPUT_STOCK","La cantidad solicitada supera las existencias disponibles.",409);
 const cols=Object.fromEntries(Object.values(TARGETS).map(x=>[x,x===target.column?target.id:null]));
 const movements=[];let remaining=requested;
 for(const lot of lots){
  if(remaining<=0n)break;
  const balance=scaled(lot.quantityAvailable),part=balance<remaining?balance:remaining;
  const amount=proRata(lot.valueAvailableMinor,part,balance);
  const movementId=randomUUID(),costEntryId=amount>0?randomUUID():null,movementKey=keyFor("agro-input-consume",key,lot.inputLotId);
  const mov=await client.query(
   `INSERT INTO public.nodaltra_agro_input_movements(tenant_id,location_id,movement_id,input_lot_id,movement_type,quantity_delta,value_delta_minor,currency,cost_entry_id,target_type,production_unit_id,production_cycle_id,production_lot_id,herd_batch_id,animal_id,source_type,source_id,source_component,reference_note,idempotency_key,request_sha256,actor_id,occurred_at)
   VALUES($1,$2,$3,$4,'consumption',$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,'consumption_request',$15,$16,$17,$18,$19,$20,$21)
   RETURNING movement_id AS "movementId",input_lot_id AS "inputLotId",quantity_delta::text AS "quantityDelta",value_delta_minor::text AS "valueDeltaMinor",cost_entry_id AS "costEntryId"`,
   [tenantId,locationId,movementId,lot.inputLotId,"-"+scaledText(part),(-amount).toString(),lot.currency,costEntryId,target.type,cols.production_unit_id,cols.production_cycle_id,cols.production_lot_id,cols.herd_batch_id,cols.animal_id,key,lot.inputLotId,note,movementKey,requestHash,userId,occurredAt]
  );
  let cost=null;
  if(costEntryId){
   const costKey=keyFor("agro-input-cost",key,lot.inputLotId),costHash=hashAgroCostRequest({requestHash,movementId,amountMinor:amount.toString(),lotId:lot.inputLotId});
   await client.query(
    `INSERT INTO public.nodaltra_agro_cost_entries_v2(tenant_id,location_id,cost_entry_id,entry_type,domain,cost_code,record_basis,recognition_basis,incurred_at,quantity,quantity_unit,amount_minor,currency,source_type,source_id,source_component,evidence_status,evidence,idempotency_key,request_sha256,actor_id)
    VALUES($1,$2,$3,'cost',$4,$5,'actual','consumed_input',$6,$7,$8,$9,$10,'agro_input_movement',$11,'consumption','declared','[]'::jsonb,$12,$13,$14)`,
    [tenantId,locationId,costEntryId,item.domain,COST_CODES[item.input_category],occurredAt,scaledText(part),item.base_unit,amount.toString(),lot.currency,movementId,costKey,costHash,userId]
   );
   const allocationId=randomUUID(),allocationKey=keyFor("agro-input-allocation",key,lot.inputLotId),allocationHash=hashAgroCostRequest({costEntryId,targetType:target.type,targetId:target.id,amountMinor:amount.toString()});
   await client.query(
    `INSERT INTO public.nodaltra_agro_cost_allocations_v2(tenant_id,location_id,allocation_id,cost_entry_id,allocation_type,target_type,production_unit_id,production_cycle_id,production_lot_id,herd_batch_id,animal_id,allocated_amount_minor,allocation_method,formula_version,allocation_note,idempotency_key,request_sha256,actor_id)
    VALUES($1,$2,$3,$4,'allocation',$5,$6,$7,$8,$9,$10,$11,'direct',1,$12,$13,$14,$15)`,
    [tenantId,locationId,allocationId,costEntryId,target.type,cols.production_unit_id,cols.production_cycle_id,cols.production_lot_id,cols.herd_batch_id,cols.animal_id,amount.toString(),note,allocationKey,allocationHash,userId]
   );
   cost={costEntryId,amountMinor:amount.toString()};
  }
  movements.push({...mov.rows[0],cost});remaining-=part;
 }
 if(remaining!==0n)fail("INSUFFICIENT_AGRO_INPUT_STOCK","No se pudo cubrir la cantidad solicitada.",409);
 return{replayed:false,inputItemId,movements};
}

export async function reverseAgroInputConsumption(client,{tenantId,locationId,userId,movementId,input}){
 const allowed=new Set(["reason","idempotencyKey","occurredAt"]);
 const unknown=Object.keys(input||{}).filter(k=>!allowed.has(k));
 if(unknown.length)fail("UNKNOWN_CONSUMPTION_REVERSAL_FIELD","Campos de reversión no permitidos: "+unknown.join(", "));
 const reason=text(input.reason,"reason",500);
 const key=validateAgroCostIdempotencyKey(input.idempotencyKey);
 const occurredAtInput=input.occurredAt??null,occurredAt=stamp(occurredAtInput);
 const requestHash=hashAgroCostRequest({movementId,reason,occurredAt:occurredAtInput});
 const movementKey=keyFor("agro-input-consumption-reversal",key,movementId);
 await client.query("SELECT pg_advisory_xact_lock(hashtextextended('nodaltra_agro_input_idempotency:'||$1||':'||$2||':'||$3,0))",[tenantId,locationId,key]);
 const prior=await client.query("SELECT movement_id AS \"movementId\",request_sha256 AS \"requestSha256\",cost_entry_id AS \"costEntryId\" FROM public.nodaltra_agro_input_movements WHERE tenant_id=$1 AND location_id=$2 AND idempotency_key=$3",[tenantId,locationId,movementKey]);
 if(prior.rowCount){if(prior.rows[0].requestSha256!==requestHash)fail("IDEMPOTENCY_CONFLICT","La clave ya se usó para otra reversión.",409);return{replayed:true,...prior.rows[0]};}
 const originalResult=await client.query("SELECT * FROM public.nodaltra_agro_input_movements WHERE tenant_id=$1 AND location_id=$2 AND movement_id=$3 AND movement_type='consumption'",[tenantId,locationId,id(movementId,"movementId")]);
 if(!originalResult.rowCount)fail("AGRO_INPUT_CONSUMPTION_NOT_FOUND","El consumo original no existe en esta sucursal.",404);
 const original=originalResult.rows[0];
 await client.query("SELECT pg_advisory_xact_lock(hashtextextended('nodaltra_agro_input_lot:'||$1||':'||$2||':'||$3::text,0))",[tenantId,locationId,original.input_lot_id]);
 const already=await client.query("SELECT movement_id FROM public.nodaltra_agro_input_movements WHERE tenant_id=$1 AND location_id=$2 AND reversal_of_movement_id=$3 AND movement_type='reversal'",[tenantId,locationId,movementId]);
 if(already.rowCount)fail("AGRO_INPUT_CONSUMPTION_ALREADY_REVERSED","El consumo ya cuenta con una reversión.",409);
 const reversalMovementId=randomUUID(),reversalCostEntryId=original.cost_entry_id?randomUUID():null;
 await client.query(
  "INSERT INTO public.nodaltra_agro_input_movements(tenant_id,location_id,movement_id,input_lot_id,movement_type,quantity_delta,value_delta_minor,currency,cost_entry_id,target_type,production_unit_id,production_cycle_id,production_lot_id,herd_batch_id,animal_id,reversal_of_movement_id,source_type,source_id,source_component,reference_note,idempotency_key,request_sha256,actor_id,occurred_at) VALUES($1,$2,$3,$4,'reversal',$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,'movement_reversal',$16,'reversal',$17,$18,$19,$20,$21)",
  [tenantId,locationId,reversalMovementId,original.input_lot_id,scaledText(-scaled(original.quantity_delta)),(-BigInt(original.value_delta_minor)).toString(),original.currency,reversalCostEntryId,original.target_type,original.production_unit_id,original.production_cycle_id,original.production_lot_id,original.herd_batch_id,original.animal_id,movementId,movementId,reason,movementKey,requestHash,userId,occurredAt]
 );
 let reversalCost=null;
 if(original.cost_entry_id){
  const source=await client.query("SELECT * FROM public.nodaltra_agro_cost_entries_v2 WHERE tenant_id=$1 AND location_id=$2 AND cost_entry_id=$3 AND entry_type='cost'",[tenantId,locationId,original.cost_entry_id]);
  if(!source.rowCount)fail("AGRO_INPUT_COST_SOURCE_MISSING","El costo original del consumo no existe.",409);
  const cost=source.rows[0];
  const allocations=await client.query("SELECT * FROM public.nodaltra_agro_cost_allocations_v2 WHERE tenant_id=$1 AND location_id=$2 AND cost_entry_id=$3 AND allocation_type='allocation'",[tenantId,locationId,cost.cost_entry_id]);
  if(allocations.rowCount!==1)fail("AGRO_INPUT_COST_ALLOCATION_INVALID","El costo de consumo debe tener exactamente una asignación para revertirse.",409);
  const allocation=allocations.rows[0],reversalCostId=reversalCostEntryId,costKey=keyFor("agro-input-cost-reversal",key,movementId);
  const costHash=hashAgroCostRequest({requestHash,reversalMovementId,reversalOfCost:cost.cost_entry_id,amountMinor:String(cost.amount_minor)});
  await client.query(
   "INSERT INTO public.nodaltra_agro_cost_entries_v2(tenant_id,location_id,cost_entry_id,entry_type,domain,cost_code,record_basis,recognition_basis,incurred_at,amount_minor,currency,source_type,source_id,source_component,evidence_status,evidence,reversal_of_entry_id,idempotency_key,request_sha256,actor_id) VALUES($1,$2,$3,'reversal',$4,$5,$6,$7,$8,$9,$10,'reversal',$11,'reversal','declared',$12::jsonb,$13,$14,$15,$16)",
   [tenantId,locationId,reversalCostId,cost.domain,cost.cost_code,cost.record_basis,cost.recognition_basis,occurredAt,cost.amount_minor,cost.currency,cost.cost_entry_id,JSON.stringify([{type:"reversal_reason",reference:reason}]),cost.cost_entry_id,costKey,costHash,userId]
  );
  const allocationKey=keyFor("agro-input-allocation-reversal",key,movementId);
  const allocationHash=hashAgroCostRequest({requestHash,reversalCostId,reversalOfAllocation:allocation.allocation_id});
  await client.query(
   "INSERT INTO public.nodaltra_agro_cost_allocations_v2(tenant_id,location_id,allocation_id,cost_entry_id,allocation_type,target_type,production_unit_id,production_cycle_id,production_lot_id,herd_batch_id,animal_id,allocated_amount_minor,allocation_method,driver_value,driver_unit,allocation_period_start,allocation_period_end,formula_version,allocation_note,reversal_of_allocation_id,idempotency_key,request_sha256,actor_id) VALUES($1,$2,$3,$4,'reversal',$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22)",
   [tenantId,locationId,randomUUID(),reversalCostId,allocation.target_type,allocation.production_unit_id,allocation.production_cycle_id,allocation.production_lot_id,allocation.herd_batch_id,allocation.animal_id,allocation.allocated_amount_minor,allocation.allocation_method,allocation.driver_value,allocation.driver_unit,allocation.allocation_period_start,allocation.allocation_period_end,allocation.formula_version,allocation.allocation_note,allocation.allocation_id,allocationKey,allocationHash,userId]
  );
  reversalCost={reversalCostEntryId:reversalCostId,amountMinor:String(cost.amount_minor),currency:cost.currency};
 }
 return {replayed:false,movementId:reversalMovementId,reversalOfMovementId:movementId,cost:reversalCost};
}

export async function recordAgroInputWaste(client,{tenantId,locationId,userId,inputLotId,input}){
 const allowed=new Set(["quantity","reason","idempotencyKey","occurredAt"]),unknown=Object.keys(input||{}).filter(k=>!allowed.has(k));if(unknown.length)fail("UNKNOWN_WASTE_FIELD","Campos de desperdicio no permitidos: "+unknown.join(", "));
 const key=validateAgroCostIdempotencyKey(input.idempotencyKey),quantity=dec(input.quantity,"quantity"),part=scaled(quantity),reason=text(input.reason,"reason",500),occurredAtInput=input.occurredAt??null,occurredAt=stamp(occurredAtInput);
 const requestHash=hashAgroCostRequest({inputLotId,quantity,reason,occurredAt:occurredAtInput}),movementKey=keyFor("agro-input-waste",key,inputLotId);
 await client.query("SELECT pg_advisory_xact_lock(hashtextextended('nodaltra_agro_input_idempotency:'||$1||':'||$2||':'||$3,0))",[tenantId,locationId,key]);
 const prior=await client.query("SELECT movement_id AS \"movementId\",request_sha256 AS \"requestSha256\" FROM public.nodaltra_agro_input_movements WHERE tenant_id=$1 AND location_id=$2 AND idempotency_key=$3",[tenantId,locationId,movementKey]);
 if(prior.rowCount){if(prior.rows[0].requestSha256!==requestHash)fail("IDEMPOTENCY_CONFLICT","Clave usada con otro desperdicio.",409);return{replayed:true,movementId:prior.rows[0].movementId};}
 await client.query("SELECT pg_advisory_xact_lock(hashtextextended('nodaltra_agro_input_lot:'||$1||':'||$2||':'||$3::text,0))",[tenantId,locationId,inputLotId]);
 const lots=await client.query(lotBalanceSql+String.raw` WHERE l.tenant_id=$1 AND l.location_id=$2 AND l.input_lot_id=$3`,[tenantId,locationId,inputLotId]);
 if(!lots.rowCount)fail("AGRO_INPUT_LOT_NOT_FOUND","Lote no encontrado.",404);
 const lot=lots.rows[0],balance=scaled(lot.quantityAvailable);if(part>balance)fail("INSUFFICIENT_AGRO_INPUT_STOCK","Desperdicio supera la existencia.",409);
 const amount=proRata(lot.valueAvailableMinor,part,balance),movementId=randomUUID();
 await client.query(
  `INSERT INTO public.nodaltra_agro_input_movements(tenant_id,location_id,movement_id,input_lot_id,movement_type,quantity_delta,value_delta_minor,currency,source_type,source_id,source_component,reference_note,idempotency_key,request_sha256,actor_id,occurred_at)
  VALUES($1,$2,$3,$4,'waste',$5,$6,$7,'manual_adjustment',$8,'waste',$9,$10,$11,$12,$13)`,
  [tenantId,locationId,movementId,inputLotId,"-"+scaledText(part),(-amount).toString(),lot.currency,key,inputLotId,reason,movementKey,requestHash,userId,occurredAt]
 );
 return{replayed:false,movementId,inputLotId,quantity:scaledText(part),valueMinor:amount.toString(),currency:lot.currency};
}
export async function recordAgroInputAdjustment(client,{tenantId,locationId,userId,inputLotId,input}){
 const allowed=new Set(["direction","quantity","valueMinor","reason","idempotencyKey","occurredAt"]),unknown=Object.keys(input||{}).filter(k=>!allowed.has(k));if(unknown.length)fail("UNKNOWN_ADJUSTMENT_FIELD","Campos de ajuste no permitidos: "+unknown.join(", "));
 if(!["in","out"].includes(input.direction))fail("INVALID_ADJUSTMENT_DIRECTION","direction debe ser in u out.");
 const key=validateAgroCostIdempotencyKey(input.idempotencyKey),quantity=dec(input.quantity,"quantity"),part=scaled(quantity),reason=text(input.reason,"reason",500),occurredAtInput=input.occurredAt??null,occurredAt=stamp(occurredAtInput);
 const value=input.valueMinor==null?null:minor(input.valueMinor,"valueMinor",{zero:true});
 if(input.direction==="in"&&value===null)fail("ADJUSTMENT_VALUE_REQUIRED","Un ajuste positivo requiere importe de valuación documentado.");
 const requestHash=hashAgroCostRequest({inputLotId,direction:input.direction,quantity,valueMinor:value,reason,occurredAt:occurredAtInput}),movementKey=keyFor("agro-input-adjustment",key,inputLotId);
 await client.query("SELECT pg_advisory_xact_lock(hashtextextended('nodaltra_agro_input_idempotency:'||$1||':'||$2||':'||$3,0))",[tenantId,locationId,key]);
 const prior=await client.query("SELECT movement_id AS \"movementId\",request_sha256 AS \"requestSha256\" FROM public.nodaltra_agro_input_movements WHERE tenant_id=$1 AND location_id=$2 AND idempotency_key=$3",[tenantId,locationId,movementKey]);
 if(prior.rowCount){if(prior.rows[0].requestSha256!==requestHash)fail("IDEMPOTENCY_CONFLICT","Clave usada con otro ajuste.",409);return{replayed:true,movementId:prior.rows[0].movementId};}
 await client.query("SELECT pg_advisory_xact_lock(hashtextextended('nodaltra_agro_input_lot:'||$1||':'||$2||':'||$3::text,0))",[tenantId,locationId,inputLotId]);
 const lots=await client.query(lotBalanceSql+String.raw` WHERE l.tenant_id=$1 AND l.location_id=$2 AND l.input_lot_id=$3`,[tenantId,locationId,inputLotId]);
 if(!lots.rowCount)fail("AGRO_INPUT_LOT_NOT_FOUND","Lote no encontrado.",404);
 const lot=lots.rows[0],balance=scaled(lot.quantityAvailable);
 if(input.direction==="out"&&part>balance)fail("INSUFFICIENT_AGRO_INPUT_STOCK","Ajuste supera existencia.",409);
 const amount=input.direction==="in"?BigInt(value):proRata(lot.valueAvailableMinor,part,balance);
 const movementId=randomUUID();
 await client.query(
  `INSERT INTO public.nodaltra_agro_input_movements(tenant_id,location_id,movement_id,input_lot_id,movement_type,quantity_delta,value_delta_minor,currency,source_type,source_id,source_component,reference_note,idempotency_key,request_sha256,actor_id,occurred_at)
  VALUES($1,$2,$3,$4,$5,$6,$7,$8,'manual_adjustment',$9,$10,$11,$12,$13,$14,$15)`,
  [tenantId,locationId,movementId,inputLotId,input.direction==="in"?"adjustment_in":"adjustment_out",input.direction==="in"?scaledText(part):"-"+scaledText(part),input.direction==="in"?amount.toString():(-amount).toString(),lot.currency,key,"adjustment:"+input.direction,reason,movementKey,requestHash,userId,occurredAt]
 );
 return{replayed:false,movementId,inputLotId,direction:input.direction,quantity:scaledText(part),valueMinor:amount.toString(),currency:lot.currency};
}
export async function changeAgroInputLotStatus(client,{tenantId,locationId,userId,inputLotId,input}){
 const allowed=new Set(["status","reason","evidenceType","evidenceReference","idempotencyKey","occurredAt"]),unknown=Object.keys(input||{}).filter(k=>!allowed.has(k));if(unknown.length)fail("UNKNOWN_LOT_STATUS_FIELD","Campos de estado no permitidos: "+unknown.join(", "));
 if(!new Set(["available","quarantined","blocked","recalled","disposed"]).has(input.status))fail("INVALID_LOT_STATUS","Estado de lote no válido.");
 const key=validateAgroCostIdempotencyKey(input.idempotencyKey),reason=text(input.reason,"reason",500),occurredAtInput=input.occurredAt??null,occurredAt=stamp(occurredAtInput);
 const evidenceType=input.evidenceType==null?null:text(input.evidenceType,"evidenceType",40),evidenceReference=text(input.evidenceReference,"evidenceReference",240,{optional:true});
 if((evidenceType===null)!==(evidenceReference===null))fail("EVIDENCE_REFERENCE_REQUIRED","Tipo y referencia de evidencia deben ir juntos.");
 if(evidenceType&&!new Set(["invoice","receipt","work_log","measurement","photo_reference","laboratory_report","certificate","other"]).has(evidenceType))fail("INVALID_EVIDENCE_TYPE","Tipo de evidencia no válido.");
 const requestHash=hashAgroCostRequest({inputLotId,status:input.status,reason,evidenceType,evidenceReference,occurredAt:occurredAtInput});
 await client.query("SELECT pg_advisory_xact_lock(hashtextextended('nodaltra_agro_input_status:'||$1||':'||$2||':'||$3,0))",[tenantId,locationId,key]);
 const prior=await client.query("SELECT status_event_id AS \"statusEventId\",request_sha256 AS \"requestSha256\" FROM public.nodaltra_agro_input_lot_status_events WHERE tenant_id=$1 AND location_id=$2 AND idempotency_key=$3",[tenantId,locationId,key]);
 if(prior.rowCount){if(prior.rows[0].requestSha256!==requestHash)fail("IDEMPOTENCY_CONFLICT","Clave ya usada con otro cambio de estado.",409);return{replayed:true,statusEventId:prior.rows[0].statusEventId};}
 await client.query("SELECT pg_advisory_xact_lock(hashtextextended('nodaltra_agro_input_lot:'||$1||':'||$2||':'||$3::text,0))",[tenantId,locationId,inputLotId]);
 const eventId=randomUUID();
 await client.query(
  `INSERT INTO public.nodaltra_agro_input_lot_status_events(tenant_id,location_id,status_event_id,input_lot_id,status,reason,evidence_type,evidence_reference,idempotency_key,request_sha256,actor_id,occurred_at)
  VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
  [tenantId,locationId,eventId,inputLotId,input.status,reason,evidenceType,evidenceReference,key,requestHash,userId,occurredAt]
 );
 return{replayed:false,statusEventId:eventId,inputLotId,status:input.status};
}
