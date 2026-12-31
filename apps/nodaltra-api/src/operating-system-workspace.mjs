const esc = value => String(value ?? "").replace(/[&<>"']/g, character => ({
  "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
})[character]);

export const operatingSystemTemplates = Object.freeze({
  producer: {
    industryCode:"agriculture", organizationType:"producer",
    activityCodes:["crop_production","wholesale_sale"],
    activityCode:"crop_production", pathwayId:"production_to_sale",
    pathwayName:"Producción → cosecha → clasificación → lote → disponibilidad → venta",
    participantRoles:["producer","field_operator","warehouse_operator"],
    metricId:"saleable_share_pct", metricName:"Porcentaje de producción vendible",
    metricDescription:"Porcentaje del volumen cosechado que cumple especificación y queda disponible para venta.",
    direction:"higher_is_better", metricUnit:"%",
    dataClasses:["operational_metric","inventory_availability","quality_summary"],
    controlRequirement:"Conciliar cosecha pesada, volumen clasificado, merma y cantidad vendible antes de publicar disponibilidad."
  },
  buyer: {
    industryCode:"agriculture", organizationType:"buyer",
    activityCodes:["wholesale_procurement"],
    activityCode:"procurement_receiving", pathwayId:"demand_to_receipt",
    pathwayName:"Demanda → especificación → proveedor → recepción → aceptación → liquidación",
    participantRoles:["buyer","quality_manager","warehouse_operator"],
    metricId:"supplier_fill_rate_pct", metricName:"Tasa de surtido del proveedor",
    metricDescription:"Porcentaje de la cantidad solicitada que el proveedor entrega y se acepta conforme a especificación.",
    direction:"higher_is_better", metricUnit:"%",
    dataClasses:["operational_metric","product_specification","quality_summary"],
    controlRequirement:"Comparar cantidad solicitada, recibida, aceptada y rechazada contra la especificación aprobada."
  },
  supplier: {
    industryCode:"agriculture", organizationType:"supplier",
    activityCodes:["agricultural_supply"],
    activityCode:"quote_to_delivery", pathwayId:"quote_to_delivery",
    pathwayName:"Catálogo → disponibilidad → cotización → confirmación → despacho → entrega",
    participantRoles:["supplier","sales_operator","warehouse_operator"],
    metricId:"otif_pct", metricName:"Entregas completas y a tiempo",
    metricDescription:"Porcentaje de pedidos entregados completos y dentro de la ventana acordada.",
    direction:"higher_is_better", metricUnit:"%",
    dataClasses:["operational_metric","product_catalog","inventory_availability","delivery_status"],
    controlRequirement:"Vincular la cotización vigente con la cantidad confirmada, el despacho y la prueba de entrega."
  },
  carrier: {
    industryCode:"logistics", organizationType:"carrier",
    activityCodes:["agricultural_transport"],
    activityCode:"dispatch_to_delivery", pathwayId:"dispatch_to_delivery",
    pathwayName:"Capacidad → ruta → reserva → despacho → custodia → prueba de entrega",
    participantRoles:["carrier","dispatcher","driver"],
    metricId:"otif_pct", metricName:"Entregas completas y a tiempo",
    metricDescription:"Porcentaje de envíos entregados completos dentro de la ventana comprometida.",
    direction:"higher_is_better", metricUnit:"%",
    dataClasses:["operational_metric","logistics_capacity","delivery_status"],
    controlRequirement:"Conciliar despacho, hitos de tránsito, incidencias y prueba de entrega por envío."
  },
  warehouse: {
    industryCode:"agriculture", organizationType:"warehouse",
    activityCodes:["agricultural_storage"],
    activityCode:"receiving_to_dispatch", pathwayId:"receiving_to_dispatch",
    pathwayName:"Recepción → pesaje → grado → lote → almacenamiento → transformación → despacho",
    participantRoles:["warehouse_operator","quality_manager","inventory_manager"],
    metricId:"shrink_rate_pct", metricName:"Tasa de merma en almacenamiento",
    metricDescription:"Porcentaje de volumen recibido que se pierde durante almacenamiento o acondicionamiento.",
    direction:"lower_is_better", metricUnit:"%",
    dataClasses:["operational_metric","inventory_availability","quality_summary"],
    controlRequirement:"Conciliar peso de recepción, inventario por lote, condiciones de almacenamiento y volumen despachado."
  }
});

const statusLabels = {
  owner_review_pending:"Pendiente de aprobación",
  approved:"Aprobado",
  monitoring:"En monitoreo",
  suspended:"Monitoreo suspendido",
  retired:"Retirado",
  baseline_pending:"Baseline pendiente",
  read_only_monitoring:"Monitoreo de solo lectura",
  monitoring_degraded:"Monitoreo degradado",
  outcome_review_pending:"Falta evaluar resultado",
  owner_review_pending:"Pendiente de revisión del propietario",
  human_review_required:"Revisión humana requerida",
  value_not_proven:"Valor todavía no demostrado",
  individual_value_validated:"Valor individual validado"
};
const statusTone = value => ({
  good:"good",warning:"warning",danger:"danger",muted:"muted",
  approved:"good",monitoring:"good",individual_value_validated:"good",
  owner_review_pending:"warning",baseline_pending:"warning",outcome_review_pending:"warning",
  monitoring_degraded:"danger",suspended:"danger",retired:"muted",value_not_proven:"warning",
  human_review_required:"warning",read_only_monitoring:"muted"
}[value] || "muted");
const labelStatus = value => statusLabels[value] || String(value || "Sin estado").replaceAll("_"," ");

function metricDefinitions(baseline){
  return (baseline.pathways||[]).flatMap(pathway=>(pathway.metrics||[]).map(metric=>({pathway,metric})));
}
function metricObservationOptions(baseline, observations){
  const definitions=new Map(metricDefinitions(baseline).map(item=>[item.metric.metricId,item.metric]));
  return (observations||[]).filter(item=>Number(item.baselineVersion)===Number(baseline.version))
    .flatMap(observation=>(observation.metrics||[]).map(metric=>{
      const definition=definitions.get(metric.metricId);
      if(!definition)return "";
      const refs=[...new Set([...(observation.evidenceRefs||[]),...(metric.evidenceRefs||[])])];
      return '<option value="'+esc(observation.observationId+"|"+metric.metricId)+'"'+
        ' data-observation-id="'+esc(observation.observationId)+'"'+
        ' data-metric-id="'+esc(metric.metricId)+'"'+
        ' data-baseline-value="'+esc(definition.baselineValue)+'"'+
        ' data-observed-value="'+esc(metric.value)+'"'+
        ' data-unit="'+esc(metric.unit)+'"'+
        ' data-evidence-refs="'+esc(JSON.stringify(refs))+'">'+
        esc(metric.metricId)+' · '+esc(metric.value)+' '+esc(metric.unit)+' · '+esc(observation.observedAt)+'</option>';
    })).filter(Boolean).join("");
}

function renderBaselineForm(baselines){
  const template=operatingSystemTemplates.producer;
  const existing=baselines.find(item=>item.baselineId==="operating_system_baseline");
  const canContinue=existing&&!["suspended","retired"].includes(existing.status);
  let baselineId="operating_system_baseline";
  if(existing&&["suspended","retired"].includes(existing.status)){
    let suffix=baselines.length+1;
    while(baselines.some(item=>item.baselineId===baselineId+"_"+suffix))suffix+=1;
    baselineId=baselineId+"_"+suffix;
  }
  const version=canContinue?Number(existing.version):0;
  return '<section class="panel os-panel os-onboarding"><header><div><span class="eyebrow">01 / MAPA DE TU OPERACIÓN</span><h2>'+(version?"Actualizar el mapa de sistemas":"Registrar los sistemas que ya utilizas")+'</h2><p class="muted">NODALTRA documenta tu operación actual. No reemplaza tu ERP, hojas de cálculo ni sistemas contables.</p></div><span class="status warning">Solo lectura</span></header>'+
    '<form id="operating-system-baseline-form" class="ops-form os-form">'+
    '<input type="hidden" name="baselineId" value="'+baselineId+'"><input type="hidden" name="expectedVersion" value="'+version+'">'+
    '<div class="os-form-grid">'+
    '<label>Tipo de participante<select name="organizationType" required>'+
    '<option value="producer">Productor agropecuario</option><option value="buyer">Comprador / acopiador</option><option value="supplier">Proveedor de insumos o producto</option><option value="carrier">Transportista</option><option value="warehouse">Almacén / centro de acopio / procesador</option></select></label>'+
    '<label>Nombre del sistema actual<input name="systemName" maxlength="120" placeholder="Ej. Control de cosecha en Excel" placeholder="Ej. Excel de cosecha, Google Sheets de inventario, ERP contable" required></label>'+
    '<label>Nombre de la ruta operativa<input name="pathwayName" maxlength="120" value="'+esc(template.pathwayName)+'" placeholder="Ruta que realmente utilizas" required></label>'+
    '<label>Métrica principal que ya mides<input name="metricDescription" maxlength="400" value="'+esc(template.metricDescription)+'" placeholder="Ej. Volumen vendible después de clasificación" required></label>'+
    '<label>Unidad de medición<input name="metricUnit" maxlength="40" value="%" readonly required></label>'+
    '<label>Valor base real<input name="baselineValue" type="number" step="any" placeholder="Dato histórico medido" required></label>'+
    '<label>Objetivo operativo<input name="targetValue" type="number" step="any" placeholder="Meta que quieres alcanzar" required></label>'+
    '<label>Criticidad<select name="criticality"><option value="critical">Crítica</option><option value="high" selected>Alta</option><option value="medium">Media</option><option value="low">Baja</option></select></label>'+
    '<label>Frecuencia del registro<select name="expectedIntervalMinutes"><option value="1440">Diaria</option><option value="720">Cada 12 horas</option><option value="10080">Semanal</option><option value="60">Cada hora</option></select></label>'+
    '</div>'+
    '<div class="os-consent-note"><strong>Antes de aprobar:</strong> verifica que el nombre del sistema, la ruta, la unidad de medida y el valor base correspondan a tus registros reales. El baseline queda pendiente hasta que el propietario lo revise.</div>'+
    '<button class="button primary" type="submit">'+(version?"Guardar nueva versión pendiente":"Guardar mapa para revisión del propietario")+' →</button>'+
    '</form></section>';
}

function renderImportForm(baseline){
  const systems=(baseline.systems||[]).filter(system=>system.integrationMode==="file_ingest"&&system.accessMode==="read_only"&&["owner_confirmed","connected","degraded"].includes(system.connectionStatus));
  if(!systems.length)return '<div class="os-empty-note">Este baseline no tiene una hoja de cálculo registrada como fuente CSV. Actualiza el mapa de sistemas para declarar una fuente de tipo archivo.</div>';
  const system=systems[0];
  const paths=(baseline.pathways||[]).filter(pathway=>pathway.systemRefs.includes(system.systemId));
  return '<section class="panel os-panel"><header><div><span class="eyebrow">02 / CONEXIÓN DE SOLO LECTURA</span><h2>Importar un archivo CSV</h2><p class="muted">Exporta tu Excel o Google Sheets a CSV. NODALTRA leerá los valores mapeados y guardará únicamente las observaciones normalizadas.</p></div><span class="status good">Sin credenciales</span></header>'+
    '<form id="operating-system-csv-form" class="ops-form os-form">'+
    '<input type="hidden" name="expectedBaselineVersion" value="'+Number(baseline.version)+'">'+
    '<div class="os-form-grid">'+
    '<label>Sistema de origen<select name="systemId">'+systems.map(item=>'<option value="'+esc(item.systemId)+'">'+esc(item.displayName)+'</option>').join("")+'</select></label>'+
    '<label>Ruta operativa<select name="pathwayId">'+paths.map(item=>'<option value="'+esc(item.pathwayId)+'">'+esc(item.displayName)+'</option>').join("")+'</select></label>'+
    '<label>Fuente registrada<select name="sourceRef">'+system.sourceRefs.map(ref=>'<option value="'+esc(ref)+'">'+esc(ref)+'</option>').join("")+'</select></label>'+
    '<label>Separador del archivo<select name="delimiter"><option value="comma">Coma (,)</option><option value="semicolon">Punto y coma (;)</option><option value="tab">Tabulador</option></select></label>'+
    '<label>Separador decimal<select name="decimalSeparator"><option value="dot">Punto (12.5)</option><option value="comma">Coma (12,5)</option></select></label>'+
    '<label>Archivo CSV<input name="csvFile" id="os-csv-file" type="file" accept=".csv,text/csv" required></label>'+
    '</div>'+
    '<div id="os-csv-preview" class="os-csv-preview"><p class="muted">Selecciona un archivo para revisar sus encabezados y mapear la fecha y las métricas.</p></div>'+
    '<p class="os-consent-note">Límite: 32 KiB y 100 registros por importación. No se guarda el archivo original. No se ejecutan fórmulas ni macros y no se escribe en el sistema de origen.</p>'+
    '<button class="button primary" type="submit" disabled>Importar observaciones →</button>'+
    '</form></section>';
}

function renderOutcomeReview(baseline, observations){
  const options=metricObservationOptions(baseline,observations);
  if(!options)return '<div class="os-empty-note">Cuando existan observaciones de métricas en la versión aprobada, el propietario podrá revisar el resultado.</div>';
  return '<section class="panel os-panel"><header><div><span class="eyebrow">04 / VALIDACIÓN HUMANA</span><h2>Revisar el resultado</h2><p class="muted">El agente no puede confirmarlo. El propietario contrasta una medición vinculada con su línea base.</p></div><span class="status warning">Requiere propietario</span></header>'+
    '<form id="operating-system-outcome-form" class="ops-form os-form">'+
    '<input type="hidden" name="expectedBaselineVersion" value="'+Number(baseline.version)+'">'+
    '<label>Medición que vas a revisar<select name="observationMetric" required>'+options+'</select></label>'+
    '<label>Decisión del propietario<select name="decision"><option value="confirmed">Confirmo que la medición es correcta</option><option value="contested">No confirmo; requiere revisión</option></select></label>'+
    '<label>Tu revisión y criterio<textarea name="ownerStatement" rows="3" minlength="10" maxlength="1500" placeholder="Describe qué registro verificaste y por qué consideras confiable la medición." required></textarea></label>'+
    '<button class="button primary" type="submit">Registrar revisión del propietario →</button></form></section>';
}

export function renderOperatingSystemsPage({
  baselines=[],selectedBaselineId="",observations=[],readiness=null,canManage=false,canWrite=false
}={}){
  const baseline=baselines.find(item=>item.baselineId===selectedBaselineId)||baselines[0]||null;
  const canApprove=canManage&&baseline?.status==="owner_review_pending";
  const canSuspend=canManage&&["approved","monitoring"].includes(baseline?.status);
  const selectedObservations=(observations||[]).filter(item=>Number(item.baselineVersion)===Number(baseline?.version));
  const cards=baselines.map(item=>
    '<button class="os-baseline-card '+(item===baseline?"is-active":"")+'" type="button" data-os-select="'+esc(item.baselineId)+'">'+
    '<span><strong>'+esc(item.baselineId)+'</strong><small>Versión '+Number(item.version)+' · '+esc(item.businessProfile?.organizationType||"participante")+'</small></span>'+
    '<i class="status '+statusTone(item.status)+'">'+esc(labelStatus(item.status))+'</i></button>'
  ).join("");
  const readinessHtml=baseline
    ? '<section class="os-readiness os-tone-'+statusTone(readiness?.status||"baseline_pending")+'"><div><span class="eyebrow">ESTADO DE CONFIANZA INDIVIDUAL</span><h2>'+esc(labelStatus(readiness?.status||"baseline_pending"))+'</h2><p>'+esc((readiness?.reasons||["El monitoreo todavía no tiene observaciones suficientes."]).join(" "))+'</p></div>'+
      '<div class="os-readiness-meta"><strong>'+(readiness?.observationCount??0)+'</strong><small>observaciones en la ventana actual</small><strong>'+(readiness?.improvedMetricIds?.length??0)+'</strong><small>métricas que alcanzaron su objetivo</small></div></section>'
    : "";
  const observationsHtml=selectedObservations.length
    ? '<div class="table-wrap"><table class="os-table"><thead><tr><th>Capturada</th><th>Ruta</th><th>Mediciones</th><th>Fuente</th><th>Estado</th></tr></thead><tbody>'+
      selectedObservations.slice().sort((a,b)=>String(b.observedAt).localeCompare(String(a.observedAt))).slice(0,40).map(item=>
        '<tr><td>'+esc(item.observedAt)+'</td><td>'+esc(item.pathwayId)+'</td><td>'+esc((item.metrics||[]).map(metric=>metric.metricId+": "+metric.value+" "+metric.unit).join(" · "))+'</td><td>'+esc(item.sourceRef)+'</td><td><i class="status '+statusTone(item.healthStatus==="healthy"?"good":"warning")+'">'+esc(item.healthStatus)+'</i></td></tr>'
      ).join("")+'</tbody></table></div>'
    : '<p class="empty">Todavía no existen observaciones para esta versión del baseline.</p>';
  const baselineDetails=baseline
    ? '<section class="os-detail-grid"><article class="os-detail-card"><span class="eyebrow">SISTEMAS REGISTRADOS</span><h3>'+esc(baseline.systems?.length||0)+' fuente(s)</h3>'+(baseline.systems||[]).map(system=>'<p><strong>'+esc(system.displayName)+'</strong><small>'+esc(system.integrationMode)+' · '+esc(system.accessMode)+' · '+esc(system.connectionStatus)+'</small></p>').join("")+'</article>'+
      '<article class="os-detail-card"><span class="eyebrow">RUTAS Y MÉTRICAS</span><h3>'+esc(baseline.pathways?.length||0)+' ruta(s)</h3>'+(baseline.pathways||[]).map(pathway=>'<p><strong>'+esc(pathway.displayName)+'</strong>'+(pathway.metrics||[]).map(metric=>'<small>'+esc(metric.description)+' · base '+esc(metric.baselineValue)+' '+esc(metric.unit)+' · meta '+esc(metric.targetValue??"sin meta")+'</small>').join("")+'</p>').join("")+'</article></section>'
    : "";
  const lifecycleActions=baseline
    ? '<div class="os-lifecycle-actions">'+
      (canApprove?'<button class="button primary" type="button" data-os-approve="'+esc(baseline.baselineId)+'" data-version="'+Number(baseline.version)+'">Aprobar y conceder monitoreo de solo lectura →</button>':"")+
      (canSuspend?'<button class="button secondary" type="button" data-os-suspend="'+esc(baseline.baselineId)+'" data-version="'+Number(baseline.version)+'">Suspender / revocar consentimiento</button>':"")+
      '</div>'
    : "";
  let html='<div class="os-page">'+
    '<div class="page-heading"><div><span class="eyebrow">GOBERNANZA OPERATIVA / TENANT-LOCAL</span><h1>Sistemas operativos</h1><p>Documenta cómo trabajas hoy. NODALTRA observa con permiso explícito, mide resultados y no conecta a terceros sin consentimiento bilateral.</p></div><span class="status good">Aislamiento por organización</span></div>'+
    '<section class="os-intro"><div><span class="eyebrow">PRINCIPIO DE CONFIANZA</span><strong>Primero entendemos y mejoramos tu operación.</strong><p>Después de validar evidencia y valor con el propietario, se puede revisar una interconexión específica. Ningún agente hereda acceso entre organizaciones.</p></div><div class="os-step-line"><span>01 Mapa</span><i></i><span>02 Monitoreo</span><i></i><span>03 Resultado</span><i></i><span>04 Confianza</span></div></section>'+
    (baselines.length?'<section class="os-baseline-list"><div class="os-section-head"><div><span class="eyebrow">BASELINES DE ESTA SUCURSAL</span><h2>Mapas de operación</h2></div><span>'+baselines.length+'</span></div>'+cards+'</section>':"");
  if(!baseline){
    html+='<section class="panel os-panel"><p class="empty">El propietario todavía no ha registrado el mapa de sistemas de esta organización.</p></section>';
  }else{
    html+='<section class="os-selected-head"><div><span class="eyebrow">BASELINE / V'+Number(baseline.version)+'</span><h2>'+esc(baseline.pathways?.[0]?.displayName||baseline.baselineId)+'</h2><p>'+esc(baseline.businessProfile?.industryCode||"")+' · '+esc(baseline.businessProfile?.organizationType||"")+' · '+esc(baseline.status)+'</p></div>'+lifecycleActions+'</section>'+
      baselineDetails+readinessHtml+
      (canWrite&&["approved","monitoring"].includes(baseline.status)?renderImportForm(baseline):"")+
      '<section class="panel os-panel"><header><div><span class="eyebrow">03 / EVIDENCIA HISTÓRICA</span><h2>Observaciones registradas</h2><p class="muted">La evidencia se conserva por versión; una nueva versión no hereda mediciones antiguas.</p></div><span>'+selectedObservations.length+'</span></header>'+observationsHtml+'</section>'+
      (canManage&&["approved","monitoring"].includes(baseline.status)?renderOutcomeReview(baseline,selectedObservations):"");
  }
  if(canManage)html+=renderBaselineForm(baselines);
  if(!canManage&&!baseline)html+='<p class="os-footnote">Solicita al propietario que registre los sistemas de esta sucursal. Tu acceso depende de los permisos asignados.</p>';
  html+='<p class="os-footnote">La importación CSV procesa archivos en memoria y persiste solo métricas, fechas, identificadores y referencias de evidencia. No conserva el archivo original, no escribe en el ERP/Excel y no realiza acciones comerciales.</p></div>';
  return html;
}

export function parseOperatingCsvHeaders(input, delimiterName="comma"){
  if(typeof input!=="string"||input.length>32768)throw new Error("El CSV está vacío o supera 32 KiB.");
  const delimiter=({comma:",",semicolon:";",tab:"\t"})[delimiterName];
  if(!delimiter)throw new Error("El separador del CSV no es válido.");
  const source=input.charCodeAt(0)===0xfeff?input.slice(1):input;
  const headers=[];let field="",quoted=false,closed=false;
  for(let i=0;i<source.length;i++){
    const char=source[i];
    if(quoted){
      if(char==='"'){
        if(source[i+1]==='"'){field+='"';i++;}
        else{quoted=false;closed=true;}
      }else field+=char;
      continue;
    }
    if(char===delimiter){headers.push(field.trim());field="";closed=false;continue;}
    if(char==="\r"||char==="\n")break;
    if(char==='"'){if(field.length)throw new Error("Encabezado CSV con comillas inválidas.");quoted=true;continue;}
    if(closed&&char!==" ")throw new Error("Encabezado CSV con contenido después de las comillas.");
    field+=char;
  }
  if(quoted)throw new Error("El encabezado CSV contiene comillas sin cerrar.");
  headers.push(field.trim());
  if(!headers.length||headers.some(value=>!value)||headers.length>50)throw new Error("El CSV necesita entre 1 y 50 encabezados.");
  if(new Set(headers.map(value=>value.toLocaleLowerCase("es-MX"))).size!==headers.length)throw new Error("El CSV contiene encabezados duplicados.");
  return headers;
}

export function renderOperatingCsvColumnMapping(headers,baseline,pathwayId){
  const pathway=(baseline.pathways||[]).find(item=>item.pathwayId===pathwayId);
  if(!pathway)return '<p class="os-inline-error">No hay una ruta vinculada al sistema seleccionado.</p>';
  const options=headers.map(header=>'<option value="'+esc(header)+'">'+esc(header)+'</option>').join("");
  return '<div class="os-form-grid"><label>Columna de fecha/periodo<select name="observedAtColumn" required>'+options+'</select></label>'+
    (pathway.metrics||[]).map(metric=>'<label>'+esc(metric.metricId)+' · '+esc(metric.unit)+'<select name="metricColumn__'+esc(metric.metricId)+'" required><option value="">Selecciona la columna…</option>'+options+'</select></label>').join("")+
    '</div><p class="muted">Cada fila se convertirá en una observación. Debe tener fecha y un valor numérico para cada métrica mapeada.</p>';
}
