const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DEDUCTIONS=Object.freeze(["discountMinor","returnsMinor","rebateMinor","withholdingMinor","taxWithheldMinor","penaltyMinor","commissionMinor","freightMinor","otherDeductionMinor"]);
const HEADER_FIELDS=new Set(["orderId","statementReference","issuedOn","evidenceReference","note","idempotencyKey","lines"]);
const LINE_FIELDS=new Set(["fulfillmentId","grossAmountMinor",...DEDUCTIONS,"note","evidenceReference"]);
function invalid(code,message){throw Object.assign(new TypeError(message),{code});}
function text(value,name,min,max,optional=false){if(optional&&(value===undefined||value===null||value===""))return null;if(typeof value!=="string"||value.trim().length<min||value.trim().length>max)invalid("INVALID_"+name.toUpperCase(),name+" debe tener entre "+min+" y "+max+" caracteres.");return value.trim();}
function minor(value,name){const raw=String(value);if(!/^(0|[1-9][0-9]*)$/.test(raw))invalid("INVALID_"+name.toUpperCase(),name+" debe ser entero en unidades menores.");const amount=BigInt(raw);if(amount>BigInt(Number.MAX_SAFE_INTEGER))invalid("AMOUNT_TOO_LARGE",name+" excede el límite seguro.");return Number(amount);}
export function normalizeAgroSettlement(input){
 if(!input||typeof input!=="object"||Array.isArray(input))invalid("INVALID_SETTLEMENT","La liquidación debe ser un objeto.");
 const unknown=Object.keys(input).filter(key=>!HEADER_FIELDS.has(key));if(unknown.length)invalid("UNKNOWN_SETTLEMENT_FIELD","Campos no permitidos: "+unknown.join(", "));
 if(typeof input.orderId!=="string"||!UUID.test(input.orderId))invalid("INVALID_ORDER_ID","orderId no válido.");
 if(typeof input.idempotencyKey!=="string"||!/^[A-Za-z0-9][A-Za-z0-9._:-]{11,179}$/.test(input.idempotencyKey))invalid("INVALID_IDEMPOTENCY_KEY","idempotencyKey no válida.");
 if(typeof input.issuedOn!=="string"||!/^\\d{4}-\\d{2}-\\d{2}$/.test(input.issuedOn))invalid("INVALID_ISSUED_ON","issuedOn debe usar YYYY-MM-DD.");
 const issued=new Date(input.issuedOn+"T00:00:00.000Z");if(!Number.isFinite(issued.getTime())||issued.toISOString().slice(0,10)!==input.issuedOn)invalid("INVALID_ISSUED_ON","issuedOn no es válida.");
 if(!Array.isArray(input.lines)||input.lines.length<1||input.lines.length>500)invalid("INVALID_SETTLEMENT_LINES","La liquidación requiere entre 1 y 500 entregas.");
 const seen=new Set();let gross=0n,net=0n;
 const lines=input.lines.map((line,index)=>{
  if(!line||typeof line!=="object"||Array.isArray(line))invalid("INVALID_SETTLEMENT_LINE","La línea "+(index+1)+" no es válida.");
  const extra=Object.keys(line).filter(key=>!LINE_FIELDS.has(key));if(extra.length)invalid("UNKNOWN_SETTLEMENT_LINE_FIELD","Campos no permitidos: "+extra.join(", "));
  if(typeof line.fulfillmentId!=="string"||!UUID.test(line.fulfillmentId))invalid("INVALID_FULFILLMENT_ID","fulfillmentId no válido.");
  if(seen.has(line.fulfillmentId))invalid("DUPLICATE_FULFILLMENT","No puedes liquidar dos veces la misma entrega.");seen.add(line.fulfillmentId);
  const grossAmountMinor=minor(line.grossAmountMinor,"grossAmountMinor"),deductions={};let total=0n;
  for(const key of DEDUCTIONS){if(!Object.hasOwn(line,key))invalid("MISSING_DEDUCTION_FIELD","Captura explícitamente "+key+"; usa 0 cuando no aplique.");deductions[key]=minor(line[key],key);total+=BigInt(deductions[key]);}
  if(total>BigInt(grossAmountMinor))invalid("DEDUCTIONS_EXCEED_GROSS","Las deducciones superan el bruto de la entrega.");
  const payable=BigInt(grossAmountMinor)-total;gross+=BigInt(grossAmountMinor);net+=payable;
  return Object.freeze({fulfillmentId:line.fulfillmentId,grossAmountMinor,...deductions,netPayableMinor:Number(payable),note:text(line.note,"lineNote",1,500,true),evidenceReference:text(line.evidenceReference,"lineEvidenceReference",1,240,true)});
 });
 if(gross>BigInt(Number.MAX_SAFE_INTEGER)||net>BigInt(Number.MAX_SAFE_INTEGER))invalid("AMOUNT_TOO_LARGE","El total de liquidación excede el límite seguro.");
 return Object.freeze({orderId:input.orderId,statementReference:text(input.statementReference,"statementReference",1,180),issuedOn:input.issuedOn,evidenceReference:text(input.evidenceReference,"evidenceReference",1,240,true),note:text(input.note,"note",12,1200),idempotencyKey:input.idempotencyKey,lines:Object.freeze(lines),grossTotalMinor:Number(gross),totalDeductionsMinor:Number(gross-net),netPayableMinor:Number(net)});
}
