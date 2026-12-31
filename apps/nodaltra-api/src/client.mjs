import { isRecoveryCallback } from "./recovery-route.mjs";
import { nextFieldIntakeStatuses, nextProducerSignalStatuses } from "./producer-queue.mjs";

if ((location.pathname === "/campo" || location.pathname.startsWith("/campo/")) && !isRecoveryCallback(location.hash)) {
  await import("./field.mjs");
} else {
  await import("./styles.css");


const root=document.querySelector("#app");
const toastNode=document.querySelector("#toast");
const state={user:null,recoverySession:null,scopes:[],scope:null,tab:"overview",mfaStatus:null,pendingMfaEnrollment:null,producerQueueKind:"intakes",selectedPurchaseOrderId:"",selectedRouteId:"",selectedProblemCaseId:"",deviceId:"",inviteUrl:"",businessModels:[],businessProfile:null,enabledModules:[],municipalityCode:"",agroMatches:[],agroLots:[],agroHerds:[],toastTimer:null,pollTimer:null,flowUnmount:null};
const $=s=>document.querySelector(s);
const $$=s=>[...document.querySelectorAll(s)];
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const AGRO_QUALITY_ATTRIBUTE_OPTIONS=Object.freeze({
 crop:[["moisture_pct","Humedad","%"],["foreign_matter_pct","Materia extraña","%"],["defective_grain_pct","Grano defectuoso","%"],["grain_test_weight_kg_hl","Peso hectolítrico","kg/hL"],["diameter_mm","Diámetro","mm"],["soluble_solids_brix","Sólidos solubles","°Bx"],["surface_defect_pct","Defectos superficiales","%"]],
 livestock:[["live_weight_kg","Peso vivo","kg"],["age_months","Edad","months"],["body_condition_score_1_5","Condición corporal","score_1_5"]],
 dairy:[["fat_pct","Grasa","%"],["protein_pct","Proteína","%"],["somatic_cell_count_ml","Células somáticas","cells/mL"],["temperature_c","Temperatura","°C"]],
 eggs:[["egg_weight_g","Peso por huevo","g"],["shell_integrity_pct","Integridad de cascarón","%"]],
 honey:[["moisture_pct","Humedad","%"],["hydroxymethylfurfural_mg_kg","HMF","mg/kg"],["diastase_schade","Diastasa","Schade"]],
 aquaculture:[["live_weight_g","Peso vivo","g"],["total_length_cm","Longitud total","cm"]],
 processed:[["net_weight_g","Peso neto","g"],["moisture_pct","Humedad","%"],["foreign_matter_pct","Materia extraña","%"]],
 inputs:[["active_ingredient_pct","Ingrediente activo","%"],["particle_size_mm","Tamaño de partícula","mm"]],
 feed:[["moisture_pct","Humedad","%"],["crude_protein_pct","Proteína cruda","%"],["crude_fiber_pct","Fibra cruda","%"]]
});
const agroQualityOptionsMarkup=category=>(AGRO_QUALITY_ATTRIBUTE_OPTIONS[category]||[]).map(([code,label,unit])=>'<option value="'+esc(code)+'" data-unit="'+esc(unit)+'">'+esc(label)+' · '+esc(unit)+'</option>').join("");
const agroQualityLabel=code=>Object.values(AGRO_QUALITY_ATTRIBUTE_OPTIONS).flat().find(item=>item[0]===code)?.[1]||code;
const AGRO_COST_CODES_BY_DOMAIN=Object.freeze({
 crop:[["seed","Semilla"],["fertilizer","Fertilizante"],["crop_protection","Protección fitosanitaria"],["labor","Mano de obra"],["family_labor","Trabajo familiar"],["water","Agua"],["energy","Energía"],["fuel","Combustible"],["machinery_rental","Renta de maquinaria"],["machinery_depreciation","Depreciación de maquinaria"],["land_rent","Renta de tierra"],["land_opportunity","Costo de oportunidad de tierra"],["harvesting","Cosecha"],["packaging","Empaque"],["sorting","Selección y clasificación"],["storage","Almacenamiento"],["cold_storage","Cadena de frío"],["transport","Transporte"],["commission","Comisión comercial"],["insurance","Seguro"],["maintenance","Mantenimiento"],["financing","Financiamiento"],["administration","Administración"],["other","Otro"]],
 livestock:[["feed","Alimentación"],["veterinary","Servicio veterinario"],["medicine","Medicamentos"],["breeding","Reproducción"],["labor","Mano de obra"],["family_labor","Trabajo familiar"],["water","Agua"],["energy","Energía"],["fuel","Combustible"],["machinery_rental","Renta de maquinaria"],["machinery_depreciation","Depreciación de maquinaria"],["land_rent","Renta de tierra"],["land_opportunity","Costo de oportunidad de tierra"],["packaging","Empaque"],["storage","Almacenamiento"],["transport","Transporte"],["commission","Comisión comercial"],["insurance","Seguro"],["maintenance","Mantenimiento"],["financing","Financiamiento"],["administration","Administración"],["other","Otro"]],
 shared:[["labor","Mano de obra"],["family_labor","Trabajo familiar"],["water","Agua"],["energy","Energía"],["fuel","Combustible"],["machinery_rental","Renta de maquinaria"],["machinery_depreciation","Depreciación de maquinaria"],["land_rent","Renta de tierra"],["land_opportunity","Costo de oportunidad de tierra"],["storage","Almacenamiento"],["cold_storage","Cadena de frío"],["transport","Transporte"],["commission","Comisión comercial"],["insurance","Seguro"],["maintenance","Mantenimiento"],["financing","Financiamiento"],["administration","Administración"],["other","Otro"]],
 postharvest:[["harvesting","Cosecha"],["packaging","Empaque"],["sorting","Selección y clasificación"],["storage","Almacenamiento"],["cold_storage","Cadena de frío"],["transport","Transporte"],["commission","Comisión comercial"],["insurance","Seguro"],["maintenance","Mantenimiento"],["financing","Financiamiento"],["other","Otro"]]
});
const agroCostCodeOptionsMarkup=domain=>(AGRO_COST_CODES_BY_DOMAIN[domain]||[]).map(([code,label])=>'<option value="'+esc(code)+'">'+esc(label)+'</option>').join("");
const agroCostCodeLabel=code=>Object.values(AGRO_COST_CODES_BY_DOMAIN).flat().find(item=>item[0]===code)?.[1]||code;
const agroCostBasisLabel=value=>({actual:"Real",estimated:"Estimado",budget:"Presupuesto",forecast:"Pronóstico"}[value]||value);
const agroCostDomainLabel=value=>({crop:"Agrícola",livestock:"Pecuario",shared:"Compartido",postharvest:"Poscosecha"}[value]||value);
const agroCostRecognitionLabel=value=>({consumed_input:"Insumo consumido",service_received:"Servicio recibido",capital_service:"Servicio de capital",imputed_labor:"Trabajo propio/familiar",opportunity_cost:"Costo de oportunidad",financing_cost:"Costo financiero"}[value]||value);
const agroCostTargetOptionsMarkup=(units,cycles,lots,herds)=>{
 const groups=[
  ["production_unit","Unidad productiva",units.map(x=>[x.productionUnitId,x.name])],
  ["production_cycle","Ciclo productivo",cycles.map(x=>[x.productionCycleId,(x.productName||"Ciclo")+" · "+(x.cycleLabel||x.cycleType||"")])],
  ["production_lot","Lote",lots.map(x=>[x.productionLotId,(x.lotCode||"Lote")+" · "+(x.productName||"")])],
  ["herd_batch","Hato",herds.map(x=>[x.herdBatchId,(x.batchCode||"Hato")+" · "+(x.speciesName||"")])]
 ];
 return groups.map(([type,label,items])=>items.length?'<optgroup label="'+label+'">'+items.map(([id,name])=>'<option value="'+esc(type+'::'+id)+'">'+esc(name)+'</option>').join("")+'</optgroup>':"").join("");
};
const money=(n,c="MXN")=>new Intl.NumberFormat("es-MX",{style:"currency",currency:c,maximumFractionDigits:2}).format(Number(n||0)/100);
const wholeMoney=n=>new Intl.NumberFormat("es-MX",{style:"currency",currency:"MXN",maximumFractionDigits:0}).format(Number(n||0));
const periodDate=v=>v?new Intl.DateTimeFormat("es-MX",{day:"2-digit",month:"short",year:"numeric",timeZone:"UTC"}).format(new Date(v)):"—";
const date=v=>v?new Intl.DateTimeFormat("es-MX",{day:"2-digit",month:"short",hour:"2-digit",minute:"2-digit"}).format(new Date(v)):"—";
const statusLabel=v=>({received:"Recibido",accepted:"Aceptado",queued:"En cola",preparing:"Preparando",ready:"Listo",served:"Entregado",cancelled:"Cancelado"}[v]||v);
const canReadAgroNetwork=()=>state.enabledModules.includes("agro_marketplace")&&state.scope?.permissions?.includes("b2b.read")===true;
const canReadAgroCosts=()=>state.enabledModules.includes("agro_production")&&state.scope?.permissions?.includes("agro.cost.read")===true;
const canReadAgroInputs=()=>state.enabledModules.includes("agro_production")&&state.scope?.permissions?.includes("agro.inventory.read")===true;
const canReadAgroEconomics=()=>state.enabledModules.includes("agro_production")&&state.scope?.permissions?.includes("agro.economics.read")===true;
const toast=(msg,error=false)=>{toastNode.textContent=msg;toastNode.classList.toggle("is-error",error);toastNode.classList.add("is-visible");clearTimeout(state.toastTimer);state.toastTimer=setTimeout(()=>toastNode.classList.remove("is-visible"),3300);};

async function api(path,options={},retry=true){
 const headers=new Headers(options.headers||{});
 const requestScope=state.scope||((path.startsWith("/api/auth/mfa/")||path.startsWith("/api/auth/me")||path==="/api/auth/bootstrap-status")?state.scopes[0]:null);
 if(requestScope){headers.set("x-nodaltra-tenant-id",requestScope.tenantId);headers.set("x-nodaltra-location-id",requestScope.locationId);}
 if(options.body&&!headers.has("content-type"))headers.set("content-type","application/json");
 let response=await fetch(path,{...options,headers,credentials:"same-origin",cache:"no-store"});
 if(response.status===401&&retry&&path!=="/api/auth/refresh"&&path!=="/api/auth/login"){
  const refreshed=await fetch("/api/auth/refresh",{method:"POST",credentials:"same-origin",cache:"no-store"});
  if(refreshed.ok)response=await fetch(path,{...options,headers,credentials:"same-origin",cache:"no-store"});
 }
 const body=await response.json().catch(()=>({}));
 if(!response.ok){const e=new Error(body.message||body.error||"No se pudo completar la solicitud.");e.code=body.error;e.status=response.status;throw e;}
 return body;
}

function pendingInvitation(){
 const params=new URLSearchParams(location.hash.startsWith("#")?location.hash.slice(1):"");
 const token=params.get("token"),tenantId=params.get("tenantId"),locationId=params.get("locationId");
 return token&&tenantId&&locationId?{token,tenantId,locationId}:null;
}

async function acceptPendingInvitation(){
 const invitation=pendingInvitation();if(!invitation)return false;
 const result=await api("/api/members/invitations/accept",{method:"POST",body:JSON.stringify(invitation)},false);
 state.scopes=result.scopes||[];
 history.replaceState(null,"",location.pathname+location.search);
 toast("Invitación aceptada. Ya tienes acceso a la organización.");
 return true;
}

function showLogin(message=""){
 root.innerHTML='<main class="auth-layout"><section class="auth-aside"><div class="brand brand-large"><span class="brand-mark">N.</span><span><strong>NODALTRA</strong><small>OPERATIONS SYSTEM</small></span></div><div class="auth-copy"><span class="eyebrow">SISTEMAS QUE TRABAJAN CONTIGO</span><h1>La operación,<br><em>bajo control.</em></h1><p>Producción, lotes, costos, comercialización y trazabilidad en un solo espacio.</p></div><small class="auth-foot">QUERÉTARO · MÉXICO</small></section><section class="auth-main"><form id="login-form" class="auth-card"><span class="eyebrow">ACCESO SEGURO</span><h2>Iniciar sesión</h2><p class="muted">'+(pendingInvitation()?"Has recibido una invitación. Inicia sesión con el correo invitado confirmado.":"Ingresa con la cuenta de tu organización.")+'</p>'+(message?'<p class="form-error">'+esc(message)+'</p>':'')+'<label>Correo electrónico<input name="email" type="email" autocomplete="username" maxlength="254" required></label><label>Contraseña<input name="password" type="password" autocomplete="current-password" maxlength="128" required></label><button class="button primary full" type="submit">Entrar <span>→</span></button><button class="auth-recovery-link" type="button" data-action="forgot-password">Olvidé mi contraseña</button><small class="form-note">Cookies HttpOnly · Permisos validados en PostgreSQL</small></form></section></main>';
}

function showMfaChallenge(status=state.mfaStatus,message=""){
 const factors=(status?.factors||[]).filter(item=>item.status==="verified");
 const options=factors.map((factor,index)=>'<option value="'+esc(factor.id)+'" '+(index===0?"selected":"")+'>'+esc((factor.factorType==="phone"?"SMS · ":"TOTP · ")+(factor.friendlyName||("Factor "+(index+1))))+'</option>').join("");
 root.innerHTML='<main class="auth-layout"><section class="auth-aside"><div class="brand brand-large"><span class="brand-mark">N.</span><span><strong>NODALTRA</strong><small>VERIFICACIÓN MULTIFACTOR</small></span></div><div class="auth-copy"><span class="eyebrow">SEGUNDO FACTOR</span><h1>Confirma<br><em>tu identidad.</em></h1><p>Tu cuenta tiene autenticación multifactor habilitada. Completa la verificación para continuar.</p></div><small class="auth-foot">SESIÓN PROTEGIDA · AAL2</small></section><section class="auth-main"><form id="mfa-challenge-form" class="auth-card mfa-card"><span class="eyebrow">AUTENTICADOR</span><h2>Introduce tu código</h2><p class="muted">Para TOTP, abre tu aplicación autenticadora. Para SMS, introduce el código que recibiste en el teléfono registrado.</p>'+(message?'<p class="form-error">'+esc(message)+'</p>':'')+'<label>Factor<select name="factorId" required>'+options+'</select></label><label>Código de seis dígitos<input name="code" inputmode="numeric" pattern="[0-9]{6}" autocomplete="one-time-code" maxlength="6" required></label><button class="button primary full" type="submit">Verificar y continuar →</button><small class="form-note">No compartas este código con nadie. NODALTRA nunca te lo solicitará por correo.</small></form></section></main>';
}
function showMfaEnrollmentRequired(message=""){
 const pending=(state.mfaStatus?.factors||[]).filter(factor=>factor.status==="unverified");
 const pendingMarkup=pending.map(factor=>'<div class="ops-row"><div><strong>'+esc(factor.friendlyName||"Enrolamiento pendiente")+'</strong><small>Factor sin verificar</small></div><button class="text-link danger" type="button" data-mfa-cancel-pending="'+esc(factor.id)+'">Cancelar enrolamiento</button></div>').join("");
 root.innerHTML='<main class="auth-layout"><section class="auth-aside"><div class="brand brand-large"><span class="brand-mark">N.</span><span><strong>NODALTRA</strong><small>SEGURIDAD DE CUENTA</small></span></div><div class="auth-copy"><span class="eyebrow">PROTECCIÓN OBLIGATORIA</span><h1>Activa tu<br><em>autenticador.</em></h1><p>Antes de acceder a operaciones sensibles, protege tu cuenta con una aplicación TOTP como 1Password, Microsoft Authenticator, Google Authenticator o similar.</p></div><small class="auth-foot">SIN CÓDIGOS POR CORREO · SIN BYPASS</small></section><section class="auth-main"><form id="mfa-enroll-start-form" class="auth-card mfa-card"><span class="eyebrow">CONFIGURACIÓN INICIAL</span><h2>Registrar autenticador</h2><p class="muted">Escanea el código QR con tu aplicación. Después confirmarás que funciona introduciendo un código de seis dígitos.</p>'+(message?'<p class="form-error">'+esc(message)+'</p>':'')+(pending.length?'<div class="mfa-pending">'+pendingMarkup+'</div><p class="muted">Cancela el enrolamiento pendiente antes de generar otro código QR.</p>':'')+'<label>Nombre para reconocerlo<input name="friendlyName" maxlength="64" value="Autenticador principal" required></label><button class="button primary full" type="submit" '+(pending.length?"disabled":"")+' >Generar código QR →</button><small class="form-note">Añade un segundo autenticador en otro dispositivo como respaldo antes de depender de este único acceso.</small></form></section></main>';
}
function showMfaEnrollment(factor,message=""){
 if(!factor){showMfaEnrollmentRequired(message);return;}
 const qr=typeof factor.qrCode==="string"?(factor.qrCode.startsWith("data:image/svg+xml")?factor.qrCode:"data:image/svg+xml;charset=utf-8,"+encodeURIComponent(factor.qrCode)):"";
 root.innerHTML='<main class="auth-layout"><section class="auth-aside"><div class="brand brand-large"><span class="brand-mark">N.</span><span><strong>NODALTRA</strong><small>CONFIGURACIÓN TOTP</small></span></div><div class="auth-copy"><span class="eyebrow">VINCULA TU DISPOSITIVO</span><h1>Escanea y<br><em>verifica.</em></h1><p>Agrega este autenticador a tu aplicación. Tu secreto solo se muestra durante este enrolamiento y no se guarda en el navegador.</p></div><small class="auth-foot">NO COMPARTAS TU SECRETO TOTP</small></section><section class="auth-main"><form id="mfa-enroll-verify-form" class="auth-card mfa-card"><span class="eyebrow">VERIFICACIÓN DEL AUTENTICADOR</span><h2>'+(factor.friendlyName?esc(factor.friendlyName):"Nuevo autenticador")+'</h2><p class="muted">Escanea el QR. Si no puedes, introduce manualmente esta clave en tu aplicación.</p>'+(message?'<p class="form-error">'+esc(message)+'</p>':'')+(qr?'<img class="mfa-qr" alt="Código QR del autenticador" src="'+qr+'">':'')+'<div class="mfa-secret"><span class="eyebrow">CLAVE MANUAL · PRIVADA</span><code>'+esc(factor.secret)+'</code></div><label>Código generado por tu aplicación<input name="code" inputmode="numeric" pattern="[0-9]{6}" autocomplete="one-time-code" maxlength="6" required></label><button class="button primary full" type="submit">Confirmar autenticador →</button><button class="auth-recovery-link" type="button" data-mfa-cancel-pending="'+esc(factor.id)+'">Cancelar enrolamiento</button><small class="form-note">Al verificarlo, la sesión se elevará a AAL2 y podrás registrar un autenticador adicional de respaldo.</small></form></section></main>';
}

async function loadMfaSecurityTab(page){
 const status=await api("/api/auth/mfa/status");
 state.mfaStatus=status;
 const factors=status.factors||[];
 const rows=factors.map((factor,index)=>{
  const verified=factor.status==="verified";
  const cannotRemove=verified&&status.requiresAal2ForSensitiveActions&&status.verifiedFactorCount<=1;
  return '<article class="ops-row"><div><strong>'+esc(factor.friendlyName||("Autenticador "+(index+1)))+'</strong><small>'+(verified?("Verificado · "+(factor.factorType==="phone"?"SMS":"TOTP")):("Enrolamiento pendiente · "+(factor.factorType==="phone"?"SMS":"TOTP")))+(factor.createdAt?" · "+date(factor.createdAt):"")+'</small></div><span class="status '+(verified?"ready":"")+'">'+(verified?"Activo":"Pendiente")+'</span><button class="text-link danger" type="button" data-mfa-unenroll="'+esc(factor.id)+'" '+(cannotRemove?"disabled title=\"Registra un autenticador de respaldo antes de retirar el último factor.\"":"")+'>'+(verified?"Retirar":"Cancelar")+'</button></article>';
 }).join("");
 const hasPending=factors.some(factor=>factor.status==="unverified");
 const addFactor=status.verifiedFactorCount>0&&status.assuranceLevel!=="aal2"
  ? '<p class="empty">Verifica tu autenticador actual para registrar uno de respaldo.</p>'
  : status.factors.length>=status.maxFactors
   ? '<p class="empty">Ya tienes los dos autenticadores permitidos. Conserva ambos actualizados.</p>'
   : hasPending
    ? '<p class="empty">Tienes un enrolamiento pendiente. Verifícalo o cancélalo antes de iniciar otro.</p>'
    : '<form id="mfa-security-enroll-form" class="device-form mfa-add-form"><label>Nombre del nuevo autenticador<input name="friendlyName" maxlength="64" placeholder="Ej. Teléfono de respaldo" required></label><button class="button primary" type="submit">Añadir autenticador →</button></form>';
 const mandatory=status.requiresAal2ForSensitiveActions;
 const backupCount=status.verifiedFactorCount;
 page.innerHTML=heading("CUENTA / SEGURIDAD","Autenticación multifactor","Administra los factores de autenticación que protegen las operaciones sensibles de tu organización.")
  +'<section class="panel mfa-panel"><header><div><span class="eyebrow">NIVEL DE SESIÓN</span><h2>'+(status.assuranceLevel==="aal2"?"AAL2 · Segundo factor verificado":"AAL1 · Primer factor")+'</h2></div><span class="status '+(status.assuranceLevel==="aal2"?"ready":"")+'">'+(status.assuranceLevel==="aal2"?"Protegido":"Básico")+'</span></header><p class="muted">'+(mandatory?"La política requiere AAL2 para cambios sensibles, administración de acceso y operaciones comerciales de riesgo.":"La autenticación multifactor está disponible como protección adicional para tu cuenta.")+'</p></section>'
  +'<section class="panel mfa-panel"><header><div><span class="eyebrow">FACTORES MFA</span><h2>Dispositivos registrados</h2></div><b>'+status.verifiedFactorCount+' / '+status.maxFactors+'</b></header><div class="panel-list">'+(rows||'<p class="empty">Todavía no hay autenticadores registrados.</p>')+'</div>'+addFactor+'</section>'
  +'<section class="panel mfa-panel"><span class="eyebrow">RECUPERACIÓN PREVENTIVA</span><h2>Configura un segundo dispositivo</h2><p class="muted">'+(backupCount>=2?"Tienes dos autenticadores verificados. Conserva ambos en dispositivos distintos y actualizados.":backupCount===1?"Tienes un autenticador verificado. Añade otro en un dispositivo distinto ahora, antes de perder el acceso al principal.":"Registra y verifica al menos un autenticador. Después podrás añadir otro dispositivo como respaldo.")+'</p><p class="muted">NODALTRA no ofrece un bypass por correo ni un código maestro para saltar MFA. Si pierdes todos tus dispositivos, será necesario un proceso manual de recuperación de identidad con soporte autorizado; nunca se desactiva el segundo factor solo con un correo.</p></section>';
}


function showRecoveryRequest(message="", email=""){
 root.innerHTML='<main class="auth-layout"><section class="auth-aside"><div class="brand brand-large"><span class="brand-mark">N.</span><span><strong>NODALTRA</strong><small>SECURE ACCOUNT RECOVERY</small></span></div><div class="auth-copy"><span class="eyebrow">RECUPERACIÓN DE ACCESO</span><h1>Volvamos<br><em>a entrar.</em></h1><p>Te enviaremos un enlace seguro al correo registrado de tu cuenta.</p></div><small class="auth-foot">QUERÉTARO · MÉXICO</small></section><section class="auth-main"><form id="password-recovery-request-form" class="auth-card"><span class="eyebrow">RECUPERAR CUENTA</span><h2>Restablecer contraseña</h2><p class="muted">Escribe el correo asociado a tu organización.</p>'+(message?'<p class="recovery-feedback">'+esc(message)+'</p>':'')+'<label>Correo electrónico<input name="email" type="email" autocomplete="username" maxlength="254" value="'+esc(email)+'" required></label><button class="button primary full" type="submit">Enviar enlace seguro</button><button class="auth-recovery-link" type="button" data-action="back-to-login">Volver a iniciar sesión</button></form></section></main>';
}

function showPasswordRecovery(message=""){
 if(!state.recoverySession?.accessToken){showLogin("El enlace de recuperación no es válido. Solicita uno nuevo.");return;}
 root.innerHTML='<main class="auth-layout"><section class="auth-aside"><div class="brand brand-large"><span class="brand-mark">N.</span><span><strong>NODALTRA</strong><small>SECURE ACCOUNT RECOVERY</small></span></div><div class="auth-copy"><span class="eyebrow">VALIDACIÓN DE IDENTIDAD</span><h1>Protege<br><em>tu acceso.</em></h1><p>Define una contraseña nueva para tu cuenta de NODALTRA.</p></div><small class="auth-foot">QUERÉTARO · MÉXICO</small></section><section class="auth-main"><form id="password-recovery-complete-form" class="auth-card"><span class="eyebrow">NUEVA CONTRASEÑA</span><h2>Actualizar acceso</h2><p class="muted">Usa al menos 12 caracteres. Después volverás al inicio de sesión.</p>'+(message?'<p class="form-error">'+esc(message)+'</p>':'')+'<label>Nueva contraseña<input name="password" type="password" autocomplete="new-password" minlength="12" maxlength="128" required></label><label>Confirmar contraseña<input name="confirmPassword" type="password" autocomplete="new-password" minlength="12" maxlength="128" required></label><button class="button primary full" type="submit">Guardar contraseña nueva</button></form></section></main>';
}

function readRecoveryFragment(){
 const raw=location.hash.startsWith("#")?location.hash.slice(1):"";
 if(!raw)return null;
 const params=new URLSearchParams(raw);
 const type=params.get("type");
 const accessToken=params.get("access_token");
 const hasError=params.has("error")||params.has("error_code");
 if(type!=="recovery"&&!hasError)return null;
 history.replaceState(null,"",location.pathname+location.search);
 if(hasError)return {error:params.get("error_description")||"El enlace de recuperación expiró o no es válido."};
 return accessToken?{accessToken}:{error:"El enlace de recuperación no contiene una sesión válida."};
}

function showBootstrap(){
 root.innerHTML='<main class="setup-layout"><div class="brand brand-large"><span class="brand-mark">N.</span><span><strong>NODALTRA</strong><small>FIRST ORGANIZATION SETUP</small></span></div><form id="bootstrap-form" class="setup-card"><span class="eyebrow">CONFIGURACIÓN DE UNA SOLA VEZ</span><h1>Crear el primer espacio</h1><p class="muted">La cuenta actual será el propietario inicial. Este secreto no se almacena en el navegador.</p><label>Secreto de inicialización<input name="bootstrapToken" type="password" autocomplete="off" required></label><label>Organización<input name="tenantName" maxlength="160" placeholder="Nombre del negocio" required></label><label>Primera sucursal<input name="locationName" maxlength="160" placeholder="Sucursal principal" required></label><button class="button primary full" type="submit">Inicializar organización</button></form></main>';
}

function showNoAccess(bootstrapRequired){
 root.innerHTML='<main class="no-access"><div class="no-access-card"><span class="eyebrow">ACCESO PENDIENTE</span><h1>'+(bootstrapRequired?"Falta inicializar la organización.":"No tienes una sucursal asignada.")+'</h1><p>'+(bootstrapRequired?"La cuenta inició sesión, pero no hay propietario inicial o falta el secreto de bootstrap.":"Solicita al propietario que asigne una membresía y permisos para una sucursal.")+'</p><button class="button secondary" data-action="logout">Cerrar sesión</button></div></main>';
}

function chooseScope(){
 let saved=null;try{saved=JSON.parse(localStorage.getItem("nodaltra-active-scope")||"null");}catch{}
 state.scope=state.scopes.find(s=>s.tenantId===saved?.tenantId&&s.locationId===saved?.locationId)||state.scopes[0]||null;
 if(state.scope)localStorage.setItem("nodaltra-active-scope",JSON.stringify({tenantId:state.scope.tenantId,locationId:state.scope.locationId}));
 state.deviceId=localStorage.getItem("nodaltra-device-id")||("kds-"+crypto.randomUUID().slice(0,8));
 localStorage.setItem("nodaltra-device-id",state.deviceId);
}

function renderShell(){
 if(state.flowUnmount){state.flowUnmount();state.flowUnmount=null;}
 const options=state.scopes.map((s,i)=>'<option value="'+i+'" '+(s===state.scope?"selected":"")+'>'+esc(s.tenantName)+" · "+esc(s.locationName)+'</option>').join("");
 const canReceiveAgroOnly=state.scope?.permissions?.includes("agro.inventory.receive")===true&&
  !state.scope?.permissions?.includes("procurement.read")&&
  !state.scope?.permissions?.includes("procurement.assigned.read")&&
  state.enabledModules.includes("agro_production");
 const groups=[
  {label:"AGRO / OPERACIÓN",items:[...(state.scope?.permissions?.includes("operations.read")?[["agro","◉","Inteligencia SIAP"],["agro-market","◇","Inteligencia económica"]]:[]),...(canReadAgroNetwork()?[["agro-network","◆","Red de productores"]]:[]),...(canReadAgroCosts()?[["agro-costs","▧","Costos productivos"]]:[]),...(canReadAgroEconomics()?[["agro-netback","◈","Rentabilidad y precio"]]:[]) ,...(state.scope?.permissions?.includes("agro.product-spec.read")?[["agro-product-specs","◧","Especificaciones comerciales"]]:[]),...(canReadAgroInputs()?[["agro-inputs","▦","Insumos y almacén"]]:[]),...(canReceiveAgroOnly?[["procurement","▤","Recepciones de insumos"]]:[])]},
  {label:"ATENCIÓN A PRODUCTORES",items:[...(state.scope?.permissions?.includes("team.manage")?[["requests","↗","Solicitudes y reportes"]]:[]),...(state.scope?.permissions?.includes("field.assigned.read")?[["field-cases","▣","Casos asignados"]]:[])]},
  {label:"CADENA DE VALOR",items:[
   ...(state.enabledModules.includes("procurement")&&(state.scope?.permissions?.includes("procurement.read")||state.scope?.permissions?.includes("procurement.assigned.read"))?[["procurement","▤","Compras asignadas"]]:[]),
   ...((state.enabledModules.includes("carrier_network")||state.enabledModules.includes("logistics_dispatch"))&&(state.scope?.permissions?.includes("logistics.read")||state.scope?.permissions?.includes("logistics.assigned.read"))?[["logistics","⇄","Logística asignada"]]:[]),
   ...(state.enabledModules.includes("finance_cash_payments")&&state.scope?.permissions?.includes("finance.read")?[["finance","$","Pagos y conciliación"]]:[])
  ]},
  {label:"TRAZABILIDAD",items:[...(state.scope?.permissions?.includes("operations.read")?[["flows","⌘","Flujos de datos"]]:[])]},
  {label:"ORGANIZACIÓN",items:[...(state.enabledModules.includes("identity_access")?[["devices","⌘","Terminales"]]:[]),...(state.scope?.permissions?.includes("team.manage")&&state.enabledModules.includes("identity_access")?[["team","♙","Personas"]]:[]),...(state.scope?.permissions?.includes("platform.organization.manage")?[["organization","⚙","Organización"]]:[]),...(state.scope?.permissions?.includes("security.audit.read")?[["security-audit","▤","Auditoría"]]:[]),["security-mfa","⛨","Seguridad de cuenta"]]}
 ];
 if(!groups.some(group=>group.items.some(item=>item[0]===state.tab)))state.tab="overview";
 const navMarkup=groups.filter(group=>group.items.length).map(group=>'<section class="nav-group"><span class="sidebar-label">'+group.label+'</span><div class="side-nav">'+group.items.map(item=>'<button class="nav-entry '+(state.tab===item[0]?"active":"")+'" data-tab="'+item[0]+'" type="button"><span class="nav-icon">'+item[1]+'</span><span class="nav-copy">'+item[2]+'</span></button>').join("")+'</div></section>').join("");
 const tabs=[["overview","Inicio"]];
 if(state.scope?.permissions?.includes("operations.read")){tabs.push(["agro","SIAP"]);tabs.push(["agro-market","Mercado"]);}
 if(canReadAgroNetwork())tabs.push(["agro-network","Red B2B"]);
 if(canReadAgroCosts())tabs.push(["agro-costs","Costos"]);
 if(canReadAgroEconomics())tabs.push(["agro-netback","Rentabilidad"]);
 if(state.scope?.permissions?.includes("agro.product-spec.read"))tabs.push(["agro-product-specs","Especificaciones"]);
 if(canReadAgroInputs())tabs.push(["agro-inputs","Insumos"]);
 if(state.scope?.permissions?.includes("operations.read"))tabs.push(["flows","Flujos"]);
 if(state.scope?.permissions?.includes("team.manage"))tabs.push(["requests","Atención"]);
 if(canReceiveAgroOnly)tabs.push(["procurement","Recepciones"]);
 if(state.enabledModules.includes("procurement")&&(state.scope?.permissions?.includes("procurement.read")||state.scope?.permissions?.includes("procurement.assigned.read")))tabs.push(["procurement","Compras"]);
 if((state.enabledModules.includes("carrier_network")||state.enabledModules.includes("logistics_dispatch"))&&(state.scope?.permissions?.includes("logistics.read")||state.scope?.permissions?.includes("logistics.assigned.read")))tabs.push(["logistics","Logística"]);
 if(state.enabledModules.includes("finance_cash_payments")&&state.scope?.permissions?.includes("finance.read"))tabs.push(["finance","Finanzas"]);
 if(state.scope?.permissions?.includes("field.assigned.read"))tabs.push(["field-cases","Casos"]);
 if(state.scope?.permissions?.includes("security.audit.read"))tabs.push(["security-audit","Auditoría"]);
 tabs.push(["security-mfa","Seguridad"]);
 const tabMarkup=tabs.map(item=>'<button class="top-tab '+(state.tab===item[0]?"active":"")+'" data-tab="'+item[0]+'" type="button">'+item[1]+'</button>').join("");
 const initials=(state.user.displayName||state.user.email||"N").split(/\s+/).slice(0,2).map(x=>x[0]).join("").toUpperCase();
 root.innerHTML='<div class="app-shell"><aside class="sidebar">'+
  '<a class="brand" href="/" aria-label="NODALTRA inicio"><span class="brand-mark">N.</span><span><strong>NODALTRA</strong><small>AGRO OPERATIONS</small></span></a>'+
  '<div class="workspace-switch"><span class="eyebrow">UNIDAD / ORGANIZACIÓN</span><strong>'+esc(state.scope?.tenantName||"Organización")+'</strong><small><i></i>'+esc(state.scope?.locationName||"Sucursal")+'</small></div>'+
  '<nav class="nav-groups" aria-label="Navegación Agro">'+navMarkup+'</nav>'+
  '<div class="sidebar-bottom"><div class="runtime-state"><i></i><span><strong>Edge runtime</strong><small>POSTGRESQL · LIVE</small></span></div><div class="sidebar-profile"><span class="avatar">'+esc(initials)+'</span><span><strong>'+esc(state.user.displayName||"Usuario")+'</strong><small>'+esc(state.user.email||"")+'</small></span><button data-action="logout" title="Cerrar sesión" aria-label="Cerrar sesión">↗</button></div></div>'+
  '</aside><section class="workspace"><header class="topbar"><div class="topbar-left"><div class="breadcrumbs"><span>NODALTRA</span><b>›</b><span>Agro</span><b>›</b><strong id="breadcrumb-current">'+(state.tab==="overview"?"Inicio":state.tab)+'</strong></div><nav class="top-tabs" aria-label="Vistas">'+tabMarkup+'</nav></div>'+
  '<div class="topbar-actions"><label class="global-search"><span>⌕</span><input id="global-search" type="search" placeholder="Buscar módulo…" aria-label="Buscar módulos"><kbd>⌘ K</kbd></label><label class="scope-control"><span>UNIDAD / SUCURSAL</span><select id="scope-select" aria-label="Organización y sucursal">'+options+'</select></label><button class="utility-button" data-action="refresh" type="button" title="Actualizar datos" aria-label="Actualizar datos">↻</button><div class="user"><div class="avatar">'+esc(initials)+'</div><div><strong>'+esc(state.user.displayName||"Usuario")+'</strong><small>'+esc(state.user.email||"")+'</small></div><button data-action="logout" class="logout" title="Cerrar sesión" aria-label="Cerrar sesión">↗</button></div></div></header><main id="page" class="page"><div class="loading"><span class="spinner"></span> Cargando espacio Agro…</div></main><footer class="footer"><span>NODALTRA / AGRO OPERATIONS</span><span id="updated-at">Sincronizando</span></footer></section></div>';
}
function businessModelModuleMarkup(model){
 if(!model)return '<p class="empty">Selecciona un giro para revisar sus módulos.</p>';
 return '<div class="panel-list">'+model.modules.map(module=>{
  const status=module.status==="implemented"?"ready":module.status==="partial"?"received":"cancelled";
  const label=module.status==="implemented"?"Disponible":module.status==="partial"?"Parcial":"Planeado";
  return '<article class="device-row"><div><strong>'+esc(module.name)+'</strong><small>'+esc(module.limitation||"Disponible en el perfil seleccionado.")+'</small></div><span class="status '+status+'">'+label+'</span></article>';
 }).join("")+'</div>';
}
function businessModelOptionalModuleMarkup(model,enabledModules=[]){
 if(!model)return '<p class="empty">Selecciona un giro para revisar los módulos opcionales.</p>';
 const enabled=new Set(enabledModules||[]);
 const available=(model.modules||[]).filter(module=>(model.optionalModules||[]).includes(module.code)&&["implemented","partial"].includes(module.status));
 if(!available.length)return '<p class="empty">Este giro no tiene módulos opcionales disponibles para habilitar.</p>';
 return '<div class="optional-module-grid">'+available.map(module=>
  '<label class="optional-module-choice"><input type="checkbox" name="enabledModules" value="'+esc(module.code)+'" '+(enabled.has(module.code)?"checked":"")+'><span><strong>'+esc(module.name)+'</strong><small>'+esc(module.limitation||"Disponible para este perfil.")+'</small></span><i>'+ (module.status==="partial"?"Parcial":"Disponible") +'</i></label>'
 ).join("")+'</div><p class="muted">Activa únicamente los módulos que tu organización utilizará. La activación habilita sus pantallas y APIs; no crea proveedores, pedidos, cuentas ni movimientos.</p>';
}
function updateBusinessModelModulePreview(){
 const industry=$("#business-model-industry")?.value;
 const model=state.businessModels.find(item=>item.code===industry);
 const preview=$("#business-model-module-preview");
 const description=$("#business-model-description");
 const optional=$("#business-model-optional-modules");
 if(preview)preview.innerHTML=businessModelModuleMarkup(model);
 if(description)description.textContent=model?.description||"Selecciona un giro para ver la configuración base.";
 if(optional){
  const enabled=state.businessProfile?.industryCode===industry?state.businessProfile.enabledModules:(model?.defaultModules||[]);
  optional.innerHTML=businessModelOptionalModuleMarkup(model,enabled);
 }
 if(model?.defaultSettings){
  const channelSelect=$("#business-model-channels");
  if(channelSelect){
   const defaults=new Set(model.defaultSettings.channels||[]);
   [...channelSelect.options].forEach(option=>{option.selected=defaults.has(option.value);});
  }
  const inventorySelect=$("#business-model-inventory-mode");
  if(inventorySelect)inventorySelect.value=model.defaultSettings.inventoryMode||"none";
 }
}

function heading(kicker,title,description,action=""){return '<div class="page-heading"><div><span class="eyebrow">'+kicker+'</span><h1>'+title+'</h1><p>'+description+'</p></div>'+action+'</div>';}
function stat(label,value,detail,glyph){return '<article class="stat"><div><span>'+label+'</span><b>'+glyph+'</b></div><strong>'+value+'</strong><small>'+detail+'</small></article>';}
function linesHtml(lines){return '<div class="lines">'+(lines||[]).map(l=>'<div><span>'+Number(l.quantity)+'×</span><strong>'+esc(l.name)+'</strong></div>').join("")+'</div>';}

function orderCard(o,incoming=false){
 const button=incoming&&o.status==="received"?'<button class="button primary small" data-accept="'+esc(o.orderId)+'" data-version="'+Number(o.aggregateVersion||0)+'">Aceptar pedido</button>':"";
 return '<article class="order-card"><header><div><strong>'+esc(o.orderId)+'</strong><small>'+date(o.createdAt)+'</small></div><span class="status '+esc(o.status)+'">'+statusLabel(o.status)+'</span></header>'+linesHtml(o.lines)+'<footer><strong>'+(o.totalMinor!==undefined?money(o.totalMinor,o.currency):"")+'</strong>'+button+'</footer></article>';
}

function ticketCard(t){
 const act=t.status==="queued"?["kitchen.ticket.start","Iniciar"]:t.status==="preparing"?["kitchen.ticket.ready","Marcar listo"]:t.status==="ready"?["kitchen.ticket.serve","Entregar"]:null;
 const button=act?'<button class="button secondary small" data-ticket="'+esc(t.ticketId)+'" data-command="'+act[0]+'" data-version="'+Number(t.aggregateVersion||0)+'">'+act[1]+' →</button>':"";
 return '<article class="ticket-card"><header><div><span class="eyebrow">ORDEN</span><strong>'+esc(t.orderId)+'</strong></div><span class="status '+esc(t.status)+'">'+statusLabel(t.status)+'</span></header>'+linesHtml(t.lines)+'<footer><small>Recibido '+date(t.acceptedAt)+'</small>'+button+'</footer></article>';
}


function dashboardStat(label,value,detail,glyph){
 return '<article class="dash-stat"><div><span>'+esc(label)+'</span><b>'+glyph+'</b></div><strong>'+esc(value)+'</strong><small><i></i>'+esc(detail)+'</small></article>';
}
function dashboardChart(title,description,stages){
 const values=stages.map(item=>Math.max(0,Number(item.value)||0)),maximum=Math.max(1,...values);
 const left=44,top=18,width=820,height=202,xStep=stages.length>1?width/(stages.length-1):0;
 const points=values.map((value,index)=>({x:left+index*xStep,y:top+height-(value/maximum)*height,value}));
 const line=points.map((p,i)=>(i?"L":"M")+p.x.toFixed(1)+" "+p.y.toFixed(1)).join(" ");
 const area=line+" L "+(left+width)+" "+(top+height)+" L "+left+" "+(top+height)+" Z";
 const grid=[0,1,2,3,4].map(index=>{const y=top+(height/4)*index,tick=Math.round(maximum*(1-index/4));return '<line x1="'+left+'" y1="'+y+'" x2="'+(left+width)+'" y2="'+y+'" class="chart-grid"/><text x="0" y="'+(y+4)+'" class="chart-tick">'+tick+'</text>';}).join("");
 const labels=stages.map((item,index)=>{const p=points[index];return '<text x="'+p.x+'" y="'+(top+height+28)+'" class="chart-label">'+esc(item.label)+'</text><circle cx="'+p.x+'" cy="'+p.y+'" r="4.5" class="chart-point"/><text x="'+p.x+'" y="'+(p.y-12)+'" class="chart-value">'+p.value+'</text>';}).join("");
 return '<section class="analysis-panel"><div class="analysis-head"><div><span class="eyebrow">LIVE ANALYSIS</span><h2>'+esc(title)+'</h2><p>'+esc(description)+'</p></div><span class="period-pill"><i></i> Estado actual</span></div><div class="analysis-legend"><span><i class="legend-primary"></i> Volumen registrado</span><span><i class="legend-secondary"></i> Por etapa</span></div><div class="chart-wrap"><svg class="analysis-chart" viewBox="0 0 900 280" role="img" aria-label="'+esc(title)+'">'+grid+'<defs><linearGradient id="analysis-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stop-color="#c18f7c" stop-opacity=".3"/><stop offset="100%" stop-color="#c18f7c" stop-opacity="0"/></linearGradient></defs><path d="'+area+'" class="chart-area"/><path d="'+line+'" class="chart-line"/>'+labels+'</svg></div></section>';
}
function dashboardDonut(active,partial,planned){
 const total=active+partial+planned||1,activeStop=active/total*100,partialStop=(active+partial)/total*100;
 return '<div class="donut-layout"><div class="donut-chart" style="--active-stop:'+activeStop+'%;--partial-stop:'+partialStop+'%"><div><strong>'+(active+partial+planned)+'</strong><small>módulos</small></div></div><div class="donut-legend"><div><i class="legend-primary"></i><span>Disponibles</span><strong>'+active+'</strong></div><div><i class="legend-partial"></i><span>Parciales</span><strong>'+partial+'</strong></div><div><i class="legend-muted"></i><span>Planeados</span><strong>'+planned+'</strong></div></div></div>';
}
function dashboardProgress(stages){
 const maximum=Math.max(1,...stages.map(item=>Number(item.value)||0));
 return '<div class="dashboard-progress">'+stages.map(item=>{const value=Math.max(0,Number(item.value)||0);return '<div class="progress-row"><div><span>'+esc(item.label)+'</span><strong>'+value+'</strong></div><div class="progress-track"><i style="width:'+Math.round(value/maximum*100)+'%"></i></div></div>';}).join("")+'</div>';
}
function moduleRows(modules,enabled){
 const active=new Set(enabled||[]);
 return modules.filter(module=>active.has(module.code)).map(module=>{
  const partial=module.status==="partial";
  return '<article class="device-row"><div><strong>'+esc(module.name)+'</strong><small>'+esc(module.limitation||"Capacidad habilitada para este perfil.")+'</small></div><span class="status '+(partial?"received":"ready")+'">'+(partial?"Parcial":"Disponible")+'</span></article>';
 }).join("")||'<p class="empty">No hay módulos habilitados en esta categoría.</p>';
}
function renderProfileDashboard(){
 const profile=state.businessProfile,all=profile?.modules||[],enabled=profile?.enabledModules||[];
 const active=all.filter(module=>enabled.includes(module.code)&&module.status==="implemented").length;
 const partial=all.filter(module=>enabled.includes(module.code)&&module.status==="partial").length;
 const planned=profile?.plannedModules||[],settings=profile?.settings||{};
 const stages=[{label:"Disponibles",value:active},{label:"Parciales",value:partial},{label:"Roadmap",value:planned.length}];
 const channels=(settings.channels||[]).map(value=>({counter:"Mostrador",table_service:"Servicio en mesa",pickup:"Recoger",delivery:"Entrega",wholesale:"Mayoreo"}[value]||value));
 const inventoryMode={ingredients:"Ingredientes / insumos",none:"Sin inventario operativo",goods:"Mercancía",mixed:"Mixto"}[settings.inventoryMode]||settings.inventoryMode||"Sin definir";
 return heading("DASHBOARDS / ANALYTICS","Business overview","Indicadores reales del perfil y las capacidades habilitadas para esta organización.",'<button class="button secondary" data-action="refresh">↻ Actualizar</button>')+
  '<section class="dash-stats">'+dashboardStat("Módulos activos",active,"Capacidades disponibles","◈")+dashboardStat("Implementación parcial",partial,"Capacidades con alcance limitado","◒")+dashboardStat("En roadmap",planned.length,"Pendientes de implementación","↗")+dashboardStat("Revisión actual","R"+Number(profile?.revision||1),"Versión del perfil empresarial","▦")+'</section>'+
  dashboardChart("Capability distribution","Estado actual del registro de capacidades; no representa una serie histórica.",stages)+
  '<section class="dashboard-bottom">'+
   '<article class="dashboard-panel"><header><div><span class="eyebrow">01 / ENABLED MODULES</span><h2>Módulos habilitados</h2></div><span class="panel-total">'+enabled.length+'</span></header><div class="panel-list">'+moduleRows(all,enabled)+'</div></article>'+
   '<article class="dashboard-panel"><header><div><span class="eyebrow">02 / NEXT EVOLUTION</span><h2>Product roadmap</h2></div><span class="panel-total">'+planned.length+'</span></header><div class="roadmap-list">'+(planned.map((item,index)=>'<div class="roadmap-row"><span>'+String(index+1).padStart(2,"0")+'</span><strong>'+esc(item)+'</strong><i>Planeado</i></div>').join("")||'<p class="empty">No hay capacidades en roadmap para este perfil.</p>')+'</div></article>'+
   '<article class="dashboard-panel"><header><div><span class="eyebrow">03 / BUSINESS PROFILE</span><h2>Configuración</h2></div><span class="panel-total">R'+Number(profile?.revision||1)+'</span></header><div class="profile-facts"><div><span>Giro</span><strong>'+esc(profile?.industryName||profile?.industryCode||"—")+'</strong></div><div><span>Estructura</span><strong>'+esc(profile?.organizationStructure||"—")+'</strong></div><div><span>Canales</span><strong>'+esc(channels.join(" · ")||"Sin configurar")+'</strong></div><div><span>Inventario</span><strong>'+esc(inventoryMode)+'</strong></div><div><span>Moneda / zona</span><strong>'+esc((settings.currencyCode||"MXN")+" · "+(settings.timeZone||"America/Mexico_City"))+'</strong></div></div><div class="profile-donut">'+dashboardDonut(active,partial,planned.length)+'</div></article>'+
  '</section>';
}
function renderOperationsDashboard(data){
 const tickets=data.tickets||[],incoming=data.incomingOrders||[];
 const queued=tickets.filter(item=>item.status==="queued").length,preparing=tickets.filter(item=>item.status==="preparing").length,ready=tickets.filter(item=>item.status==="ready").length;
 const waiting=incoming.filter(item=>item.status==="received").length,accepted=incoming.filter(item=>item.status==="accepted").length;
 const stages=[{label:"Por aceptar",value:waiting},{label:"En cola",value:queued},{label:"Preparando",value:preparing},{label:"Listos",value:ready}];
 const profile=state.businessProfile,enabled=profile?.enabledModules||[],modules=profile?.modules||[];
 const active=modules.filter(module=>enabled.includes(module.code)&&module.status==="implemented").length;
 const partial=modules.filter(module=>enabled.includes(module.code)&&module.status==="partial").length,planned=(profile?.plannedModules||[]).length;
 const shortcuts=[...(enabled.includes("catalog_basic")?[["catalog","Catálogo"]]:[]),...(enabled.includes("inventory_ingredient_ledger")?[["inventory","Inventario"]]:[])].map(item=>'<button data-tab="'+item[0]+'">'+item[1]+' <span>↗</span></button>').join("");
 $("#updated-at").textContent="Actualizado "+date(new Date().toISOString());
 return heading("DASHBOARDS / ANALYTICS","Operational overview","Pedidos y producción de esta sucursal · datos recibidos desde el runtime.",'<button class="button secondary" data-action="refresh">↻ Actualizar</button>')+
  '<section class="dash-stats">'+dashboardStat("Por aceptar",waiting,"Pedidos recibidos","＋")+dashboardStat("En cola",queued,"Esperando preparación","◷")+dashboardStat("Preparando",preparing,"Tickets en producción","⌁")+dashboardStat("Listos",ready,"Pendientes de entrega","✓")+'</section>'+
  dashboardChart("Order flow analysis","Carga actual por etapa de recepción y cocina; se actualiza automáticamente.",stages)+
  '<section class="dashboard-bottom">'+
   '<article class="dashboard-panel"><header><div><span class="eyebrow">01 / INCOMING</span><h2>Pedidos entrantes</h2></div><button class="text-link" data-tab="orders">Ver pedidos →</button></header><div class="panel-list">'+(incoming.slice(0,4).map(item=>orderCard(item,true)).join("")||'<p class="empty">No hay pedidos pendientes.</p>')+'</div></article>'+
   '<article class="dashboard-panel"><header><div><span class="eyebrow">02 / PRODUCTION</span><h2>Flujo de cocina</h2></div><button class="text-link" data-tab="kitchen">Abrir cocina →</button></header><div class="flow-summary"><div class="flow-total"><strong>'+tickets.length+'</strong><span>tickets registrados</span></div>'+dashboardProgress([{label:"En cola",value:queued},{label:"Preparando",value:preparing},{label:"Listos",value:ready}])+'<div class="flow-foot"><span>Entrantes aceptados</span><strong>'+accepted+'</strong></div></div></article>'+
   '<article class="dashboard-panel"><header><div><span class="eyebrow">03 / PLATFORM HEALTH</span><h2>Modelo operativo</h2></div><span class="live-pill"><i></i> Live</span></header><div class="module-summary">'+dashboardDonut(active,partial,planned)+'</div><div class="module-shortcuts">'+shortcuts+'</div></article>'+
  '</section>';
}

function renderAgroNetwork({units=[],cycles=[],lots=[],offers=[],demands=[],herds=[],orders=[],fulfillments=[],shipments=[],costEntries=[],canProduce=false,canBuy=false,canDispatch=false,canReadCosts=false,canCaptureCosts=false,canAllocateCosts=false,canReverseCosts=false}){
 const unitOptions=units.map(x=>'<option value="'+esc(x.productionUnitId)+'">'+esc(x.name)+' · '+esc(x.municipalityName||x.stateName)+'</option>').join("");
 const cycleOptions=cycles.map(x=>'<option value="'+esc(x.productionCycleId)+'">'+esc(x.productName)+' · '+esc(x.cycleLabel||x.cycleType)+' · '+esc(x.status)+'</option>').join("");
 const cycleCards=cycles.map(x=>'<article class="list-card"><div><strong>'+esc(x.productName)+' · '+esc(x.cycleLabel||x.cycleType)+'</strong><small>'+esc(x.startsOn||"Inicio pendiente")+' → '+esc(x.expectedEndsOn||"Sin fecha estimada")+' · meta '+esc(x.plannedQuantity||"—")+' '+esc(x.quantityUnit||"")+' · '+esc(x.status)+'</small></div><span class="pill">'+esc(x.productCategory)+'</span></article>').join("");
 const lotOptions=lots.filter(x=>Number(x.quantityAvailable)>0).map(x=>'<option value="'+esc(x.productionLotId)+'">'+esc(x.lotCode)+' · '+esc(x.productName)+' · '+esc(x.quantityAvailable)+' '+esc(x.quantityUnit)+'</option>').join("");
 const offerCards=offers.map(x=>'<article class="list-card"><div><strong>'+esc(x.productName)+'</strong><small>'+esc(x.quantityAvailable)+' '+esc(x.quantityUnit)+' disponibles · '+esc(x.municipalityName||x.stateCode)+' · calidad '+esc(x.qualityStatus)+'</small></div><b>'+money(x.priceMinor,x.currency)+' / '+esc(x.quantityUnit)+'</b></article>').join("");
 const shipmentByOrder=orderId=>shipments.filter(x=>x.sourceType==="b2b_order"&&x.sourceId===orderId&&x.direction==="outbound");
 const orderCards=orders.map(order=>{
  const seller=order.sellerTenantId===state.scope?.tenantId,buyer=order.buyerTenantId===state.scope?.tenantId;
  const item=order.item||{},name=item.title||item.productName||order.listingId||"Producto";
  let actions="";
  if(seller&&order.status==="submitted")actions='<button class="button primary" data-agro-order-decision="accept" data-order-id="'+esc(order.orderId)+'">Aceptar pedido</button><button class="button secondary" data-agro-order-decision="reject" data-order-id="'+esc(order.orderId)+'">Rechazar</button>';
  if(buyer&&["submitted","accepted"].includes(order.status))actions+='<button class="button secondary" data-agro-order-decision="cancel" data-order-id="'+esc(order.orderId)+'">Cancelar pedido</button>';
  if(seller&&order.status==="accepted")actions+='<button class="button primary" data-agro-order-status="processing" data-order-id="'+esc(order.orderId)+'">Iniciar preparación →</button>';
  if(seller&&order.status==="processing")actions+='<button class="button primary" data-agro-order-status="ready" data-order-id="'+esc(order.orderId)+'">Marcar listo →</button>';
  if(buyer&&order.status==="delivered")actions+='<button class="button primary" data-agro-order-status="completed" data-order-id="'+esc(order.orderId)+'">Confirmar recepción →</button>';
  const orderShipments=shipmentByOrder(order.orderId);
  const readyShipments=orderShipments.filter(x=>x.status==="ready");
  const newShipmentForm=seller&&order.status==="ready"&&canDispatch?'<form class="device-form agro-shipment-form" data-order-id="'+esc(order.orderId)+'"><h4>Preparar envío manual</h4><div class="form-grid"><label>Destinatario<input name="recipientName" maxlength="180" required placeholder="Nombre del comprador / centro"></label><label>Teléfono de recepción<input name="recipientPhone" maxlength="40" placeholder="Teléfono de contacto"></label></div><label>Dirección de entrega<input name="address" maxlength="300" required placeholder="Calle, número, comunidad o centro de acopio"></label><div class="form-grid"><label>Ciudad / municipio<input name="city" maxlength="120" required placeholder="Querétaro"></label><label>Estado<input name="state" maxlength="120" value="Querétaro"></label></div><div class="form-grid"><label>Tracking / folio de transporte<input name="trackingNumber" maxlength="120" placeholder="Opcional"></label><label>Entrega estimada<input name="expectedDeliveryAt" type="datetime-local"></label></div><button class="button secondary" type="submit">Crear envío listo →</button><small class="muted">No contrata transporte. Registra el traslado acordado por la organización.</small></form>':'';
  const createFulfillmentForm=seller&&order.status==="ready"&&readyShipments.length?'<form class="device-form agro-fulfillment-form" data-order-id="'+esc(order.orderId)+'"><h4>Vincular lote reservado al envío</h4><label>Envío listo<select name="shipmentId">'+readyShipments.map(sh=>'<option value="'+esc(sh.shipmentId)+'">'+esc(sh.trackingNumber||sh.shipmentId)+' · '+esc(sh.status)+'</option>').join("")+'</select></label><div class="form-grid"><label>Cantidad a despachar<input name="quantity" inputmode="decimal" value="'+esc(order.quantity)+'" required></label><label>Unidad<input value="'+esc(item.unit||"kg")+'" disabled></label></div><input type="hidden" name="quantityUnit" value="'+esc(item.unit||"kg")+'"><button class="button primary" type="submit">Crear fulfillment trazable →</button></form>':'';
  return '<article class="panel agro-order-panel"><header><div><span class="eyebrow">ORDEN B2B · '+(seller?"VENTA":"COMPRA")+'</span><h3>'+esc(name)+'</h3><p class="muted">'+esc(order.orderId)+' · '+esc(order.quantity)+' '+esc(item.unit||"")+' · '+money(order.totalMinor,order.currency)+'</p></div><span class="pill">'+esc(order.status)+'</span></header><div class="device-actions">'+actions+'</div>'+newShipmentForm+createFulfillmentForm+'</article>';
 }).join("");
 const fulfillmentCards=fulfillments.map(item=>{
  const actions=[];
  if(item.status==="ready")actions.push(["dispatched","Registrar despacho"]);
  if(item.status==="dispatched")actions.push(["in_transit","Marcar en tránsito"],["failed","Reportar incidencia"],["returned","Devolver"]);
  if(item.status==="in_transit")actions.push(["delivered","Confirmar entrega"],["failed","Reportar incidencia"],["returned","Devolver"]);
  if(item.status==="failed")actions.push(["returned","Marcar devuelto"],["cancelled","Cerrar envío"]);
  const actionMarkup=actions.map(([status,label])=>
   '<button class="button secondary small" data-agro-fulfillment-status="'+status+'" data-shipment-id="'+esc(item.shipmentId)+'" data-order-id="'+esc(item.orderId)+'">'+label+'</button>'
  ).join("");
  return '<article class="list-card"><div><strong>'+esc(item.productName)+' · lote '+esc(item.lotCode)+'</strong><small>'+esc(item.quantity)+' '+esc(item.quantityUnit)+' · pedido '+esc(item.orderId)+'</small><small>Tracking '+esc(item.trackingNumber||"pendiente")+' · entrega '+esc(item.expectedDeliveryAt||"sin fecha")+'</small></div><span class="pill">'+esc(item.status)+'</span>'+actionMarkup+'</article>';
 }).join("");
 const demandCards=demands.map(x=>'<article class="list-card"><div><strong>'+esc(x.productName)+'</strong><small>'+esc(x.quantityRequested)+' '+esc(x.quantityUnit)+' · destino '+esc(x.destinationMunicipalityName||x.destinationStateCode)+' · '+esc(x.status)+'</small></div><button class="button secondary" data-agro-match-demand="'+esc(x.demandId)+'" type="button">Buscar oferta</button><div id="agro-matches-'+esc(x.demandId)+'" class="match-results"></div></article>').join("");
 const lotCards=lots.map(lot=>{const qualityOptions=agroQualityOptionsMarkup(lot.productCategory);const qualityMeasurementFields=[0,1,2].map(index=>'<div class="form-grid"><label>Medición '+(index+1)+'<select name="qualityCode'+index+'"><option value="">No capturada</option>'+qualityOptions+'</select></label><label>Valor medido<input name="qualityValue'+index+'" type="number" step="0.001" inputmode="decimal"></label></div>').join("");return '<article class="panel agro-lot-panel"><header><div><span class="eyebrow">LOTE · '+esc(lot.lotCode)+'</span><h2>'+esc(lot.productName)+'</h2><p class="muted">'+esc(lot.quantityAvailable)+' '+esc(lot.quantityUnit)+' disponibles · '+esc(lot.quantityLost||"0")+' '+esc(lot.quantityUnit)+' mermados · calidad '+esc(lot.qualityStatus||"sin clasificar")+'</p></div><span class="pill">'+esc(lot.status)+'</span></header><div class="columns"><form class="device-form agro-loss-form" data-lot-id="'+esc(lot.productionLotId)+'"><h3>Registrar merma</h3><label>Tipo de pérdida<select name="eventType"><option value="weather">Clima</option><option value="drought">Sequía</option><option value="flood">Inundación</option><option value="pest">Plaga</option><option value="disease">Enfermedad</option><option value="mortality">Mortalidad</option><option value="spoilage">Descomposición</option><option value="storage">Almacenamiento</option><option value="transport">Transporte</option><option value="quality_rejection">Rechazo de calidad</option><option value="theft">Robo</option><option value="handling">Manejo</option><option value="other">Otro</option></select></label><div class="form-grid"><label>Cantidad perdida<input name="quantity" inputmode="decimal" min="0.000001" step="0.00000001" required></label><label>Valor estimado MXN<input name="estimatedValueMxn" type="number" min="0" step="0.01" placeholder="Opcional"></label></div><label>Causa raíz<input name="rootCause" maxlength="500" required placeholder="Qué provocó la pérdida"></label><label>Acción correctiva<input name="correctiveAction" maxlength="500" placeholder="Qué evitará que vuelva a ocurrir"></label><button class="button secondary" type="submit">Guardar merma</button></form><form class="device-form agro-quality-form" data-lot-id="'+esc(lot.productionLotId)+'"><h3>Control de calidad</h3><div class="form-grid"><label>Resultado<select name="status"><option value="passed">Aprobado</option><option value="failed">Rechazado</option><option value="conditional">Condicional</option><option value="pending">Pendiente</option></select></label><label>Tipo de control<input name="checkType" maxlength="80" required placeholder="Visual, peso, laboratorio, sanitario"></label></div><label>Método<input name="method" maxlength="180" placeholder="Báscula, medidor, método de laboratorio, inspección"></label>'+qualityMeasurementFields+'<div class="form-grid"><label>Tipo de evidencia<select name="evidenceType"><option value="instrument_measured">Instrumento / medición</option><option value="operator_measured">Observación del operador</option><option value="laboratory_test">Laboratorio</option><option value="certificate">Certificado</option><option value="producer_declared">Declaración del productor</option></select></label><label>Folio de evidencia<input name="evidenceRef" maxlength="240" placeholder="Obligatorio para laboratorio o certificado"></label></div><label>Fecha y hora de medición<input name="observedAt" type="datetime-local"></label><label>Notas / evidencia<input name="notes" maxlength="1000" placeholder="Folio, referencia o hallazgos"></label><button class="button secondary" type="submit">Registrar calidad</button><p class="muted">Para cumplir requisitos de un comprador, registra parámetros medidos, método, fecha y evidencia. Marcar “aprobado” sin mediciones no demuestra compatibilidad comercial.</p></form></div><button class="text-link" data-agro-trace="'+esc(lot.productionLotId)+'" type="button">Ver trazabilidad del lote →</button><div id="agro-trace-'+esc(lot.productionLotId)+'" class="match-results"></div></article>';}).join("");
 
 const herdOptions=herds.map(h=>'<option value="'+esc(h.herdBatchId)+'">'+esc(h.batchCode)+' · '+esc(h.animalCount)+' cabezas</option>').join("");
 const herdCards=herds.map(h=>{
  const id=esc(h.herdBatchId),count=Number(h.animalCount)||0;
  return '<article class="panel agro-herd-panel"><header><div><span class="eyebrow">HATO · '+esc(h.batchCode)+'</span><h2>'+esc(h.speciesName)+'</h2><p class="muted">'+count+' cabezas · '+esc(h.breedOrLine||"sin raza")+' · peso promedio '+esc(h.averageLiveWeightKg||"sin pesaje")+' kg</p></div><span class="pill">'+esc(h.status)+'</span></header>'+
   '<form class="device-form agro-animal-form" data-herd-id="'+esc(id)+'"><h3>Identificación individual</h3><div class="form-grid"><label>Código / arete<input name="animalCode" maxlength="100" required placeholder="SINIIGA o interno"></label><label>Sexo<select name="sex"><option value="unknown">No identificado</option><option value="female">Hembra</option><option value="male">Macho</option></select></label></div><div class="form-grid"><label>Autoridad<select name="tagAuthority"><option value="siniiga">SINIIGA</option><option value="producer_internal">Interno del productor</option><option value="other">Otro</option></select></label><label>Referencia oficial<input name="officialTagReference" maxlength="120"></label></div><div class="form-grid"><label>Estado de evidencia<select name="tagEvidenceStatus"><option value="not_verified">No verificado</option><option value="evidence_recorded">Evidencia capturada</option><option value="under_review">En revisión</option><option value="rejected">Rechazado</option></select></label><label>Peso actual kg<input name="currentWeightKg" type="number" min="0.001" step="0.001"></label></div><button class="button secondary" type="submit">Registrar animal</button></form>'+
   '<form class="device-form agro-herd-event-form" data-herd-id="'+id+'"><div class="form-grid"><label>Tipo de registro<select name="eventFamily"><option value="health">Sanidad / mortalidad</option><option value="feed">Alimentación</option><option value="weight">Pesaje</option><option value="reproduction">Reproducción</option><option value="movement">Movimiento</option></select></label><label>Evento / alimento<select name="eventType"><optgroup label="Sanidad"><option value="vaccination">Vacunación</option><option value="deworming">Desparasitación</option><option value="veterinary_visit">Visita veterinaria</option><option value="diagnosis">Diagnóstico</option><option value="treatment">Tratamiento</option><option value="morbidity">Morbilidad</option><option value="mortality">Mortalidad</option><option value="quarantine">Cuarentena</option><option value="release">Liberación</option><option value="outbreak">Brote</option><option value="testing">Pruebas</option></optgroup><optgroup label="Alimentación"><option value="Forraje">Forraje</option><option value="Concentrado">Concentrado</option><option value="Alfalfa">Alfalfa</option><option value="Sales minerales">Sales minerales</option></optgroup><optgroup label="Reproducción"><option value="service">Servicio</option><option value="artificial_insemination">Inseminación artificial</option><option value="pregnancy_check">Gestación</option><option value="birth">Nacimiento</option><option value="abortion">Aborto</option><option value="weaning">Destete</option><option value="dry_off">Secado</option></optgroup><optgroup label="Movimientos"><option value="transfer">Transferencia</option><option value="sale">Venta</option><option value="slaughter">Sacrificio</option><option value="dispatch">Despacho</option><option value="return">Retorno</option><option value="quarantine_move">Movimiento a cuarentena</option><option value="pasture_change">Cambio de potrero</option></optgroup><option value="other">Otro</option></select></label></div><div class="form-grid"><label>Cabezas / muestra<input name="count" type="number" min="1" max="'+count+'" value="1" step="1" required></label><label>Cantidad / peso promedio<input name="quantity" inputmode="decimal" placeholder="kg / peso promedio"></label></div><div class="form-grid"><label>Unidad<select name="quantityUnit"><option value="kg">kg</option><option value="ton">ton</option><option value="l">l</option><option value="g">g</option><option value="unit">unidad</option><option value="bale">paca</option><option value="sack">saco</option></select></label><label>Costo total MXN<input name="costMxn" type="number" min="0" step="0.01"></label></div><div class="form-grid"><label>Severidad<input name="severity" maxlength="20" placeholder="low / medium / high"></label><label>Hato destino<select name="destinationHerdBatchId"><option value="">No aplica</option>'+herdOptions.replace('value="'+esc(id)+'"','value="" disabled')+'</select></label></div><label>Diagnóstico / método / notas<input name="notes" maxlength="1200"></label><label>Referencia SINIIGA / REEMO<input name="siniigaReference" maxlength="120"></label><button class="button secondary" type="submit">Guardar evento pecuario</button><p class="muted">Captura de evidencia; no equivale a validación del sistema oficial.</p></form><button class="text-link" data-herd-animals="'+esc(id)+'" type="button">Ver animales identificados →</button><div id="herd-animals-'+esc(id)+'" class="match-results"></div><button class="text-link" data-herd-events="'+esc(id)+'" type="button">Ver historial del hato →</button><div id="herd-events-'+esc(id)+'" class="match-results"></div></article>';
 }).join("");
 const herdForm=canProduce?'<section class="panel"><header><div><span class="eyebrow">PECUARIA · ALTA DE HATO</span><h2>Registrar hato</h2></div></header><form id="agro-herd-form" class="device-form"><div class="form-grid"><label>Unidad productiva<select name="productionUnitId" required>'+unitOptions+'</select></label><label>Código de hato<input name="batchCode" maxlength="100" required placeholder="BOV-ENGORDA-001"></label></div><div class="form-grid"><label>Especie<input name="speciesName" maxlength="120" required placeholder="Bovino"></label><label>Raza / línea<input name="breedOrLine" maxlength="120"></label></div><div class="form-grid"><label>Finalidad<select name="productionPurpose"><option value="meat">Carne</option><option value="dairy">Leche</option><option value="breeding">Reproducción</option><option value="eggs">Huevo</option><option value="wool">Lana</option><option value="honey">Miel</option><option value="mixed">Mixta</option><option value="other">Otra</option></select></label><label>Cabezas iniciales<input name="animalCount" type="number" min="1" step="1" required></label></div><div class="form-grid"><label>Peso promedio kg<input name="averageLiveWeightKg" type="number" min="0.001" step="0.001"></label><label>Fecha de alta<input name="startedOn" type="date"></label></div><button class="button primary" type="submit" '+(!units.length?'disabled':'')+'>Crear hato →</button></form></section>' : "";
const cycleForm=canProduce?'<section class="panel"><header><div><span class="eyebrow">02 / PLANEACIÓN PRODUCTIVA</span><h2>Registrar ciclo o campaña</h2><p class="muted">Relaciona cultivo, variedad, superficie y calendario con una unidad productiva.</p></div></header><form id="agro-cycle-form" class="device-form"><label>Unidad productiva<select name="productionUnitId" required>'+(unitOptions||'<option value="">Primero registra una unidad</option>')+'</select></label><div class="form-grid"><label>Tipo de ciclo<select name="cycleType"><option value="crop">Agrícola</option><option value="livestock">Pecuario</option><option value="apiculture">Apícola</option><option value="aquaculture">Acuícola</option><option value="mixed">Mixto</option><option value="processing">Transformación</option></select></label><label>Categoría de producto<select name="productCategory" id="agro-demand-category"><option value="crop">Cultivo</option><option value="livestock">Ganado / carne</option><option value="dairy">Leche</option><option value="eggs">Huevo</option><option value="honey">Miel</option><option value="aquaculture">Acuacultura</option><option value="processed">Procesado</option><option value="feed">Alimento animal</option><option value="other">Otro</option></select></label></div><div class="form-grid"><label>Producto / cultivo<input name="productName" maxlength="180" placeholder="Maíz grano" required></label><label>Variedad / raza<input name="varietyOrBreed" maxlength="120" placeholder="Híbrido, variedad o raza"></label></div><div class="form-grid"><label>Especie<input name="speciesName" maxlength="120" placeholder="Maíz, bovino, etc."></label><label>Código de producto<input name="productCode" maxlength="80" placeholder="MAIZ-GRANO"></label></div><label>Nombre de campaña<input name="cycleLabel" maxlength="120" placeholder="Primavera-verano 2027"></label><div class="form-grid"><label>Fecha de inicio<input name="startsOn" type="date"></label><label>Fin estimado<input name="expectedEndsOn" type="date"></label></div><div class="form-grid"><label>Superficie (ha)<input name="areaPlanted" type="number" min="0" step="0.01" placeholder="18"></label><label>Meta de producción<input name="plannedQuantity" inputmode="decimal" placeholder="90"></label></div><div class="form-grid"><label>Unidad de meta<select name="quantityUnit"><option value="ton">Toneladas</option><option value="kg">Kilogramos</option><option value="l">Litros</option><option value="unit">Unidades</option><option value="cabezas">Cabezas</option></select></label><label>Sistema productivo<select name="productionSystem"><option value="conventional">Convencional</option><option value="organic">Orgánico</option><option value="agroecological">Agroecológico</option><option value="regenerative">Regenerativo</option><option value="hydroponic">Hidropónico</option></select></label></div><button class="button primary" type="submit" '+(!units.length?"disabled":"")+'>Guardar ciclo →</button></form></section>' : "";
const unitForm=canProduce?'<section class="panel"><header><div><span class="eyebrow">01 / ORIGEN PRODUCTIVO</span><h2>Registrar unidad productiva</h2></div></header><form id="agro-unit-form" class="device-form"><div class="form-grid"><label>Código<input name="code" maxlength="64" placeholder="FINCA-001" required></label><label>Nombre<input name="name" maxlength="180" placeholder="Unidad productiva" required></label></div><label>Tipo<select name="unitType"><option value="farm">Finca agrícola</option><option value="ranch">Rancho pecuario</option><option value="greenhouse">Invernadero</option><option value="orchard">Huerta</option><option value="apiary">Apiario</option><option value="dairy">Establo lechero</option><option value="poultry_house">Granja avícola</option><option value="feedlot">Engorda</option><option value="aquaculture_farm">Acuacultura</option><option value="cooperative_center">Centro de acopio</option><option value="packing_house">Empacadora</option><option value="cold_storage">Cámara fría</option><option value="warehouse">Almacén</option></select></label><div class="form-grid"><label>Estado<input value="Querétaro" disabled></label><label>Municipio<input name="municipalityName" value="Querétaro" maxlength="120"></label></div><input type="hidden" name="stateCode" value="MX-QRO"><input type="hidden" name="stateName" value="Querétaro"><input type="hidden" name="municipalityCode" value="22-014"><button class="button primary" type="submit">Guardar unidad →</button></form></section>' : "";
 const lotForm=canProduce?'<section class="panel"><header><div><span class="eyebrow">02 / PRODUCCIÓN</span><h2>Registrar lote</h2></div></header><form id="agro-lot-form" class="device-form"><label>Unidad productiva<select name="productionUnitId" required>'+(unitOptions||'<option value="">Primero registra una unidad</option>')+'</select></label><label>Ciclo productivo<select name="productionCycleId"><option value="">Sin ciclo asociado</option>'+cycleOptions+'</select></label><div class="form-grid"><label>Código de lote<input name="lotCode" maxlength="100" placeholder="COSECHA-2026-01" required></label><label>Categoría<select name="productCategory"><option value="crop">Cultivo</option><option value="livestock">Ganado / carne</option><option value="dairy">Leche</option><option value="eggs">Huevo</option><option value="honey">Miel</option><option value="aquaculture">Acuacultura</option><option value="processed">Procesado</option><option value="feed">Alimento animal</option></select></label></div><label>Producto<input name="productName" maxlength="180" placeholder="Tomate saladette" required></label><div class="form-grid"><label>Código de producto<input name="productCode" maxlength="80" placeholder="TOM-SAL"></label><label>Especie / variedad<input name="speciesName" maxlength="120" placeholder="Variedad o especie"></label></div><div class="form-grid"><label>Cantidad producida<input name="quantityProduced" inputmode="decimal" placeholder="2500" required></label><label>Unidad<select name="quantityUnit"><option value="kg">Kilogramos</option><option value="ton">Toneladas</option><option value="l">Litros</option><option value="unit">Piezas</option><option value="cabezas">Cabezas</option><option value="docena">Docenas</option></select></label></div><div class="form-grid"><label>Cosecha / producción<input name="harvestOn" type="date"></label><label>Consumo preferente<input name="bestBefore" type="date"></label></div><button class="button primary" type="submit" '+(!units.length?"disabled":"")+'>Crear lote trazable →</button></form></section>' : "";
 const offerForm=canProduce?'<section class="panel"><header><div><span class="eyebrow">03 / COMERCIALIZACIÓN</span><h2>Publicar oferta</h2></div></header><form id="agro-offer-form" class="device-form"><label>Lote disponible<select name="productionLotId" required>'+(lotOptions||'<option value="">Primero registra un lote</option>')+'</select></label><div class="form-grid"><label>Cantidad ofertada<input name="quantity" inputmode="decimal" placeholder="500" required></label><label>Compra mínima<input name="minimumQuantity" inputmode="decimal" value="10" required></label></div><div class="form-grid"><label>Precio por unidad (MXN)<input name="priceMxn" type="number" min="0" step="0.01" placeholder="25.00" required></label><label>Entrega desde<input name="deliveryFrom" type="date"></label></div><input type="hidden" name="currency" value="MXN"><button class="button primary" type="submit" '+(!lots.length?"disabled":"")+'>Crear oferta B2B →</button><p class="muted">La oferta queda vinculada al lote; el volumen ofertado no puede duplicarse.</p></form></section>' : "";
 const demandQualityOptions=agroQualityOptionsMarkup("crop");
 const qualityRequirementFields=[0,1,2].map(index=>'<div class="form-grid"><label>Requisito '+(index+1)+'<select name="qualityCode'+index+'"><option value="">Sin requisito adicional</option>'+demandQualityOptions+'</select></label><label>Condición<select name="qualityOperator'+index+'"><option value="lte">Máximo permitido</option><option value="gte">Mínimo requerido</option><option value="eq">Valor exacto</option></select></label><label>Valor límite<input name="qualityValue'+index+'" type="number" step="0.001" inputmode="decimal"></label></div>').join("");
 const demandForm=canBuy?'<section class="panel"><header><div><span class="eyebrow">01 / ABASTECIMIENTO</span><h2>Publicar necesidad de compra</h2></div></header><form id="agro-demand-form" class="device-form"><div class="form-grid"><label>Producto<input name="productName" maxlength="180" placeholder="Tomate saladette" required></label><label>Categoría<select name="productCategory" id="agro-demand-category"><option value="crop">Cultivo</option><option value="livestock">Ganado / carne</option><option value="dairy">Leche</option><option value="eggs">Huevo</option><option value="honey">Miel</option><option value="aquaculture">Acuacultura</option><option value="processed">Procesado</option><option value="inputs">Insumos</option><option value="feed">Alimento animal</option></select></label></div><div class="form-grid"><label>Cantidad requerida<input name="quantity" inputmode="decimal" placeholder="1000" required></label><label>Unidad<select name="quantityUnit"><option value="kg">Kilogramos</option><option value="ton">Toneladas</option><option value="l">Litros</option><option value="unit">Piezas</option><option value="cabezas">Cabezas</option></select></label></div><section class="panel"><header><div><span class="eyebrow">ESPECIFICACIÓN DE CALIDAD</span><h3>¿Qué debe cumplir el producto?</h3></div></header>'+qualityRequirementFields+'<div class="form-grid"><label>Evidencia mínima<select name="qualityEvidencePolicy"><option value="instrument_or_lab">Instrumento o laboratorio</option><option value="lab_or_certificate">Laboratorio o certificado</option><option value="any_measurement">Cualquier medición declarada</option></select></label><label>Vigencia máxima de medición<select name="qualityMaxAgeDays"><option value="7">7 días</option><option value="30" selected>30 días</option><option value="90">90 días</option></select></label></div><p class="muted">Selecciona solo parámetros aplicables al producto. Deja vacías las filas que no necesites.</p></section><div class="form-grid"><label>Precio objetivo por unidad (MXN)<input name="targetPriceMxn" type="number" min="0" step="0.01" placeholder="20.00"></label><label>Municipio destino<input name="destinationMunicipalityName" value="Querétaro" maxlength="120"></label></div><input type="hidden" name="destinationStateCode" value="MX-QRO"><input type="hidden" name="destinationMunicipalityCode" value="22-014"><input type="hidden" name="currency" value="MXN"><input type="hidden" name="visibility" value="public"><button class="button primary" type="submit">Publicar demanda →</button></form></section>' : "";
 const costTargetOptions=agroCostTargetOptionsMarkup(units,cycles,lots,herds);
 const costCaptureForm=canCaptureCosts?'<section class="panel"><header><div><span class="eyebrow">COSTOS PRODUCTIVOS · CAPTURA</span><h2>Registrar costo incurrido</h2><p class="muted">Registra consumo o servicio recibido; no vuelvas a capturar aquí compras, recepciones de inventario ni pagos.</p></div></header><form id="agro-cost-entry-form" class="device-form"><div class="form-grid"><label>Dominio<select name="domain" id="agro-cost-domain"><option value="crop">Agrícola</option><option value="livestock">Pecuario</option><option value="shared">Compartido</option><option value="postharvest">Poscosecha</option></select></label><label>Concepto<select name="costCode" id="agro-cost-code">'+agroCostCodeOptionsMarkup("crop")+'</select></label></div><div class="form-grid"><label>Base del registro<select name="recordBasis"><option value="actual">Real incurrido</option><option value="estimated">Estimado</option><option value="budget">Presupuesto</option><option value="forecast">Pronóstico</option></select></label><label>Reconocimiento<select name="recognitionBasis"><option value="consumed_input">Insumo consumido</option><option value="service_received">Servicio recibido</option><option value="capital_service">Servicio de capital</option><option value="imputed_labor">Trabajo propio / familiar</option><option value="opportunity_cost">Costo de oportunidad</option><option value="financing_cost">Costo financiero</option></select></label></div><div class="form-grid"><label>Fecha efectiva<input name="incurredAt" type="datetime-local" required></label><label>Importe (MXN)<input name="amountMxn" type="number" min="0.01" max="90071992547409.91" step="0.01" inputmode="decimal" required></label></div><div class="form-grid"><label>Cantidad (opcional)<input name="quantity" type="number" min="0.000001" step="0.00000001" inputmode="decimal"></label><label>Unidad<select name="quantityUnit"><option value="">Sin cantidad</option><option value="kg">Kilogramos</option><option value="g">Gramos</option><option value="t">Toneladas métricas</option><option value="l">Litros</option><option value="m3">Metros cúbicos</option><option value="ha">Hectáreas</option><option value="m2">Metros cuadrados</option><option value="h">Horas</option><option value="day">Días</option><option value="animal_day">Animal-día</option><option value="kWh">kWh</option><option value="unit">Unidades</option><option value="piece">Piezas</option><option value="sack">Sacos</option><option value="bale">Pacas</option><option value="box">Cajas</option><option value="head">Cabezas</option></select></label></div><div class="form-grid"><label>Evidencia (opcional)<select name="evidenceType"><option value="invoice">Factura</option><option value="receipt">Recibo</option><option value="work_log">Bitácora de trabajo</option><option value="measurement">Medición</option><option value="other">Otra evidencia</option></select></label><label>Folio o referencia<input name="evidenceRef" maxlength="240" placeholder="Folio del documento o bitácora"></label></div><label>Método de evidencia (opcional)<input name="evidenceMethod" maxlength="180" placeholder="Bitácora, báscula, recibo, cálculo documentado"></label><input type="hidden" name="idempotencyKey" value=""><button class="button primary" type="submit">Guardar costo →</button><p class="muted">Los registros reales, estimados, presupuestados y pronosticados permanecen separados. Trabajo propio o familiar no se considera desembolso de caja.</p></form></section>':"";
 const costCards=costEntries.slice(0,30).map(entry=>{
  const entryType=entry.entryType==="reversal"?"Reversión":"Costo";
  const allocForm=canAllocateCosts&&entry.entryType==="cost"&&costTargetOptions?'<form class="device-form agro-cost-allocation-form" data-cost-entry-id="'+esc(entry.costEntryId)+'"><h4>Asignar a producción</h4><div class="form-grid"><label>Destino<select name="target" required>'+costTargetOptions+'</select></label><label>Importe a asignar (MXN)<input name="allocatedMxn" type="number" min="0.01" step="0.01" required></label></div><div class="form-grid"><label>Método<select name="allocationMethod" class="agro-cost-allocation-method"><option value="direct">Directo</option><option value="productive_area">Superficie productiva</option><option value="animal_days">Animal-días</option><option value="consumed_quantity">Cantidad consumida</option><option value="harvested_quantity">Cantidad cosechada</option><option value="measured_hours">Horas medidas</option><option value="machine_hours">Horas de máquina</option><option value="energy_kwh">Energía kWh</option><option value="manual_weighted">Ponderación manual</option></select></label><label>Valor del driver<input name="driverValue" type="number" min="0.000001" step="0.00000001" disabled></label></div><div class="form-grid"><label>Unidad del driver<input name="driverUnit" maxlength="40" disabled placeholder="ha, animal-día, h…"></label><label>Nota de asignación<input name="allocationNote" maxlength="500" placeholder="Base de distribución"></label></div><input type="hidden" name="idempotencyKey" value=""><button class="button secondary" type="submit">Guardar asignación</button></form>':"";
  const reverseForm=canReverseCosts&&entry.entryType==="cost"?'<form class="device-form agro-cost-reversal-form" data-cost-entry-id="'+esc(entry.costEntryId)+'"><label>Motivo de reversión<input name="reason" maxlength="500" required placeholder="Corrección, captura duplicada, costo cancelado…"></label><input type="hidden" name="idempotencyKey" value=""><button class="button secondary danger" type="submit">Revertir costo completo</button></form>':"";
  return '<article class="list-card agro-cost-card"><div><strong>'+esc(agroCostCodeLabel(entry.costCode))+' · '+esc(agroCostDomainLabel(entry.domain))+'</strong><small>'+money(entry.amountMinor,entry.currency)+' · '+esc(agroCostBasisLabel(entry.recordBasis))+' · '+esc(agroCostRecognitionLabel(entry.recognitionBasis))+'</small><small>'+date(entry.incurredAt)+' · '+esc(entry.quantity||"—")+' '+esc(entry.quantityUnit||"")+' · asignado '+money(entry.allocatedMinor||0,entry.currency)+'</small><small>'+esc(entry.evidenceStatus||"declarado")+' · '+esc(entry.sourceType||"manual")+' · '+esc(entry.sourceComponent||"primary")+(entry.entryType==="reversal"?" · "+esc(entry.reversalOfEntryId||""):"")+'</small></div><span class="pill">'+entryType+'</span>'+allocForm+reverseForm+'</article>';
 }).join("");
 const costSummaryForm=canReadCosts&&costTargetOptions?'<section class="panel"><header><div><span class="eyebrow">COSTO ASIGNADO POR DESTINO</span><h3>Consultar ciclo, lote o hato</h3></div></header><form id="agro-cost-summary-form" class="device-form"><label>Activo productivo<select name="target">'+costTargetOptions+'</select></label><button class="button secondary" type="submit">Consultar costo acumulado</button></form><div id="agro-cost-summary" class="match-results"></div></section>':"";
 const costPanel=canReadCosts||canCaptureCosts?'<section class="panel agro-cost-panel"><header><div><span class="eyebrow">ECONOMÍA PRODUCTIVA · LEDGER</span><h2>Costos por ciclo, lote y hato</h2><p class="muted">Una compra recibida es inventario; un consumo es costo productivo; un pago es liquidación. No se suman como si fueran tres costos.</p></div><b>'+costEntries.length+'</b></header>'+costCaptureForm+costSummaryForm+(canReadCosts?'<section class="panel"><header><div><span class="eyebrow">REGISTROS RECIENTES</span><h3>Origen y asignaciones</h3></div></header><div class="panel-list">'+(costCards||'<p class="empty">Todavía no hay costos registrados en esta sucursal.</p>')+'</div></section>':"")+'</section>':"";
 return heading("RED DE ABASTECIMIENTO","Mercado agroalimentario","Conecta producción disponible con necesidades reales de compradores. Cada oferta parte de un lote y cada pedido reserva existencias.")+
  '<section class="stats">'+stat("Unidades productivas",units.length,"Productores y centros de acopio","◈")+stat("Lotes disponibles",lots.filter(x=>Number(x.quantityAvailable)>0).length,"Volumen trazable","◎")+stat("Ofertas activas",offers.length,"Productos publicados","↗")+stat("Demandas abiertas",demands.length,"Necesidades de compra","◆")+'</section>'+
  '<section class="columns">'+unitForm+cycleForm+lotForm+demandForm+'</section>'+
  '<section class="panel"><header><div><span class="eyebrow">CICLOS PRODUCTIVOS</span><h2>Campañas activas</h2><p class="muted">Los lotes pueden asociarse al ciclo que les dio origen.</p></div><b>'+cycles.length+'</b></header><div class="panel-list">'+(cycleCards||'<p class="empty">Registra una campaña para organizar la producción.</p>')+'</div></section>'+
  '<section class="panel"><header><div><span class="eyebrow">MERMA, CALIDAD Y TRAZABILIDAD</span><h2>Control operativo por lote</h2><p class="muted">Pérdidas con causa raíz, acción correctiva e inspecciones vinculadas a la trazabilidad.</p></div><b>'+lots.length+'</b></header><div class="panel-list">'+(lotCards||'<p class="empty">Registra un lote para activar sus controles.</p>')+'</div></section>'+
  costPanel+
  herdForm+'<section class="panel"><header><div><span class="eyebrow">PECUARIA · OPERACIÓN DIARIA</span><h2>Hatos y registros operativos</h2><p class="muted">Sanidad, alimentación, peso, reproducción y movimientos.</p></div><b>'+herds.length+'</b></header><div class="panel-list">'+(herdCards||'<p class="empty">Registra un hato para activar los controles.</p>')+'</div></section>'+
  '<section class="columns">'+offerForm+'<div class="panel"><header><div><span class="eyebrow">MERCADO ABIERTO</span><h2>Oferta disponible</h2><p class="muted">Precio, unidad, origen y calidad.</p></div><button class="button secondary" data-action="refresh" type="button">↻ Actualizar</button></header><div class="panel-list">'+(offerCards||'<p class="empty">Todavía no hay ofertas publicadas.</p>')+'</div></div></section>'+
  '<section class="panel"><header><div><span class="eyebrow">TABLERO DE DEMANDA</span><h2>Necesidades de compradores</h2><p class="muted">Busca coincidencias por producto, unidad, precio, zona y entrega.</p></div><b>'+demands.length+'</b></header><div class="panel-list">'+(demandCards||'<p class="empty">No hay demandas visibles.</p>')+'</div></section>'+
  '<section class="panel"><header><div><span class="eyebrow">COMERCIO B2B</span><h2>Pedidos de compra y venta</h2><p class="muted">Aceptación, preparación y coordinación de envíos entre organizaciones.</p></div><b>'+orders.length+'</b></header><div class="panel-list">'+(orderCards||'<p class="empty">No hay pedidos B2B en esta sucursal.</p>')+'</div></section>'+
  '<section class="panel"><header><div><span class="eyebrow">CUMPLIMIENTO Y TRANSPORTE</span><h2>Entregas por lote</h2><p class="muted">Cada fulfillment está ligado a un pedido, una reserva de lote y un envío listo.</p></div><b>'+fulfillments.length+'</b></header><div class="panel-list">'+(fulfillmentCards||'<p class="empty">Aún no hay entregas vinculadas a pedidos B2B.</p>')+'</div></section>';
}

const agroCoverageCostCodes=Object.freeze([
 ["seed","Semillas"],["fertilizer","Fertilizantes"],["crop_protection","Protección fitosanitaria"],
 ["feed","Alimento animal"],["veterinary","Servicios veterinarios"],["medicine","Medicamentos"],
 ["breeding","Reproducción"],["labor","Mano de obra"],["family_labor","Trabajo familiar imputado"],
 ["water","Agua"],["energy","Energía"],["fuel","Combustible"],["machinery_rental","Renta de maquinaria"],
 ["machinery_depreciation","Depreciación de maquinaria"],["land_rent","Renta de tierra"],
 ["land_opportunity","Costo de oportunidad de tierra"],["harvesting","Cosecha"],
 ["packaging","Empaque"],["sorting","Selección y clasificación"],["storage","Almacenamiento"],
 ["cold_storage","Cadena fría"],["transport","Transporte"],["commission","Comisiones"],
 ["insurance","Seguro"],["maintenance","Mantenimiento"],["financing","Financiamiento"],
 ["administration","Administración"],["other","Otros"]
]);
function agroNetbackUnit(value,currency,unit){
 if(value==null)return "No disponible";
 return esc(currency)+" "+esc(value)+" / "+esc(unit);
}
function renderAgroNetbackWorkspace({lots=[],report=null,selectedLotId="",targetMarginBps="",canAttest=false,canManageSettlements=false}={}){
 const options=lots.map(lot=>'<option value="'+esc(lot.productionLotId)+'" '+(lot.productionLotId===selectedLotId?"selected":"")+'>'+esc(lot.lotCode)+' · '+esc(lot.productName)+' · '+esc(lot.quantityProduced)+' '+esc(lot.quantityUnit)+'</option>').join("");
 const blockers=(report?.blockers||[]).map(item=>'<article class="list-card"><div><strong>'+esc(item.code.replaceAll("_"," "))+'</strong><small>'+esc(item.message)+'</small></div><span class="pill">Bloqueo</span></article>').join("");
 const floor=report?.priceFloor?'<section class="panel"><span class="eyebrow">PRECIO PISO · EQUILIBRIO</span><div class="netback-big">'+agroNetbackUnit(report.priceFloor.amountPerUnit,report.priceFloor.currency,report.priceFloor.quantityUnit)+'</div><p class="muted">'+esc(report.priceFloor.note)+'</p><small>'+esc(report.priceFloor.method)+' · cobertura '+esc(report.priceFloor.coverageAttestationId)+'</small></section>':'<section class="panel"><span class="eyebrow">PRECIO PISO · EQUILIBRIO</span><p class="empty">Bloqueado hasta que los costos reales estén completos, asignados y dentro del periodo declarado.</p></section>';
 const target=report?.targetMarginScenario?'<section class="panel"><span class="eyebrow">ESCENARIO DE MARGEN OBJETIVO</span><div class="netback-big">'+agroNetbackUnit(report.targetMarginScenario.minimumAskPricePerUnit,report.targetMarginScenario.currency,report.targetMarginScenario.quantityUnit)+'</div><p class="muted">Margen objetivo explícito: '+esc(report.targetMarginScenario.targetMarginPercent)+'% · '+esc(report.targetMarginScenario.formula)+'</p><small>'+esc(report.targetMarginScenario.note)+'</small></section>':'';
 const cost=report?.costBasis?'<section class="panel"><header><div><span class="eyebrow">COSTOS REALES ASIGNADOS</span><h2>Composición por moneda</h2></div><b>'+esc(report.costBasis.costEntryCount)+'</b></header><div class="panel-list">'+(report.costBasis.netAllocatedMinorByCurrency||[]).map(item=>'<article class="list-card"><div><strong>'+esc(item.currency)+'</strong><small>'+esc((item.costCodes||[]).join(" · "))+'</small><small>'+esc(item.firstCostDate)+' → '+esc(item.lastCostDate)+'</small></div><b>'+money(item.amountMinor,item.currency)+'</b></article>').join("")+'</div></section>':'';
 const settlementDeductionFields=[["discountMinor","Descuentos"],["returnsMinor","Devoluciones"],["rebateMinor","Bonificaciones"],["withholdingMinor","Retenciones"],["taxWithheldMinor","Impuestos retenidos"],["penaltyMinor","Penalizaciones"],["commissionMinor","Comisiones"],["freightMinor","Flete"],["otherDeductionMinor","Otras deducciones"]];
 const minorInputValue=value=>{const n=BigInt(String(value||"0"));return (n/100n).toString()+"."+String(n%100n).padStart(2,"0");};
 const sales=(report?.realizedSales||[]).map(item=>{
  const settlement=item.settlement;
  const settlementSummary=settlement?'<div class="panel-list"><article class="list-card"><div><strong>Liquidación '+esc(settlement.statementReference)+'</strong><small>Bruto: '+money(settlement.grossAmountMinor,item.currency)+' · Deducciones: '+money(settlement.totalDeductionsMinor,item.currency)+'</small><small>Pagadero neto: '+money(settlement.netPayableMinor,item.currency)+' · '+esc(settlement.issuedOn)+'</small></div><b>'+(item.netSettlementPerDeliveredUnit!=null?agroNetbackUnit(item.netSettlementPerDeliveredUnit,item.currency,item.quantityUnit):"Netback por unidad no disponible")+'</b></article>'+settlementDeductionFields.map(([code,label])=>'<small>'+label+': '+money(settlement.deductions?.[code]||"0",item.currency)+'</small>').join("")+'</div>':'<p class="muted">No existe una liquidación desglosada por entrega. El importe contractual no se presenta como netback neto.</p>';
  const captureForm=canManageSettlements&&item.fullyDelivered&&!settlement&&Array.isArray(item.fulfillments)&&item.fulfillments.length?'<details class="panel"><summary>Capturar liquidación del pedido</summary><form id="agro-b2b-settlement-form" class="device-form"><input type="hidden" name="orderId" value="'+esc(item.orderId)+'"><label>Referencia de liquidación<input name="statementReference" maxlength="180" required placeholder="Folio del estado de cuenta"></label><div class="form-grid"><label>Fecha de emisión<input name="issuedOn" type="date" value="'+new Date().toISOString().slice(0,10)+'" required></label><label>Folio de evidencia (opcional)<input name="evidenceReference" maxlength="240" placeholder="Referencia documental"></label></div>'+item.fulfillments.map((delivery,index)=>'<section class="panel"><strong>Entrega '+(index+1)+' · '+esc(delivery.quantity)+' '+esc(delivery.quantityUnit)+'</strong><input type="hidden" name="fulfillmentId" value="'+esc(delivery.fulfillmentId)+'"><label>Importe bruto ('+esc(item.currency)+')<input type="number" name="grossAmountMinor_'+esc(delivery.fulfillmentId)+'" min="0" max="90071992547409.91" step="0.01" inputmode="decimal" '+(item.fulfillments.length===1?'value="'+minorInputValue(item.contractTotalMinor)+'"':'')+' required></label><div class="form-grid">'+settlementDeductionFields.map(([code,label])=>'<label>'+label+' ('+esc(item.currency)+')<input type="number" name="'+code+'_'+esc(delivery.fulfillmentId)+'" min="0" max="90071992547409.91" step="0.01" value="0" inputmode="decimal" required></label>').join("")+'</div></section>').join("")+'<label>Notas del responsable<textarea name="note" minlength="12" maxlength="1200" rows="3" required placeholder="Indica qué estado de cuenta se revisó y qué deducciones contiene."></textarea></label><input type="hidden" name="idempotencyKey" value=""><button class="button primary" type="submit">Guardar liquidación inmutable →</button><p class="muted">El bruto total debe coincidir exactamente con la línea contractual. Cada deducción se captura por entrega; no se estiman importes ni porcentajes.</p></form></details>':'';
  return '<article class="list-card"><div><strong>Pedido '+esc(item.orderId)+'</strong><small>Entregado: '+esc(item.deliveredQuantity)+' / '+esc(item.orderedQuantity)+' '+esc(item.quantityUnit)+'</small><small>Pagos conciliados: '+money(item.reconciledAmountMinor,item.currency)+' · '+esc(item.readiness)+'</small>'+(item.cashReceivedPerDeliveredUnit!=null?'<small>Efectivo neto recibido: '+agroNetbackUnit(item.cashReceivedPerDeliveredUnit,item.currency,item.quantityUnit)+'</small>':'')+settlementSummary+captureForm+'</div><b>'+(item.netSettlementPerDeliveredUnit!=null?agroNetbackUnit(item.netSettlementPerDeliveredUnit,item.currency,item.quantityUnit):"Netback pendiente")+'</b></article>';
 }).join("");
 const market=report?.marketReference?.normalizedModePerKg?'<section class="panel"><span class="eyebrow">'+(report.marketReference.status==="comparable"?"REFERENCIA COMERCIAL COMPARABLE":"REFERENCIA DE MERCADO · SOLO CONTEXTO")+'</span><h2>'+esc(report.marketReference.sourceName)+' · '+esc(report.marketReference.marketName)+'</h2><div class="form-grid"><div><strong>'+esc(report.marketReference.normalizedModePerKg)+' '+esc(report.marketReference.currency)+' / kg</strong><small>Referencia media de mercado normalizada; no es precio recibido en origen</small></div><div><strong>'+esc(report.marketReference.observedOn)+' · '+esc(report.marketReference.freshness)+'</strong><small>'+esc(report.marketReference.origin||"Origen no especificado")+' · '+esc(report.marketReference.qualityGrade||"Calidad no indicada")+'</small></div></div><p class="muted">'+esc(report.marketReference.warning)+'</p><small>Dimensiones coincidentes: '+esc((report.marketReference.comparability?.matchedDimensions||[]).join(", ")||"Ninguna")+'</small><small>Dimensiones faltantes: '+esc((report.marketReference.comparability?.missingDimensions||[]).join(", ")||"Ninguna")+'</small><small>Dimensiones incompatibles: '+esc((report.marketReference.comparability?.mismatchedDimensions||[]).join(", ")||"Ninguna")+'</small></section>':'<section class="panel"><span class="eyebrow">REFERENCIA DE MERCADO</span><p class="muted">'+esc(report?.marketReference?.warning||"No hay una cotización para este lote.")+'</p></section>';
 const coverage=report?.costCoverage?'<section class="panel"><header><div><span class="eyebrow">COBERTURA DECLARADA</span><h2>'+(report.costCoverage.coverageStatus==="complete"?"Cobertura completa declarada":"Cobertura parcial")+'</h2><p class="muted">'+esc(report.costCoverage.costScope)+' · '+esc(report.costCoverage.periodStart)+' → '+esc(report.costCoverage.periodEnd)+'</p></div><span class="status '+(report.costCoverage.coverageStatus==="complete"?"ready":"received")+'">'+esc(report.costCoverage.coverageStatus)+'</span></header><p>'+esc(report.costCoverage.note)+'</p><small>Conceptos incluidos: '+esc((report.costCoverage.includedCostCodes||[]).length)+' · No aplicables: '+esc((report.costCoverage.excludedCostCodes||[]).length)+'</small></section>':'';
 const coverageForm=canAttest?'<section class="panel"><header><div><span class="eyebrow">CONTROL DE COBERTURA</span><h2>Declarar qué costos están completos</h2><p class="muted">Cada concepto se clasifica como incluido o no aplicable. “Completa” exige clasificar todos; no es una validación automática de facturas ni auditoría externa.</p></div></header><form id="agro-cost-coverage-form" class="device-form"><input type="hidden" name="productionLotId" value="'+esc(selectedLotId)+'"><div class="form-grid"><label>Declaración<select name="coverageStatus"><option value="partial">Parcial · aún faltan costos</option><option value="complete">Completa · todos los conceptos clasificados</option></select></label><label>Base económica<select name="costScope"><option value="cash_operating">Caja / operación</option><option value="full_economic">Costo económico completo</option></select></label></div><div class="form-grid"><label>Periodo desde<input name="periodStart" type="date" required></label><label>Periodo hasta<input name="periodEnd" type="date" required></label></div><div class="coverage-code-grid">'+agroCoverageCostCodes.map(([code,label])=>'<label class="coverage-code-row"><span>'+esc(label)+'</span><select name="costCode_'+esc(code)+'"><option value="">Sin clasificar</option><option value="included">Incluido</option><option value="excluded">No aplica</option></select></label>').join("")+'</div><div class="form-grid"><label>Evidencia (opcional)<select name="evidenceType"><option value="invoice">Factura</option><option value="receipt">Recibo</option><option value="work_log">Bitácora</option><option value="measurement">Medición</option><option value="other">Otra</option></select></label><label>Folio / referencia<input name="evidenceReference" maxlength="240"></label></div><label>Responsabilidad y alcance declarado<textarea name="note" minlength="12" maxlength="1200" rows="3" required placeholder="Explica qué registros se revisaron, qué periodo cubren y qué queda expresamente excluido."></textarea></label><input type="hidden" name="idempotencyKey" value=""><button class="button primary" type="submit">Guardar declaración append-only →</button></form></section>':'';
 const decision=report?'<section class="panel"><header><div><span class="eyebrow">ESTADO DE DECISIÓN</span><h2>'+(report.decisionStatus==="price_floor_ready"?"Piso de equilibrio disponible":"Cálculo bloqueado")+'</h2></div><span class="status '+(report.decisionStatus==="price_floor_ready"?"ready":"received")+'">'+esc(report.decisionStatus)+'</span></header><div class="panel-list">'+(blockers||'<p class="muted">No hay bloqueos de cobertura, moneda o disponibilidad de producción.</p>')+'</div></section>':'';
 return heading("AGRO / CONTROL ECONÓMICO","Rentabilidad y precio","Calcula equilibrio por lote con costos reales. Las referencias de mercado nunca sustituyen un precio liquidado al productor.")+
  '<section class="panel"><header><div><span class="eyebrow">SELECCIÓN DE PRODUCCIÓN</span><h2>Lote a evaluar</h2></div></header><form id="agro-netback-select-form" class="device-form"><div class="form-grid"><label>Lote productivo<select name="productionLotId" required>'+options+'</select></label><label>Margen objetivo (%) · opcional<input name="targetMarginPercent" type="number" min="1" max="90" step="0.5" value="'+esc(targetMarginBps?Number(targetMarginBps)/100:"")+'" placeholder="Ej. 20"></label></div><button class="button primary" type="submit">Evaluar lote →</button></form></section>'+
  (report?'<section class="stats">'+stat("Producción",report.productionLot.quantityProduced+" "+report.productionLot.quantityUnit,"Volumen producido","◈")+stat("Merma",report.productionLot.quantityLost+" "+report.productionLot.quantityUnit,"Pérdida registrada","↘")+stat("Comercializable",fixedNumberNetback(Number(report.productionLot.quantityProduced)-Number(report.productionLot.quantityLost))+" "+report.productionLot.quantityUnit,"Después de mermas","▦")+stat("Pedidos",report.realizedSales.length,"Con entregas ligadas al lote","⇄")+'</section>'+decision+floor+target+cost+coverage+market+'<section class="panel"><header><div><span class="eyebrow">VENTAS Y EFECTIVO</span><h2>Importe realmente liquidado</h2><p class="muted">Solo se expresa precio recibido por unidad si el volumen completo fue entregado y todos los pagos están conciliados.</p></div><b>'+report.realizedSales.length+'</b></header><div class="panel-list">'+(sales||'<p class="empty">No hay ventas vinculadas a este lote todavía.</p>')+'</div></section>'+coverageForm:'<section class="panel"><p class="empty">Selecciona un lote productivo para comenzar.</p></section>')+
  '<section class="panel"><span class="eyebrow">LÍMITES DEL MODELO</span><p class="muted">'+(report?.interpretation||[]).map(esc).join(" ")+'</p></section>';
}
function fixedNumberNetback(value){
 return Number.isFinite(value)?value.toLocaleString("es-MX",{minimumFractionDigits:0,maximumFractionDigits:3}):"—";
}
async function loadAgroNetbackTab(page){
 if(!canReadAgroEconomics()){
  page.innerHTML=heading("ACCESO RESTRINGIDO","Rentabilidad y precio","Solo propietario o gerente puede consultar decisiones de rentabilidad.");
  return;
 }
 const lotData=await api("/api/agro/network/lots");
 const lots=lotData.lots||[];
 if(!lots.length){
  page.innerHTML=heading("SIN LOTES","No hay producción para evaluar","Registra primero producción y lote comercializable, junto con sus mermas.");
  return;
 }
 if(!state.selectedNetbackLotId||!lots.some(x=>x.productionLotId===state.selectedNetbackLotId))
  state.selectedNetbackLotId=lots[0].productionLotId;
 const permissions=new Set(state.scope?.permissions||[]);
 const canAttest=permissions.has("agro.cost.coverage.attest");
 const canManageSettlements=permissions.has("agro.settlement.manage");
 const targetMarginBps=state.netbackTargetMarginBps??"";
 const query=new URLSearchParams();
 if(targetMarginBps!=="")query.set("targetMarginBps",String(targetMarginBps));
 const report=await api("/api/agro/network/economics/netback/"+encodeURIComponent(state.selectedNetbackLotId)+(query.toString()?"?"+query.toString():""));
 page.innerHTML=renderAgroNetbackWorkspace({lots,report,selectedLotId:state.selectedNetbackLotId,targetMarginBps,canAttest,canManageSettlements});
 $("#updated-at").textContent="Rentabilidad / netback · "+date(report.generatedAt);
}


function renderAgroCommercialSpecWorkspace({lots=[],selectedLotId="",schema=null,history=null,canDeclare=false,canVerify=false,error=""}={}){
 const lotOptions=lots.map(x=>'<option value="'+esc(x.productionLotId)+'" '+(x.productionLotId===selectedLotId?"selected":"")+'>'+esc(x.lotCode)+' · '+esc(x.productName)+' · '+esc(x.productCode||"Sin código")+'</option>').join("");
 const fields=(schema?.dimensions||[]).map(d=>{
  const code=d.dimensionCode;
  if(d.valueMode==="controlled")return '<label>'+esc(d.displayName)+'<select name="controlled_'+esc(code)+'" required><option value="">Selecciona</option>'+(d.values||[]).map(v=>'<option value="'+esc(v.valueCode)+'">'+esc(v.displayLabel)+'</option>').join("")+'</select></label>';
  if(d.valueMode==="schemed")return '<section class="panel"><strong>'+esc(d.displayName)+'</strong><div class="form-grid"><label>Esquema / emisor<input name="scheme_'+esc(code)+'" maxlength="80" required placeholder="Identificador exacto"></label><label>Código<input name="code_'+esc(code)+'" maxlength="80" required placeholder="Código del esquema"></label></div><small class="muted">No se equipara automáticamente con otro estándar o grado.</small></section>';
  return '<label>'+esc(d.displayName)+' ('+esc(d.unitCode)+')<input type="number" name="numeric_'+esc(code)+'" min="'+esc(d.minimumValue??"0.000001")+'" '+(d.maximumValue!=null?'max="'+esc(d.maximumValue)+'"':'')+' step="0.00000001" required></label>';
 }).join("");
 const historyCards=(history?.snapshots||[]).map(snapshot=>{
  const status=snapshot.decision||"pending_review";
  const own=snapshot.declaredBy&&snapshot.declaredBy===state.user?.userId;
  const reviewForm=canVerify&&!snapshot.decision&&!own?'<details class="panel"><summary>Revisar declaración #'+esc(snapshot.revision)+'</summary><form id="agro-commercial-spec-review-form" class="device-form"><input type="hidden" name="snapshotId" value="'+esc(snapshot.snapshotId)+'"><div class="form-grid"><label>Decisión<select name="decision"><option value="verified">Verificar</option><option value="rejected">Rechazar</option></select></label><label>Método de revisión<input name="method" maxlength="180" required></label></div><label>Evidencia revisada<input name="evidenceReference" maxlength="240" required></label><label>Motivo y alcance<textarea name="note" minlength="12" maxlength="1200" required rows="2"></textarea></label><button class="button primary" type="submit">Registrar revisión inmutable →</button></form></details>':own&&!snapshot.decision?'<p class="muted">La persona declarante no puede aprobar su propia especificación.</p>':"";
  return '<article class="list-card"><div><strong>Revisión '+esc(snapshot.revision)+' · '+esc(status)+'</strong><small>'+esc(snapshot.evidenceType)+' · '+esc(snapshot.observedAt)+' · '+esc(snapshot.method)+'</small><small>Referencia: '+esc(snapshot.evidenceReference)+'</small>'+(snapshot.reviewedAt?'<small>Revisado: '+esc(snapshot.reviewedAt)+' · '+esc(snapshot.reviewMethod||"")+'</small>':'')+reviewForm+'</div><span class="pill">'+esc(status)+'</span></article>';
 }).join("");
 const capture=canDeclare&&schema?'<details class="panel" open><summary>Declarar especificación comercial · versión '+esc(schema.schemaVersion)+'</summary><form id="agro-commercial-spec-form" class="device-form"><input type="hidden" name="schemaCode" value="'+esc(schema.schemaCode)+'"><input type="hidden" name="schemaVersion" value="'+esc(schema.schemaVersion)+'"><input type="hidden" name="dimensionDefinitions" value="'+esc(JSON.stringify(schema.dimensions||[]))+'"><div class="form-grid">'+fields+'</div><div class="form-grid"><label>Origen de evidencia<select name="evidenceType" required><option value="producer_declared">Declaración del productor</option><option value="operator_measured">Medición por responsable</option><option value="instrument_measured">Instrumento de medición</option><option value="laboratory_test">Prueba de laboratorio</option><option value="certificate">Certificado</option></select></label><label>Fecha observada<input name="observedAt" type="datetime-local" required></label></div><div class="form-grid"><label>Método<input name="method" maxlength="180" required placeholder="Método de clasificación o medición"></label><label>Folio de evidencia<input name="evidenceReference" maxlength="240" required></label></div><label>Notas y alcance<textarea name="note" minlength="12" maxlength="1200" rows="3" required placeholder="Describe el método, lote y limitaciones de esta declaración."></textarea></label><input type="hidden" name="idempotencyKey" value=""><button class="button primary" type="submit">Guardar declaración inmutable →</button><p class="muted">Una declaración del productor no es una certificación. Solo una revisión independiente puede habilitar matching B2B.</p></form></details>':"";
 return heading("AGRO / ESTÁNDARES COMERCIALES","Especificaciones por producto","Cada lote tiene una ficha versionada. Los compradores solo comparan fichas verificadas de forma independiente.")+
  '<section class="panel"><form id="agro-commercial-spec-lot-form" class="device-form"><label>Lote productivo<select name="productionLotId" required>'+lotOptions+'</select></label><button class="button secondary" type="submit">Abrir lote →</button></form></section>'+
  '<section class="panel"><span class="eyebrow">TAXONOMÍA ACTIVA</span><h2>'+esc(schema?.schemaName||"Sin taxonomía activa")+'</h2><p class="muted">'+(schema?esc(schema.productCategory)+" · "+esc(schema.productCode)+" · versión "+esc(schema.schemaVersion):"Este producto todavía no tiene un esquema comercial activo o no tiene productCode.")+'</p>'+(error?'<p class="muted">'+esc(error)+'</p>':"")+'</section>'+
  capture+
  '<section class="panel"><header><div><span class="eyebrow">HISTORIAL INMUTABLE</span><h2>Declaraciones y verificaciones</h2></div><b>'+(history?.snapshots?.length||0)+'</b></header><div class="panel-list">'+(historyCards||'<p class="empty">No hay declaraciones comerciales para este lote.</p>')+'</div></section>';
}
function renderAgroQuoteMappingWorkspace({mappings=[],canMap=false,canVerify=false}={}){
 const cards=mappings.map(item=>{
  const status=item.mappingStatus||"unmapped",sameMaker=item.mappedBy&&item.mappedBy===state.user?.userId;
  const defs=item.schema?.dimensions||[];
  const controls=defs.map(d=>{
   const code=d.dimensionCode,prefix="quote_";
   if(d.valueMode==="controlled")return '<label>'+esc(d.displayName)+'<select name="'+prefix+'controlled_'+esc(code)+'" required><option value="">Selecciona</option>'+(d.values||[]).map(v=>'<option value="'+esc(v.valueCode)+'">'+esc(v.displayLabel)+'</option>').join("")+'</select></label>';
   if(d.valueMode==="schemed")return '<section class="panel"><strong>'+esc(d.displayName)+'</strong><div class="form-grid"><label>Esquema / emisor<input name="'+prefix+'scheme_'+esc(code)+'" maxlength="80" required></label><label>Código exacto<input name="'+prefix+'code_'+esc(code)+'" maxlength="80" required></label></div></section>';
   return '<label>'+esc(d.displayName)+' ('+esc(d.unitCode)+')<input type="number" name="'+prefix+'numeric_'+esc(code)+'" min="'+esc(d.minimumValue??"0.000001")+'" '+(d.maximumValue!=null?'max="'+esc(d.maximumValue)+'"':'')+' step="0.00000001" required></label>';
  }).join("");
  const mapForm=canMap&&["unmapped","rejected"].includes(status)?'<details class="panel"><summary>Normalizar cotización · taxonomía v'+esc(item.schemaVersion)+'</summary><form id="agro-quote-spec-map-form" class="device-form"><input type="hidden" name="quoteId" value="'+esc(item.quoteId)+'"><input type="hidden" name="schemaCode" value="'+esc(item.schemaCode)+'"><input type="hidden" name="schemaVersion" value="'+esc(item.schemaVersion)+'"><input type="hidden" name="dimensionDefinitions" value="'+esc(JSON.stringify(defs))+'"><div class="form-grid">'+controls+'</div><div class="form-grid"><label>Método de mapeo<select name="mappingMethod"><option value="source_document">Documento fuente</option><option value="manual_review">Revisión manual de fuente</option><option value="ingestion_rule">Regla de ingesta documentada</option></select></label><label>Folio / referencia de evidencia<input name="mappingEvidenceReference" maxlength="240" required></label></div><button class="button primary" type="submit">Enviar a revisión independiente →</button><p class="muted">El mapeo no modifica la cotización original y no será comparable hasta que otra identidad lo apruebe.</p></form></details>':"";
  const reviewForm=canVerify&&status==="pending_review"&&!sameMaker?'<details class="panel"><summary>Revisar mapeo pendiente · revisión '+esc(item.mappingRevision)+'</summary><form id="agro-quote-spec-review-form" class="device-form"><input type="hidden" name="quoteId" value="'+esc(item.quoteId)+'"><input type="hidden" name="schemaCode" value="'+esc(item.schemaCode)+'"><input type="hidden" name="schemaVersion" value="'+esc(item.schemaVersion)+'"><label>Decisión<select name="decision"><option value="verified">Verificar</option><option value="rejected">Rechazar</option></select></label><label>Motivo y evidencia revisada<textarea name="reviewNote" minlength="12" maxlength="1200" rows="2" required></textarea></label><button class="button primary" type="submit">Registrar revisión inmutable →</button></form></details>':sameMaker&&status==="pending_review"?'<p class="muted">La persona que propuso el mapeo no puede aprobarlo.</p>':"";
  const reviewHistory=item.reviewedAt?'<small>Revisión: '+esc(item.mappingStatus)+' · '+esc(item.reviewedAt)+' · '+esc(item.reviewNote||"")+'</small>':"";
  return '<article class="list-card"><div><strong>'+esc(item.productCode)+' · '+esc(item.schemaName)+'</strong><small>'+esc(item.sourceName)+' · '+esc(item.marketName)+' · '+esc(item.observedOn)+'</small><small>Origen: '+esc(item.origin||"No indicado")+' · Grado original: '+esc(item.qualityGrade||"No indicado")+' · Presentación original: '+esc(item.presentation||"No indicada")+'</small><small>Referencia: '+esc(item.normalizedModePerKg||"—")+' '+esc(item.currency||"")+' / kg · '+esc(item.schemaCode)+' v'+esc(item.schemaVersion)+'</small><span class="pill">'+esc(status)+'</span>'+reviewHistory+mapForm+reviewForm+'</div></article>';
 }).join("");
 return '<section class="panel"><header><div><span class="eyebrow">INTELIGENCIA DE MERCADO · TAXONOMÍA</span><h2>Homologar cotizaciones fuente</h2><p class="muted">La cotización original se conserva. Una identidad propone el mapeo y otra lo revisa. No se aceptan equivalencias inferidas.</p></div><b>'+mappings.length+'</b></header><div class="panel-list">'+(cards||'<p class="empty">No hay cotizaciones pendientes de normalización para los productos con taxonomía activa.</p>')+'</div></section>';
}
async function loadAgroProductSpecsTab(page){
 const permissions=new Set(state.scope?.permissions||[]);
 if(!permissions.has("agro.product-spec.read")){
  page.innerHTML=heading("ACCESO RESTRINGIDO","Especificaciones comerciales","Tu membresía no puede consultar estas fichas.");return;
 }
 const lotsResult=await api("/api/agro/network/commercial-specification-lots"),lots=lotsResult.lots||[];
 let mappings=[],error="";
 try{
  const mapResult=await api("/api/agro/network/reference/market-quote-spec-mappings");
  mappings=mapResult.mappings||[];
 }catch(cause){error=cause.message||"No fue posible cargar la cola de normalización de cotizaciones.";}
 const canMap=permissions.has("agro.product-spec.declare"),canVerify=permissions.has("agro.product-spec.verify");
 if(!lots.length){
  page.innerHTML=heading("AGRO / ESTÁNDARES COMERCIALES","Cola de revisión de mercado","No hay lotes propios en esta sucursal. Aun así, puedes revisar cotizaciones de referencia y mantener su estado de equivalencia controlado.")+
   (error?'<section class="panel"><p class="muted">'+esc(error)+'</p></section>':"")+
   renderAgroQuoteMappingWorkspace({mappings,canMap,canVerify});
  $("#updated-at").textContent="Normalización de cotizaciones · "+mappings.length;
  return;
 }
 if(!state.selectedCommercialSpecLotId||!lots.some(x=>x.productionLotId===state.selectedCommercialSpecLotId))
  state.selectedCommercialSpecLotId=lots[0].productionLotId;
 const lot=lots.find(x=>x.productionLotId===state.selectedCommercialSpecLotId);
 let schema=null,history=null;
 if(lot.productCode){
  try{
   const [schemaResult,historyResult]=await Promise.all([
    api("/api/agro/network/product-specifications/"+encodeURIComponent(lot.productCode)+"?productCategory="+encodeURIComponent(lot.productCategory)),
    api("/api/agro/network/lots/"+encodeURIComponent(lot.productionLotId)+"/commercial-specifications")
   ]);
   schema=schemaResult.schema||null;history=historyResult;
  }catch(cause){error=error||cause.message||"No fue posible leer el esquema o historial del lote.";}
 }else error=error||"El lote no tiene productCode; se necesita identificar el producto antes de normalizar su ficha.";
 page.innerHTML=renderAgroCommercialSpecWorkspace({lots,selectedLotId:state.selectedCommercialSpecLotId,schema,history,canDeclare:canMap,canVerify,error})+
  renderAgroQuoteMappingWorkspace({mappings,canMap,canVerify});
 $("#updated-at").textContent="Especificación comercial · "+lot.lotCode;
}
function renderAgroCostsWorkspace({costEntries=[],canCaptureCosts=false}={}){
 const rows=costEntries.slice(0,100).map(entry=>'<article class="list-card agro-cost-card"><div><strong>'+esc(agroCostCodeLabel(entry.costCode))+' · '+esc(agroCostDomainLabel(entry.domain))+'</strong><small>'+money(entry.amountMinor,entry.currency)+' · '+esc(agroCostBasisLabel(entry.recordBasis))+' · '+esc(agroCostRecognitionLabel(entry.recognitionBasis))+'</small><small>'+date(entry.incurredAt)+' · '+esc(entry.quantity||"—")+' '+esc(entry.quantityUnit||"")+'</small><small>'+esc(entry.evidenceStatus||"declarado")+' · '+esc(entry.sourceType||"manual")+'</small></div><span class="pill">'+(entry.entryType==="reversal"?"Reversión":"Costo")+'</span></article>').join("");
 const capture=canCaptureCosts?'<section class="panel"><header><div><span class="eyebrow">CAPTURA DE COSTO</span><h2>Registrar un consumo o servicio</h2><p class="muted">No registres una compra, recepción de inventario o pago como costo productivo. Registra el recurso cuando se consume o el servicio cuando se recibe.</p></div></header><form id="agro-cost-entry-form" class="device-form"><div class="form-grid"><label>Dominio<select name="domain" id="agro-cost-domain"><option value="crop">Agrícola</option><option value="livestock">Pecuario</option><option value="shared">Compartido</option><option value="postharvest">Poscosecha</option></select></label><label>Concepto<select name="costCode" id="agro-cost-code">'+agroCostCodeOptionsMarkup("crop")+'</select></label></div><div class="form-grid"><label>Base del registro<select name="recordBasis"><option value="actual">Real incurrido</option><option value="estimated">Estimado</option><option value="budget">Presupuesto</option><option value="forecast">Pronóstico</option></select></label><label>Reconocimiento<select name="recognitionBasis"><option value="consumed_input">Insumo consumido</option><option value="service_received">Servicio recibido</option><option value="capital_service">Servicio de capital</option><option value="imputed_labor">Trabajo propio / familiar</option><option value="opportunity_cost">Costo de oportunidad</option><option value="financing_cost">Costo financiero</option></select></label></div><div class="form-grid"><label>Fecha efectiva<input name="incurredAt" type="datetime-local" required></label><label>Importe (MXN)<input name="amountMxn" type="number" min="0.01" max="90071992547409.91" step="0.01" inputmode="decimal" required></label></div><div class="form-grid"><label>Cantidad (opcional)<input name="quantity" type="number" min="0.000001" step="0.00000001" inputmode="decimal"></label><label>Unidad<select name="quantityUnit"><option value="">Sin cantidad</option><option value="kg">Kilogramos</option><option value="g">Gramos</option><option value="t">Toneladas métricas</option><option value="l">Litros</option><option value="m3">Metros cúbicos</option><option value="ha">Hectáreas</option><option value="m2">Metros cuadrados</option><option value="h">Horas</option><option value="day">Días</option><option value="animal_day">Animal-día</option><option value="kWh">kWh</option><option value="unit">Unidades</option><option value="piece">Piezas</option><option value="sack">Sacos</option><option value="bale">Pacas</option><option value="box">Cajas</option><option value="head">Cabezas</option></select></label></div><div class="form-grid"><label>Tipo de evidencia<select name="evidenceType"><option value="invoice">Factura</option><option value="receipt">Recibo</option><option value="work_log">Bitácora de trabajo</option><option value="measurement">Medición</option><option value="other">Otra evidencia</option></select></label><label>Folio o referencia<input name="evidenceRef" maxlength="240" placeholder="Folio del documento o bitácora"></label></div><label>Método de evidencia<input name="evidenceMethod" maxlength="180" placeholder="Bitácora, báscula, recibo, cálculo documentado"></label><input type="hidden" name="idempotencyKey" value=""><button class="button primary" type="submit">Guardar costo →</button><p class="muted">Trabajo familiar o imputado es costo económico, no salida de efectivo. Los presupuestos y pronósticos no se mezclan con costos reales. Una evidencia marcada como documentada requiere folio o referencia.</p></form></section>':"";
 return heading("AGRO / CONTROL ECONÓMICO","Costos productivos","Captura costos por evento y conserva separados consumo, servicio, inventario y pago.",'<button class="button secondary" data-action="refresh">↻ Actualizar</button>')+
  '<section class="stats">'+stat("Registros",costEntries.length,"Fuentes de costo en esta sucursal","▧")+stat("Reales",costEntries.filter(x=>x.recordBasis==="actual"&&x.entryType!=="reversal").length,"Consumos o servicios incurridos","●")+stat("Estimados",costEntries.filter(x=>x.recordBasis==="estimated"&&x.entryType!=="reversal").length,"No son costo real verificado","◇")+stat("Reversiones",costEntries.filter(x=>x.entryType==="reversal").length,"Correcciones append-only","↶")+'</section>'+
  capture+
  '<section class="panel"><header><div><span class="eyebrow">LEDGER POR ORGANIZACIÓN / SUCURSAL</span><h2>Registro de costos</h2><p class="muted">Cada fila conserva fecha, concepto, unidad, base y referencia de origen. La asignación a ciclo/lote/hato corresponde a roles autorizados.</p></div><b>'+costEntries.length+'</b></header><div class="panel-list">'+(rows||'<p class="empty">Todavía no hay costos registrados en esta sucursal.</p>')+'</div></section>';
}


const agroInputCategoryOptions=Object.freeze([
 ["seed","Semillas"],["fertilizer","Fertilizantes"],["crop_protection","Protección fitosanitaria"],
 ["feed","Alimento animal"],["veterinary_medicine","Medicamentos veterinarios"],
 ["veterinary_supply","Suministros veterinarios"],["packaging","Empaque"],["substrate","Sustratos"],
 ["fuel","Combustible"],["other","Otros insumos"]
]);
const agroInputCategoryLabel=value=>agroInputCategoryOptions.find(x=>x[0]===value)?.[1]||value;
function renderAgroInputsWorkspace({items=[],lots=[],targets=[],movements=[],reversedMovementIds=[],canManage=false,canIssue=false,canAdjust=false,canQuarantine=false}={}){
 const itemOptions=items.filter(x=>x.status==="active").map(x=>'<option value="'+esc(x.inputItemId)+'">'+esc(x.name)+' · '+esc(agroInputCategoryLabel(x.inputCategory))+' ('+esc(x.baseUnit)+')</option>').join("");
 const targetOptions=targets.map(x=>'<option value="'+esc(x.targetType+"::"+x.id)+'">'+esc(x.targetType.replaceAll("_"," "))+' · '+esc(x.label)+'</option>').join("");
 const cards=lots.map(lot=>{
  const status=({available:"Disponible",quarantined:"En cuarentena",blocked:"Bloqueado",recalled:"Retirado",disposed:"Dispuesto"})[lot.status]||lot.status;
  const waste=canAdjust?'<form class="device-form agro-input-waste-form" data-input-lot-id="'+esc(lot.inputLotId)+'"><label>Merma / desperdicio<input name="quantity" type="number" min="0.000001" step="0.00000001" max="'+esc(lot.quantityAvailable)+'" required></label><label>Motivo<input name="reason" maxlength="500" required placeholder="Caducidad, derrame, deterioro…"></label><input type="hidden" name="idempotencyKey" value=""><button class="button secondary" type="submit">Registrar pérdida</button></form>':"";
  const adjust=canAdjust?'<form class="device-form agro-input-adjust-form" data-input-lot-id="'+esc(lot.inputLotId)+'"><div class="form-grid"><label>Tipo<select name="direction"><option value="in">Entrada de ajuste</option><option value="out">Salida de ajuste</option></select></label><label>Cantidad<input name="quantity" type="number" min="0.000001" step="0.00000001" required></label></div><label>Valor del ajuste de entrada (unidades menores; solo entrada)<input name="valueMinor" type="number" min="0" step="1" placeholder="Importe documentado"></label><label>Motivo<input name="reason" maxlength="500" required></label><input type="hidden" name="idempotencyKey" value=""><button class="button secondary" type="submit">Registrar ajuste</button></form>':"";
  const statusForm=canQuarantine?'<form class="device-form agro-input-status-form" data-input-lot-id="'+esc(lot.inputLotId)+'"><div class="form-grid"><label>Nuevo estado<select name="status"><option value="quarantined">Cuarentena</option><option value="blocked">Bloqueado</option><option value="recalled">Retirado / recall</option><option value="disposed">Dispuesto</option><option value="available">Liberar a disponible</option></select></label><label>Motivo<input name="reason" maxlength="500" required></label></div><div class="form-grid"><label>Tipo de evidencia<select name="evidenceType"><option value="">Sin documento adjunto</option><option value="invoice">Factura</option><option value="receipt">Recepción</option><option value="laboratory_report">Análisis de laboratorio</option><option value="certificate">Certificado</option><option value="photo_reference">Referencia fotográfica</option><option value="other">Otro</option></select></label><label>Referencia de evidencia<input name="evidenceReference" maxlength="240"></label></div><input type="hidden" name="idempotencyKey" value=""><button class="button secondary" type="submit">Actualizar estado</button></form>':"";
  return '<article class="list-card agro-input-lot-card"><div><strong>'+esc(lot.lotCode)+' · '+esc(lot.supplierLotCode||"Sin lote proveedor")+'</strong><small>'+esc(lot.itemName||items.find(x=>x.inputItemId===lot.inputItemId)?.name||"Insumo")+' · '+esc(lot.baseUnit)+' · '+esc(status)+'</small><small>Disponible: '+esc(lot.quantityAvailable)+' · Valor remanente: '+money(lot.valueAvailableMinor,lot.currency)+' · Caduca: '+date(lot.expiresOn)+'</small><small>Recibido: '+date(lot.receivedAt)+' · Área: '+esc(lot.storageArea||"No indicada")+'</small></div><div class="panel-list">'+waste+adjust+statusForm+'</div></article>';
 }).join("");
 const createForm=canManage?'<section class="panel"><header><div><span class="eyebrow">CATÁLOGO DE INSUMOS</span><h2>Registrar artículo</h2><p class="muted">Unidad base fija por artículo. No se convierten dimensiones distintas.</p></div></header><form id="agro-input-item-form" class="device-form"><div class="form-grid"><label>Código<input name="itemCode" maxlength="80" required placeholder="FERT-NPK-001"></label><label>Nombre<input name="name" maxlength="180" required></label></div><div class="form-grid"><label>Dominio<select name="domain"><option value="crop">Agrícola</option><option value="livestock">Pecuario</option><option value="shared">Compartido</option></select></label><label>Tipo<select name="inputCategory">'+agroInputCategoryOptions.map(x=>'<option value="'+x[0]+'">'+x[1]+'</option>').join("")+'</select></label></div><div class="form-grid"><label>Unidad base<select name="baseUnit"><option value="kg">Kilogramo</option><option value="g">Gramo</option><option value="l">Litro</option><option value="ml">Mililitro</option><option value="unit">Unidad</option></select></label><label>Selección de salida<select name="issuePolicy"><option value="fifo">FIFO · primero en entrar</option><option value="fefo">FEFO · vence primero</option></select></label></div><div class="form-grid"><label>¿Requiere lote de proveedor?<select name="requiresSupplierBatch"><option value="true">Sí</option><option value="false">No</option></select></label><label>¿Requiere caducidad?<select name="expiryRequired"><option value="false">No</option><option value="true">Sí</option></select></label></div><div class="form-grid"><label>Almacenamiento<select name="storageClass"><option value="ambient">Ambiente</option><option value="dry">Seco</option><option value="cool">Fresco</option><option value="cold">Refrigerado</option><option value="frozen">Congelado</option><option value="hazardous">Peligroso</option><option value="segregated">Segregado</option><option value="other">Otro</option></select></label><label>Ingrediente activo (opcional)<input name="activeIngredient" maxlength="180"></label></div><label>Formulación / grado / variedad (opcional)<input name="formulation" maxlength="120"></label><label>Referencia de registro (declarada)<input name="productRegistrationReference" maxlength="120" placeholder="No se autentica automáticamente"></label><button class="button primary" type="submit">Crear artículo →</button></form></section>':"";
 const consume=canIssue?'<section class="panel"><header><div><span class="eyebrow">CONSUMO PRODUCTIVO</span><h2>Aplicar insumo a producción</h2><p class="muted">Selecciona destino y cantidad. FIFO/FEFO se aplica al saldo elegible; el consumo genera costo y asignación en la misma operación.</p></div></header><form id="agro-input-consume-form" class="device-form"><div class="form-grid"><label>Insumo<select name="inputItemId" required>'+itemOptions+'</select></label><label>Cantidad en unidad base<input name="quantity" type="number" min="0.000001" step="0.00000001" required></label></div><div class="form-grid"><label>Destino productivo<select name="target" required>'+targetOptions+'</select></label><label>Lote específico (opcional)<select name="inputLotId"><option value="">Automático según FIFO/FEFO</option>'+lots.filter(x=>Number(x.quantityAvailable)>0&&x.status==="available").map(x=>'<option value="'+esc(x.inputLotId)+'">'+esc(x.lotCode)+' · '+esc(x.quantityAvailable)+' '+esc(x.baseUnit)+'</option>').join("")+'</select></label></div><label>Nota / actividad<input name="note" maxlength="500" placeholder="Aplicación, parcela, corral o actividad"></label><input type="hidden" name="idempotencyKey" value=""><button class="button primary" type="submit">Registrar consumo →</button></form></section>':"";
 return heading("AGRO / INVENTARIO","Insumos y almacén","Lotes de proveedor, existencias, caducidad, consumo y trazabilidad sin mezclar el inventario genérico de recetas.",'<button class="button secondary" data-action="refresh">↻ Actualizar</button>')+
  '<section class="stats">'+stat("Artículos",items.length,"Catálogo de insumos Agro","▦")+stat("Lotes",lots.length,"Recepciones trazables","▧")+stat("Disponibles",lots.filter(x=>x.status==="available"&&Number(x.quantityAvailable)>0).length,"Lotes utilizables","●")+stat("Bloqueados",lots.filter(x=>x.status!=="available").length,"Cuarentena, recall o bloqueo","◇")+'</section>'+
  createForm+consume+
  '<section class="panel"><header><div><span class="eyebrow">EXISTENCIAS POR LOTE</span><h2>Almacén de insumos</h2><p class="muted">Las recepciones aceptadas crean lotes desde Compras. Los lotes vencidos o bloqueados no se pueden consumir.</p></div><b>'+lots.length+'</b></header><div class="panel-list">'+(cards||'<p class="empty">Sin lotes registrados. Vincula un SKU de proveedor con un artículo Agro y realiza una recepción.</p>')+'</div></section>'+
  '<section class="panel"><header><div><span class="eyebrow">KARDEX INMUTABLE</span><h2>Movimientos recientes</h2><p class="muted">Cada consumo, pérdida, ajuste o reversión conserva su evento de origen.</p></div><b>'+movements.length+'</b></header><div class="panel-list">'+(movements.map(m=>{
    const type=({receipt:"Recepción",consumption:"Consumo productivo",waste:"Merma de almacén",adjustment_in:"Ajuste de entrada",adjustment_out:"Ajuste de salida",reversal:"Reversión de consumo"})[m.movementType]||m.movementType;
    const reversed=reversedMovementIds.includes(m.movementId);
    const reversalForm=canAdjust&&m.movementType==="consumption"&&!reversed?'<form class="device-form agro-input-reversal-form" data-movement-id="'+esc(m.movementId)+'"><label>Motivo de reversión<input name="reason" maxlength="500" required placeholder="Aplicación cancelada o captura errónea"></label><input type="hidden" name="idempotencyKey" value=""><button class="button secondary danger" type="submit">Revertir consumo y costo</button></form>':"";
    return '<article class="list-card"><div><strong>'+esc(type)+' · '+esc(m.itemName)+' · '+esc(m.lotCode)+'</strong><small>'+esc(m.quantityDelta)+' · '+esc(m.currency)+' · '+date(m.occurredAt)+' · '+esc(m.targetType||"Almacén")+'</small><small>'+esc(m.referenceNote||"")+(reversed?" · Revertido":"")+'</small></div>'+reversalForm+'</article>';
  }).join("")||'<p class="empty">Aún no hay movimientos.</p>')+'</div></section>';
}
async function loadAgroInputsTab(page){
 if(!canReadAgroInputs()){page.innerHTML=heading("ACCESO RESTRINGIDO","Insumos y almacén","Tu membresía no tiene permiso para consultar este almacén.");return;}
 const permissions=new Set(state.scope?.permissions||[]);
 const [items,lotData,movementData,targets]=await Promise.all([
  api("/api/agro/network/inputs"),
  api("/api/agro/network/inputs/lots"),
  api("/api/agro/network/inputs/movements"),
  permissions.has("agro.inventory.issue")?api("/api/agro/network/inputs/targets"):Promise.resolve({targets:[]})
 ]);
 const lots=lotData.lots||[];
 page.innerHTML=renderAgroInputsWorkspace({items:items.items||[],lots,targets:targets.targets||[],movements:movementData.movements||[],reversedMovementIds:movementData.reversedMovementIds||[],canManage:permissions.has("agro.inventory.item.manage"),canIssue:permissions.has("agro.inventory.issue"),canAdjust:permissions.has("agro.inventory.adjust"),canQuarantine:permissions.has("agro.inventory.quarantine")});
 $("#updated-at").textContent="Inventario Agro · "+new Date().toLocaleTimeString("es-MX",{hour:"2-digit",minute:"2-digit"});
}

function renderAgroEconomicPage(data){
 const indicators=data.indicators||[],quotes=data.marketQuotes||[];
 const sources=[...new Set([...indicators.map(x=>x.source_code),...quotes.map(x=>x.source_code)].filter(Boolean))];
 const fmtMoney=value=>value===null||value===undefined?"—":new Intl.NumberFormat("es-MX",{style:"currency",currency:"MXN",maximumFractionDigits:2}).format(Number(value));
 const indicatorRows=indicators.map(row=>{
  const search=[row.indicator_name,row.indicator_code,row.source_name,row.geography_label,row.source_code].join(" ").toLocaleLowerCase("es-MX");
  return '<tr data-economic-row data-source="'+esc(row.source_code)+'" data-search="'+esc(search)+'"><td><strong>'+esc(row.indicator_name||row.indicator_code)+'</strong><small>'+esc(row.indicator_code)+' · '+esc(row.geography_label||row.geography_code)+'</small></td><td>'+esc(row.value)+' '+esc(row.unit)+'</td><td>'+esc(row.variation_basis||"Nivel")+'</td><td>'+periodDate(row.period_end)+'</td><td>'+esc(row.source_name||row.source_code)+'</td></tr>';
 }).join("");
 const quoteRows=quotes.map(row=>{
  const search=[row.product_name,row.market_name,row.origin,row.quality_grade,row.presentation,row.source_name].join(" ").toLocaleLowerCase("es-MX");
  const normalized=row.normalized_mode_per_kg===null||row.normalized_mode_per_kg===undefined?"No disponible":fmtMoney(row.normalized_mode_per_kg)+"/kg";
  return '<tr data-economic-row data-source="'+esc(row.source_code)+'" data-search="'+esc(search)+'"><td><strong>'+esc(row.product_name)+'</strong><small>'+esc(row.market_name)+' · '+esc(row.origin||"Origen no especificado")+'</small></td><td>'+periodDate(row.observed_on)+'</td><td>'+fmtMoney(row.price_min)+' – '+fmtMoney(row.price_max)+' / '+esc(row.presentation_unit||"presentación")+'</td><td>'+esc(row.presentation_quantity)+" "+esc(row.presentation_unit)+' · '+esc(row.presentation)+'</td><td>'+normalized+'</td><td>'+esc(row.source_name||row.source_code)+'</td></tr>';
 }).join("");
 const sourceOptions=['<option value="all">Todas las fuentes</option>',...sources.map(source=>'<option value="'+esc(source)+'">'+esc(source)+'</option>')].join("");
 const quoteLatest=data.asOf?.latestWholesaleQuoteDate||null;
 const indicatorLatest=data.asOf?.latestOfficialIndicatorPeriod||null;
 return heading("AGRO / INTELIGENCIA ECONÓMICA","Precios y señales de mercado","Indicadores oficiales y cotizaciones mayoristas consultadas desde el runtime autenticado. Cada observación conserva fuente, periodo, cobertura y unidad.",'<button class="button secondary" data-action="refresh">↻ Actualizar datos</button>')+
  '<section class="stats">'+
   stat("Indicadores",indicators.length,"Últimas observaciones por serie","◇")+
   stat("Cotizaciones SNIIM",quotes.length,"Última fecha "+periodDate(quoteLatest),"◎")+
   stat("Corte de indicadores",periodDate(indicatorLatest),"No equivale a tiempo real","◷")+
   stat("Cobertura consultada",esc(data.geographyCode||"MX-QRO"),"Geografía de consulta","⌖")+
  '</section>'+
  '<section class="panel"><header><div><span class="eyebrow">EXPLORADOR DE FUENTES</span><h2>Buscar observaciones</h2><p class="muted">Filtra por producto, indicador, mercado o fuente; los datos originales no se alteran.</p></div><span class="pill">LECTURA AUTENTICADA</span></header>'+
   '<div class="form-grid"><label>Producto o indicador<input id="agro-economic-search" type="search" placeholder="Ej. maíz, leche, INPP, Querétaro"></label><label>Fuente<select id="agro-economic-source">'+sourceOptions+'</select></label></div>'+
  '</section>'+
  '<section class="panel"><header><div><span class="eyebrow">01 / INDICADORES OFICIALES</span><h2>Producción y señales de precios</h2><p class="muted">Series SIAP / INEGI por geografía, periodo, base de variación y unidad.</p></div><b>'+indicators.length+'</b></header>'+
   '<div class="table-wrap"><table><thead><tr><th>Indicador / cobertura</th><th>Valor</th><th>Base</th><th>Periodo</th><th>Fuente</th></tr></thead><tbody>'+(indicatorRows||'<tr><td colspan="5" class="empty">No hay observaciones oficiales para esta geografía.</td></tr>')+'</tbody></table></div>'+
  '</section>'+
  '<section class="panel"><header><div><span class="eyebrow">02 / COTIZACIONES DE MERCADO</span><h2>Precios observados y presentaciones</h2><p class="muted">SNIIM conserva mercado, origen, calidad, presentación y fecha; la conversión a kg es una normalización aritmética.</p></div><b>'+quotes.length+'</b></header>'+
   '<div class="table-wrap"><table><thead><tr><th>Producto / mercado</th><th>Fecha</th><th>Rango publicado</th><th>Presentación</th><th>Referencia por kg</th><th>Fuente</th></tr></thead><tbody>'+(quoteRows||'<tr><td colspan="6" class="empty">No hay cotizaciones para Querétaro en el corte disponible. No se inventa un precio.</td></tr>')+'</tbody></table></div>'+
  '</section>'+
  '<section class="panel"><header><div><span class="eyebrow">03 / CÓMO USAR LOS DATOS</span><h2>No son todos el mismo precio</h2></div></header><div class="panel-list">'+
   '<p class="muted"><strong>SIAP · precio medio rural:</strong> referencia estadística de productor, con periodo y unidad declarados. No sustituye una oferta negociada por lote.</p>'+
   '<p class="muted"><strong>INPP:</strong> variación de precios al productor en agregados estadísticos; no es una cotización individual de parcela.</p>'+
   '<p class="muted"><strong>INPC:</strong> precios al consumidor, no el ingreso que recibe el productor.</p>'+
   '<p class="muted"><strong>SNIIM:</strong> precio mayorista por mercado y presentación. No es automáticamente precio en origen; descuenta flete, selección, empaque, mermas, comisión y tiempos antes de comparar.</p>'+
   '<p class="muted">Generado: '+date(data.generatedAt)+' · Periodo oficial más reciente: '+periodDate(indicatorLatest)+' · Cotización mayorista más reciente: '+periodDate(quoteLatest)+'.</p>'+
  '</div></section>';
}

function filterAgroEconomicRows(){
 const query=($("#agro-economic-search")?.value||"").trim().toLocaleLowerCase("es-MX");
 const source=$("#agro-economic-source")?.value||"all";
 $("#page [data-economic-row]").forEach(row=>{
  const matchesText=!query||row.dataset.search.includes(query);
  const matchesSource=source==="all"||row.dataset.source===source;
  row.hidden=!(matchesText&&matchesSource);
 });
}



function producerQueueStatusLabel(status){
 return ({received:"Recibida",reviewed:"En revisión",contacted:"Ya te contactamos",completed:"Atendida",referred:"Canalizada",closed:"Cerrada"}[status]||status);
}
function producerIntakeDetails(payload){
 const labels={product:"Producto",quantity:"Cantidad",unit:"Unidad",municipality:"Municipio",state:"Estado",observedOn:"Fecha",notes:"Comentarios",originMunicipality:"Municipio de salida",originState:"Estado de salida",destinationMunicipality:"Municipio de destino",destinationState:"Estado de destino",neededOn:"Fecha necesaria",topic:"Tema",details:"Detalle"};
 if(!payload||typeof payload!=="object"||Array.isArray(payload))return "";
 return Object.entries(payload).filter(([,value])=>value!==null&&value!==undefined&&value!=="").map(([key,value])=>
  '<div class="queue-detail"><span>'+esc(labels[key]||key)+'</span><strong>'+esc(typeof value==="object"?JSON.stringify(value):String(value))+'</strong></div>'
 ).join("");
}
function renderProducerIntakeCard(item){
 const types={sale_request:"Solicitud para vender",production_record:"Registro de producción",transport_request:"Solicitud de transporte",support_request:"Solicitud de ayuda"};
 const next=nextFieldIntakeStatuses(item.status);
 const action=next.length?'<form class="device-form producer-intake-event-form" data-intake-id="'+esc(item.intakeId)+'"><input type="hidden" name="status" value="'+esc(next[0])+'"><label>Mensaje para el productor · opcional<textarea name="publicMessage" maxlength="500" rows="2" placeholder="Explica qué sigue o qué información necesitas. Este mensaje será visible para el productor."></textarea></label><button class="button primary" type="submit">Avanzar a '+esc(producerQueueStatusLabel(next[0]))+' →</button></form>':'<p class="muted">Esta solicitud ya fue atendida.</p>';
 return '<article class="panel queue-card"><header><div><span class="eyebrow">SOLICITUD · '+esc(types[item.intakeType]||item.intakeType)+'</span><h3>'+esc(item.payload?.product||item.payload?.topic||types[item.intakeType]||"Solicitud de productor")+'</h3><p class="muted">'+esc(item.createdByName||"Productor")+' · '+esc(item.createdByEmail||"")+' · '+date(item.createdAt)+'</p></div><span class="status '+esc(item.status)+'">'+esc(producerQueueStatusLabel(item.status))+'</span></header><div class="queue-details">'+producerIntakeDetails(item.payload)+'</div>'+(item.latestPublicMessage?'<blockquote class="queue-public-message"><span>Último mensaje enviado</span>'+esc(item.latestPublicMessage)+'</blockquote>':'')+action+'</article>';
}
function renderProducerSignalCard(item){
 const next=nextProducerSignalStatuses(item.status);
 const statusControl=next.length===1?'<input type="hidden" name="status" value="'+esc(next[0])+'">':'<label>Próximo estado<select name="status">'+next.map(value=>'<option value="'+esc(value)+'">'+esc(producerQueueStatusLabel(value))+'</option>').join("")+'</select></label>';
 const restricted=item.privacyMode==="restricted"||item.safetySensitive===true;
 const followUp=item.followUpEmail?'<div class="queue-detail"><span>Correo autorizado para seguimiento</span><strong>'+esc(item.followUpEmail)+'</strong></div>':"";
 const action=next.length?'<form class="device-form producer-signal-event-form" data-signal-id="'+esc(item.signalId)+'">'+statusControl+'<label>Mensaje para el productor · opcional<textarea name="publicMessage" maxlength="500" rows="2" placeholder="Indica el siguiente paso o la canalización realizada. Este mensaje será visible para el productor."></textarea></label><button class="button primary" type="submit">Guardar seguimiento →</button></form>':'<p class="muted">Este reporte está cerrado.</p>';
 return '<article class="panel queue-card"><header><div><span class="eyebrow">REPORTE DE PRODUCTOR · '+esc(item.domain||"otro")+'</span><h3>'+esc(item.summary||"Reporte")+'</h3><p class="muted">'+esc(item.stateCode||"")+' · '+esc(item.municipality||"Municipio no indicado")+' · '+date(item.reportedAt||item.createdAt)+'</p></div><span class="status '+esc(item.status)+'">'+esc(producerQueueStatusLabel(item.status))+'</span></header>'+(restricted?'<p class="queue-restricted"><strong>Reporte restringido.</strong> Este contenido solo es visible porque tu cuenta tiene permiso de acceso sensible. No lo compartas fuera del equipo autorizado.</p>':'')+'<div class="queue-details">'+
  '<div class="queue-detail"><span>Situación</span><strong>'+esc(item.issueCode||"—")+'</strong></div>'+
  '<div class="queue-detail"><span>Producto</span><strong>'+esc(item.product||"No indicado")+'</strong></div>'+
  '<div class="queue-detail"><span>Etapa</span><strong>'+esc(item.productionStage||"No indicada")+'</strong></div>'+
  '<div class="queue-detail"><span>Apoyo solicitado</span><strong>'+esc(item.requestedSupport||"No especificado")+'</strong></div>'+followUp+'</div>'+
  '<div class="queue-narrative"><span>Lo que reportó el productor</span><p>'+esc(item.narrative||"Sin detalle adicional.")+'</p></div>'+
  (item.latestPublicMessage?'<blockquote class="queue-public-message"><span>Último mensaje enviado</span>'+esc(item.latestPublicMessage)+'</blockquote>':'')+action+'</article>';
}
function renderProducerQueue({intakes=[],signals=[]}){
 const isIntakes=state.producerQueueKind!=="signals";
 const openIntakes=intakes.filter(item=>item.status!=="completed").length;
 const openSignals=signals.filter(item=>item.status!=="closed").length;
 const content=isIntakes
  ?(intakes.map(renderProducerIntakeCard).join("")||'<div class="panel"><p class="empty">Todavía no hay solicitudes de productores en esta sucursal.</p></div>')
  :(signals.map(renderProducerSignalCard).join("")||'<div class="panel"><p class="empty">No hay reportes disponibles para tu nivel de acceso en esta sucursal.</p><p class="muted">Los reportes marcados como restringidos solo se muestran a cuentas con permiso sensible del propietario.</p></div>');
 return heading("AGRO / ATENCIÓN","Atención a productores","Revisa solicitudes, registra el seguimiento y envía mensajes que el productor podrá consultar desde su cuenta.")
  +'<section class="dash-stats">'+dashboardStat("Solicitudes abiertas",openIntakes,"Venta, producción, transporte y apoyo","↗")+dashboardStat("Reportes abiertos",openSignals,"Evidencia privada de problemas del campo","◉")+dashboardStat("En esta sucursal",intakes.length+signals.length,"Registros accesibles para tu rol","▦")+'</section>'
  +'<div class="queue-switch"><button class="button '+(isIntakes?"primary":"secondary")+'" data-queue-kind="intakes" type="button">Solicitudes guiadas · '+intakes.length+'</button><button class="button '+(!isIntakes?"primary":"secondary")+'" data-queue-kind="signals" type="button">Reportes del campo · '+signals.length+'</button></div>'
  +'<section class="queue-list">'+content+'</section>'
  +'<p class="muted queue-privacy-note">Los cambios se guardan como eventos inmutables. Cada mensaje escrito aquí se muestra al productor en “Mis solicitudes” o “Mis reportes”. Los permisos y el aislamiento de la organización se validan en el servidor y en PostgreSQL.</p>';
}
async function loadProducerQueueTab(page){
 const [intakeData,signalData]=await Promise.all([api("/api/field/intakes"),api("/api/field/signals")]);
 page.innerHTML=renderProducerQueue({intakes:intakeData.intakes||[],signals:signalData.signals||[]});
 $("#updated-at").textContent="Atención a productores · "+date(new Date().toISOString());
}


async function loadProcurementTab(page){
 const canReadAll=state.scope?.permissions?.includes("procurement.read")===true;
 const canReadAssigned=state.scope?.permissions?.includes("procurement.assigned.read")===true;
 const canReceiveAgro=state.scope?.permissions?.includes("agro.inventory.receive")===true;
 const procurementModuleAvailable=state.enabledModules.includes("procurement");
 const agroReceivingModuleAvailable=canReceiveAgro&&!canReadAll&&!canReadAssigned&&state.enabledModules.includes("agro_production");
 if((!procurementModuleAvailable&&!agroReceivingModuleAvailable)||(!canReadAll&&!canReadAssigned&&!canReceiveAgro)){
  page.innerHTML=heading("ACCESO RESTRINGIDO","Compras no habilitadas","Tu cuenta no tiene acceso a las órdenes de compra de esta organización.");
  return;
 }
 const canManageAgroLinks=canReadAll&&state.scope.permissions.includes("procurement.manage")&&state.scope.permissions.includes("agro.inventory.item.manage")&&state.enabledModules.includes("agro_production");
 const [supplierData,orderData,inputData]=await Promise.all([
  canReadAll?api("/api/economic/suppliers"):Promise.resolve({suppliers:[]}),
  api("/api/economic/purchase-orders"),
  canManageAgroLinks?api("/api/agro/network/inputs"):Promise.resolve({items:[]})
 ]);
 const suppliers=supplierData.suppliers||[];
 const supplierItemLists=canReadAll?await Promise.all(suppliers.slice(0,100).map(async supplier=>{
  try{
   const response=await api("/api/economic/suppliers/"+encodeURIComponent(supplier.supplierId)+"/items");
   return (response.items||[]).map(item=>({...item,supplierId:supplier.supplierId,supplierName:supplier.displayName}));
  }catch{return [];}
 })):[]; 
 const supplierItems=supplierItemLists.flat();
 const agroInputItems=inputData.items||[];
 const orders=orderData.purchaseOrders||[];
 let selectedOrder=null;
 if(state.selectedPurchaseOrderId){
  const match=orders.find(item=>item.purchaseOrderId===state.selectedPurchaseOrderId);
  if(match){
   const detail=await api("/api/economic/purchase-orders/"+encodeURIComponent(state.selectedPurchaseOrderId));
   selectedOrder={...detail.purchaseOrder,supplierName:match.supplierName};
  }else state.selectedPurchaseOrderId="";
 }
 const {renderProcurementView}=await import("./business-operations.mjs");
 page.innerHTML=renderProcurementView({
  suppliers, supplierItems, agroInputItems, orders, selectedOrder,
  canManageAgroLinks,
  canManage:canReadAll&&state.scope.permissions.includes("procurement.manage"),
  canCreateOrder:state.scope.permissions.includes("procurement.manage")||state.scope.permissions.includes("procurement.order.create"),
  canSubmitOrder:state.scope.permissions.includes("procurement.manage")||state.scope.permissions.includes("procurement.order.submit"),
  canApproveOrder:state.scope.permissions.includes("procurement.manage")||state.scope.permissions.includes("procurement.order.approve"),
  canIssueOrder:state.scope.permissions.includes("procurement.manage"),
  canCancelOrder:state.scope.permissions.includes("procurement.manage"),
  canReceiveOrder:state.scope.permissions.includes("procurement.manage")||canReceiveAgro,
  canManageSuppliers:state.scope.permissions.includes("procurement.manage")
 });
 $("#updated-at").textContent="Compras · "+date(new Date().toISOString());
}

async function loadLogisticsTab(page){
 const canReadAll=state.scope?.permissions?.includes("logistics.read")===true;
 const canReadAssigned=state.scope?.permissions?.includes("logistics.assigned.read")===true;
 const canCarriers=state.enabledModules.includes("carrier_network")&&canReadAll;
 const canRoutes=state.enabledModules.includes("logistics_dispatch");
 if((!state.enabledModules.includes("carrier_network")&&!canRoutes)||(!canReadAll&&!canReadAssigned)){
  page.innerHTML=heading("ACCESO RESTRINGIDO","Logística no habilitada","Tu cuenta no tiene acceso a rutas o envíos de esta organización.");
  return;
 }
 const [carrierData,routeData,shipmentData]=await Promise.all([
  canCarriers?api("/api/economic/carriers"):Promise.resolve({carriers:[]}),
  canRoutes?api("/api/economic/routes"):Promise.resolve({routes:[]}),
  canRoutes?api("/api/economic/shipments"):Promise.resolve({shipments:[]})
 ]);
 const routes=routeData.routes||[];
 const selectedRoute=canRoutes?routes.find(item=>item.routeId===state.selectedRouteId)||null:null;
 let stops=[];
 if(selectedRoute)stops=(await api("/api/economic/routes/"+encodeURIComponent(selectedRoute.routeId)+"/stops")).stops||[];
 if(state.selectedRouteId&&!selectedRoute)state.selectedRouteId="";
 const {renderLogisticsView}=await import("./business-operations.mjs");
 page.innerHTML=renderLogisticsView({
  carriers:carrierData.carriers||[],routes,shipments:shipmentData.shipments||[],selectedRoute,stops,
  canManage:canReadAll&&state.scope.permissions.includes("logistics.manage"),canCarriers,canRoutes
 });
 $("#updated-at").textContent="Logística · "+date(new Date().toISOString());
}

async function loadFinanceTab(page){
 if(!state.enabledModules.includes("finance_cash_payments")||!state.scope?.permissions?.includes("finance.read")){
  page.innerHTML=heading("ACCESO RESTRINGIDO","Finanzas no habilitado","El perfil o los permisos de esta organización no incluyen pagos.");
  return;
 }
 const canReadProcurement=state.enabledModules.includes("procurement")&&state.scope.permissions.includes("procurement.read");
 const canReadB2B=state.enabledModules.includes("agro_marketplace")&&state.scope.permissions.includes("b2b.read");
 const [paymentData,reconciliationData,purchaseData,orderData]=await Promise.all([
  api("/api/economic/payments"),
  api("/api/economic/reconciliations"),
  canReadProcurement?api("/api/economic/purchase-orders"):Promise.resolve({purchaseOrders:[]}),
  canReadB2B?api("/api/economic/marketplace/orders"):Promise.resolve({orders:[]})
 ]);
 const {renderFinanceView}=await import("./business-operations.mjs");
 page.innerHTML=renderFinanceView({
  payments:paymentData.payments||[],
  reconciliations:reconciliationData.reconciliations||[],
  purchaseOrders:purchaseData.purchaseOrders||[],
  marketplaceOrders:orderData.orders||[],
  currentTenantId:state.scope.tenantId,
  canManage:state.scope.permissions.includes("finance.manage")
 });
 $("#updated-at").textContent="Finanzas · "+date(new Date().toISOString());
}

async function loadAgroCostsTab(page){
 if(!canReadAgroCosts()){
  page.innerHTML=heading("ACCESO RESTRINGIDO","Costos productivos","Tu membresía no tiene permiso para consultar este ledger.");
  return;
 }
 const canCaptureCosts=state.scope?.permissions?.includes("agro.cost.capture")===true;
 const data=await api("/api/agro/network/costs?limit=100");
 page.innerHTML=renderAgroCostsWorkspace({costEntries:data.costEntries||[],canCaptureCosts});
 $("#updated-at").textContent="Ledger de costos · "+new Date().toLocaleTimeString("es-MX",{hour:"2-digit",minute:"2-digit"});
}

async function loadAgroNetworkTab(page){
 const permissions=new Set(state.scope?.permissions||[]);
 const canProduce=state.enabledModules.includes("agro_production")&&permissions.has("operations.read"),canBuy=canReadAgroNetwork(),canDispatch=state.enabledModules.includes("logistics_dispatch")&&permissions.has("logistics.read");
 const canReadCosts=state.enabledModules.includes("agro_production")&&permissions.has("agro.cost.read");
 const canCaptureCosts=state.enabledModules.includes("agro_production")&&permissions.has("agro.cost.capture");
 const canAllocateCosts=state.enabledModules.includes("agro_production")&&permissions.has("agro.cost.allocate");
 const canReverseCosts=state.enabledModules.includes("agro_production")&&permissions.has("agro.cost.reverse");
 const [u,y,l,o,d,h,fulfillments,orders,shipments,costs]=await Promise.all([
  canProduce?api("/api/agro/network/production-units"):Promise.resolve({productionUnits:[]}),
  canProduce?api("/api/agro/network/cycles"):Promise.resolve({cycles:[]}),
  canProduce?api("/api/agro/network/lots"):Promise.resolve({lots:[]}),
  canBuy?api("/api/agro/network/offers?state=MX-QRO"):Promise.resolve({offers:[]}),
  canBuy?api("/api/agro/network/demand"):Promise.resolve({demands:[]}),
  canProduce?api("/api/agro/network/herds"):Promise.resolve({herds:[]}),
  canBuy?api("/api/agro/network/fulfillments"):Promise.resolve({fulfillments:[]}),
  canBuy?api("/api/economic/marketplace/orders"):Promise.resolve({orders:[]}),
  canDispatch?api("/api/economic/shipments"):Promise.resolve({shipments:[]}),
  canReadCosts?api("/api/agro/network/costs?limit=100"):Promise.resolve({costEntries:[]})
 ]);
 state.agroLots=l.lots||[];
 state.agroHerds=h.herds||[];
 page.innerHTML=renderAgroNetwork({units:u.productionUnits||[],cycles:y.cycles||[],lots:l.lots||[],offers:o.offers||[],demands:d.demands||[],herds:h.herds||[],fulfillments:fulfillments.fulfillments||[],orders:orders.orders||[],shipments:shipments.shipments||[],costEntries:costs.costEntries||[],canProduce,canBuy,canDispatch,canReadCosts,canCaptureCosts,canAllocateCosts,canReverseCosts});
 $("#updated-at").textContent="Red Agro · "+new Date().toLocaleTimeString("es-MX",{hour:"2-digit",minute:"2-digit"});
}

async function loadAssignedCasesTab(page){
 const data=await api("/api/problems/cases?limit=100");
 const cases=data.cases||[];
 let detail=null;
 if(state.selectedProblemCaseId){
  if(cases.some(item=>item.problemCaseId===state.selectedProblemCaseId)){
   detail=await api("/api/problems/cases/"+encodeURIComponent(state.selectedProblemCaseId));
  }else state.selectedProblemCaseId="";
 }
 const rows=cases.map(item=>'<tr><td><strong>'+esc(item.title)+'</strong><small>'+esc(item.problemCode)+' · '+esc(item.problemDomain)+'</small></td><td>'+esc(item.status)+'</td><td><span class="status '+(item.severity>=4?"cancelled":"received")+'">'+esc("Nivel "+item.severity)+'</span></td><td><button class="text-link" data-problem-case-open="'+esc(item.problemCaseId)+'">Abrir</button></td></tr>').join("");
 const current=detail?.case||null;
 const detailPanel=current?'<section class="panel"><header><div><span class="eyebrow">EXPEDIENTE ASIGNADO</span><h2>'+esc(current.title)+'</h2></div><span class="pill">'+esc(current.status)+'</span></header><p>'+esc(current.description)+'</p><div class="panel-list"><p class="muted">Código: '+esc(current.problemCode)+' · Dominio: '+esc(current.problemDomain)+' · Severidad: '+esc(current.severity)+'</p><p class="muted">Intervenciones: '+(detail.interventions||[]).length+' · Tareas: '+(detail.tasks||[]).length+' · Eventos: '+(detail.events||[]).length+'</p></div><div class="table-wrap"><table><thead><tr><th>Actividad</th><th>Estado</th><th>Fecha</th></tr></thead><tbody>'+((detail.events||[]).slice(0,20).map(event=>'<tr><td>'+esc(event.summary||event.eventType)+'</td><td>'+esc(event.outcome)+'</td><td>'+date(event.occurredAt)+'</td></tr>').join("")||'<tr><td colspan="3" class="empty">El expediente todavía no tiene eventos.</td></tr>')+'</tbody></table></div></section>':'';
 page.innerHTML=heading("CAMPO / CALIDAD","Casos asignados","Solo se muestran expedientes asignados a tu membresía activa.")+
  '<section class="panel"><header><div><span class="eyebrow">TU CARTERA</span><h2>Expedientes</h2></div><b>'+cases.length+'</b></header><div class="table-wrap"><table><thead><tr><th>Problema</th><th>Estado</th><th>Severidad</th><th></th></tr></thead><tbody>'+(rows||'<tr><td colspan="4" class="empty">No tienes expedientes asignados vigentes.</td></tr>')+'</tbody></table></div></section>'+detailPanel;
 $("#updated-at").textContent="Casos asignados · "+date(new Date().toISOString());
}

async function loadTab(){
 if(state.flowUnmount){state.flowUnmount();state.flowUnmount=null;}
 const page=$("#page");if(!page)return;page.innerHTML='<div class="loading"><span class="spinner"></span> Actualizando datos…</div>';
 try{
  if(state.tab==="agro-network"&&!canReadAgroNetwork()){
   state.tab="overview";
   page.innerHTML=heading("ACCESO RESTRINGIDO","Red B2B no disponible","Tu cuenta no tiene permiso para consultar la red B2B de esta organización.");
   return;
  }
  if(state.tab==="security-mfa"){await loadMfaSecurityTab(page);return;}
  if(!state.businessProfile&&state.tab!=="organization"&&state.tab!=="flows"&&state.tab!=="security-audit"&&state.tab!=="field-cases"&&state.tab!=="security-mfa"){
   page.innerHTML=heading("CONFIGURACIÓN PENDIENTE","Tu espacio necesita un perfil","El propietario de la organización debe seleccionar el giro y la estructura operativa.")+'<section class="panel"><p class="muted">Hasta que exista un modelo de negocio configurado, NODALTRA mantendrá bloqueadas las funciones operativas.</p>'+(state.scope?.permissions?.includes("platform.organization.manage")?'<button class="button primary" data-tab="organization">Configurar organización →</button>':'<p class="empty">Solicita al propietario que complete la configuración de Organización.</p>')+'</section>';
   return;
  }
  if(state.tab==="requests"){
   if(!state.scope?.permissions?.includes("team.manage")){
    state.tab="overview";
    page.innerHTML=heading("ACCESO RESTRINGIDO","Sin permiso de atención","Solicita al propietario acceso al equipo de atención.");
    return;
   }
   await loadProducerQueueTab(page);
   return;
  }
  if(state.tab==="field-cases"){if(!state.scope?.permissions?.includes("field.assigned.read")){page.innerHTML=heading("ACCESO RESTRINGIDO","Casos no disponibles","Tu cuenta no tiene casos asignados.");return;}await loadAssignedCasesTab(page);return;}
  if(state.tab==="security-audit"){if(!state.scope?.permissions?.includes("security.audit.read")){page.innerHTML=heading("ACCESO RESTRINGIDO","Auditoría no disponible","Tu cuenta no tiene permiso para consultar la auditoría.");return;}const data=await api("/api/security/audit-events?limit=100");const rows=(data.events||[]).map(e=>'<tr><td>'+date(e.occurredAt)+'</td><td><strong>'+esc(e.action)+'</strong><small>'+esc(e.resourceType)+' · '+esc(e.resourceId||e.assignmentId||"—")+'</small></td><td>'+esc(e.decision)+'</td><td>'+esc(e.actorMembershipId)+'</td></tr>').join("");page.innerHTML=heading("GOBERNANZA / SEGURIDAD","Auditoría de accesos","Registro inmutable de asignaciones y revocaciones. La vista está limitada a la organización y sucursal activas.")+'<section class="panel"><header><div><span class="eyebrow">EVENTOS RECIENTES</span><h2>Historial de seguridad</h2></div><b>'+(data.events||[]).length+'</b></header><div class="table-wrap"><table><thead><tr><th>Fecha</th><th>Acción / recurso</th><th>Decisión</th><th>Membresía actora</th></tr></thead><tbody>'+(rows||'<tr><td colspan="4" class="empty">Todavía no hay eventos de auditoría.</td></tr>')+'</tbody></table></div><p class="muted">Los eventos son de solo inserción para el runtime de NODALTRA; no contienen documentos completos, contraseñas ni tokens.</p></section>';$("#updated-at").textContent="Auditoría · "+date(new Date().toISOString());return;}
  if(state.tab==="procurement"){await loadProcurementTab(page);return;}
  if(state.tab==="logistics"){await loadLogisticsTab(page);return;}
  if(state.tab==="finance"){await loadFinanceTab(page);return;}
  if(state.tab==="flows"){
   page.innerHTML=heading("OBSERVABILIDAD / LEDGER","Flujos de datos","Sigue cada operación desde el comando aceptado hasta su entrega y acuse.")+'<div id="flow-explorer-root"></div>';
   const {mountFlowExplorer}=await import("./flow-explorer/mount.jsx");
   const mountPoint=$("#flow-explorer-root");
   if(!mountPoint)return;
   state.flowUnmount=mountFlowExplorer(mountPoint,({view,limit,sourceSystem,flowKey})=>{
    const query=new URLSearchParams({view,limit:String(limit)});
    if(sourceSystem)query.set("sourceSystem",sourceSystem);
    if(flowKey)query.set("flowKey",flowKey);
    return api("/api/ops/flow-events?"+query.toString());
   });
   $("#updated-at").textContent="Trazabilidad · actualización cada 15 s";
   return;
  }
  if(state.tab==="agro-market"){
   const query=new URLSearchParams({state:"MX-QRO"});
   const data=await api("/api/agro/economic-intelligence?"+query.toString());
   page.innerHTML=renderAgroEconomicPage(data);
   $("#updated-at").textContent="Inteligencia económica · SIAP / INEGI / SNIIM · "+date(data.generatedAt);
   return;
  }
  if(state.tab==="overview"&&!state.enabledModules.includes("kitchen_kds")){
   page.innerHTML=renderProfileDashboard();
   $("#updated-at").textContent="Perfil sincronizado · revisión R"+Number(state.businessProfile?.revision||1);
   return;
  }
  if(state.tab==="kitchen"&&!state.enabledModules.includes("kitchen_kds")){
   page.innerHTML=heading("MÓDULO NO DISPONIBLE","Cocina y KDS","Este perfil de negocio no tiene habilitada la operación de cocina.")+'<section class="panel"><p class="muted">Cambia el modelo de negocio desde Organización o selecciona un perfil que incluya cocina.</p></section>';
   return;
  }
  if(state.tab==="overview"||state.tab==="kitchen"){
   const data=await api("/api/kitchen/overview"),tickets=data.tickets||[],incoming=data.incomingOrders||[];
   $("#updated-at").textContent="Actualizado "+date(new Date().toISOString());
   if(state.tab==="overview"){
    page.innerHTML=renderOperationsDashboard(data);
   }else{
    page.innerHTML=heading("PRODUCCIÓN","Cocina","Acepta órdenes y avanza los tickets con trazabilidad.",'<button class="button secondary" data-action="refresh">↻ Actualizar</button>')+'<section class="columns kitchen"><div><header class="section-head"><div><span class="eyebrow">01 / RECEPCIÓN</span><h2>Por aceptar</h2></div><b>'+incoming.length+'</b></header><div class="panel-list">'+(incoming.map(x=>orderCard(x,true)).join("")||'<p class="empty">Bandeja vacía.</p>')+'</div></div><div><header class="section-head"><div><span class="eyebrow">02 / PRODUCCIÓN</span><h2>Tickets</h2></div><b>'+tickets.length+'</b></header><div class="panel-list">'+(tickets.map(ticketCard).join("")||'<p class="empty">No hay tickets.</p>')+'</div></div></section>';
   }
  }else if(state.tab==="orders"){
   const data=await Promise.all([api("/api/orders/recent"),api("/api/catalog/items")]),orders=data[0].orders||[],items=data[1].items||[];
   page.innerHTML=heading("VENTA Y RECEPCIÓN","Pedidos","El servidor calcula importes con el catálogo activo.")+'<section class="columns"><div class="panel"><header><div><span class="eyebrow">NUEVA ORDEN</span><h2>Agregar productos</h2></div><span class="pill">Precio de servidor</span></header><div class="product-picks">'+(items.map(i=>'<label><span><strong>'+esc(i.name)+'</strong><small>'+money(i.priceMinor,i.currency)+'</small></span><input data-qty="'+esc(i.productId)+'" type="number" min="0" max="99" value="0"></label>').join("")||'<p class="empty">No hay productos sincronizados.</p>')+'</div><footer><button class="button primary" data-action="submit-order" '+(!items.length?"disabled":"")+'>Crear orden →</button></footer></div><div class="panel"><header><div><span class="eyebrow">HISTORIAL</span><h2>Órdenes recientes</h2></div><b>'+orders.length+'</b></header><div class="panel-list">'+(orders.slice(0,35).map(x=>orderCard(x,false)).join("")||'<p class="empty">Aún no hay órdenes.</p>')+'</div></div></section>';
  }else if(state.tab==="inventory"){
   const [inventory,catalog]=await Promise.all([api("/api/inventory/overview"),api("/api/catalog/items")]);
   const items=inventory.items||[],movements=inventory.recentMovements||[],products=catalog.items||[];
   const ingredientOptions=items.map(i=>'<option value="'+esc(i.ingredientId)+'">'+esc(i.name)+' · '+esc(i.baseUnit)+'</option>').join("");
   const productOptions=products.map(i=>'<option value="'+esc(i.productId)+'">'+esc(i.name)+'</option>').join("");
   const rows=items.map(i=>'<tr><td><strong>'+esc(i.name)+'</strong><small>'+esc(i.sku)+'</small></td><td>'+esc(i.quantity)+' '+esc(i.baseUnit)+(i.lowStock?' <span class="status cancelled">Reponer</span>':'')+'</td><td>'+money(i.averageUnitCostMinor||0)+'</td><td>'+date(i.updatedAt)+'</td></tr>').join("");
   const movementRows=movements.map(m=>'<tr><td>'+esc(({receipt:"Recepción",adjustment:"Ajuste",waste:"Merma",order_consumption:"Consumo por orden",reversal:"Reversión"}[m.movementType]||m.movementType))+'</td><td>'+esc(m.ingredientName||m.ingredientId)+'</td><td class="'+(String(m.quantityDelta).startsWith("-")?"danger-text":"")+'">'+esc(m.quantityDelta)+'</td><td>'+date(m.occurredAt)+'</td></tr>').join("");
   page.innerHTML=heading("CONTROL DE EXISTENCIAS","Inventario","Existencias, recetas y consumo automático al aceptar pedidos.",'<button class="button secondary" data-action="refresh">↻ Actualizar</button>')+
    '<section class="stats">'+stat("Ingredientes",items.length,"Insumos registrados","◈")+stat("Por reponer",items.filter(i=>i.lowStock).length,"Debajo del punto mínimo","!")+stat("Movimientos",movements.length,"Últimos registros","↕")+'</section>'+
    '<section class="columns"><div class="panel"><header><div><span class="eyebrow">01 / INSUMOS</span><h2>Registrar ingrediente</h2></div></header><form id="inventory-item-form" class="device-form"><label>SKU<input name="sku" maxlength="80" placeholder="CAFE-ARABICA" required></label><label>Nombre<input name="name" maxlength="160" placeholder="Café en grano" required></label><label>Unidad base<select name="baseUnit"><option value="g">Gramos (g)</option><option value="ml">Mililitros (ml)</option><option value="unit">Piezas (unit)</option></select></label><label>Punto de reposición<input name="reorderPoint" inputmode="decimal" value="0" placeholder="Cantidad mínima"></label><button class="button primary" type="submit">Crear ingrediente</button></form></div>'+
    '<div class="panel"><header><div><span class="eyebrow">02 / ENTRADAS Y AJUSTES</span><h2>Registrar movimiento</h2></div></header><form id="inventory-movement-form" class="device-form"><label>Ingrediente<select name="ingredientId" required>'+(ingredientOptions||'<option value="">Primero crea un ingrediente</option>')+'</select></label><div class="form-grid"><label>Tipo<select name="movementType"><option value="receipt">Recepción</option><option value="adjustment">Ajuste</option><option value="waste">Merma</option></select></label><label>Dirección<select name="direction"><option value="in">Entrada</option><option value="out">Salida</option></select></label></div><div class="form-grid"><label>Cantidad<input name="quantity" inputmode="decimal" placeholder="1000" required></label><label>Costo unitario (centavos MXN)<input name="unitCostMinor" inputmode="decimal" value="0"></label></div><label>Nota<input name="note" maxlength="500" placeholder="Compra, conteo físico…"></label><input type="hidden" name="idempotencyKey" value="'+crypto.randomUUID()+'"><button class="button primary" type="submit" '+(!items.length?"disabled":"")+' >Guardar movimiento</button></form></div></section>'+
    '<section class="panel"><header><div><span class="eyebrow">03 / RECETAS</span><h2>Consumo por producto</h2></div></header><form id="inventory-recipe-form" class="device-form"><label>Producto del catálogo<select name="productId" required>'+(productOptions||'<option value="">No hay productos en catálogo</option>')+'</select></label><div id="recipe-lines"><div class="form-grid" data-recipe-line><label>Ingrediente<select data-recipe-ingredient required>'+(ingredientOptions||'<option value="">No hay ingredientes</option>')+'</select></label><label>Cantidad por producto<input data-recipe-quantity inputmode="decimal" placeholder="18" required></label></div></div><div class="device-actions"><button class="button secondary" type="button" data-action="add-recipe-line" '+(!items.length?"disabled":"")+' >＋ Agregar ingrediente</button><button class="button primary" type="submit" '+(!items.length||!products.length?"disabled":"")+' >Guardar receta</button></div><p class="muted">Al aceptar una orden, el sistema descuenta estas cantidades de forma atómica. Usa siempre la unidad base del ingrediente.</p></form></section>'+
    '<section class="columns"><div class="panel"><header><div><span class="eyebrow">SALDOS ACTUALES</span><h2>Existencias</h2></div><b>'+items.length+'</b></header><div class="table-wrap"><table><thead><tr><th>Ingrediente</th><th>Saldo</th><th>Costo unitario</th><th>Actualizado</th></tr></thead><tbody>'+(rows||'<tr><td colspan="4" class="empty">Todavía no hay ingredientes.</td></tr>')+'</tbody></table></div></div><div class="panel"><header><div><span class="eyebrow">TRAZABILIDAD</span><h2>Movimientos recientes</h2></div><b>'+movements.length+'</b></header><div class="table-wrap"><table><thead><tr><th>Tipo</th><th>Ingrediente</th><th>Cantidad</th><th>Fecha</th></tr></thead><tbody>'+(movementRows||'<tr><td colspan="4" class="empty">Sin movimientos.</td></tr>')+'</tbody></table></div></div></section>';
  }else if(state.tab==="agro"){
    const query=new URLSearchParams({state:"MX-QRO"});
    if(state.municipalityCode)query.set("municipality",state.municipalityCode);
    const data=await api("/api/agro/livestock?"+query.toString());
    const production=data.production||[],indicators=data.priceIndicators||[];
    const municipalities=data.municipalities||[],marketQuotes=data.marketReferenceQuotes||[];
    const stateValue=data.summary?.stateLivestockProductionValueMxn;
    const nationalValue=data.summary?.nationalLivestockProductionValueMxn;
    const municipalityOptions='<option value="">Todos los municipios · Querétaro</option>'+municipalities.map(item=>'<option value="'+esc(item.municipality_code)+'" '+(item.municipality_code===state.municipalityCode?"selected":"")+'>'+esc(item.municipality_label)+' · '+esc(item.municipality_code)+'</option>').join("");
    const municipalRows=production.filter(row=>row.geography_code==="MX-QRO"&&row.municipality_code===state.municipalityCode);
    const municipalTableRows=municipalRows.map(row=>'<tr><td><strong>'+esc(row.product_name)+'</strong><small>'+esc(row.species_name)+' · '+esc(row.production_stage)+'</small></td><td>'+new Intl.NumberFormat("es-MX",{maximumFractionDigits:2}).format(Number(row.volume||0))+' '+esc(row.volume_unit||"")+'</td><td>'+(row.average_price_mxn===null||row.average_price_mxn===undefined?"—":new Intl.NumberFormat("es-MX",{style:"currency",currency:"MXN",maximumFractionDigits:2}).format(Number(row.average_price_mxn)))+' '+esc(row.price_unit||"")+'</td><td>'+wholeMoney(row.production_value_mxn)+'</td></tr>').join("");
    const municipalityPanel='<section class="panel"><header><div><span class="eyebrow">DESGLOSE TERRITORIAL · SIAP</span><h2>Producción por municipio</h2><p class="muted">Cierre anual municipal 2006–2025 · unidades originales.</p></div><span class="pill">'+municipalities.length+' municipios</span></header><label for="agro-municipality">Municipio de Querétaro</label><select id="agro-municipality" class="scope-select">'+municipalityOptions+'</select><div class="table-wrap"><table><thead><tr><th>Especie / producto</th><th>Producción</th><th>Precio medio rural</th><th>Valor</th></tr></thead><tbody>'+(state.municipalityCode?(municipalTableRows||'<tr><td colspan="4" class="empty">No hay observaciones para el municipio seleccionado.</td></tr>'):'<tr><td colspan="4" class="empty">'+(municipalities.length?'Selecciona un municipio para consultar su cierre anual.':'La serie municipal aún no se ha importado. La carga SIAP está automatizada y se registra por checksum.')+'</td></tr>')+'</tbody></table></div></section>';
    const quoteRows=marketQuotes.map(row=>'<tr><td><strong>'+esc(row.product_name)+'</strong><small>'+esc(row.market_name)+' · '+esc(row.origin||"Origen no especificado")+'</small></td><td>'+periodDate(row.observed_on)+'</td><td>'+esc(row.presentation)+' · '+esc(row.presentation_quantity)+' '+esc(row.presentation_unit)+'</td><td>'+new Intl.NumberFormat("es-MX",{style:"currency",currency:row.currency_code||"MXN",maximumFractionDigits:2}).format(Number(row.price_min))+' – '+new Intl.NumberFormat("es-MX",{style:"currency",currency:row.currency_code||"MXN",maximumFractionDigits:2}).format(Number(row.price_max))+'</td></tr>').join("");
    const marketQuotesPanel='<section class="panel"><header><div><span class="eyebrow">REFERENCIAS DE MERCADO · SNIIM</span><h2>Precios observados en mercados</h2><p class="muted">Cada cotización conserva mercado, fecha, origen y presentación.</p></div><span class="pill">'+marketQuotes.length+' observaciones</span></header><div class="table-wrap"><table><thead><tr><th>Producto / mercado</th><th>Fecha</th><th>Presentación</th><th>Rango publicado</th></tr></thead><tbody>'+(quoteRows||'<tr><td colspan="4" class="empty">No hay cotizaciones pecuarias SNIIM importadas para Querétaro. No se muestran precios estimados.</td></tr>')+'</tbody></table></div><p class="muted">SNIIM refleja precios de oferta al público; no equivale al precio medio rural SIAP ni acredita una transacción. <a href="https://www.economia-sniim.gob.mx/Nuevo/" target="_blank" rel="noopener noreferrer">Consultar SNIIM oficial ↗</a></p></section>';
    const lastRun=data.ingestion?.latestRun||null;
    const ingestionLabel=lastRun?.status==="succeeded"?"Última importación "+periodDate(lastRun.completed_at):lastRun?.status==="failed"?"Última importación fallida · "+esc(lastRun.error_summary||"sin detalle"):"Sin importación municipal registrada";
    const stateShare=Number(nationalValue)>0&&Number(stateValue)>0?(Number(stateValue)/Number(nationalValue))*100:null;
    const labels={
     beef_carcass:"Carne bovina en canal",poultry_carcass:"Carne de ave en canal",
     pork_carcass:"Carne porcina en canal",bovine_milk:"Leche bovina",
     table_eggs:"Huevo de gallina",lamb_carcass:"Carne ovina en canal",
     honey:"Miel de abeja",goat_carcass:"Carne caprina en canal",
     turkey_carcass:"Carne de pavo en canal",caprine_milk:"Leche caprina"
    };
    const nationalVolumes=production.filter(row=>row.geography_code==="MX"&&row.source_code==="SIAP_IVF");
    const closureRows=production.filter(row=>row.geography_code==="MX"&&row.source_code==="SIAP_PECUARIO_CLOSURE_2025");
    const annualRows=closureRows.map(row=>{
     const stageLabels={live_weight:"En pie",carcass:"Carne en canal",milk:"Leche",eggs:"Huevo",honey:"Miel",wax:"Cera",wool:"Lana"};
     return '<tr><td><strong>'+esc(row.product_name)+'</strong><small>'+esc(row.species_name)+' · '+esc(stageLabels[row.production_stage]||row.production_stage)+'</small></td><td>'+new Intl.NumberFormat("es-MX",{maximumFractionDigits:1}).format(Number(row.volume||0))+' '+esc(row.volume_unit||"")+'</td><td>'+ (row.average_price_mxn===null?"—":new Intl.NumberFormat("es-MX",{style:"currency",currency:"MXN",maximumFractionDigits:2}).format(Number(row.average_price_mxn)))+' '+esc(row.price_unit||"")+'</td><td>'+wholeMoney(row.production_value_mxn)+'</td></tr>';
    }).join("");
    const volumeRows=nationalVolumes.map(row=>'<tr><td><strong>'+esc(labels[row.product_code]||row.product_name)+'</strong><small>'+esc(row.species_name)+' · '+periodDate(row.period_end)+'</small></td><td>'+new Intl.NumberFormat("es-MX",{maximumFractionDigits:1}).format(Number(row.volume||0))+' '+esc(row.volume_unit||"")+'</td><td class="'+(Number(row.annual_change_pct)<0?"danger-text":"")+'">'+(row.annual_change_pct===null?"—":((Number(row.annual_change_pct)>0?"+":"")+Number(row.annual_change_pct).toFixed(2)+"%"))+'</td></tr>').join("");
    const priceNames={
     "inpc.pecuarios":"Pecuarios · INPC general","inpc.egg":"Huevo · consumidor","inpc.chicken":"Pollo · consumidor",
     "inpc.pork":"Carne de cerdo · consumidor","inpc.beef":"Carne de res · consumidor","inpc.milk":"Leche · consumidor",
     "inpp.primary_activities":"Actividades primarias · INPP","inpp.poultry":"Aves · productor",
     "inpp.eggs":"Huevo · productor","inpp.poultry_carcass":"Carne de ave en canal · productor",
     "inpp.pork_carcass":"Carne de porcino en canal · productor","inpp.live_hogs":"Ganado porcino · productor"
    };
    const relevantPrices=indicators.filter(row=>priceNames[row.indicator_code]).sort((a,b)=>String(b.period_end).localeCompare(String(a.period_end)));
    const priceRows=relevantPrices.map(row=>{
     const value=Number(row.value),basis=row.variation_basis==="monthly_pct"?"mensual":row.variation_basis==="annual_pct"?"anual":"nivel";
     const producer=String(row.indicator_code).startsWith("inpp.");
     return '<tr><td><strong>'+esc(priceNames[row.indicator_code])+'</strong><small>'+esc(row.source_code)+' · '+periodDate(row.period_end)+'</small></td><td class="'+(value<0?"danger-text":"")+'">'+(value>0?"+":"")+value.toFixed(2)+' '+esc(row.unit)+'</td><td><span class="status '+(producer?"received":"ready")+'">'+(producer?"Productor":"Consumidor")+'</span></td><td>'+basis+'</td></tr>';
    }).join("");
    const qroBeef=indicators.find(row=>row.indicator_code==="siap.qro.beef.absolute_change");
    const qroBeefBase=indicators.find(row=>row.indicator_code==="siap.qro.beef.previous_year_volume");
    const qroBeefGrowth=indicators.find(row=>row.indicator_code==="siap.qro.beef.growth");
    const qroPoultry=indicators.find(row=>row.indicator_code==="siap.qro.poultry_value_share");
    const qroBeefIndexShare=indicators.find(row=>row.indicator_code==="siap.qro.bovine_carcass_contribution");
    const qroBeefIndexPoints=indicators.find(row=>row.indicator_code==="siap.qro.bovine_carcass_contribution"&&row.variation_basis==="index_points");
    const livestockIndex=indicators.find(row=>row.indicator_code==="siap.ivf.livestock.seasonally_adjusted"&&row.variation_basis==="level");
    const livestockIndexYoY=indicators.find(row=>row.indicator_code==="siap.ivf.livestock.seasonally_adjusted"&&row.variation_basis==="annual_pct");
    const livestockContribution=indicators.find(row=>row.indicator_code==="siap.ivf.livestock.annual_contribution");
    const livestockStructure=indicators.find(row=>row.indicator_code==="siap.ivf.livestock.share");
    const q1Milk=indicators.find(row=>row.indicator_code==="siap.q1.bovine_milk");
    const q1MilkChange=indicators.find(row=>row.indicator_code==="siap.q1.bovine_milk.annual_change");
    const q1Eggs=indicators.find(row=>row.indicator_code==="siap.q1.eggs");
    const q1EggsChange=indicators.find(row=>row.indicator_code==="siap.q1.eggs.annual_change");
    const q1PoultryVolume=indicators.find(row=>row.indicator_code==="siap.q1.poultry_top7_volume");
    const q1PoultryShare=indicators.find(row=>row.indicator_code==="siap.q1.poultry_top7_share");
    const q1Summary='<section class="stats">'+
     stat("Leche bovina · Q1 2026",new Intl.NumberFormat("es-MX",{maximumFractionDigits:1}).format(Number(q1Milk?.value||0))+" M l","+"+Number(q1MilkChange?.value||0).toFixed(1)+"% anual","◌")+
     stat("Huevo · Q1 2026",new Intl.NumberFormat("es-MX").format(Number(q1Eggs?.value||0))+" t","+"+Number(q1EggsChange?.value||0).toFixed(1)+"% anual","◎")+
     stat("Carne de ave · Top 7 estados",new Intl.NumberFormat("es-MX").format(Number(q1PoultryVolume?.value||0))+" t",Number(q1PoultryShare?.value||0).toFixed(0)+"% del total nacional","↗")+
     '</section>';
    const qroSignals='<section class="columns"><article class="panel"><header><div><span class="eyebrow">QUERÉTARO · BOVINO</span><h2>Expansión de carne de res</h2></div><span class="pill">Febrero 2026</span></header><strong class="big-number">+'+new Intl.NumberFormat("es-MX").format(Number(qroBeef?.value||0))+' t</strong><p class="muted">Producción adicional frente a febrero de 2025. Base: '+new Intl.NumberFormat("es-MX").format(Number(qroBeefBase?.value||0))+' t · Variación publicada: '+Number(qroBeefGrowth?.value||0)+'% anual.</p><small class="muted">Dato SIAP reportado; no se reconstruye ni presenta un volumen total no publicado por separado.</small></article><article class="panel"><header><div><span class="eyebrow">QUERÉTARO · AVES</span><h2>Participación nacional</h2></div><span class="pill">Diciembre 2025</span></header><strong class="big-number">'+Number(qroPoultry?.value||0).toFixed(1)+'%</strong><p class="muted">Participación en el valor nacional mensual de carne de ave en canal. No equivale a participación del volumen anual.</p></article><article class="panel"><header><div><span class="eyebrow">QUERÉTARO · BOVINO</span><h2>Contribución al crecimiento</h2></div><span class="pill">IVF · diciembre 2025</span></header><strong class="big-number">'+Number(qroBeefIndexShare?.value||0).toFixed(1)+'%</strong><p class="muted">'+Number(qroBeefIndexPoints?.value||0).toFixed(1)+' puntos del índice de incidencia de carne bovina en canal se atribuyeron a Querétaro. No es participación de volumen ni valor comercial.</p></article></section>';
    page.innerHTML=heading("INTELIGENCIA DE MERCADO","Agro / producción pecuaria","Producción, valor económico y presión de precios · SIAP / INEGI.",'<button class="button secondary" data-action="refresh">↻ Actualizar</button>')+
     municipalityPanel+
     '<section class="stats">'+stat("Valor pecuario Querétaro",wholeMoney(stateValue),"SIACON 2025 · MXN nominales","◈")+stat("Valor pecuario nacional",wholeMoney(nationalValue),"SIACON 2025 · MXN nominales","◎")+stat("Participación de Querétaro",stateShare===null?"—":stateShare.toFixed(2)+"%","Del valor pecuario nacional","↗")+'</section>'+
     qroSignals+
     q1Summary+
     '<section class="stats">'+stat("IVF pecuario",Number(livestockIndex?.value||0).toFixed(1)+" puntos","+"+Number(livestockIndexYoY?.value||0).toFixed(1)+"% anual · desestacionalizado","◈")+stat("Contribución pecuaria",Number(livestockContribution?.value||0).toFixed(1)+" puntos","Al cambio anual del IVF agropecuario","↗")+stat("Estructura del IVF",Number(livestockStructure?.value||0).toFixed(1)+"%","Participación pecuaria · diciembre 2025","◎")+'</section>'
     '<section class="panel"><header><div><span class="eyebrow">CIERRE ANUAL · NACIONAL</span><h2>Producción, precio medio rural y valor</h2><p class="muted">Cierre SIAP 2025. Se conserva separada cada etapa y producto; la carne en canal no debe sumarse al ganado en pie.</p></div><span class="pill">SIAP · 2025</span></header><div class="table-wrap"><table><thead><tr><th>Especie / producto</th><th>Volumen anual</th><th>Precio medio</th><th>Valor de producción</th></tr></thead><tbody>'+(annualRows||'<tr><td colspan="4" class="empty">No hay datos del cierre anual.</td></tr>')+'</tbody></table></div><p class="muted">Los valores en MXN están convertidos desde miles de pesos. La cifra total SIACON no incluye el valor del ganado vivo; evita sumar ganado en pie y carne en canal para no duplicar animales entre etapas.</p></section>'+
     '<section class="panel"><header><div><span class="eyebrow">VOLUMEN FÍSICO · NACIONAL</span><h2>Variación mensual por especie y producto</h2><p class="muted">Diciembre de 2025 frente al mismo mes de 2024 · los volúmenes mensuales no son cierres anuales.</p></div><span class="pill">SIAP · IVF</span></header><div class="table-wrap"><table><thead><tr><th>Producto</th><th>Volumen mensual</th><th>Variación anual</th></tr></thead><tbody>'+(volumeRows||'<tr><td colspan="3" class="empty">No hay observaciones de producción.</td></tr>')+'</tbody></table></div></section>'+
     '<section class="panel"><header><div><span class="eyebrow">PRECIOS · CADENA PECUARIA</span><h2>Consumidor vs productor</h2><p class="muted">Se mantienen separados INPC e INPP; las variaciones corresponden a periodos distintos.</p></div></header><div class="table-wrap"><table><thead><tr><th>Indicador</th><th>Variación / nivel</th><th>Etapa</th><th>Base</th></tr></thead><tbody>'+(priceRows||'<tr><td colspan="4" class="empty">No hay observaciones de precios.</td></tr>')+'</tbody></table></div></section>'+
     marketQuotesPanel+
     '<section class="panel"><header><div><span class="eyebrow">METODOLOGÍA</span><h2>Cómo interpretar estos datos</h2></div></header><div class="panel-list"><p class="muted">Carne en canal, peso vivo, leche, huevo, miel e inventario tienen unidades y periodos diferentes. El INPC mide precios al consumidor; el INPP mide precios al productor; ninguno equivale automáticamente al precio medio rural de un productor concreto.</p><p class="muted">Corte de producción más reciente: '+esc(data.asOf?.latestProductionPeriod||"—")+'. Corte de indicadores: '+esc(data.asOf?.latestPriceIndicatorPeriod||"—")+'. '+esc(ingestionLabel)+'.</p></div></section>';
    $("#updated-at").textContent="SIAP / INEGI · Corte "+(data.asOf?.latestProductionPeriod||"—");
}else if(state.tab==="agro-product-specs"){
    await loadAgroProductSpecsTab(page);
}else if(state.tab==="agro-netback"){
   if(!canReadAgroEconomics()){
    page.innerHTML=heading("ACCESO RESTRINGIDO","Rentabilidad y precio","Tu membresía no tiene permiso para consultar la rentabilidad de los lotes.");return;
   }
   await loadAgroNetbackTab(page);
  }else if(state.tab==="agro-costs"){
   if(!canReadAgroCosts()){
    page.innerHTML=heading("ACCESO RESTRINGIDO","Costos productivos","Tu membresía no tiene permiso para consultar este ledger.");return;
   }
   await loadAgroCostsTab(page);
  }else if(state.tab==="agro-inputs"){
   if(!canReadAgroInputs()){
    page.innerHTML=heading("ACCESO RESTRINGIDO","Insumos y almacén","Tu membresía no tiene permiso para consultar el inventario Agro.");return;
   }
   await loadAgroInputsTab(page);
  }else if(state.tab==="agro-network"){
   if(!canReadAgroNetwork()){
    page.innerHTML=heading("MÓDULO NO DISPONIBLE","Red de mercado","El perfil no tiene habilitado el mercado agroalimentario.");return;
   }
   await loadAgroNetworkTab(page);
  }else if(state.tab==="team"){
   const [roleData,inviteData,memberData]=await Promise.all([api("/api/members/roles"),api("/api/members/invitations"),api("/api/members")]);
   const roles=roleData.roles||[],invitations=inviteData.invitations||[],members=memberData.members||[];
   const canManageTenant=state.scope?.permissions?.includes("platform.organization.manage");
   const scopeOptions='<option value="location">Solo esta sucursal</option>'+(canManageTenant?'<option value="tenant">Toda la organización</option>':"");
   const roleOptions=roles.map(r=>'<option value="'+esc(r.roleId)+'">'+esc(r.name)+' · '+esc(r.code)+'</option>').join("");
   const canManageAssignments=state.scope?.permissions?.includes("security.assignments.manage")===true;
   const safeLoad=async(path,fallback)=>{try{return await api(path);}catch{return fallback;}};
   const [assignmentData,poResourceData,shipmentResourceData,routeResourceData,caseResourceData]=canManageAssignments?await Promise.all([
    safeLoad("/api/security/assignments",{assignments:[]}),
    state.enabledModules.includes("procurement")?safeLoad("/api/economic/purchase-orders",{purchaseOrders:[]}):Promise.resolve({purchaseOrders:[]}),
    state.enabledModules.includes("logistics_dispatch")?safeLoad("/api/economic/shipments",{shipments:[]}):Promise.resolve({shipments:[]}),
    state.enabledModules.includes("logistics_dispatch")?safeLoad("/api/economic/routes",{routes:[]}):Promise.resolve({routes:[]}),
    state.scope?.permissions?.includes("operations.read")?safeLoad("/api/problems/cases?limit=100",{cases:[]}):Promise.resolve({cases:[]})
   ]):[{assignments:[]},{purchaseOrders:[]},{shipments:[]},{routes:[]},{cases:[]}];
   const resources=[];
   for(const item of poResourceData.purchaseOrders||[])resources.push({type:"purchase-order",id:item.purchaseOrderId,label:"OC "+(item.orderNumber||item.purchaseOrderId)});
   for(const item of shipmentResourceData.shipments||[])resources.push({type:"shipment",id:item.shipmentId,label:"Envío "+(item.trackingNumber||item.shipmentId)});
   for(const item of routeResourceData.routes||[])resources.push({type:"route",id:item.routeId,label:"Ruta "+(item.routeCode||item.routeId)});
   for(const item of caseResourceData.cases||[])resources.push({type:"problem-case",id:item.problemCaseId,label:"Caso "+(item.problemCode||"")+" · "+(item.title||item.problemCaseId)});
   const resourceOptions=resources.map(r=>'<option value="'+esc(r.type+'::'+r.id)+'">'+esc(r.label)+'</option>').join("");
   const memberOptions=members.filter(m=>m.status==="active").map(m=>'<option value="'+esc(m.membership_id)+'">'+esc(m.display_name||m.email||m.membership_id)+' · '+esc(m.email||"")+'</option>').join("");
   const resourceLabels=new Map(resources.map(r=>[r.type+"::"+r.id,r.label]));
   const memberLabels=new Map(members.map(m=>[m.membership_id,m.display_name||m.email||m.membership_id]));
   const assignmentRows=(assignmentData.assignments||[]).map(a=>{
    const label=resourceLabels.get(a.resourceType+"::"+a.resourceId)||a.resourceType+" · "+a.resourceId;
    const member=memberLabels.get(a.membershipId)||a.membershipId;
    return '<tr><td>'+esc(label)+'</td><td><strong>'+esc(member)+'</strong><small>'+esc(a.workRole)+'</small></td><td>'+(a.expiresAt?date(a.expiresAt):"Sin vencimiento")+'</td><td><button class="text-link danger" data-revoke-assignment="'+esc(a.resourceType+"::"+a.assignmentId)+'">Revocar</button></td></tr>';
   }).join("");
   const assignmentPanel=canManageAssignments?
    '<section class="panel"><header><div><span class="eyebrow">RBAC / REBAC</span><h2>Asignaciones por recurso</h2></div><b>'+(assignmentData.assignments||[]).length+'</b></header><p class="muted">Asigna pedidos, rutas, envíos y expedientes a miembros activos. El colaborador solo podrá leer los recursos vinculados a su membresía y mientras la asignación siga vigente.</p><form id="resource-assignment-form" class="device-form"><label>Recurso<select name="resourceRef" id="assignment-resource" required>'+(resourceOptions||'<option value="">No hay recursos disponibles en esta sucursal</option>')+'</select></label><label>Colaborador<select name="membershipId" required>'+(memberOptions||'<option value="">No hay miembros activos</option>')+'</select></label><label>Función<select name="workRole" id="assignment-work-role" required><option value="procurement_clerk">Auxiliar de compras</option><option value="procurement_approver">Aprobador de compras</option><option value="driver">Conductor</option><option value="dispatcher">Coordinador de despacho</option><option value="field_advisor">Técnico de campo</option><option value="quality_inspector">Inspector de calidad</option><option value="case_owner">Responsable del expediente</option><option value="observer">Observador</option></select></label><label>Vence (opcional)<input name="expiresAt" type="datetime-local"></label><button class="button primary" type="submit" '+(!resources.length||!memberOptions?"disabled":"")+' >Asignar recurso →</button></form><div class="table-wrap"><table><thead><tr><th>Recurso</th><th>Colaborador / función</th><th>Vigencia</th><th></th></tr></thead><tbody>'+(assignmentRows||'<tr><td colspan="4" class="empty">No hay asignaciones activas.</td></tr>')+'</tbody></table></div></section>':'';
   const memberRows=members.map(m=>'<tr><td><strong>'+esc(m.display_name||m.email||m.user_id)+'</strong><small>'+esc(m.email||"")+' · '+esc((m.roles||[]).join(", "))+'</small></td><td><span class="status '+(m.status==="active"?"ready":"cancelled")+'">'+(m.status==="active"?"Activo":"Suspendido")+'</span></td><td>'+(canManageTenant&&m.status==="active"&&m.user_id!==state.user.userId?'<button class="text-link danger" data-suspend-member="'+esc(m.membership_id)+'">Suspender</button>':"")+'</td></tr>').join("");
   const now=Date.now();
   const inviteRows=invitations.map(i=>{
    const status=i.acceptedAt?"Aceptada":i.revokedAt?"Revocada":new Date(i.expiresAt).getTime()<=now?"Expirada":"Pendiente";
    const active=status==="Pendiente";
    const role=roles.find(r=>r.roleId===i.roleId);
    const canRevoke=active&&(canManageTenant||(i.scopeType==="location"&&i.scopeId===state.scope.locationId));
    return '<tr><td><strong>'+esc(i.email)+'</strong><small>'+esc(role?.name||i.roleId)+'</small></td><td>'+esc(i.scopeType==="tenant"?"Toda la organización":"Sucursal: "+i.scopeId)+'</td><td><span class="status '+(active?"received":status==="Aceptada"?"ready":"cancelled")+'">'+status+'</span></td><td>'+date(i.expiresAt)+'</td><td>'+(canRevoke?'<button class="text-link danger" data-revoke-invitation="'+esc(i.invitationId)+'">Revocar</button>':"")+'</td></tr>';
   }).join("");
   page.innerHTML=heading("ACCESO Y COLABORACIÓN","Equipo","Invita usuarios con permisos limitados y alcance definido.")+
    '<section class="columns"><div class="panel"><header><div><span class="eyebrow">NUEVA INVITACIÓN</span><h2>Agregar colaborador</h2></div></header><form id="invitation-form" class="device-form"><label>Correo electrónico<input name="email" type="email" maxlength="254" placeholder="persona@negocio.com" required></label><label>Rol<select name="roleId" required>'+(roleOptions||'<option value="">No hay roles configurados</option>')+'</select></label><label>Alcance<select name="scopeType">'+scopeOptions+'</select></label><button class="button primary" type="submit" '+(!roles.length?"disabled":"")+' >Crear invitación →</button><p class="muted">La invitación dura 7 días, solo puede usarse una vez y exige iniciar sesión con el correo invitado confirmado.</p></form></div><div class="panel"><header><div><span class="eyebrow">COMPARTIR ENLACE</span><h2>Invitación generada</h2></div></header><div class="device-form">'+(state.inviteUrl?'<label>Enlace de un solo uso<input id="invite-url" readonly value="'+esc(state.inviteUrl)+'"></label><button class="button secondary" data-action="copy-invitation" type="button">Copiar enlace</button>':'<p class="empty">Todavía no has generado una invitación.</p>')+'</div></div></section>'+
    '<section class="panel"><header><div><span class="eyebrow">PERSONAL CON ACCESO</span><h2>Miembros</h2></div><b>'+members.length+'</b></header><div class="table-wrap"><table><thead><tr><th>Cuenta / Roles</th><th>Estado</th><th></th></tr></thead><tbody>'+(memberRows||'<tr><td colspan="3" class="empty">Todavía no hay miembros.</td></tr>')+'</tbody></table></div><p class="muted">Suspender bloquea el acceso a toda la organización. Solo el propietario puede hacerlo; el último propietario activo está protegido.</p></section>'+
    '<section class="panel"><header><div><span class="eyebrow">CONTROL DE ACCESO</span><h2>Invitaciones</h2></div><b>'+invitations.length+'</b></header><div class="table-wrap"><table><thead><tr><th>Persona / Rol</th><th>Alcance</th><th>Estado</th><th>Vence</th><th></th></tr></thead><tbody>'+(inviteRows||'<tr><td colspan="5" class="empty">No hay invitaciones.</td></tr>')+'</tbody></table></div></section>'+assignmentPanel;
   if(canManageAssignments&&resources.length)$("#assignment-resource")?.dispatchEvent(new Event("change",{bubbles:true}));
  }else if(state.tab==="organization"){
   const data=await api("/api/platform/business-model-profile");
   state.businessModels=data.models||[];
   const current=data.profile?.profile||null;
   const settings=current?.settings||{currencyCode:"MXN",timeZone:"America/Mexico_City",channels:["wholesale"],inventoryMode:"none"};
   const industryOptions=state.businessModels.map(model=>'<option value="'+esc(model.code)+'" '+(current?.industryCode===model.code?"selected":"")+'>'+esc(model.name)+'</option>').join("");
   const structures=state.businessModels[0]?.organizationStructures||[];
   const structureOptions=structures.map(structure=>'<option value="'+esc(structure.code)+'" '+((current?.organizationStructure||"single_location")===structure.code?"selected":"")+' '+(structure.status==="planned"?"disabled":"")+'>'+esc(structure.name)+(structure.status==="partial"?" · Parcial":structure.status==="planned"?" · Próximamente":"")+'</option>').join("");
   const channels=[["wholesale","Mayoreo / B2B"],["pickup","Recoger en unidad"],["delivery","Entrega"]];
   const channelOptions=channels.map(([code,label])=>'<option value="'+code+'" '+((settings.channels||[]).includes(code)?"selected":"")+'>'+label+'</option>').join("");
   const profileStatus=data.configured?'<span class="pill">Configurado · revisión '+Number(data.revision)+'</span>':'<span class="pill">Pendiente de configurar</span>';
   page.innerHTML=heading("PLATAFORMA / CONFIGURACIÓN","Modelo de negocio","Define el giro y el alcance operativo de esta organización.",'<button class="button secondary" data-action="refresh">↻ Actualizar</button>')+
    '<section class="panel"><header><div><span class="eyebrow">PERFIL DE OPERACIÓN</span><h2>Configuración empresarial</h2></div>'+profileStatus+'</header>'+
    (!data.configured?'<p class="muted">Esta organización todavía no tiene un perfil asignado. La selección no modifica pedidos históricos ni crea tablas específicas: define una configuración versionada para habilitar la evolución modular.</p>':'<p class="muted">Último cambio: '+date(data.profile.updatedAt)+'. Cada actualización crea una revisión auditable.</p>')+
    '<form id="business-model-form" class="device-form"><input type="hidden" name="expectedRevision" value="'+Number(data.revision)+'">'+
    '<div class="form-grid"><label>Giro del negocio<select id="business-model-industry" name="industryCode" required><option value="">Selecciona un giro</option>'+industryOptions+'</select></label><label>Estructura organizacional<select name="organizationStructure" required>'+structureOptions+'</select></label></div>'+
    '<p id="business-model-description" class="muted">'+esc(state.businessModels.find(model=>model.code===current?.industryCode)?.description||"Selecciona un giro para ver la configuración base.")+'</p>'+
    '<section class="optional-module-section"><div><span class="eyebrow">CAPACIDADES ADICIONALES</span><h3>Módulos opcionales</h3></div><div id="business-model-optional-modules">'+businessModelOptionalModuleMarkup(state.businessModels.find(model=>model.code===current?.industryCode),current?.enabledModules||[])+'</div></section>'+
    '<div class="form-grid"><label>Moneda ISO<input name="currencyCode" value="'+esc(settings.currencyCode||"MXN")+'" maxlength="3" pattern="[A-Z]{3}" required></label><label>Zona horaria<input name="timeZone" value="'+esc(settings.timeZone||"America/Mexico_City")+'" maxlength="80" required></label></div>'+
    '<div class="form-grid"><label>Canales comerciales<select id="business-model-channels" name="channels" multiple size="3" required>'+channelOptions+'</select><small class="muted">Selecciona uno o más canales comerciales para productores y compradores.</small></label><label>Inventario Agro<select id="business-model-inventory-mode" name="inventoryMode"><option value="none" '+(settings.inventoryMode==="none"?"selected":"")+'>Sin ledger comercial activo</option><option value="goods" disabled>Mercancía / producto terminado · En desarrollo</option><option value="mixed" disabled>Inventario mixto · En desarrollo</option></select><small class="muted">La producción y los lotes se registran en Agro; el ledger integral de existencias comerciales todavía no puede activarse.</small></label></div>'+
    '<div class="device-actions"><button class="button primary" type="submit">Guardar modelo · Crear revisión</button><span class="muted">Revisión esperada: '+Number(data.revision)+'</span></div></form></section>'+
    '<section class="panel"><header><div><span class="eyebrow">CAPACIDADES Y DISPONIBILIDAD</span><h2>Módulos del perfil seleccionado</h2></div></header><div id="business-model-module-preview">'+businessModelModuleMarkup(state.businessModels.find(model=>model.code===current?.industryCode))+'</div>'+
    '<p class="muted">Los módulos planeados se muestran como roadmap, pero el servidor rechaza su activación hasta que su API, permisos, persistencia y pruebas estén implementados. Franquicias y grupos multiempresa aún no se habilitan.</p></section>';
}else if(state.tab==="catalog"){
   const canManage=state.scope?.permissions?.includes("catalog.manage");
   const data=canManage?await api("/api/catalog/manage"):await api("/api/catalog/items");
   const items=data.items||[],mode=data.sourceMode||"external";
   const sourceLabel=mode==="manual"?"Administrado en NODALTRA":"Sincronizado desde integración";
   const editor=canManage?(mode==="manual"?
    '<section class="panel"><header><div><span class="eyebrow">ALTA DE PRODUCTO</span><h2>Agregar al catálogo</h2></div><span class="pill">Origen interno</span></header><form id="catalog-item-form" class="device-form"><div class="form-grid"><label>Nombre<input name="name" maxlength="180" required placeholder="Ej. Espresso doble"></label><label>Precio en pesos<input name="price" type="number" min="0" max="90000000000" step="0.01" required placeholder="48.00"></label><label>Moneda<select name="currency"><option value="MXN">MXN</option><option value="USD">USD</option></select></label><label>Disponibilidad<select name="status"><option value="active">Activo</option><option value="inactive">Inactivo</option></select></label></div><button class="button primary" type="submit">Guardar producto →</button></form></section>'
    :'<section class="panel"><header><div><span class="eyebrow">CONTROL DE ORIGEN</span><h2>Integración externa activa</h2></div></header><div class="device-form"><p>Los productos y precios llegan desde el sistema conectado. Al cambiar a administración interna, las nuevas sincronizaciones externas quedarán bloqueadas para esta sucursal.</p><button class="button primary" data-action="catalog-takeover">Administrar catálogo en NODALTRA</button></div></section>'):"";
   const rows=items.map(i=>'<tr><td><strong>'+esc(i.name)+'</strong><small>'+esc(i.productId)+'</small></td><td>'+money(i.priceMinor,i.currency)+'</td><td><span class="status '+(i.status==="active"?"ready":"cancelled")+'">'+(i.status==="active"?"Activo":"Inactivo")+'</span></td><td>'+esc(i.catalogVersion)+'</td><td>'+(canManage&&mode==="manual"?'<button class="text-link" data-catalog-edit="'+esc(i.productId)+'" data-name="'+esc(i.name)+'" data-price="'+Number(i.priceMinor)+'" data-currency="'+esc(i.currency)+'" data-status="'+esc(i.status)+'" data-catalog-version="'+esc(i.catalogVersion)+'">Editar</button>':"")+'</td></tr>').join("");
   page.innerHTML=heading("PRODUCTOS","Catálogo","Productos, precios y disponibilidad · "+sourceLabel)+(editor)+'<section class="panel"><header><div><span class="eyebrow">CATÁLOGO DE LA SUCURSAL</span><h2>Productos registrados</h2></div><b>'+items.length+'</b></header><div class="table-wrap"><table><thead><tr><th>Producto</th><th>Precio</th><th>Estado</th><th>Versión</th><th></th></tr></thead><tbody>'+(rows||'<tr><td colspan="5" class="empty">Todavía no hay productos.</td></tr>')+'</tbody></table></div></section>';
  }else{
   const data=await api("/api/devices"),devices=data.devices||[];
   page.innerHTML=heading("EQUIPO","Terminales","Autoriza las terminales que pueden enviar comandos.")+'<section class="columns"><div class="panel"><header><div><span class="eyebrow">ESTE DISPOSITIVO</span><h2>Identidad de terminal</h2></div></header><div class="device-form"><label>Identificador<input id="device-id" maxlength="80" value="'+esc(state.deviceId)+'"></label><div class="device-actions"><button class="button primary" data-action="register-device">Registrar nueva</button><button class="button secondary" data-action="use-device">Usar terminal autorizada</button></div><p class="muted">El identificador no concede permisos por sí solo. El servidor valida su estado en cada comando.</p></div></div><div class="panel"><header><div><span class="eyebrow">REGISTRO DE SUCURSAL</span><h2>Terminales autorizadas</h2></div><b>'+devices.length+'</b></header><div class="panel-list">'+(devices.map(d=>'<div class="device-row"><div><strong>'+esc(d.deviceId)+'</strong><small>Alta '+date(d.registeredAt)+'</small></div><span class="status '+(d.status==="active"?"ready":"cancelled")+'">'+(d.status==="active"?"Activo":"Revocado")+'</span>'+(d.status==="active"?'<button class="text-link danger" data-revoke="'+esc(d.deviceId)+'">Revocar</button>':"")+'</div>').join("")||'<p class="empty">No hay terminales.</p>')+'</div></div></section>';
  }
 }catch(error){page.innerHTML='<div class="error-panel"><span class="eyebrow">NO SE PUDO CARGAR</span><h2>'+esc(error.message)+'</h2><button class="button secondary" data-action="refresh">Reintentar</button></div>';}
 finally {
  if(state.pollTimer)clearInterval(state.pollTimer);
  if(state.tab==="overview"||state.tab==="kitchen"){
   state.pollTimer=setInterval(()=>{if(document.visibilityState==="visible")void loadTab();},8000);
  }
 }
}

async function submitOrder(){
 const items=$$("[data-qty]").map(input=>({productId:input.dataset.qty,quantity:Number(input.value)})).filter(i=>Number.isInteger(i.quantity)&&i.quantity>0);
 if(!items.length){toast("Selecciona al menos un producto.",true);return;}
 if(!state.deviceId){toast("Registra primero esta terminal.",true);state.tab="devices";renderShell();await loadTab();return;}
 try{
  const r=await api("/api/commands",{method:"POST",body:JSON.stringify({schemaVersion:1,requestId:crypto.randomUUID(),deviceId:state.deviceId,aggregateType:"order",aggregateId:crypto.randomUUID(),expectedVersion:0,commandType:"order.submit",occurredAt:new Date().toISOString(),payload:{items}})});
  toast("Orden registrada · "+money(r.data?.totalMinor,r.data?.currency||"MXN"));await loadTab();
 }catch(e){toast(e.message,true);}
}

async function acceptOrder(button){
 button.disabled=true;
 try{
  const r=await api("/api/commands",{method:"POST",body:JSON.stringify({schemaVersion:1,requestId:crypto.randomUUID(),deviceId:state.deviceId,aggregateType:"order",aggregateId:button.dataset.accept,expectedVersion:Number(button.dataset.version),commandType:"order.accept",occurredAt:new Date().toISOString(),payload:{}})});
  toast(r.outcome==="accepted"?"Pedido aceptado; esperando su proyección a cocina.":"El pedido cambió de versión.");await loadTab();
 }catch(e){toast(e.message,true);button.disabled=false;}
}

async function transitionTicket(button){
 button.disabled=true;
 try{
  const r=await api("/api/commands",{method:"POST",body:JSON.stringify({schemaVersion:1,requestId:crypto.randomUUID(),deviceId:state.deviceId,aggregateType:"kitchen_ticket",aggregateId:button.dataset.ticket,expectedVersion:Number(button.dataset.version),commandType:button.dataset.command,occurredAt:new Date().toISOString(),payload:{}})});
  toast(r.outcome==="accepted"?"Estado actualizado.":"Conflicto de versión.");await loadTab();
 }catch(e){toast(e.message,true);button.disabled=false;}
}

async function logout(){
 if(state.pollTimer)clearInterval(state.pollTimer);
 try{await api("/api/auth/logout",{method:"POST"},false);}catch{}
 state.user=null;state.scopes=[];state.scope=null;state.inviteUrl="";localStorage.removeItem("nodaltra-active-scope");showLogin();
}

root.addEventListener("submit",async event=>{

 if(event.target.id==="mfa-enroll-start-form"||event.target.id==="mfa-security-enroll-form"){
  event.preventDefault();
  const values=new FormData(event.target);
  try{
   const result=await api("/api/auth/mfa/enroll",{method:"POST",body:JSON.stringify({friendlyName:String(values.get("friendlyName")||"").trim()})});
   state.pendingMfaEnrollment=result.factor;
   showMfaEnrollment(result.factor);
  }catch(error){
   if(event.target.id==="mfa-security-enroll-form"){toast(error.message,true);await loadMfaSecurityTab($("#page"));}
   else showMfaEnrollmentRequired(error.message);
  }
  return;
 }
 if(event.target.id==="mfa-enroll-verify-form"){
  event.preventDefault();
  const values=new FormData(event.target);
  try{
   await api("/api/auth/mfa/verify",{method:"POST",body:JSON.stringify({
    factorId:state.pendingMfaEnrollment?.id,code:String(values.get("code")||"").trim(),purpose:"enroll"
   })},false);
   state.pendingMfaEnrollment=null;
   toast("Autenticador verificado. Tu sesión ya utiliza AAL2.");
   await resumeAuthenticatedFlow();
  }catch(error){showMfaEnrollment(state.pendingMfaEnrollment,error.message);}
  return;
 }
 if(event.target.id==="mfa-challenge-form"){
  event.preventDefault();
  const values=new FormData(event.target);
  try{
   await api("/api/auth/mfa/verify",{method:"POST",body:JSON.stringify({
    factorId:values.get("factorId"),code:String(values.get("code")||"").trim(),purpose:"challenge"
   })},false);
   toast("Segundo factor verificado.");
   await resumeAuthenticatedFlow();
  }catch(error){showMfaChallenge(state.mfaStatus,error.message);}
  return;
 }
 if(event.target.id==="supplier-form"){
  event.preventDefault();
  const values=Object.fromEntries(new FormData(event.target).entries());
  try{
   await api("/api/economic/suppliers",{method:"POST",body:JSON.stringify({
    displayName:values.displayName,legalName:values.legalName||null,taxId:values.taxId||null,
    email:values.email||null,phone:values.phone||null,
    paymentTermsDays:Math.max(0,Math.min(365,Number(values.paymentTermsDays)||0)),
    defaultCurrency:values.defaultCurrency||"MXN"
   })});
   toast("Proveedor registrado.");await loadTab();
  }catch(error){toast(error.message,true);}
  return;
 }
 if(event.target.id==="purchase-order-form"){
  event.preventDefault();
  const values=Object.fromEntries(new FormData(event.target).entries());
  const tax=Number(values.taxMxn||0);
  if(!Number.isFinite(tax)||tax<0||tax*100>Number.MAX_SAFE_INTEGER){
   toast("Revisa el impuesto de la orden.",true);return;
  }
  const line={quantity:String(values.quantity||"").trim()};
  if(values.supplierItemId){
   line.supplierItemId=values.supplierItemId;
  }else{
   const price=Number(values.unitPriceMxn);
   if(!values.lineName?.trim()||!values.purchaseUnit?.trim()||values.unitPriceMxn===""||
      !Number.isFinite(price)||price<0||price*100>Number.MAX_SAFE_INTEGER){
    toast("Selecciona un SKU del proveedor o completa artículo, unidad y precio manual.",true);return;
   }
   Object.assign(line,{name:values.lineName,purchaseUnit:values.purchaseUnit,
    unitPriceMinor:Math.round(price*100),inventoryQuantityPerPurchaseUnit:"1"});
  }
  const body={
   supplierId:values.supplierId,currency:values.currency||"MXN",expectedAt:values.expectedAt||null,notes:values.notes||null,
   taxMinor:Math.round(tax*100),idempotencyKey:crypto.randomUUID(),lines:[line]
  };
  try{
   const result=await api("/api/economic/purchase-orders",{method:"POST",body:JSON.stringify(body)});
   state.selectedPurchaseOrderId=result.purchaseOrder.purchaseOrderId;
   toast("Borrador de compra guardado · "+result.purchaseOrder.orderNumber);
   await loadTab();
  }catch(error){toast(error.message,true);}
  return;
 }
 if(event.target.id==="agro-supplier-item-form"){
  event.preventDefault();
  const form=event.target,values=Object.fromEntries(new FormData(form).entries());
  const price=Number(values.unitPriceMxn),lead=Number(values.leadTimeDays||0);
  if(!values.supplierId||!values.agroInputItemId||!values.purchaseUnit?.trim()||
     values.inventoryQuantityPerPurchaseUnit===""||values.unitPriceMxn===""||
     !Number.isFinite(price)||price<0||price*100>Number.MAX_SAFE_INTEGER||
     !Number.isInteger(lead)||lead<0||lead>365){
   toast("Revisa proveedor, unidad de compra, conversión, precio y plazo de entrega.",true);return;
  }
  const option=form.elements.agroInputItemId.selectedOptions[0];
  const body={
   agroInputItemId:values.agroInputItemId,
   name:option?.dataset.inputName,
   baseUnit:option?.dataset.baseUnit,
   supplierSku:values.supplierSku||null,
   purchaseUnit:values.purchaseUnit.trim(),
   inventoryQuantityPerPurchaseUnit:values.inventoryQuantityPerPurchaseUnit.trim(),
   unitPriceMinor:Math.round(price*100),currency:values.currency||"MXN",
   minimumOrderQuantity:values.minimumOrderQuantity||"1",leadTimeDays:lead
  };
  try{
   await api("/api/economic/suppliers/"+encodeURIComponent(values.supplierId)+"/items",{method:"POST",body:JSON.stringify(body)});
   toast("SKU de proveedor vinculado al insumo Agro.");
   await loadTab();
  }catch(error){toast(error.message,true);}
  return;
 }
 if(event.target.id==="purchase-order-receive-form"){
  event.preventDefault();
  const form=event.target,values=new FormData(form),ids=values.getAll("purchaseOrderLineId");
  const accepted=values.getAll("acceptedQuantity"),rejected=values.getAll("rejectedQuantity"),reasons=values.getAll("rejectionReason");
  const agroItemIds=values.getAll("agroInputItemId"),supplierLots=values.getAll("supplierLotCode");
  const manufactured=values.getAll("manufacturedOn"),expires=values.getAll("expiresOn");
  const storageAreas=values.getAll("storageArea"),inspection=values.getAll("inspectionStatus"),certificates=values.getAll("certificateReference");
  const lines=ids.map((purchaseOrderLineId,index)=>{
   const line={
    purchaseOrderLineId,
    acceptedQuantity:String(accepted[index]||"0").trim(),
    rejectedQuantity:String(rejected[index]||"0").trim(),
    rejectionReason:String(reasons[index]||"").trim()||null
   };
   if(agroItemIds[index]){
    Object.assign(line,{
     supplierLotCode:String(supplierLots[index]||"").trim()||null,
     manufacturedOn:String(manufactured[index]||"").trim()||null,
     expiresOn:String(expires[index]||"").trim()||null,
     storageArea:String(storageAreas[index]||"").trim()||null,
     inspectionStatus:String(inspection[index]||"accepted"),
     certificateReference:String(certificates[index]||"").trim()||null
    });
   }
   return line;
  });
  try{
   const result=await api("/api/economic/purchase-orders/"+encodeURIComponent(form.dataset.poId)+"/receive",{
    method:"POST",body:JSON.stringify({idempotencyKey:crypto.randomUUID(),reference:values.get("reference")||null,lines})
   });
   toast(result.receipt?.replayed?"Esta recepción ya estaba registrada.":"Recepción guardada · "+result.receipt?.purchaseOrderStatus);
   await loadTab();
  }catch(error){toast(error.message,true);}
  return;
 }
 if(event.target.id==="carrier-form"){
  event.preventDefault();
  const values=Object.fromEntries(new FormData(event.target).entries());
  try{
   await api("/api/economic/carriers",{method:"POST",body:JSON.stringify({
    name:values.name,carrierType:values.carrierType,contactName:values.contactName||null,
    phone:values.phone||null,email:values.email||null,serviceRegions:[]
   })});
   toast("Transportista registrado.");await loadTab();
  }catch(error){toast(error.message,true);}
  return;
 }
 if(event.target.id==="route-form"){
  event.preventDefault();
  const values=Object.fromEntries(new FormData(event.target).entries());
  try{
   await api("/api/economic/routes",{method:"POST",body:JSON.stringify({
    routeCode:values.routeCode,carrierId:values.carrierId||null,
    plannedStart:values.plannedStart?new Date(values.plannedStart).toISOString():null,
    driverName:values.driverName||null,vehicleReference:values.vehicleReference||null
   })});
   toast("Ruta planificada. Agrega sus paradas antes de despacharla.");await loadTab();
  }catch(error){toast(error.message,true);}
  return;
 }
 if(event.target.id==="route-stop-form"){
  event.preventDefault();
  const form=event.target,values=Object.fromEntries(new FormData(form).entries());
  try{
   await api("/api/economic/routes/"+encodeURIComponent(form.dataset.routeId)+"/stops",{
    method:"POST",body:JSON.stringify({
     sequence:Number(values.sequence),stopType:values.stopType,
     address:{address:values.address,city:values.city,state:values.state||null,country:values.country||"México"},
     contactName:values.contactName||null,contactPhone:values.contactPhone||null,
     plannedArrival:values.plannedArrival?new Date(values.plannedArrival).toISOString():null
    })
   });
   toast("Parada agregada a la ruta.");await loadTab();
  }catch(error){toast(error.message,true);}
  return;
 }
 if(event.target.id==="shipment-form"){
  event.preventDefault();
  const values=Object.fromEntries(new FormData(event.target).entries());
  try{
   await api("/api/economic/shipments",{method:"POST",body:JSON.stringify({
    sourceType:"manual",direction:"outbound",carrierId:values.carrierId||null,
    recipientName:values.recipientName,address:{address:values.address,city:values.city,state:values.state||null,country:"México"},
    trackingNumber:values.trackingNumber||null,
    expectedDeliveryAt:values.expectedDeliveryAt?new Date(values.expectedDeliveryAt).toISOString():null,
    idempotencyKey:crypto.randomUUID()
   })});
   toast("Envío creado en estado listo.");await loadTab();
  }catch(error){toast(error.message,true);}
  return;
 }
 if(event.target.id==="payment-form"){
  event.preventDefault();
  const values=Object.fromEntries(new FormData(event.target).entries());
  const amount=Number(values.amountMxn);
  if(!Number.isFinite(amount)||amount<=0||amount*100>Number.MAX_SAFE_INTEGER){toast("El importe debe ser mayor que cero.",true);return;}
  try{
   const sourceRef=String(values.sourceRef||"");
   let sourceType="manual",sourceId=null,direction=values.direction;
   if(sourceRef){
    const separator=sourceRef.indexOf(":");
    sourceType=sourceRef.slice(0,separator);
    sourceId=sourceRef.slice(separator+1);
    if(!["purchase_order","b2b_order"].includes(sourceType)||!sourceId){
     toast("La orden seleccionada no es válida.",true);return;
    }
    const selectedSource=event.target.elements.sourceRef.selectedOptions[0];
    const derivedDirection=selectedSource?.dataset.direction;
    if(!["payable","receivable"].includes(derivedDirection)){
     toast("No se pudo determinar si la operación corresponde a pagar o cobrar.",true);return;
    }
    direction=derivedDirection;
   }
   await api("/api/economic/payments",{method:"POST",body:JSON.stringify({
    direction,sourceType,sourceId,amountMinor:Math.round(amount*100),
    currency:"MXN",method:values.method,externalReference:values.externalReference||null,
    notes:values.notes||null,idempotencyKey:crypto.randomUUID()
   })});
   toast("Registro de pago guardado como pendiente. No se movió dinero.");await loadTab();
  }catch(error){toast(error.message,true);}
  return;
 }
 if(event.target.id==="reconciliation-form"){
  event.preventDefault();
  const values=Object.fromEntries(new FormData(event.target).entries());
  const amount=Number(values.statementAmountMxn);
  if(!Number.isFinite(amount)||amount<0||amount*100>Number.MAX_SAFE_INTEGER){toast("El importe del estado de cuenta no es válido.",true);return;}
  try{
   const result=await api("/api/economic/reconciliations",{method:"POST",body:JSON.stringify({
    source:values.source,statementReference:values.statementReference||null,currency:"MXN",
    lines:[{statementAmountMinor:Math.round(amount*100),paymentId:values.paymentId||null}]
   })});
   const batch=result.reconciliation;
   toast("Conciliación registrada · "+batch.matched+" coincidencias, "+batch.differences+" diferencias.");
   await loadTab();
  }catch(error){toast(error.message,true);}
  return;
 }

 if(event.target.matches(".agro-shipment-form")){
  event.preventDefault();
  const form=event.target,v=Object.fromEntries(new FormData(form).entries()),orderId=form.dataset.orderId;
  try{
   const order=await api("/api/economic/marketplace/orders");
   const current=(order.orders||[]).find(x=>x.orderId===orderId);
   if(!current){toast("No se encontró el pedido B2B en esta sucursal.",true);return;}
   const shipmentBody={sourceType:"b2b_order",sourceId:orderId,direction:"outbound",recipientName:v.recipientName,recipientPhone:v.recipientPhone||null,address:{address:v.address,city:v.city,state:v.state||"Querétaro",country:"México"},trackingNumber:v.trackingNumber||null,expectedDeliveryAt:v.expectedDeliveryAt?new Date(v.expectedDeliveryAt).toISOString():null,idempotencyKey:crypto.randomUUID()};
   await api("/api/economic/shipments",{method:"POST",body:JSON.stringify(shipmentBody)});
   toast("Envío creado en estado listo. Ahora vincula el volumen reservado.");
   await loadTab();
  }catch(e){toast(e.message,true);}
 }
 if(event.target.matches(".producer-intake-event-form")){
  event.preventDefault();
  const form=event.target,values=Object.fromEntries(new FormData(form).entries()),intakeId=form.dataset.intakeId;
  try{
   await api("/api/field/intakes/"+encodeURIComponent(intakeId)+"/events",{method:"POST",body:JSON.stringify({eventId:crypto.randomUUID(),status:values.status,publicMessage:String(values.publicMessage||"").trim()})});
   toast("Seguimiento guardado. El productor ya puede consultarlo.");
   await loadTab();
  }catch(error){toast(error.message,true);}
  return;
 }
 if(event.target.matches(".producer-signal-event-form")){
  event.preventDefault();
  const form=event.target,values=Object.fromEntries(new FormData(form).entries()),signalId=form.dataset.signalId;
  try{
   await api("/api/field/signals/"+encodeURIComponent(signalId)+"/events",{method:"POST",body:JSON.stringify({eventId:crypto.randomUUID(),status:values.status,publicMessage:String(values.publicMessage||"").trim()})});
   toast("Seguimiento del reporte guardado.");
   await loadTab();
  }catch(error){toast(error.message,true);}
  return;
 }
 if(event.target.matches(".agro-fulfillment-form")){
  event.preventDefault();
  const form=event.target,v=Object.fromEntries(new FormData(form).entries()),orderId=form.dataset.orderId;
  try{
   const orderResult=await api("/api/economic/marketplace/orders");
   const order=(orderResult.orders||[]).find(x=>x.orderId===orderId);
   if(!order){toast("No se encontró el pedido.",true);return;}
   await api("/api/agro/network/fulfillments",{method:"POST",body:JSON.stringify({orderId,shipmentId:v.shipmentId,quantity:v.quantity,quantityUnit:v.quantityUnit,idempotencyKey:crypto.randomUUID()})});
   toast("Entrega vinculada a la reserva y al envío.");
   await loadTab();
  }catch(e){toast(e.message,true);}
 }

 if(event.target.id==="password-recovery-request-form"){
  event.preventDefault();const form=new FormData(event.target);
  try{
   const result=await api("/api/auth/password-recovery/request",{method:"POST",body:JSON.stringify({email:form.get("email")})},false);
   showRecoveryRequest(result.message||"Si la cuenta existe, recibirás un correo con instrucciones para recuperar el acceso.",form.get("email"));
  }catch(e){showRecoveryRequest(e.message,form.get("email"));}
 }
 if(event.target.id==="password-recovery-complete-form"){
  event.preventDefault();const form=new FormData(event.target),password=String(form.get("password")||""),confirmPassword=String(form.get("confirmPassword")||"");
  if(password!==confirmPassword){showPasswordRecovery("Las contraseñas no coinciden.");return;}
  if(password.length<12||password.length>128){showPasswordRecovery("La contraseña debe tener entre 12 y 128 caracteres.");return;}
  try{
   await api("/api/auth/password-recovery/complete",{method:"POST",body:JSON.stringify({accessToken:state.recoverySession?.accessToken,password})},false);
   state.recoverySession=null;
   showLogin("Contraseña actualizada. Inicia sesión con la contraseña nueva.");
  }catch(e){showPasswordRecovery(e.message);}
 }
 if(event.target.id==="login-form"){
  event.preventDefault();const form=new FormData(event.target);
  try{
   const r=await api("/api/auth/login",{method:"POST",body:JSON.stringify({email:form.get("email"),password:form.get("password")})},false);
   state.user=r.user;state.scopes=r.scopes||[];
   await resumeAuthenticatedFlow();
  }catch(e){showLogin(e.message);}
 }
 if(event.target.id==="bootstrap-form"){
  event.preventDefault();const body=Object.fromEntries(new FormData(event.target).entries());
  try{
   await api("/api/platform/bootstrap",{method:"POST",body:JSON.stringify(body)});
   const identity=await api("/api/auth/me");state.user=identity.user;state.scopes=identity.scopes||[];
   if(!state.scopes.length)throw new Error("La inicialización terminó pero no devolvió una sucursal autorizada.");
   await enterWorkspace("organization");toast("Organización inicializada.");
  }catch(e){toast(e.message,true);}
 }
 if(event.target.id==="business-model-form"){
   event.preventDefault();const form=event.target,values=new FormData(form);
   const body={
    expectedRevision:Number(values.get("expectedRevision")),
    industryCode:values.get("industryCode"),
    organizationStructure:values.get("organizationStructure"),
    enabledModules:values.getAll("enabledModules"),
    settings:{
     currencyCode:String(values.get("currencyCode")||"").trim().toUpperCase(),
     timeZone:String(values.get("timeZone")||"").trim(),
     channels:values.getAll("channels"),
     inventoryMode:values.get("inventoryMode")
    }
   };
   try{
    const result=await api("/api/platform/business-model-profile",{method:"POST",body:JSON.stringify(body)});
    toast("Modelo guardado · revisión "+result.revision+".");
    await enterWorkspace("organization");
   }catch(e){toast(e.message,true);if(e.status===409)await loadTab();}
  }
  if(event.target.id==="catalog-item-form"){
  event.preventDefault();const values=Object.fromEntries(new FormData(event.target).entries());
  const price=Number(values.price);
  if(!Number.isFinite(price)||price<0||Math.round(price*100)>Number.MAX_SAFE_INTEGER){toast("Precio inválido.",true);return;}
  try{await api("/api/catalog/items",{method:"POST",body:JSON.stringify({name:values.name,priceMinor:Math.round(price*100),currency:values.currency,status:values.status})});toast("Producto guardado.");await loadTab();}
  catch(e){toast(e.message,true);}
 }
 if(event.target.id==="resource-assignment-form"){
  event.preventDefault();
  const values=Object.fromEntries(new FormData(event.target).entries());
  const [resourceType,resourceId]=String(values.resourceRef||"").split("::");
  if(!resourceType||!resourceId){toast("Selecciona un recurso válido.",true);return;}
  const body={resourceType,resourceId,membershipId:values.membershipId,workRole:values.workRole,expiresAt:values.expiresAt?new Date(values.expiresAt).toISOString():null};
  try{
   await api("/api/security/assignments",{method:"POST",body:JSON.stringify(body)});
   toast("Asignación creada y registrada en auditoría.");await loadTab();
  }catch(error){toast(error.message,true);}
  return;
 }
 if(event.target.id==="invitation-form"){
  event.preventDefault();const body=Object.fromEntries(new FormData(event.target).entries());
  try{
   const result=await api("/api/members/invitations",{method:"POST",body:JSON.stringify(body)});
   state.inviteUrl=result.invitation.inviteUrl;toast("Invitación creada. Comparte el enlace de un solo uso.");await loadTab();
  }catch(e){toast(e.message,true);}
 }
 if(event.target.id==="agro-unit-form"){
  event.preventDefault();const body=Object.fromEntries(new FormData(event.target).entries());
  try{await api("/api/agro/network/production-units",{method:"POST",body:JSON.stringify(body)});toast("Unidad productiva creada.");await loadTab();}
  catch(e){toast(e.message,true);}
 }
 if(event.target.id==="agro-cycle-form"){
  event.preventDefault();const v=Object.fromEntries(new FormData(event.target).entries());
  const body={...v,plannedQuantity:v.plannedQuantity===""?null:v.plannedQuantity,areaPlanted:v.areaPlanted===""?null:v.areaPlanted,startsOn:v.startsOn||new Date().toISOString().slice(0,10),expectedEndsOn:v.expectedEndsOn||null};
  try{await api("/api/agro/network/cycles",{method:"POST",body:JSON.stringify(body)});toast("Ciclo productivo registrado.");await loadTab();}
  catch(e){toast(e.message,true);}
 }
 if(event.target.id==="agro-lot-form"){
  event.preventDefault();const values=Object.fromEntries(new FormData(event.target).entries());const body={...values,productionCycleId:values.productionCycleId||null};
  try{await api("/api/agro/network/lots",{method:"POST",body:JSON.stringify(body)});toast("Lote registrado con trazabilidad.");await loadTab();}
  catch(e){toast(e.message,true);}
 }
 if(event.target.id==="agro-herd-form"){
  event.preventDefault();
  const v=Object.fromEntries(new FormData(event.target).entries());
  const body={productionUnitId:v.productionUnitId,batchCode:v.batchCode,speciesName:v.speciesName,speciesCode:v.speciesName.toLowerCase().includes("bovin")?"BOVINE":v.speciesName.toLowerCase().includes("porc")?"SWINE":v.speciesName.toLowerCase().includes("ov")?"OVINE":null,breedOrLine:v.breedOrLine,productionPurpose:v.productionPurpose,animalCount:Number(v.animalCount),averageLiveWeightKg:v.averageLiveWeightKg===""?null:Number(v.averageLiveWeightKg),startedOn:v.startedOn||null};
  try{await api("/api/agro/network/herds",{method:"POST",body:JSON.stringify(body)});toast("Hato registrado.");await loadTab();}
  catch(e){toast(e.message,true);}
 }
 if(event.target.matches(".agro-animal-form")){
  event.preventDefault();
  const form=event.target,v=Object.fromEntries(new FormData(form).entries()),herdId=form.dataset.herdId;
  const weight=v.currentWeightKg===""?null:Number(v.currentWeightKg);
  if(weight!==null&&(!Number.isFinite(weight)||weight<=0)){toast("El peso individual debe ser mayor que cero.",true);return;}
  const body={animalCode:v.animalCode,sex:v.sex,tagAuthority:v.tagAuthority,officialTagReference:v.officialTagReference||null,tagEvidenceStatus:v.tagEvidenceStatus,currentWeightKg:weight};
  try{
   await api("/api/agro/network/herds/"+encodeURIComponent(herdId)+"/animals",{method:"POST",body:JSON.stringify(body)});
   toast("Identificación individual guardada. Su validez oficial queda pendiente de revisión documental.");
   await loadTab();
  }catch(e){toast(e.message,true);}
 }
 if(event.target.matches(".agro-herd-event-form")){
  event.preventDefault();
  const form=event.target,v=Object.fromEntries(new FormData(form).entries()),herdId=form.dataset.herdId;
  const family=v.eventFamily,key=crypto.randomUUID(),count=Number(v.count||1),quantity=v.quantity===""?null:Number(v.quantity);
  if(!Number.isSafeInteger(count)||count<1){toast("El número de cabezas debe ser un entero mayor que cero.",true);return;}
  let path="",body={idempotencyKey:key,notes:v.notes||undefined};
  if(family==="health"){
   path="health";body={...body,eventType:v.eventType,animalsAffected:count,severity:v.severity||"unknown",diagnosis:v.notes||undefined,withdrawalDays:0};
  }else if(family==="feed"){
   path="feed";
   if(quantity===null||!Number.isFinite(quantity)||quantity<=0){toast("Captura una cantidad de alimento válida.",true);return;}
   const cost=v.costMxn===""?null:Number(v.costMxn);
   if(cost!==null&&(!Number.isFinite(cost)||cost<0||cost*100>Number.MAX_SAFE_INTEGER)){toast("Costo de alimento inválido.",true);return;}
   body={...body,feedType:v.eventType,ingredientOrProduct:v.notes||undefined,quantity,quantityUnit:v.quantityUnit,costMinor:cost===null?null:Math.round(cost*100),currency:"MXN"};
  }else if(family==="weight"){
   path="weights";
   if(quantity===null||!Number.isFinite(quantity)||quantity<=0){toast("Captura el peso promedio válido.",true);return;}
   body={...body,animalsSampled:count,averageWeightKg:quantity,method:v.notes||"Captura operativa"};
  }else if(family==="reproduction"){
   path="reproduction";body={...body,eventType:v.eventType,animalsInvolved:count,offspringCount:quantity===null?null:quantity,eventOutcome:v.notes||undefined};
  }else if(family==="movement"){
   path="movements";body={...body,movementType:v.eventType,animalsMoved:count,destinationHerdBatchId:v.destinationHerdBatchId||null,externalDocumentStatus:v.siniigaReference?"evidence_recorded":"not_connected",siniigaReference:v.siniigaReference||undefined,documentEvidence:v.siniigaReference?[{reference:v.siniigaReference,source:"manual"}]:[]};
  }else{toast("Tipo de registro pecuario no válido.",true);return;}
  try{
   const result=await api("/api/agro/network/herds/"+encodeURIComponent(herdId)+"/"+path,{method:"POST",body:JSON.stringify(body)});
   toast(result.replayed?"El evento ya existía; no se duplicó.":"Evento pecuario registrado.");
   await loadTab();
  }catch(e){toast(e.message,true);}
 }
 if(event.target.id==="agro-offer-form"){
  event.preventDefault();const v=Object.fromEntries(new FormData(event.target).entries()),price=Number(v.priceMxn);
  if(!Number.isFinite(price)||price<0||Math.round(price*100)>Number.MAX_SAFE_INTEGER){toast("Precio inválido.",true);return;}
  const body={productionLotId:v.productionLotId,quantity:v.quantity,minimumQuantity:v.minimumQuantity,priceMinor:Math.round(price*100),currency:"MXN",deliveryFrom:v.deliveryFrom||null,publish:true};
  try{await api("/api/agro/network/offers",{method:"POST",body:JSON.stringify(body)});toast("Oferta publicada en la red B2B.");await loadTab();}
  catch(e){toast(e.message,true);}
 }
 if(event.target.id==="agro-demand-form"){
  event.preventDefault();const form=event.target,v=Object.fromEntries(new FormData(form).entries()),price=Number(v.targetPriceMxn),qualityAttributes=[];
  for(let index=0;index<3;index++){
   const code=v["qualityCode"+index]||"",rawValue=v["qualityValue"+index]||"";
   if(!code&&!rawValue)continue;
   if(!code||rawValue===""){toast("Completa el parámetro y su valor, o deja la fila vacía.",true);return;}
   const option=form.querySelector('select[name="qualityCode'+index+'"]')?.selectedOptions?.[0],value=Number(rawValue);
   if(!option?.dataset.unit||!Number.isFinite(value)){toast("Revisa la medición de calidad "+(index+1)+".",true);return;}
   qualityAttributes.push({code,operator:v["qualityOperator"+index]||"lte",value,unit:option.dataset.unit,evidencePolicy:v.qualityEvidencePolicy||"instrument_or_lab",maxAgeDays:Number(v.qualityMaxAgeDays)||30});
  }
  if(new Set(qualityAttributes.map(item=>item.code)).size!==qualityAttributes.length){toast("No repitas el mismo parámetro de calidad.",true);return;}
  const body={productName:v.productName,productCategory:v.productCategory,quantity:v.quantity,quantityUnit:v.quantityUnit,targetPriceMinor:v.targetPriceMxn===""?null:Math.round(price*100),currency:"MXN",destinationStateCode:"MX-QRO",destinationMunicipalityCode:"22-014",destinationMunicipalityName:v.destinationMunicipalityName,visibility:"public",qualityRequirements:qualityAttributes.length?{schemaVersion:1,attributes:qualityAttributes}:{}};
  try{await api("/api/agro/network/demand",{method:"POST",body:JSON.stringify(body)});toast("Necesidad publicada.");await loadTab();}
  catch(e){toast(e.message,true);}
 }
 if(event.target.matches(".agro-loss-form")){
  event.preventDefault();
  const form=event.target,values=Object.fromEntries(new FormData(form).entries()),lotId=form.dataset.lotId;
  const lot=state.agroLots.find(x=>x.productionLotId===lotId);
  if(!lot){toast("No se pudo validar el lote.",true);return;}
  const estimated=values.estimatedValueMxn===""?null:Number(values.estimatedValueMxn);
  if(estimated!==null&&(!Number.isFinite(estimated)||estimated<0||estimated*100>Number.MAX_SAFE_INTEGER)){toast("Valor estimado inválido.",true);return;}
  const body={eventType:values.eventType,quantity:values.quantity,quantityUnit:lot.quantityUnit,rootCause:values.rootCause,correctiveAction:values.correctiveAction,estimatedValueMinor:estimated===null?null:Math.round(estimated*100),currency:"MXN",idempotencyKey:crypto.randomUUID()};
  try{
   const result=await api("/api/agro/network/lots/"+encodeURIComponent(lotId)+"/losses",{method:"POST",body:JSON.stringify(body)});
   toast(result.loss?.replayed?"Esta merma ya se había registrado; no se duplicó.":"Merma registrada y existencias actualizadas.");
   await loadTab();
  }catch(e){toast(e.message,true);}
 }
 if(event.target.matches(".agro-quality-form")){
  event.preventDefault();
  const form=event.target,values=Object.fromEntries(new FormData(form).entries()),lotId=form.dataset.lotId;
  const selectedMeasurements=[];
  for(let index=0;index<3;index++){
   const code=values["qualityCode"+index]||"",rawValue=values["qualityValue"+index]||"";
   if(!code&&!rawValue)continue;
   if(!code||rawValue===""){toast("Completa el parámetro y el valor de cada medición.",true);return;}
   const option=form.querySelector('select[name="qualityCode'+index+'"]')?.selectedOptions?.[0],value=Number(rawValue);
   if(!option?.dataset.unit||!Number.isFinite(value)){toast("Revisa la medición de calidad "+(index+1)+".",true);return;}
   selectedMeasurements.push({code,value,unit:option.dataset.unit,evidenceType:values.evidenceType||"instrument_measured",method:values.method,evidenceRef:values.evidenceRef||undefined,observedAt:values.observedAt?new Date(values.observedAt).toISOString():undefined});
  }
  if(selectedMeasurements.length&&(!values.method||!values.observedAt)){toast("Cada control medido requiere método y fecha de observación.",true);return;}
  if(selectedMeasurements.length&&["laboratory_test","certificate"].includes(values.evidenceType)&&!values.evidenceRef){toast("Agrega el folio del laboratorio o certificado.",true);return;}
  const body={status:values.status,checkType:values.checkType,method:values.method,notes:values.notes,results:selectedMeasurements.length?{schemaVersion:1,attributes:selectedMeasurements}:{capturedIn:"NODALTRA Agro"},evidence:values.evidenceRef?[{reference:values.evidenceRef,type:values.evidenceType}]:[]};
  try{
   await api("/api/agro/network/lots/"+encodeURIComponent(lotId)+"/quality-checks",{method:"POST",body:JSON.stringify(body)});
   toast("Control de calidad guardado en la trazabilidad del lote.");
   await loadTab();
  }catch(e){toast(e.message,true);}
 }
  if(event.target.id==="agro-quote-spec-map-form"){
   event.preventDefault();
   if(!state.scope?.permissions?.includes("agro.product-spec.declare")){toast("Tu rol no puede normalizar cotizaciones.",true);return;}
   const values=Object.fromEntries(new FormData(event.target).entries());
   try{
    const defs=JSON.parse(values.dimensionDefinitions||"[]"),dimensions={};
    for(const definition of defs){
     const code=definition.dimensionCode,prefix="quote_";
     if(definition.valueMode==="controlled")dimensions[code]={code:values[prefix+"controlled_"+code]};
     else if(definition.valueMode==="schemed")dimensions[code]={schemeCode:values[prefix+"scheme_"+code],code:values[prefix+"code_"+code]};
     else dimensions[code]={value:values[prefix+"numeric_"+code],unit:definition.unitCode};
    }
    const body={schemaCode:values.schemaCode,schemaVersion:Number(values.schemaVersion),normalizedSpecification:{schemaCode:values.schemaCode,schemaVersion:Number(values.schemaVersion),dimensions},mappingMethod:values.mappingMethod,mappingEvidenceReference:values.mappingEvidenceReference};
    const result=await api("/api/agro/network/reference/market-quote-spec-mappings/"+encodeURIComponent(values.quoteId),{method:"POST",body:JSON.stringify(body)});
    toast(result.mapping?.replayed?"El mapeo ya estaba enviado a revisión.":"Mapeo de cotización enviado a revisión independiente.");
    await loadTab();
   }catch(error){toast(error.message,true);}
  }
  if(event.target.id==="agro-quote-spec-review-form"){
   event.preventDefault();
   if(!state.scope?.permissions?.includes("agro.product-spec.verify")){toast("Tu rol no puede revisar mapeos de cotización.",true);return;}
   const values=Object.fromEntries(new FormData(event.target).entries());
   try{
    await api("/api/agro/network/reference/market-quote-spec-mappings/"+encodeURIComponent(values.quoteId)+"/"+encodeURIComponent(values.schemaCode)+"/"+encodeURIComponent(values.schemaVersion)+"/reviews",{method:"POST",body:JSON.stringify({decision:values.decision,reviewNote:values.reviewNote})});
    toast("Revisión de mapeo registrada sin modificar la declaración original.");
    await loadTab();
   }catch(error){toast(error.message,true);}
  }
  if(event.target.id==="agro-commercial-spec-lot-form"){
   event.preventDefault();state.selectedCommercialSpecLotId=new FormData(event.target).get("productionLotId");await loadTab();
  }
  if(event.target.id==="agro-commercial-spec-form"){
   event.preventDefault();
   if(!state.scope?.permissions?.includes("agro.product-spec.declare")){toast("Tu rol no puede declarar especificaciones comerciales.",true);return;}
   const form=event.target,values=Object.fromEntries(new FormData(form).entries());
   try{
    const definitions=JSON.parse(values.dimensionDefinitions||"[]"),dimensions={};
    for(const definition of definitions){
     const code=definition.dimensionCode;
     if(definition.valueMode==="controlled")dimensions[code]={code:values["controlled_"+code]};
     else if(definition.valueMode==="schemed")dimensions[code]={schemeCode:values["scheme_"+code],code:values["code_"+code]};
     else dimensions[code]={value:values["numeric_"+code],unit:definition.unitCode};
    }
    const observed=new Date(values.observedAt);if(!Number.isFinite(observed.getTime()))throw new Error("Indica una fecha de observación válida.");
    const body={schemaVersion:Number(values.schemaVersion),specification:{schemaCode:values.schemaCode,schemaVersion:Number(values.schemaVersion),dimensions},evidenceType:values.evidenceType,method:values.method,evidenceReference:values.evidenceReference,observedAt:observed.toISOString(),note:values.note,idempotencyKey:values.idempotencyKey||crypto.randomUUID()};
    form.elements.idempotencyKey.value=body.idempotencyKey;
    const result=await api("/api/agro/network/lots/"+encodeURIComponent(state.selectedCommercialSpecLotId)+"/commercial-specifications",{method:"POST",body:JSON.stringify(body)});
    toast(result.replayed?"La declaración ya existía; no se duplicó.":"Especificación comercial declarada; requiere revisión independiente.");await loadTab();
   }catch(error){toast(error.message,true);}
  }
  if(event.target.id==="agro-commercial-spec-review-form"){
   event.preventDefault();
   if(!state.scope?.permissions?.includes("agro.product-spec.verify")){toast("Tu rol no puede revisar especificaciones comerciales.",true);return;}
   const values=Object.fromEntries(new FormData(event.target).entries());
   try{
    await api("/api/agro/network/lots/"+encodeURIComponent(state.selectedCommercialSpecLotId)+"/commercial-specifications/"+encodeURIComponent(values.snapshotId)+"/reviews",{method:"POST",body:JSON.stringify({decision:values.decision,evidenceReference:values.evidenceReference,method:values.method,note:values.note})});
    toast("Revisión independiente registrada como evento inmutable.");await loadTab();
   }catch(error){toast(error.message,true);}
  }

 if(event.target.id==="agro-netback-select-form"){
  event.preventDefault();
  const values=Object.fromEntries(new FormData(event.target).entries());
  const margin=values.targetMarginPercent.trim();
  if(margin!==""&&(!Number.isFinite(Number(margin))||Number(margin)<1||Number(margin)>90)){
   toast("El margen objetivo debe estar entre 1% y 90%.",true);return;
  }
  state.selectedNetbackLotId=values.productionLotId;
  state.netbackTargetMarginBps=margin===""?"":String(Math.round(Number(margin)*100));
  await loadTab();
 }
 if(event.target.id==="agro-b2b-settlement-form"){
  event.preventDefault();
  if(!state.scope?.permissions?.includes("agro.settlement.manage")){toast("Tu rol no puede registrar liquidaciones B2B.",true);return;}
  const form=event.target,values=Object.fromEntries(new FormData(form).entries()),ids=new FormData(form).getAll("fulfillmentId");
  const toMinor=value=>{
   const raw=String(value??"").trim();if(!/^(0|[1-9]\d*)(?:\.(\d{1,2}))?$/.test(raw))throw new Error("Captura importes con máximo dos decimales.");
   const [whole,fraction=""]=raw.split("."),amount=BigInt(whole)*100n+BigInt((fraction+"00").slice(0,2));
   if(amount>BigInt(Number.MAX_SAFE_INTEGER))throw new Error("El importe supera el límite seguro.");return Number(amount);
  };
  try{
   const lines=ids.map(fulfillmentId=>{
    const line={fulfillmentId,grossAmountMinor:toMinor(values["grossAmountMinor_"+fulfillmentId])};
    for(const code of ["discountMinor","returnsMinor","rebateMinor","withholdingMinor","taxWithheldMinor","penaltyMinor","commissionMinor","freightMinor","otherDeductionMinor"])line[code]=toMinor(values[code+"_"+fulfillmentId]);
    return line;
   });
   const body={orderId:values.orderId,statementReference:values.statementReference,issuedOn:values.issuedOn,evidenceReference:values.evidenceReference||null,note:values.note,idempotencyKey:values.idempotencyKey||crypto.randomUUID(),lines};
   form.elements.idempotencyKey.value=body.idempotencyKey;
   const result=await api("/api/agro/network/settlements",{method:"POST",body:JSON.stringify(body)});
   toast(result.settlement?.replayed?"La liquidación ya existía; no se duplicó.":"Liquidación por entrega guardada con deducciones auditables.");await loadTab();
  }catch(error){toast(error.message,true);}
 }
 if(event.target.id==="agro-cost-coverage-form"){
  event.preventDefault();
  if(!state.scope?.permissions?.includes("agro.cost.coverage.attest")){
   toast("Tu rol no puede declarar cobertura completa de costos.",true);return;
  }
  const form=event.target,values=Object.fromEntries(new FormData(form).entries());
  const includedCostCodes=[],excludedCostCodes=[];
  for(const [code] of agroCoverageCostCodes){
   const classification=values["costCode_"+code];
   if(classification==="included")includedCostCodes.push(code);
   if(classification==="excluded")excludedCostCodes.push(code);
  }
  if(values.coverageStatus==="complete"&&includedCostCodes.length+excludedCostCodes.length!==agroCoverageCostCodes.length){
   toast("Para declarar cobertura completa clasifica todos los conceptos como incluidos o no aplicables.",true);return;
  }
  if(!values.note||values.note.trim().length<12){toast("Explica el alcance revisado y las exclusiones.",true);return;}
  const evidence=values.evidenceReference?[{type:values.evidenceType,reference:values.evidenceReference}]:[];
  const idempotencyKey=values.idempotencyKey||crypto.randomUUID();
  form.elements.idempotencyKey.value=idempotencyKey;
  const body={
   productionLotId:values.productionLotId,coverageStatus:values.coverageStatus,costScope:values.costScope,
   periodStart:values.periodStart,periodEnd:values.periodEnd,includedCostCodes,excludedCostCodes,
   evidence,note:values.note.trim(),idempotencyKey
  };
  try{
   const result=await api("/api/agro/network/costs/coverage-attestations",{method:"POST",body:JSON.stringify(body)});
   toast(result.replayed?"La declaración de cobertura ya existía; no se duplicó.":"Declaración de cobertura guardada como evento inmutable.");
   await loadTab();
  }catch(error){toast(error.message,true);}
 }
 if(event.target.id==="agro-cost-entry-form"){
  event.preventDefault();
  const form=event.target,values=Object.fromEntries(new FormData(form).entries());
  const amount=Number(values.amountMxn),quantity=values.quantity||"",unit=values.quantityUnit||"";
  if(!Number.isFinite(amount)||amount<=0||amount*100>Number.MAX_SAFE_INTEGER){toast("El importe debe ser positivo y estar dentro del límite admitido.",true);return;}
  if((quantity==="")!==(unit==="")){toast("Captura cantidad y unidad juntas, o deja ambos campos vacíos.",true);return;}
  const occurred=new Date(values.incurredAt);
  if(!Number.isFinite(occurred.getTime())){toast("Indica la fecha y hora efectiva del costo.",true);return;}
  if(values.recordBasis==="actual"&&occurred.getTime()>Date.now()+300000){toast("Un costo real no puede tener fecha futura. Usa presupuesto o pronóstico si todavía no ocurre.",true);return;}
  const evidence=values.evidenceRef?[{type:values.evidenceType,reference:values.evidenceRef,method:values.evidenceMethod||undefined}]:[];
  const idempotencyKey=values.idempotencyKey||crypto.randomUUID();
  form.elements.idempotencyKey.value=idempotencyKey;
  const body={
   domain:values.domain,costCode:values.costCode,recordBasis:values.recordBasis,recognitionBasis:values.recognitionBasis,
   incurredAt:occurred.toISOString(),quantity:quantity||null,quantityUnit:unit||null,
   amountMinor:Math.round(amount*100),currency:"MXN",sourceType:"manual",
   sourceId:"manual-"+idempotencyKey,sourceComponent:"primary",
   evidenceStatus:evidence.length?"documented":"declared",evidence,
   idempotencyKey
  };
  try{
   const result=await api("/api/agro/network/costs",{method:"POST",body:JSON.stringify(body)});
   toast(result.replayed?"El costo ya estaba registrado; no se duplicó.":"Costo guardado en el ledger.");
   form.reset();
   form.elements.idempotencyKey.value=crypto.randomUUID();
   await loadTab();
  }catch(error){toast(error.message,true);}
 }
 if(event.target.matches(".agro-cost-allocation-form")){
  event.preventDefault();
  const form=event.target,values=Object.fromEntries(new FormData(form).entries()),costEntryId=form.dataset.costEntryId;
  const [targetType,targetId]=(values.target||"").split("::");
  const amount=Number(values.allocatedMxn),method=values.allocationMethod||"direct";
  if(!targetType||!targetId){toast("Selecciona un destino productivo válido.",true);return;}
  if(!Number.isFinite(amount)||amount<=0||amount*100>Number.MAX_SAFE_INTEGER){toast("El importe de asignación debe ser positivo y válido.",true);return;}
  const idempotencyKey=values.idempotencyKey||crypto.randomUUID();
  form.elements.idempotencyKey.value=idempotencyKey;
  const body={
   targetType,targetId,allocatedAmountMinor:String(Math.round(amount*100)),allocationMethod:method,
   driverValue:method==="direct"?null:values.driverValue,
   driverUnit:method==="direct"?null:values.driverUnit,
   allocationNote:values.allocationNote||null,
   idempotencyKey
  };
  try{
   const result=await api("/api/agro/network/costs/"+encodeURIComponent(costEntryId)+"/allocations",{method:"POST",body:JSON.stringify(body)});
   toast(result.replayed?"La asignación ya existía; no se duplicó.":"Costo asignado al destino productivo.");
   await loadTab();
  }catch(error){toast(error.message,true);}
 }
 if(event.target.matches(".agro-cost-reversal-form")){
  event.preventDefault();
  const form=event.target,values=Object.fromEntries(new FormData(form).entries()),costEntryId=form.dataset.costEntryId;
  if(!confirm("Se registrará una reversión append-only del costo y de sus asignaciones vigentes. ¿Continuar?"))return;
  const idempotencyKey=values.idempotencyKey||crypto.randomUUID();
  form.elements.idempotencyKey.value=idempotencyKey;
  try{
   const result=await api("/api/agro/network/costs/"+encodeURIComponent(costEntryId)+"/reversals",{
    method:"POST",body:JSON.stringify({reason:values.reason,idempotencyKey,evidence:[]})
   });
   toast(result.replayed?"La reversión ya estaba registrada.":"Costo revertido con historial y motivo.");
   await loadTab();
  }catch(error){toast(error.message,true);}
 }
 if(event.target.id==="agro-cost-summary-form"){
  event.preventDefault();
  const form=event.target,values=Object.fromEntries(new FormData(form).entries()),[targetType,targetId]=(values.target||"").split("::");
  if(!targetType||!targetId){toast("Selecciona un destino productivo válido.",true);return;}
  const query=new URLSearchParams({targetType,targetId});
  try{
   const result=await api("/api/agro/network/costs/summary?"+query.toString());
   const target=$("#agro-cost-summary");
   if(target){
    const rows=(result.costSummary||[]).map(item=>'<article class="list-card"><div><strong>'+esc(agroCostCodeLabel(item.costCode))+' · '+esc(agroCostBasisLabel(item.recordBasis))+'</strong><small>'+esc(agroCostDomainLabel(item.domain))+' · '+esc(agroCostRecognitionLabel(item.recognitionBasis))+'</small></div><b>'+money(item.netAllocatedMinor,item.currency)+'</b></article>').join("");
    target.innerHTML=rows||'<p class="empty">Este destino todavía no tiene costos asignados.</p>';
   }
  }catch(error){toast(error.message,true);}
 }
 if(event.target.id==="agro-input-item-form"){
  event.preventDefault();
  const form=event.target,values=Object.fromEntries(new FormData(form).entries());
  const body={
   itemCode:values.itemCode,name:values.name,domain:values.domain,inputCategory:values.inputCategory,
   baseUnit:values.baseUnit,issuePolicy:values.issuePolicy,requiresSupplierBatch:values.requiresSupplierBatch==="true",
   expiryRequired:values.expiryRequired==="true",storageClass:values.storageClass,
   description:values.description||"",activeIngredient:values.activeIngredient||null,
   formulation:values.formulation||null,productRegistrationReference:values.productRegistrationReference||null
  };
  try{
   await api("/api/agro/network/inputs",{method:"POST",body:JSON.stringify(body)});
   toast("Artículo de insumo registrado.");
   form.reset();await loadTab();
  }catch(error){toast(error.message,true);}
 }
 if(event.target.id==="agro-input-consume-form"){
  event.preventDefault();
  const form=event.target,values=Object.fromEntries(new FormData(form).entries()),[targetType,targetId]=(values.target||"").split("::");
  if(!targetType||!targetId){toast("Selecciona el destino productivo.",true);return;}
  const idempotencyKey=values.idempotencyKey||crypto.randomUUID();form.elements.idempotencyKey.value=idempotencyKey;
  const body={quantity:values.quantity,targetType,targetId,inputLotId:values.inputLotId||null,note:values.note||null,idempotencyKey};
  try{
   const result=await api("/api/agro/network/inputs/"+encodeURIComponent(values.inputItemId)+"/consumptions",{method:"POST",body:JSON.stringify(body)});
   toast(result.replayed?"Consumo ya registrado; no se duplicó.":"Consumo registrado con su costo y asignación productiva.");
   form.reset();form.elements.idempotencyKey.value=crypto.randomUUID();await loadTab();
  }catch(error){toast(error.message,true);}
 }
 if(event.target.matches(".agro-input-waste-form")){
  event.preventDefault();
  const form=event.target,values=Object.fromEntries(new FormData(form).entries()),inputLotId=form.dataset.inputLotId;
  const key=values.idempotencyKey||crypto.randomUUID();form.elements.idempotencyKey.value=key;
  try{
   await api("/api/agro/network/inputs/lots/"+encodeURIComponent(inputLotId)+"/waste",{method:"POST",body:JSON.stringify({quantity:values.quantity,reason:values.reason,idempotencyKey:key})});
   toast("Merma de almacén registrada por separado del costo productivo.");await loadTab();
  }catch(error){toast(error.message,true);}
 }
 if(event.target.matches(".agro-input-adjust-form")){
  event.preventDefault();
  const form=event.target,values=Object.fromEntries(new FormData(form).entries()),inputLotId=form.dataset.inputLotId;
  const key=values.idempotencyKey||crypto.randomUUID();form.elements.idempotencyKey.value=key;
  const body={direction:values.direction,quantity:values.quantity,valueMinor:values.direction==="in"&&values.valueMinor!==""?Number(values.valueMinor):null,reason:values.reason,idempotencyKey:key};
  try{
   await api("/api/agro/network/inputs/lots/"+encodeURIComponent(inputLotId)+"/adjustments",{method:"POST",body:JSON.stringify(body)});
   toast("Ajuste de existencia registrado con motivo.");await loadTab();
  }catch(error){toast(error.message,true);}
 }
 if(event.target.matches(".agro-input-status-form")){
  event.preventDefault();
  const form=event.target,values=Object.fromEntries(new FormData(form).entries()),inputLotId=form.dataset.inputLotId;
  const key=values.idempotencyKey||crypto.randomUUID();form.elements.idempotencyKey.value=key;
  const body={status:values.status,reason:values.reason,evidenceType:values.evidenceType||null,evidenceReference:values.evidenceReference||null,idempotencyKey:key};
  try{
   await api("/api/agro/network/inputs/lots/"+encodeURIComponent(inputLotId)+"/status",{method:"POST",body:JSON.stringify(body)});
   toast("Estado del lote actualizado en el historial.");await loadTab();
  }catch(error){toast(error.message,true);}
 }
 if(event.target.matches(".agro-input-reversal-form")){
  event.preventDefault();
  const form=event.target,values=Object.fromEntries(new FormData(form).entries()),movementId=form.dataset.movementId;
  if(!confirm("Se restituirá stock y se registrará una reversión del costo y asignación, sin borrar el consumo original. ¿Continuar?"))return;
  const key=values.idempotencyKey||crypto.randomUUID();form.elements.idempotencyKey.value=key;
  try{
   await api("/api/agro/network/inputs/movements/"+encodeURIComponent(movementId)+"/reversals",{method:"POST",body:JSON.stringify({reason:values.reason,idempotencyKey:key})});
   toast("Consumo y costo revertidos con trazabilidad.");await loadTab();
  }catch(error){toast(error.message,true);}
 }
 if(event.target.id==="inventory-item-form"){
  event.preventDefault();const body=Object.fromEntries(new FormData(event.target).entries());
  try{await api("/api/inventory/items",{method:"POST",body:JSON.stringify(body)});toast("Ingrediente creado.");await loadTab();}
  catch(e){toast(e.message,true);}
 }
 if(event.target.id==="inventory-movement-form"){
  event.preventDefault();const form=event.target,values=Object.fromEntries(new FormData(form).entries());
  try{
   const result=await api("/api/inventory/movements",{method:"POST",body:JSON.stringify(values)});
   toast(result.movement?.replayed?"Movimiento ya registrado; no se duplicó.":"Movimiento guardado.");
   form.reset();form.elements.idempotencyKey.value=crypto.randomUUID();await loadTab();
  }catch(e){toast(e.message,true);}
 }
 if(event.target.id==="inventory-recipe-form"){
  event.preventDefault();const form=event.target;
  const components=[...form.querySelectorAll("[data-recipe-line]")].map(row=>({
   ingredientId:row.querySelector("[data-recipe-ingredient]").value,
   quantity:row.querySelector("[data-recipe-quantity]").value.trim()
  })).filter(x=>x.ingredientId&&x.quantity);
  try{
   await api("/api/inventory/recipes",{method:"POST",body:JSON.stringify({productId:form.elements.productId.value,components})});
   toast("Receta guardada. El consumo se aplicará al aceptar pedidos.");await loadTab();
  }catch(e){toast(e.message,true);}
 }
});

root.addEventListener("click",async event=>{

 const mfaCancel=event.target.closest("[data-mfa-cancel-pending]");
 if(mfaCancel){
  if(!confirm("¿Cancelar este enrolamiento pendiente? El autenticador todavía no está verificado."))return;
  try{
   await api("/api/auth/mfa/unenroll",{method:"POST",body:JSON.stringify({factorId:mfaCancel.dataset.mfaCancelPending})});
   state.pendingMfaEnrollment=null;
   const status=await api("/api/auth/mfa/status");
   state.mfaStatus=status;
   if(status.requiresEnrollment)showMfaEnrollmentRequired("El enrolamiento se canceló. Registra un autenticador para continuar.");
   else await loadMfaSecurityTab($("#page"));
  }catch(error){toast(error.message,true);}
  return;
 }
 const mfaRemove=event.target.closest("[data-mfa-unenroll]");
 if(mfaRemove){
  if(!confirm("¿Retirar este autenticador? Comprueba que conservas otro dispositivo verificado antes de continuar."))return;
  try{
   const result=await api("/api/auth/mfa/unenroll",{method:"POST",body:JSON.stringify({factorId:mfaRemove.dataset.mfaUnenroll})});
   if(result.signedOut){
    state.user=null;state.scopes=[];state.scope=null;state.mfaStatus=null;
    showLogin("El autenticador se retiró. Inicia sesión de nuevo para renovar la seguridad de tu cuenta.");
    return;
   }
   toast("Autenticador retirado.");
   state.mfaStatus=await api("/api/auth/mfa/status");
   await loadMfaSecurityTab($("#page"));
  }catch(error){toast(error.message,true);}
  return;
 }
 const assignmentRevoke=event.target.closest("[data-revoke-assignment]");
 if(assignmentRevoke){
  if(!confirm("¿Revocar el acceso asignado a este recurso? La persona perderá acceso en su siguiente solicitud."))return;
  const [resourceType,assignmentId]=assignmentRevoke.dataset.revokeAssignment.split("::");
  try{await api("/api/security/assignments/"+encodeURIComponent(resourceType)+"/"+encodeURIComponent(assignmentId),{method:"DELETE"});toast("Asignación revocada y registrada en auditoría.");await loadTab();}
  catch(error){toast(error.message,true);}
  return;
 }
 const problemCaseOpen=event.target.closest("[data-problem-case-open]");
 if(problemCaseOpen){state.selectedProblemCaseId=problemCaseOpen.dataset.problemCaseOpen;await loadTab();return;}
 const poOpen=event.target.closest("[data-po-open]");
 if(poOpen){state.selectedPurchaseOrderId=poOpen.dataset.poOpen;await loadTab();return;}
 const poTransition=event.target.closest("[data-po-transition]");
 if(poTransition){
  const action=poTransition.dataset.poTransition;
  if(!["submit","approve","order","cancel"].includes(action)){toast("Transición de compra no permitida.",true);return;}
  try{
   await api("/api/economic/purchase-orders/"+encodeURIComponent(poTransition.dataset.poId)+"/"+action,{method:"POST",body:JSON.stringify({})});
   toast("Estado de la orden actualizado · "+action+".");await loadTab();
  }catch(error){toast(error.message,true);}
  return;
 }
 const routeOpen=event.target.closest("[data-route-open]");
 if(routeOpen){state.selectedRouteId=routeOpen.dataset.routeOpen;await loadTab();return;}
 const routeDispatch=event.target.closest("[data-route-dispatch]");
 if(routeDispatch){
  try{await api("/api/economic/routes/"+encodeURIComponent(routeDispatch.dataset.routeDispatch)+"/dispatch",{method:"POST",body:JSON.stringify({})});toast("Ruta despachada.");await loadTab();}
  catch(error){toast(error.message,true);}
  return;
 }
 const stopStatus=event.target.closest("[data-stop-status]");
 if(stopStatus){
  try{
   const next=stopStatus.dataset.stopStatus;
   const note=next==="failed"?window.prompt("Describe la incidencia de esta parada (obligatorio):",""):"";
   if(next==="failed"&&!String(note||"").trim()){toast("La incidencia requiere un motivo.",true);return;}
   await api("/api/economic/routes/"+encodeURIComponent(stopStatus.dataset.routeId)+"/stops/"+encodeURIComponent(stopStatus.dataset.stopId)+"/status",{method:"POST",body:JSON.stringify({status:next,note:String(note||"").trim()||null})});
   toast("Parada actualizada · "+next+".");await loadTab();
  }catch(error){toast(error.message,true);}
  return;
 }
 const shipmentStatusButton=event.target.closest("[data-shipment-status]");
 if(shipmentStatusButton){
  try{
   const next=shipmentStatusButton.dataset.shipmentStatus;
   const requiresNote=["failed","returned","cancelled"].includes(next);
   const note=requiresNote?window.prompt("Describe el motivo de esta incidencia o cierre (obligatorio):",""):"";
   if(requiresNote&&!String(note||"").trim()){toast("Se requiere un motivo para registrar esta incidencia.",true);return;}
   await api("/api/economic/shipments/"+encodeURIComponent(shipmentStatusButton.dataset.shipmentId)+"/status",{method:"POST",body:JSON.stringify({status:next,note:String(note||"").trim()||null})});
   toast("Estado del envío actualizado.");await loadTab();
  }catch(error){toast(error.message,true);}
  return;
 }
 const paymentStatusButton=event.target.closest("[data-payment-status]");
 if(paymentStatusButton){
  try{
   await api("/api/economic/payments/"+encodeURIComponent(paymentStatusButton.dataset.paymentId)+"/status",{method:"POST",body:JSON.stringify({status:paymentStatusButton.dataset.paymentStatus})});
   toast(paymentStatusButton.dataset.paymentStatus==="settled"?"Liquidación registrada manualmente.":"Estado del pago actualizado.");
   await loadTab();
  }catch(error){toast(error.message,true);}
  return;
 }

 const recoveryAction=event.target.closest("[data-action]")?.dataset.action;
 if(recoveryAction==="forgot-password"){
  const email=$("#login-form")?.elements.email?.value||"";
  showRecoveryRequest("",email.trim());
  return;
 }
 if(recoveryAction==="back-to-login"){
  state.recoverySession=null;
  showLogin();
  return;
 }
 const decision=event.target.closest("[data-agro-order-decision]");
 if(decision){
  try{await api("/api/economic/marketplace/orders/"+encodeURIComponent(decision.dataset.orderId)+"/decision",{method:"POST",body:JSON.stringify({decision:decision.dataset.agroOrderDecision})});toast("Decisión del pedido registrada.");await loadTab();}
  catch(e){toast(e.message,true);}return;
 }
 const orderStatus=event.target.closest("[data-agro-order-status]");
 if(orderStatus){
  try{await api("/api/economic/marketplace/orders/"+encodeURIComponent(orderStatus.dataset.orderId)+"/status",{method:"POST",body:JSON.stringify({status:orderStatus.dataset.agroOrderStatus})});toast("Estado del pedido actualizado.");await loadTab();}
  catch(e){toast(e.message,true);}return;
 }
 const fulfillmentStatus=event.target.closest("[data-agro-fulfillment-status]");
 if(fulfillmentStatus){
  const next=fulfillmentStatus.dataset.agroFulfillmentStatus,orderId=fulfillmentStatus.dataset.orderId;
  try{
   const requiresNote=["failed","returned","cancelled"].includes(next);
   const note=requiresNote?window.prompt("Describe el motivo de la incidencia o devolución (obligatorio):",""):"";
   if(requiresNote&&!String(note||"").trim()){toast("Se requiere un motivo para registrar esta incidencia.",true);return;}
   await api("/api/economic/shipments/"+encodeURIComponent(fulfillmentStatus.dataset.shipmentId)+"/status",{method:"POST",body:JSON.stringify({status:next,note:String(note||"").trim()||null})});
   if(next==="dispatched")await api("/api/economic/marketplace/orders/"+encodeURIComponent(orderId)+"/status",{method:"POST",body:JSON.stringify({status:"dispatched"})});
   if(next==="delivered")await api("/api/economic/marketplace/orders/"+encodeURIComponent(orderId)+"/status",{method:"POST",body:JSON.stringify({status:"delivered"})});
   toast(next==="delivered"?"Entrega confirmada.":"Avance logístico actualizado.");
   await loadTab();
  }catch(e){toast(e.message,true);}return;
 }

 const traceButton=event.target.closest("[data-agro-trace]");
 if(traceButton){
  const lotId=traceButton.dataset.agroTrace;
  try{
   const result=await api("/api/agro/network/lots/"+encodeURIComponent(lotId)+"/traceability");
   const target=$("#agro-trace-"+lotId);
   if(target)target.innerHTML=(result.events||[]).map(item=>'<article class="list-card"><div><strong>'+esc(item.eventType)+'</strong><small>'+date(item.occurredAt)+' · secuencia '+esc(item.sequence)+'</small><small>'+esc(JSON.stringify(item.details||{}))+'</small></div><span class="pill">'+esc((item.eventHash||"").slice(0,12))+'</span></article>').join("")||'<p class="empty">Este lote aún no tiene eventos.</p>';
  }catch(e){toast(e.message,true);}
  return;
 }
 const herdAnimalsButton=event.target.closest("[data-herd-animals]");
 if(herdAnimalsButton){
  const herdId=herdAnimalsButton.dataset.herdAnimals;
  try{
   const result=await api("/api/agro/network/herds/"+encodeURIComponent(herdId)+"/animals");
   const target=$("#herd-animals-"+herdId);
   if(target)target.innerHTML=(result.animals||[]).map(animal=>'<article class="list-card"><div><strong>'+esc(animal.animalCode)+'</strong><small>'+esc(animal.sex)+' · '+esc(animal.tagAuthority)+' · '+esc(animal.tagEvidenceStatus)+'</small><small>Identificador: '+esc(animal.officialTagReference||"Sin referencia oficial")+' · '+esc(animal.status)+'</small></div><b>'+esc(animal.currentWeightKg||"—")+' kg</b></article>').join("")||'<p class="empty">No hay animales individuales identificados en este hato.</p>';
  }catch(e){toast(e.message,true);}
  return;
 }
 const herdEventsButton=event.target.closest("[data-herd-events]");
 if(herdEventsButton){
  const herdId=herdEventsButton.dataset.herdEvents;
  try{
   const result=await api("/api/agro/network/herds/"+encodeURIComponent(herdId)+"/events");
   const target=$("#herd-events-"+herdId);
   if(target)target.innerHTML=(result.events||[]).map(item=>'<article class="list-card"><div><strong>'+esc(item.category)+' · '+esc(item.event_type)+'</strong><small>'+date(item.event_at)+' · '+esc(JSON.stringify(item.details||{}))+'</small></div></article>').join("")||'<p class="empty">Sin eventos registrados para este hato.</p>';
  }catch(e){toast(e.message,true);}
  return;
 }
 const matchButton=event.target.closest("[data-agro-match-demand]");
 if(matchButton){
  const demandId=matchButton.dataset.agroMatchDemand;
  try{
   const result=await api("/api/agro/network/demand/"+encodeURIComponent(demandId)+"/matches");
   const target=$("#agro-matches-"+demandId);
   const matchMarkup=(result.matches||[]).map(match=>'<article class="list-card"><div><strong>'+esc(match.productName)+'</strong><small>'+esc(match.quantityAvailable)+' '+esc(match.quantityUnit)+' · '+esc(match.stateCode)+' · coincidencia '+Number(match.matchScore).toFixed(0)+'/100</small><small>'+esc(match.scoreBreakdown?JSON.stringify(match.scoreBreakdown):"")+'</small></div><b>'+money(match.priceMinor,match.currency)+'</b><button class="button primary" data-agro-order-match="'+esc(match.matchId)+'" type="button">Solicitar lote</button></article>').join("");
   const statusLabels={insufficient_evidence:"Evidencia insuficiente",incompatible:"No cumple los requisitos",invalid_requirements:"Requisitos inválidos"};
   const qualityDiagnosticMarkup=(result.qualityExclusions||[]).map(item=>'<article class="list-card"><div><strong>'+esc(item.productName||item.title||"Oferta publicada")+'</strong><small>'+esc(statusLabels[item.status]||item.status)+' · '+esc(item.stateCode||"")+' · '+esc(item.municipalityName||"")+'</small><small>'+esc(item.reason||"No se pudo validar la calidad.")+'</small><small>Faltan evidencias: '+esc((item.missingAttributes||[]).map(agroQualityLabel).join(", ")||"ninguna")+' · Incumple: '+esc((item.failedAttributes||[]).map(agroQualityLabel).join(", ")||"ninguno")+'</small></div></article>').join("");
   const qualityDiagnostics=(Number(result.qualityExclusionsCount)>0?'<section class="panel"><span class="eyebrow">REVISIÓN DE CALIDAD</span><h3>'+Number(result.qualityExclusionsCount)+' oferta(s) excluida(s) por calidad o falta de evidencia</h3>'+qualityDiagnosticMarkup+'</section>':"");
   if(target)target.innerHTML=(matchMarkup||'<p class="empty">No se encontraron ofertas compatibles con la demanda.</p>')+qualityDiagnostics;
  }catch(e){toast(e.message,true);}
  return;
 }
 const orderButton=event.target.closest("[data-agro-order-match]");
 if(orderButton){
  try{await api("/api/agro/network/matches/"+encodeURIComponent(orderButton.dataset.agroOrderMatch)+"/order",{method:"POST",body:JSON.stringify({idempotencyKey:crypto.randomUUID()})});toast("Pedido B2B creado y existencias reservadas.");await loadTab();}
  catch(e){toast(e.message,true);}
  return;
 }
 const queueKind=event.target.closest("[data-queue-kind]");
 if(queueKind){
  state.producerQueueKind=queueKind.dataset.queueKind==="signals"?"signals":"intakes";
  await loadTab();
  return;
 }
 const tab=event.target.closest("[data-tab]");
 if(tab){state.tab=tab.dataset.tab;$("[data-tab]").forEach(b=>b.classList.toggle("active",b.dataset.tab===state.tab));const crumb=$("#breadcrumb-current");if(crumb)crumb.textContent=tab.textContent.trim();await loadTab();return;}
 const action=event.target.closest("[data-action]");
 if(action){
  if(action.dataset.action==="logout")await logout();
  else if(action.dataset.action==="refresh")await loadTab();
  else if(action.dataset.action==="copy-invitation"){
   try{await navigator.clipboard.writeText(state.inviteUrl);toast("Enlace copiado.");}
   catch{const field=$("#invite-url");if(field){field.select();document.execCommand("copy");toast("Enlace copiado.");}else toast("No se pudo copiar el enlace.",true);}
  }
  else if(action.dataset.action==="add-recipe-line"){
   const lines=$("#recipe-lines"),first=lines?.querySelector("[data-recipe-line]");
   if(lines&&first&&lines.children.length<100){const clone=first.cloneNode(true);clone.querySelector("select").value="";clone.querySelector("input").value="";lines.append(clone);}
   else toast("La receta admite hasta 100 ingredientes.",true);
  }
  else if(action.dataset.action==="catalog-takeover"){
   if(confirm("¿Tomar control de este catálogo? Las sincronizaciones externas quedarán bloqueadas para esta sucursal.")){
    try{await api("/api/catalog/source-mode",{method:"POST",body:JSON.stringify({sourceMode:"manual"})});toast("Catálogo bajo administración de NODALTRA.");await loadTab();}
    catch(e){toast(e.message,true);}
   }
  }
  else if(action.dataset.action==="submit-order")await submitOrder();
  else if(action.dataset.action==="use-device"){
   const id=$("#device-id")?.value.trim()||"";
   if(!/^[A-Za-z0-9][A-Za-z0-9._:-]{2,79}$/.test(id)){toast("ID de terminal inválido.",true);return;}
   state.deviceId=id;localStorage.setItem("nodaltra-device-id",id);
   toast("Se usará esta terminal. El servidor verificará que esté autorizada.");
  }
  else if(action.dataset.action==="register-device"){
   const id=$("#device-id")?.value.trim()||"";
   if(!/^[A-Za-z0-9][A-Za-z0-9._:-]{2,79}$/.test(id)){toast("ID de terminal inválido.",true);return;}
   try{await api("/api/devices/register",{method:"POST",body:JSON.stringify({deviceId:id})});state.deviceId=id;localStorage.setItem("nodaltra-device-id",id);toast("Terminal registrada.");await loadTab();}
   catch(e){toast(e.message,true);}
  }
 }
 const editCatalog=event.target.closest("[data-catalog-edit]");
 if(editCatalog){
  const name=prompt("Nombre del producto",editCatalog.dataset.name);if(name===null)return;
  const priceText=prompt("Precio en pesos",String(Number(editCatalog.dataset.price)/100));if(priceText===null)return;
  const price=Number(priceText);
  if(!name.trim()||!Number.isFinite(price)||price<0||Math.round(price*100)>Number.MAX_SAFE_INTEGER){toast("Nombre o precio inválido.",true);return;}
  const status=confirm("¿Mantener el producto activo? Aceptar = activo; Cancelar = inactivo.")?"active":"inactive";
  try{await api("/api/catalog/items/"+encodeURIComponent(editCatalog.dataset.catalogEdit),{method:"PUT",body:JSON.stringify({name:name.trim(),priceMinor:Math.round(price*100),currency:editCatalog.dataset.currency,status,expectedCatalogVersion:editCatalog.dataset.catalogVersion})});toast("Producto actualizado.");await loadTab();}
  catch(e){toast(e.message,true);}
 }
 const accept=event.target.closest("[data-accept]");if(accept)await acceptOrder(accept);
 const ticket=event.target.closest("[data-ticket]");if(ticket)await transitionTicket(ticket);
 const suspendMemberButton=event.target.closest("[data-suspend-member]");
 if(suspendMemberButton&&confirm("¿Suspender a este miembro en toda la organización? Perderá acceso a todas las sucursales.")){
  try{await api("/api/members/"+encodeURIComponent(suspendMemberButton.dataset.suspendMember)+"/suspend",{method:"POST"});toast("Miembro suspendido.");await loadTab();}
  catch(e){toast(e.message,true);}
 }
 const revokeInvitationButton=event.target.closest("[data-revoke-invitation]");
 if(revokeInvitationButton&&confirm("¿Revocar esta invitación? El enlace dejará de funcionar.")){
  try{await api("/api/members/invitations/"+encodeURIComponent(revokeInvitationButton.dataset.revokeInvitation)+"/revoke",{method:"POST"});toast("Invitación revocada.");await loadTab();}
  catch(e){toast(e.message,true);}
 }
 const revoke=event.target.closest("[data-revoke]");
 if(revoke&&confirm("¿Revocar esta terminal?")){
  try{await api("/api/devices/"+encodeURIComponent(revoke.dataset.revoke)+"/revoke",{method:"POST"});toast("Terminal revocada.");await loadTab();}
  catch(e){toast(e.message,true);}
 }
});


root.addEventListener("input",event=>{
 if(event.target.id==="agro-economic-search"){filterAgroEconomicRows();return;}
 if(event.target.id!=="global-search")return;
 const query=event.target.value.trim().toLocaleLowerCase("es-MX");
 $(".nav-entry").forEach(item=>{item.hidden=Boolean(query)&&!item.textContent.toLocaleLowerCase("es-MX").includes(query);});
 $(".nav-group").forEach(group=>{group.hidden=!group.querySelector(".nav-entry:not([hidden])");});
});
document.addEventListener("keydown",event=>{
 if((event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==="k"){event.preventDefault();$("#global-search")?.focus();}
 if(event.key==="Escape"&&document.activeElement?.id==="global-search"){
  const input=$("#global-search");input.value="";input.dispatchEvent(new Event("input",{bubbles:true}));input.blur();
 }
});
root.addEventListener("change",async event=>{
 if(event.target.id==="purchase-order-supplier"||event.target.id==="agro-supplier-item-supplier"){
  const supplierId=event.target.value;
  const itemSelect=$("#purchase-order-supplier-item");
  if(event.target.id==="purchase-order-supplier"&&itemSelect){
   for(const option of itemSelect.options){
    if(!option.value){option.hidden=false;continue;}
    option.hidden=option.dataset.supplierId!==supplierId;
   }
   if(itemSelect.selectedOptions[0]?.hidden)itemSelect.value="";
  }
  const supplierCurrency=event.target.selectedOptions[0]?.dataset.currency||"MXN";
  const form=event.target.closest("form");
  const currencySelect=form?.elements?.currency;
  if(currencySelect)currencySelect.value=supplierCurrency;
  return;
 }
 if(event.target.id==="agro-cost-domain"){
  const select=$("#agro-cost-code");
  if(select)select.innerHTML=agroCostCodeOptionsMarkup(event.target.value);
  return;
 }
 if(event.target.matches(".agro-cost-allocation-method")){
  const form=event.target.closest(".agro-cost-allocation-form");
  const usesDriver=event.target.value!=="direct";
  for(const name of ["driverValue","driverUnit"]){
   const input=form?.elements?.[name];
   if(input){input.disabled=!usesDriver;input.required=usesDriver;if(!usesDriver)input.value="";}
  }
  return;
 }
 if(event.target.id==="agro-demand-category"){
  const form=event.target.closest("#agro-demand-form"),options=agroQualityOptionsMarkup(event.target.value);
  if(form)for(let index=0;index<3;index++){const select=form.querySelector('select[name="qualityCode'+index+'"]');if(select)select.innerHTML='<option value="">Sin requisito adicional</option>'+options;}
  return;
 }
 if(event.target.id==="assignment-resource"){
  const type=String(event.target.value||"").split("::")[0];
  const roles={
   "purchase-order":[["procurement_clerk","Auxiliar de compras"],["observer","Observador"]],
   "shipment":[["driver","Conductor"],["dispatcher","Coordinador de despacho"],["observer","Observador"]],
   "route":[["driver","Conductor"],["dispatcher","Coordinador de despacho"],["observer","Observador"]],
   "problem-case":[["field_advisor","Técnico de campo"],["quality_inspector","Inspector de calidad"],["case_owner","Responsable del expediente"]]
  }[type]||[];
  const select=$("#assignment-work-role");
  if(select){select.innerHTML=roles.map(([value,label])=>'<option value="'+value+'">'+label+'</option>').join("");}
  return;
 }

 if(event.target.id==="agro-municipality"){
  state.municipalityCode=event.target.value||"";
  await loadTab();
  return;
 }
 if(event.target.id==="agro-economic-source"){filterAgroEconomicRows();return;}
 if(event.target.id==="payment-source"){
  const selected=event.target.selectedOptions[0];
  const direction=selected?.dataset.direction;
  if(direction==="payable"||direction==="receivable"){
   const directionSelect=$("#payment-direction");
   if(directionSelect)directionSelect.value=direction;
  }
  return;
 }
 if(event.target.id==="business-model-industry")updateBusinessModelModulePreview();
 if(event.target.closest("#inventory-movement-form")){
  const form=event.target.closest("#inventory-movement-form"),type=form.elements.movementType.value;
  if(event.target.name==="movementType"||event.target.name==="direction"){
   if(type==="receipt")form.elements.direction.value="in";
   else if(type==="waste")form.elements.direction.value="out";
  }
 }
 if(event.target.id==="scope-select"){
  state.scope=state.scopes[Number(event.target.value)];state.inviteUrl="";
  localStorage.setItem("nodaltra-active-scope",JSON.stringify({tenantId:state.scope.tenantId,locationId:state.scope.locationId}));
  await enterWorkspace(state.tab);
 }
});

async function enterWorkspace(preferredTab=null){
 if(!state.scopes.length){showNoAccess(false);return;}
 chooseScope();
 const data=await api("/api/platform/business-model-profile");
 state.businessModels=data.models||[];
 state.businessProfile=data.profile?.profile?{...data.profile.profile,revision:Number(data.revision)}:null;
 state.enabledModules=state.businessProfile?.enabledModules||[];
 const canManage=state.scope?.permissions?.includes("platform.organization.manage");
 if(!data.configured){
  state.tab=canManage?"organization":"overview";
 }else{
  state.tab=preferredTab||state.tab||"overview";
  const needed={orders:"orders_basic",kitchen:"kitchen_kds",catalog:"catalog_basic",inventory:"inventory_ingredient_ledger",procurement:"procurement",finance:"finance_cash_payments"};
  const required=needed[state.tab];
  if(required&&!state.enabledModules.includes(required))state.tab="overview";
  if(state.tab==="logistics"&&!(state.enabledModules.includes("carrier_network")||state.enabledModules.includes("logistics_dispatch")))state.tab="overview";
  const readPermissions={procurement:"procurement.read",logistics:"logistics.read",finance:"finance.read"};
  if(readPermissions[state.tab]&&!state.scope?.permissions?.includes(readPermissions[state.tab]))state.tab="overview";
  if((state.tab==="team"||state.tab==="requests")&&!state.scope?.permissions?.includes("team.manage"))state.tab="overview";
  if(state.tab==="organization"&&!canManage)state.tab="overview";
   if((state.tab==="agro"||state.tab==="agro-market"||state.tab==="flows")&&!state.scope?.permissions?.includes("operations.read"))state.tab="overview";
  if(state.tab==="agro-network"&&!state.enabledModules.includes("agro_marketplace"))state.tab="overview";
 }
 renderShell();
 await loadTab();
}

async function completeAuthenticatedFlow(){
 if(pendingInvitation()){
  await acceptPendingInvitation();
  if(!state.scopes.length)throw new Error("La invitación se aceptó pero no devolvió una sucursal activa.");
 }
 const status=await api("/api/auth/bootstrap-status",{},false);
 if(!state.scopes.length&&status.bootstrapRequired&&status.bootstrapAvailable){showBootstrap();return;}
 if(!state.scopes.length){showNoAccess(status.bootstrapRequired);return;}
 await enterWorkspace();
}

async function resumeAuthenticatedFlow(){
 const identity=await api("/api/auth/me");
 state.user=identity.user;
 state.scopes=identity.scopes||[];
 const status=await api("/api/auth/mfa/status");
 state.mfaStatus=status;
 if(status.needsChallenge){showMfaChallenge(status);return;}
 if(status.requiresEnrollment){showMfaEnrollmentRequired();return;}
 await completeAuthenticatedFlow();
}

async function start(){
 const recovery=readRecoveryFragment();
 if(recovery){
  if(recovery.error){showLogin(recovery.error);return;}
  state.recoverySession=recovery;
  showPasswordRecovery();
  return;
 }
 showLogin();
 try{
  await resumeAuthenticatedFlow();
 }catch(error){
  if(error.status===401){showLogin();return;}
  showLogin(error.message||"Servicio temporalmente no disponible.");
 }
}

root.addEventListener("click",event=>{if(event.target.closest('[data-action="retry"]'))start();});
void start();
}
