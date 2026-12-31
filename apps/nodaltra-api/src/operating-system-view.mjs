const esc=value=>String(value??"").replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
const number=(value,digits=1)=>new Intl.NumberFormat("es-MX",{maximumFractionDigits:digits,minimumFractionDigits:digits}).format(Number(value)||0);
const date=value=>value?new Intl.DateTimeFormat("es-MX",{dateStyle:"medium",timeStyle:"short"}).format(new Date(value)):"—";
const codeLabel=value=>String(value||"").replaceAll("_"," ").replaceAll("."," · ");
const statusMeta={
 owner_review_pending:["Revisión del propietario","pending"],
 approved:["Aprobado · solo lectura","ready"],
 monitoring:["Monitoreo activo","ready"],
 suspended:["Monitoreo suspendido","cancelled"],
 retired:["Retirado","cancelled"],
 baseline_pending:["Baseline pendiente","pending"],
 read_only_monitoring:["Monitoreo inicial","received"],
 monitoring_degraded:["Monitoreo degradado","cancelled"],
 outcome_review_pending:["Resultado por comprobar","pending"],
 owner_review_pending:["Revisión del propietario","pending"],
 human_review_required:["Revisión humana requerida","cancelled"],
 value_not_proven:["Valor todavía no demostrado","pending"],
 individual_value_validated:["Valor individual validado","ready"],
 suspended:["Suspendido","cancelled"]
};
const statusPill=(status,custom=null)=>{
 const [label,kind]=custom||statusMeta[status]||[codeLabel(status),"received"];
 return '<span class="status '+kind+'">'+esc(label)+'</span>';
};
const panel=(eyebrow,title,body,extra="")=>'<section class="panel os-panel"><header><div><span class="eyebrow">'+esc(eyebrow)+'</span><h2>'+esc(title)+'</h2></div>'+extra+'</header>'+body+'</section>';
const input=(label,name,{value="",type="text",required=false,placeholder="",min,max,step,help="",maxlength}={})=>{
 const attrs=[required?"required":"",placeholder?'placeholder="'+esc(placeholder)+'"':"",min!==undefined?'min="'+min+'"':"",max!==undefined?'max="'+max+'"':"",step!==undefined?'step="'+step+'"':"",maxlength?'maxlength="'+maxlength+'"':""].filter(Boolean).join(" ");
 return '<label class="os-field"><span>'+esc(label)+'</span><input name="'+esc(name)+'" type="'+type+'" value="'+esc(value)+'" '+attrs+'>'+ (help?'<small>'+esc(help)+'</small>':"")+'</label>';
};
const select=(label,name,options,value,help="")=>'<label class="os-field"><span>'+esc(label)+'</span><select name="'+esc(name)+'" required>'+options.map(([v,l])=>'<option value="'+esc(v)+'" '+(v===value?"selected":"")+'>'+esc(l)+'</option>').join("")+'</select>'+(help?'<small>'+esc(help)+'</small>':"")+'</label>';
const fieldset=(kicker,title,description,body)=>'<section class="os-builder-section"><div class="os-section-heading"><span class="eyebrow">'+esc(kicker)+'</span><h3>'+esc(title)+'</h3><p>'+esc(description)+'</p></div>'+body+'</section>';
const dateNow=()=>new Date().toISOString().slice(0,16);

function renderBaselineBuilder({nextBaselineId="operating_pathway_1",industryCode="agriculture"}={}){
 const roleOptions=[["producer","Productor agrícola / pecuario"],["buyer","Comprador"],["supplier","Proveedor de insumos o servicios"],["carrier","Transportista"],["warehouse_processor","Almacén / procesador"],["cooperative","Cooperativa / organización"],["other","Otro"]];
 const systemOptions=[["erp","ERP / sistema administrativo"],["accounting","Sistema contable"],["inventory","Inventario / almacén"],["spreadsheet","Hojas de cálculo"],["sensor","Sensores / telemetría"],["transport","Sistema de transporte"],["government_portal","Portal gubernamental"],["messaging","Mensajería / comunicación"],["manual","Bitácora manual"],["other","Otro"]];
 const dataOptions=[
  ["operational_metric","Indicadores operativos"],
  ["product_catalog","Catálogo de productos"],
  ["inventory_availability","Disponibilidad e inventario"],
  ["product_specification","Especificaciones de producto"],
  ["quality_summary","Resumen de calidad"],
  ["commercial_quote","Cotización comercial"],
  ["buyer_demand_aggregate","Demanda agregada"],
  ["logistics_capacity","Capacidad logística"],
  ["delivery_status","Estado de entrega"],
  ["financial_summary","Resumen financiero"]
 ];
 return '<form id="operating-baseline-form" class="os-builder-form">'+
  fieldset("01 / IDENTIDAD","¿Qué proceso vamos a mapear?","Crea un baseline por proceso operativo real. Puedes registrar procesos distintos por separado y conservar su evidencia independiente.",
   '<div class="os-form-grid">'+
    input("Identificador único del proceso","baselineId",{value:nextBaselineId,required:true,help:"Código interno, por ejemplo: produccion_cosecha, inventario_lotes o recepcion_compras.",maxlength:64})+
    input("Actividad principal (código)","activityCode",{value:"crop_production",required:true,help:"Una actividad concreta: crop_production, milk_collection, purchase_receiving…",maxlength:64})+
    input("Nombre del proceso como ocurre hoy","pathwayName",{value:"Producción a inventario",required:true,help:"Usa el nombre que reconoce el equipo, no un proceso idealizado.",maxlength:120})+
    input("Giro / industria (código)","industryCode",{value:industryCode||"agriculture",required:true,maxlength:64})+
    select("Tipo de participante","organizationType",roleOptions,"producer")+
    input("Estado (código ISO 3166-2)","stateCode",{value:"",placeholder:"MX-QUE",maxlength:24,help:"Opcional; registra la jurisdicción donde realmente opera esta unidad."})+
    input("Municipio / clave territorial","municipalityCode",{value:"",placeholder:"Clave INEGI si está disponible",maxlength:40})+
   '</div>')+
  fieldset("02 / SISTEMA EXISTENTE","¿Dónde se lleva hoy esta operación?","Declara el sistema que el participante ya utiliza. Esta captura es manual y de solo lectura; no conectará el sistema ni guardará credenciales.",
   '<div class="os-form-grid">'+
    input("Identificador del sistema","systemId",{value:"sistema_principal",required:true,help:"Código corto y estable; no uses nombres de usuario ni tokens.",maxlength:64})+
    input("Nombre exacto del sistema / herramienta","systemName",{value:"Bitácora operativa",required:true,placeholder:"Ej. Excel de inventarios, ERP X, báscula...",maxlength:120})+
    select("Tipo de sistema","systemType",systemOptions,"spreadsheet")+
    select("Criticidad del sistema","systemCriticality",[["critical","Crítico"],["high","Alta"],["medium","Media"],["low","Baja"]],"high")+
    input("Responsable funcional (rol)","ownerRole",{value:"owner",required:true,help:"Código del rol responsable del sistema.",maxlength:64})+
    select("Datos que contiene","dataClass",dataOptions,"operational_metric","No registres datos personales, fiscales, bancarios, contraseñas ni credenciales.")+
    input("Frecuencia esperada (minutos)","systemInterval",{type:"number",value:"1440",required:true,min:1,max:10080,step:1,help:"1440 = una captura diaria; 10080 = una captura semanal."})+
   '</div><div class="os-readonly-notice"><strong>Modo de acceso v1: manual_attestation / read_only.</strong><span>NODALTRA no leerá ni modificará el sistema original. No introduzcas contraseñas, API keys o datos sensibles.</span></div>')+
  fieldset("03 / MÉTRICA Y CONTROL","¿Cómo sabremos si este proceso mejora?","Define una medición comprobable con unidad, valor de referencia, objetivo y método. Evita indicadores ambiguos como “mejor operación”.",
   '<div class="os-form-grid">'+
    input("Nombre concreto de la métrica","metricDescription",{value:"Volumen comercializable conciliado",required:true,maxlength:400})+
    input("Unidad de medida","metricUnit",{value:"toneladas",required:true,placeholder:"kg, t, %, MXN, días, viajes...",maxlength:40})+
    input("Valor base medido hoy","baselineValue",{type:"number",value:"0",required:true,step:"any"})+
    input("Objetivo cuantificado","targetValue",{type:"number",value:"1",required:true,step:"any"})+
    select("Dirección de mejora","metricDirection",[["higher_is_better","Aumentar hasta el objetivo"],["lower_is_better","Reducir hasta el objetivo"]],"higher_is_better")+
    select("Criticidad de la métrica","metricCriticality",[["critical","Crítica"],["high","Alta"],["medium","Media"],["low","Baja"]],"high")+
    input("Método de medición / conciliación","measurementMethod",{value:"Conciliar registros de báscula con entradas de lote y volumen disponible.",required:true,maxlength:180,help:"Indica exactamente qué registro y cálculo produce el valor."})+
    input("Control que debe cumplirse","controlRequirement",{value:"El responsable verifica que el peso, unidad y lote coincidan con el documento de origen.",required:true,maxlength:500})+
   '</div>')+
  fieldset("04 / POLÍTICA Y CONSENTIMIENTO","Límites del monitoreo","La primera versión solo acepta métricas operativas declaradas. La finalidad es monitoreo operativo local; no se autoriza entrenamiento ni intercambio entre empresas.",
   '<div class="os-form-grid">'+
    input("Ventana mínima de observación (días)","minimumObservationWindowDays",{type:"number",value:"1",required:true,min:1,max:365,step:1})+
    input("Muestras mínimas por proceso crítico","minimumObservationsPerCriticalPathway",{type:"number",value:"2",required:true,min:2,max:200,step:1})+
    input("Antigüedad máxima de datos (minutos)","freshnessSloMinutes",{type:"number",value:"10080",required:true,min:1,max:10080,step:1})+
    input("Completitud mínima (%)","minimumDataCompletenessPercent",{type:"number",value:"80",required:true,min:0,max:100,step:1})+
    input("Disponibilidad mínima de la fuente (%)","minimumSourceAvailabilityPercent",{type:"number",value:"80",required:true,min:0,max:100,step:1})+
    input("Referencia de retención","retentionPolicyRef",{value:"nodaltra_default_365d",required:true,maxlength:64,help:"Referencia de la política vigente; no es una carga documental."})+
   '</div><div class="os-consent-preview"><span class="os-consent-icon">◎</span><div><strong>Finalidad propuesta: operational_monitoring</strong><p>La autorización queda en “no otorgada” hasta que el propietario revise el baseline y pulse Aprobar y consentir. Este consentimiento no permite compartir datos con compradores, proveedores o terceros.</p></div></div>'+
   '<label class="os-check"><input name="ownerAcknowledged" type="checkbox" required><span>Confirmo que la descripción corresponde a los sistemas y al proceso que esta organización usa actualmente.</span></label>')+
  '<div class="os-form-actions"><button class="button primary" type="submit">Guardar mapa para revisión del propietario →</button></div>'+
  '<p class="os-footnote">El registro no activa conectores. Las observaciones v1 se capturan manualmente y quedan identificadas como declaradas; la integración real de cada sistema se habilitará por separado y con autorización de solo lectura.</p>'+
 '</form>';
}

function renderObservationForm(baseline){
 const systemOptions=baseline.systems.map(item=>[item.systemId,item.displayName+" · "+item.systemType]);
 const pathwayOptions=baseline.pathways.map(item=>[item.pathwayId,item.displayName]);
 const pathway=baseline.pathways[0];
 const metricOptions=pathway.metrics.map(item=>[item.metricId,item.description+" · "+item.unit]);
 const selectedMetric=pathway.metrics[0];
 return '<form class="os-observation-form" data-os-observation="'+esc(baseline.baselineId)+'">'+
  '<div class="os-form-grid">'+
   select("Sistema observado","systemId",systemOptions,baseline.systems[0].systemId)+
   select("Proceso observado","pathwayId",pathwayOptions,pathway.pathwayId)+
   select("Métrica declarada","metricId",metricOptions,selectedMetric.metricId)+
   input("Valor medido","metricValue",{type:"number",value:String(selectedMetric.baselineValue),required:true,step:"any",help:"Usa la misma unidad que la métrica definida."})+
   input("Unidad","metricUnit",{value:selectedMetric.unit,required:true,help:"Debe coincidir exactamente con el baseline.",maxlength:40})+
   input("Fecha y hora en que se observó","observedAt",{type:"datetime-local",value:dateNow(),required:true})+
   select("Estado de la fuente","healthStatus",[["healthy","Revisada y en rango"],["degraded","Degradada / parcial"],["stale","Desactualizada"],["unavailable","No disponible"]],"degraded","Marca “Revisada y en rango” solo cuando hayas conciliado la fuente.")+
   input("Completitud de datos (%)","dataCompletenessPercent",{type:"number",value:"80",required:true,min:0,max:100,step:1})+
   input("Disponibilidad de la fuente (%)","sourceAvailabilityPercent",{type:"number",value:"80",required:true,min:0,max:100,step:1})+
   input("Referencia de evidencia (ID)","evidenceRef",{required:true,placeholder:"ej. bitacora_2026_12_30_001",maxlength:240,help:"Solo referencia; no adjuntes ni pegues información personal o confidencial."})+
  '</div><div class="os-readonly-notice"><strong>Declaración manual.</strong><span>NODALTRA registra quién está autenticado y cuándo se capturó esta observación. El valor y la referencia de evidencia los declara el usuario.</span></div>'+
  '<div class="os-form-actions"><button class="button primary" type="submit">Registrar observación inmutable →</button></div>'+
 '</form>';
}

function renderOutcomeForm(baseline,observations){
 const pathway=baseline.pathways.find(item=>item.criticality==="critical"||item.criticality==="high")||baseline.pathways[0];
 const metrics=pathway.metrics.filter(item=>item.criticality==="critical"||item.criticality==="high");
 const metric=metrics[0];
 const eligible=(observations||[]).filter(item=>
  item.baselineVersion===baseline.version &&
  (item.metrics||[]).some(sample=>sample.metricId===metric?.metricId)
 );
 const observation=eligible[0]||null;
 const sample=observation?.metrics?.find(item=>item.metricId===metric?.metricId)||null;
 const reference=[...(sample?.evidenceRefs||[]),...(observation?.evidenceRefs||[])][0]||"";
 const observationOptions=eligible.map(item=>{
  const value=item.metrics.find(sample=>sample.metricId===metric.metricId)?.value;
  return [item.observationId,date(item.observedAt)+" · "+number(value)+" "+metric.unit];
 });
 return '<form class="os-outcome-form" data-os-outcome="'+esc(baseline.baselineId)+'">'+
  '<div class="os-form-grid">'+
   select("Métrica crítica","metricId",metrics.map(item=>[item.metricId,item.description+" · "+item.unit]),metric?.metricId)+
   select("Observación que respalda el resultado","observationId",observationOptions,observation?.observationId)+
   input("Valor observado (precargado desde la evidencia)","observedValue",{type:"number",value:sample?String(sample.value):"",required:true,step:"any",help:"Se precarga desde la observación elegida; la API comprueba coincidencia exacta."})+
   '<div class="os-field"><span>Referencia de evidencia</span><div class="os-evidence-reference">'+esc(reference||"Sin referencia disponible")+'</div><small>Se adjunta automáticamente la referencia que ya existe en la observación seleccionada.</small></div>'+
   select("Decisión del propietario","decision",[["confirmed","Confirmo la interpretación"],["contested","No la confirmo; requiere revisión"]],"confirmed")+
  '</div><p class="muted">La API comprueba el valor, la unidad, el ID de observación y la referencia contra la medición guardada. El propietario autenticado firma esta revisión.</p>'+
  '<div class="os-form-actions"><button class="button primary" type="submit" '+(!eligible.length?"disabled":"")+' >Enviar revisión del propietario →</button></div>'+
 '</form>';
}

function renderBaselineCard(item,permissions){
 const baseline=item.baseline;
 const canManage=permissions.includes("operating_system.baseline.manage");
 const canObserve=permissions.includes("operating_system.monitoring.write");
 const canReview=permissions.includes("operating_system.outcome.review");
 const status=statusPill(baseline.status);
 const systems=baseline.systems.map(system=>'<li><strong>'+esc(system.displayName)+'</strong><span>'+esc(system.systemType)+' · '+esc(system.integrationMode)+' · '+esc(system.connectionStatus)+'</span></li>').join("");
 const pathways=baseline.pathways.map(pathway=>'<article class="os-pathway"><div><strong>'+esc(pathway.displayName)+'</strong><small>'+esc(pathway.activityCode)+' · '+esc(pathway.criticality)+' · cada '+number(pathway.expectedIntervalMinutes,0)+' min</small></div><div class="os-metric-list">'+pathway.metrics.map(metric=>'<span>'+esc(metric.description)+': '+number(metric.baselineValue)+' '+esc(metric.unit)+' → '+number(metric.targetValue)+' '+esc(metric.unit)+'</span>').join("")+'</div><p>'+esc(pathway.controlPoints.map(point=>point.requirement).join(" · "))+'</p></article>').join("");
 const readiness=item.readiness;
 const readinessBlock=readiness
  ?'<div class="os-readiness">'+statusPill(readiness.status)+'<strong>'+esc(readiness.individualValueValidated?"Resultado individual validado":readiness.observationCount+" observaciones registradas")+'</strong>'+(readiness.reasons||[]).map(reason=>'<p>'+esc(reason)+'</p>').join("")+(readiness.missingPathways?.length?'<small>Procesos pendientes: '+esc(readiness.missingPathways.join(", "))+'</small>':"")+(readiness.missingMetrics?.length?'<small>Métricas pendientes: '+esc(readiness.missingMetrics.join(", "))+'</small>':"")+'</div>'
  :'<div class="os-readiness"><span class="muted">Sin cálculo de readiness disponible.</span></div>';
 const observations=(item.observations||[]).filter(row=>row.baselineVersion===baseline.version);
 const recentRows=observations.slice(-5).reverse().map(row=>'<tr><td>'+date(row.observedAt)+'</td><td>'+esc(row.systemId)+' / '+esc(row.pathwayId)+'</td><td>'+esc(row.healthStatus)+'</td><td>'+esc(row.metrics.map(metric=>number(metric.value)+" "+metric.unit).join(" · "))+'</td></tr>').join("");
 const approval=canManage&&baseline.status==="owner_review_pending"
  ?'<form class="os-approve-form" data-os-approve="'+esc(baseline.baselineId)+'"><input type="hidden" name="expectedVersion" value="'+baseline.version+'"><p>Al aprobar, autorizas monitoreo de solo lectura para la finalidad <code>operational_monitoring</code>. No autorizas intercambio entre organizaciones.</p><button class="button primary" type="submit">Aprobar baseline y otorgar consentimiento →</button></form>'
  :"";
 const suspend=canManage&&["approved","monitoring"].includes(baseline.status)
  ?'<button class="button secondary os-suspend" data-os-suspend="'+esc(baseline.baselineId)+'" data-version="'+baseline.version+'" type="button">Suspender y revocar consentimiento</button>'
  :"";
 const observationForm=canObserve&&["approved","monitoring"].includes(baseline.status)
  ?panel("CAPTURA MANUAL","Registrar observación",renderObservationForm(baseline),"DECLARADA")
  :"";
 const outcomeForm=canReview&&["outcome_review_pending","owner_review_pending","value_not_proven","human_review_required"].includes(readiness?.status)&&observations.length
  ?panel("VALIDACIÓN HUMANA","Revisar resultado medido",renderOutcomeForm(baseline,item.observations||[]),"SOLO PROPIETARIO")
  :"";
 return '<article class="os-baseline-card"><header class="os-baseline-header"><div><span class="eyebrow">BASELINE · V'+baseline.version+' · '+esc(baseline.baselineId)+'</span><h3>'+esc(baseline.businessProfile.organizationType)+' / '+esc(baseline.pathways.map(x=>x.displayName).join(", "))+'</h3><p>'+esc(baseline.jurisdiction.countryCode)+' · '+esc(baseline.jurisdiction.stateCode||"Jurisdicción no especificada")+' · creado '+date(baseline.createdAt)+'</p></div>'+status+'</header>'+
  '<div class="os-card-columns"><section><span class="eyebrow">SISTEMAS DECLARADOS</span><ul class="os-system-list">'+systems+'</ul></section><section><span class="eyebrow">PATHWAYS Y MÉTRICAS</span>'+pathways+'</section></div>'+
  '<div class="os-policy"><span>Ventana mínima: <strong>'+baseline.monitoringPolicy.minimumObservationWindowDays+' día(s)</strong></span><span>Muestras requeridas: <strong>'+baseline.monitoringPolicy.minimumObservationsPerCriticalPathway+'</strong></span><span>Frescura: <strong>'+baseline.monitoringPolicy.freshnessSloMinutes+' min</strong></span><span>Consentimiento: <strong>'+esc(baseline.monitoringConsent.status)+'</strong></span></div>'+
  readinessBlock+
  (observations.length?panel("EVIDENCIA RECIENTE","Observaciones del baseline vigente",'<div class="table-wrap"><table><thead><tr><th>Observado</th><th>Proceso / sistema</th><th>Fuente</th><th>Valor</th></tr></thead><tbody>'+recentRows+'</tbody></table></div>','V'+baseline.version):'<p class="os-no-evidence">Todavía no hay observaciones para esta versión aprobada.</p>')+
  (approval?'<div class="os-owner-action">'+approval+'</div>':"")+(observationForm||"")+(outcomeForm||"")+
  (suspend?'<div class="os-owner-action">'+suspend+'</div>':"")+
 '</article>';
}

export function renderOperatingSystemWorkspace({baselines=[],permissions=[],canManage=false,industryCode="agriculture"}={}){
 const canRead=permissions.includes("operating_system.baseline.read")||permissions.includes("operating_system.monitoring.read");
 const canWrite=permissions.includes("operating_system.monitoring.write");
 const canReview=permissions.includes("operating_system.outcome.review");
 const canManageBaseline=permissions.includes("operating_system.baseline.manage");
 const active=baselines.filter(item=>["approved","monitoring"].includes(item.baseline.status)).length;
 const validated=baselines.filter(item=>item.readiness?.individualValueValidated).length;
 const pending=baselines.filter(item=>item.baseline.status==="owner_review_pending").length;
 const cards=baselines.map(item=>renderBaselineCard(item,permissions)).join("");
 const nextId="operating_pathway_"+(baselines.length+1);
 return '<div class="os-workspace">'+
  '<section class="os-intro"><div><span class="eyebrow">GOVERNANZA OPERATIVA / CONFIANZA INDIVIDUAL</span><h1>Tu operación, entendida antes de conectarla.</h1><p>NODALTRA documenta los sistemas que ya utilizas, sigue indicadores concretos y conserva la evidencia de cada cambio. Tú decides qué se observa, para qué finalidad y cuándo detenerlo.</p></div><div class="os-intro-mark">N.</div></section>'+
  '<section class="os-summary-grid"><article><span>Procesos mapeados</span><strong>'+baselines.length+'</strong><small>Baselines versionados</small></article><article><span>En monitoreo</span><strong>'+active+'</strong><small>Consentimiento vigente</small></article><article><span>Valor validado</span><strong>'+validated+'</strong><small>Con evidencia y revisión humana</small></article><article><span>Por aprobar</span><strong>'+pending+'</strong><small>Requiere al propietario</small></article></section>'+
  '<div class="os-governance-note"><strong>Regla de confianza.</strong> Cada organización se evalúa por separado. Esta pantalla no publica información a otras organizaciones, no concede acceso a agentes y no ejecuta cambios de inventario, precios, compras, pagos ni logística.</div>'+
  (canManageBaseline?panel("MAPEO DEL SISTEMA ACTUAL","Registrar un proceso operativo",renderBaselineBuilder({nextBaselineId:nextId,industryCode}),"NUEVO BASELINE"):"")+
  (cards?'<section class="os-baseline-list"><div class="os-section-heading"><span class="eyebrow">EVIDENCIA POR PROCESO</span><h2>Baselines de esta organización y sucursal</h2><p>La evidencia histórica se conserva. Los cambios de alcance crean nuevas versiones y no mezclan métricas de procesos distintos.</p></div>'+cards+'</section>':'<section class="panel"><div class="empty"><strong>Aún no hay procesos mapeados.</strong><p>El propietario puede registrar el primer sistema y el primer proceso operativo real desde este espacio.</p></div></section>')+
  (!canRead&&!canManage&&!canWrite&&!canReview?'<section class="panel"><p class="muted">Tu rol no tiene permisos para consultar la gobernanza operativa.</p></section>':"")+
  '<p class="os-footer-note">Los registros manuales son declaraciones identificadas por usuario y tiempo de captura. La integración ERP, contable, inventario, báscula, sensores o transporte necesita un conector propio y una autorización separada de solo lectura.</p>'+
 '</div>';
}
