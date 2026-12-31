const IDENTIFIER=/^[A-Z0-9][A-Z0-9_.:-]{0,79}$/;
const CODE=/^[A-Z0-9][A-Z0-9_.-]{0,79}$/;
function specError(code,message){return Object.assign(new TypeError(message),{code});}
function isRecord(value){return Boolean(value)&&typeof value==="object"&&!Array.isArray(value);}
function onlyKeys(value,allowed,name){
 const unexpected=Object.keys(value).filter(key=>!allowed.has(key));
 if(unexpected.length)throw specError("UNKNOWN_"+name.toUpperCase()+"_FIELD","Campos no permitidos en "+name+": "+unexpected.join(", "));
}
function decimal(value,name){
 const raw=String(value);
 if(!/^-?(?:0|[1-9][0-9]*)(?:\.[0-9]{1,8})?$/.test(raw))throw specError("INVALID_"+name.toUpperCase(),"El valor de "+name+" debe ser decimal con hasta 8 posiciones.");
 const number=Number(raw);
 if(!Number.isFinite(number))throw specError("INVALID_"+name.toUpperCase(),"El valor de "+name+" no es finito.");
 if(Object.is(number,-0))return "0";
 const [whole,fraction=""]=raw.split(".");
 const normalizedFraction=fraction.replace(/0+$/,"");
 return whole+(normalizedFraction?"."+normalizedFraction:"");
}
function decimalUnits(value,name){
 const normalized=decimal(value,name),negative=normalized.startsWith("-");
 const raw=negative?normalized.slice(1):normalized;
 const [whole,fraction=""]=raw.split(".");
 const units=BigInt(whole)*100000000n+BigInt((fraction+"00000000").slice(0,8));
 return negative?-units:units;
}
function normalizeDimensionValue(dimension,input){
 if(!isRecord(input))throw specError("INVALID_SPEC_DIMENSION","La dimensión "+dimension.dimensionCode+" debe ser un objeto.");
 if(dimension.valueMode==="numeric"){
  onlyKeys(input,new Set(["value","unit"]),"numeric_spec_dimension");
  if(input.unit!==dimension.unitCode)throw specError("SPEC_UNIT_MISMATCH","La dimensión "+dimension.dimensionCode+" requiere "+dimension.unitCode+".");
  const value=decimal(input.value,dimension.dimensionCode);
  const numeric=decimalUnits(value,dimension.dimensionCode);
  if(dimension.minimumValue!=null&&numeric<decimalUnits(dimension.minimumValue,dimension.dimensionCode))throw specError("SPEC_VALUE_BELOW_MINIMUM","La dimensión "+dimension.dimensionCode+" está debajo del mínimo del esquema.");
  if(dimension.maximumValue!=null&&numeric>decimalUnits(dimension.maximumValue,dimension.dimensionCode))throw specError("SPEC_VALUE_ABOVE_MAXIMUM","La dimensión "+dimension.dimensionCode+" supera el máximo del esquema.");
  return {value,unit:dimension.unitCode};
 }
 if(dimension.valueMode==="controlled"){
  onlyKeys(input,new Set(["code"]),"controlled_spec_dimension");
  if(typeof input.code!=="string"||!CODE.test(input.code))throw specError("INVALID_SPEC_VALUE_CODE","Código no válido para "+dimension.dimensionCode+".");
  if(!(dimension.values||[]).some(item=>item.valueCode===input.code))throw specError("UNKNOWN_CONTROLLED_SPEC_VALUE","El valor "+input.code+" no pertenece al catálogo de "+dimension.dimensionCode+".");
  return {code:input.code};
 }
 onlyKeys(input,new Set(["schemeCode","code"]),"schemed_spec_dimension");
 if(typeof input.schemeCode!=="string"||!IDENTIFIER.test(input.schemeCode)||typeof input.code!=="string"||!CODE.test(input.code))
  throw specError("INVALID_SCHEMED_SPEC_VALUE","La dimensión "+dimension.dimensionCode+" requiere schemeCode y code normalizados.");
 return {schemeCode:input.schemeCode,code:input.code};
}
function normalizeEnvelope(input,schema,{requirements=false}={}){
 if(!schema||!isRecord(schema))throw specError("PRODUCT_SPEC_SCHEMA_REQUIRED","Se requiere un esquema comercial activo para este producto.");
 if(!isRecord(input))throw specError("INVALID_COMMERCIAL_SPECIFICATION","La especificación comercial debe ser un objeto.");
 onlyKeys(input,new Set(["schemaCode","schemaVersion","dimensions"]),requirements?"commercial_requirements":"commercial_specification");
 if(input.schemaCode!==schema.schemaCode||Number(input.schemaVersion)!==Number(schema.schemaVersion))
  throw specError("SPEC_SCHEMA_MISMATCH","La especificación no coincide con la versión activa del producto.");
 if(!isRecord(input.dimensions))throw specError("INVALID_SPEC_DIMENSIONS","dimensions debe ser un objeto.");
 const definitions=new Map((schema.dimensions||[]).map(item=>[item.dimensionCode,item]));
 const extras=Object.keys(input.dimensions).filter(code=>!definitions.has(code));
 if(extras.length)throw specError("UNKNOWN_SPEC_DIMENSION","Dimensiones no permitidas: "+extras.join(", "));
 const dimensions={};
 for(const dimension of schema.dimensions||[]){
  const present=Object.hasOwn(input.dimensions,dimension.dimensionCode);
  if(!present){
   if(dimension.requiredForComparability)throw specError("MISSING_REQUIRED_SPEC_DIMENSION","Falta "+dimension.dimensionCode+"; es necesaria para comparabilidad.");
   continue;
  }
  dimensions[dimension.dimensionCode]=normalizeDimensionValue(dimension,input.dimensions[dimension.dimensionCode]);
 }
 for(const dimension of schema.dimensions||[]){
  if(dimension.requiredForComparability&&!Object.hasOwn(dimensions,dimension.dimensionCode))
   throw specError("MISSING_REQUIRED_SPEC_DIMENSION","Falta "+dimension.dimensionCode+"; es necesaria para comparabilidad.");
 }
 return Object.freeze({schemaCode:schema.schemaCode,schemaVersion:Number(schema.schemaVersion),dimensions:Object.freeze(dimensions)});
}
export function normalizeAgroCommercialSpecification(input,schema){
 return normalizeEnvelope(input,schema);
}
export function normalizeAgroCommercialRequirements(input,schema){
 return normalizeEnvelope(input,schema,{requirements:true});
}
function sameDimension(dimension,left,right){
 if(!left||!right)return false;
 if(dimension.valueMode==="numeric"){
  if(left.unit!==right.unit||left.unit!==dimension.unitCode)return false;
  if(dimension.comparisonRule==="exact")return left.value===right.value;
  const delta=decimalUnits(left.value,dimension.dimensionCode)-decimalUnits(right.value,dimension.dimensionCode);
  const absoluteDelta=delta<0n?-delta:delta;
  return absoluteDelta<=decimalUnits(dimension.tolerance||"0",dimension.dimensionCode);
 }
 if(dimension.valueMode==="controlled")return left.code===right.code;
 return left.schemeCode===right.schemeCode&&left.code===right.code;
}
export function compareAgroCommercialSpecifications(left,right,schema){
 if(!schema||!isRecord(schema)||!isRecord(left)||!isRecord(right)||left.schemaCode!==schema.schemaCode||right.schemaCode!==schema.schemaCode||
    Number(left.schemaVersion)!==Number(schema.schemaVersion)||Number(right.schemaVersion)!==Number(schema.schemaVersion)){
  return {eligible:false,status:"schema_mismatch",matchedDimensions:[],missingDimensions:[],mismatchedDimensions:(schema?.dimensions||[]).filter(x=>x.requiredForComparability).map(x=>x.dimensionCode)};
 }
 const matchedDimensions=[],missingDimensions=[],mismatchedDimensions=[];
 for(const dimension of schema.dimensions||[]){
  if(!dimension.requiredForComparability)continue;
  const a=left.dimensions?.[dimension.dimensionCode],b=right.dimensions?.[dimension.dimensionCode];
  if(!a||!b){missingDimensions.push(dimension.dimensionCode);continue;}
  if(sameDimension(dimension,a,b))matchedDimensions.push(dimension.dimensionCode);
  else mismatchedDimensions.push(dimension.dimensionCode);
 }
 if(mismatchedDimensions.length)return {eligible:false,status:"incompatible",matchedDimensions,missingDimensions,mismatchedDimensions};
 if(missingDimensions.length)return {eligible:false,status:"insufficient_evidence",matchedDimensions,missingDimensions,mismatchedDimensions};
 return {eligible:true,status:"compatible",matchedDimensions,missingDimensions:[],mismatchedDimensions:[]};
}
export function evaluateAgroCommercialSpecCompatibility(demand,offer,schema){
 const raw=demand?.commercial_requirements??demand?.commercialRequirements;
 if(raw==null||(isRecord(raw)&&Object.keys(raw).length===0))
  return {eligible:true,status:"not_requested",reason:"La demanda no requiere equivalencia comercial estructurada.",matchedDimensions:[],missingDimensions:[],mismatchedDimensions:[]};
 if(!schema||!isRecord(schema))return {eligible:false,status:"insufficient_evidence",reason:"No existe un esquema comercial activo para demostrar equivalencia.",matchedDimensions:[],missingDimensions:[],mismatchedDimensions:[]};
 let requirements;
 try{requirements=normalizeAgroCommercialRequirements(raw,schema);}
 catch(error){return {eligible:false,status:"invalid_requirements",reason:error.message,matchedDimensions:[],missingDimensions:[],mismatchedDimensions:[]};}
 const reviewStatus=offer?.commercial_spec_status??offer?.commercialSpecStatus;
 const specification=offer?.commercial_specification??offer?.commercialSpecification;
 if(reviewStatus!=="verified"||!specification)
  return {eligible:false,status:"insufficient_evidence",reason:"El lote no tiene una especificación comercial vigente aprobada por un revisor independiente.",matchedDimensions:[],missingDimensions:(schema.dimensions||[]).filter(x=>x.requiredForComparability).map(x=>x.dimensionCode),mismatchedDimensions:[]};
 const result=compareAgroCommercialSpecifications(requirements,specification,schema);
 return {...result,reason:result.eligible?"Todas las dimensiones comerciales obligatorias coinciden con la versión requerida.":result.status==="incompatible"?"Una o más dimensiones comerciales no coinciden.":"Faltan dimensiones para demostrar equivalencia."};
}
