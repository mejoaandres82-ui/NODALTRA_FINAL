import "./field.css";

const root = document.querySelector("#app");
const state = { user: null, scopes: [], scope: null, flow: null, receipt: null, busy: false, toastTimer: null, assistant: { messages: [], busy: false, suggestedFlow: null, provider: "" }, myIntakes: [], myIntakesLoaded: false };
const $ = selector => document.querySelector(selector);
const esc = value => String(value ?? "").replace(/[&<>"']/g, char => ({
  "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
}[char]));
const FLOW_DEFS = {
  sale_request: {
    title: "Quiero vender mi producción",
    intro: "Vamos a preparar la información para que tu equipo pueda revisar opciones de venta.",
    steps: [
      { key:"product", label:"¿Qué producto quieres vender?", help:"Escribe o dicta el nombre del producto. Por ejemplo: maíz, frijol, leche o miel.", kind:"text", required:true, placeholder:"Ej. maíz, frijol o miel" },
      { key:"quantity", label:"¿Cuánto producto tienes?", help:"Puedes poner una cantidad aproximada. Si todavía no la sabes, puedes continuar.", kind:"number", placeholder:"Ej. 40" },
      { key:"unit", label:"¿Cómo cuentas tu producto?", help:"Elige la forma que usas normalmente para contar tu producto.", kind:"choice", options:[["kg","Kilogramos"],["tonelada","Toneladas"],["costal","Costales"],["caja","Cajas"],["cabeza","Cabezas"],["litro","Litros"],["pieza","Piezas"],["otro","Otra unidad"]] },
      { key:"municipality", label:"¿En qué municipio tienes el producto?", help:"Escribe el municipio. No necesitamos tu dirección exacta.", kind:"text", placeholder:"Ej. Colón" },
      { key:"notes", label:"¿Hay algo más que debamos saber?", help:"Puedes agregar calidad, fecha de cosecha o cualquier detalle útil. Es opcional.", kind:"textarea", placeholder:"Escribe o dicta un detalle (opcional)" }
    ]
  },
  production_record: {
    title: "Compartir mi producción",
    intro: "Cuéntanos qué produjiste. Por ahora enviaremos la información al equipo para revisión; no modifica inventarios ni registros oficiales.",
    steps: [
      { key:"product", label:"¿Qué produjiste?", help:"Escribe o dicta el nombre del cultivo, producto o animal. Por ejemplo: frijol, jitomate o huevo.", kind:"text", required:true, placeholder:"Ej. frijol, jitomate o huevo" },
      { key:"quantity", label:"¿Cuánto produjiste?", help:"Anota la cantidad que tienes o que obtuviste.", kind:"number", placeholder:"Ej. 25" },
      { key:"unit", label:"¿En qué unidad lo medimos?", help:"Elige la unidad que usas en tu trabajo.", kind:"choice", options:[["kg","Kilogramos"],["tonelada","Toneladas"],["costal","Costales"],["caja","Cajas"],["cabeza","Cabezas"],["litro","Litros"],["pieza","Piezas"],["otro","Otra unidad"]] },
      { key:"municipality", label:"¿Dónde se produjo?", help:"Indica el municipio. No escribas tu domicilio.", kind:"text", placeholder:"Ej. Cadereyta" },
      { key:"observedOn", label:"¿Qué día fue la producción?", help:"Puedes elegir la fecha o dejarla sin llenar.", kind:"date" },
      { key:"notes", label:"¿Quieres agregar un detalle?", help:"Por ejemplo: variedad, calidad o si hubo alguna pérdida. Es opcional.", kind:"textarea", placeholder:"Un detalle que quieras recordar (opcional)" }
    ]
  },
  transport_request: {
    title: "Necesito transporte",
    intro: "Cuéntanos qué necesitas mover y entre qué lugares. No estás contratando un viaje todavía.",
    steps: [
      { key:"product", label:"¿Qué producto necesitas mover?", help:"Escribe o dicta el producto que necesita transporte.", kind:"text", required:true, placeholder:"Ej. pacas de forraje" },
      { key:"quantity", label:"¿Cuánto necesitas mover?", help:"Anota la cantidad aproximada. Puedes continuar si todavía no la sabes.", kind:"number", placeholder:"Ej. 60" },
      { key:"unit", label:"¿Cómo se mide la carga?", help:"Elige la unidad que más se acerque.", kind:"choice", options:[["kg","Kilogramos"],["tonelada","Toneladas"],["costal","Costales"],["caja","Cajas"],["cabeza","Cabezas"],["litro","Litros"],["pieza","Piezas"],["otro","Otra unidad"]] },
      { key:"originMunicipality", label:"¿De qué municipio sale la carga?", help:"Escribe el municipio de salida. No necesitamos una dirección exacta.", kind:"text", placeholder:"Municipio de origen" },
      { key:"destinationMunicipality", label:"¿A qué municipio debe llegar?", help:"Escribe el municipio de destino.", kind:"text", placeholder:"Municipio de destino" },
      { key:"neededOn", label:"¿Para qué día necesitas el transporte?", help:"Puedes elegir la fecha o dejarla pendiente.", kind:"date" },
      { key:"notes", label:"¿Hay algo especial que debamos saber?", help:"Por ejemplo: refrigeración, horario o condiciones de carga. Es opcional.", kind:"textarea", placeholder:"Detalle opcional" }
    ]
  },
  support_request: {
    title: "Necesito ayuda",
    intro: "Dinos qué parte se te está complicando. No hay problema si no sabes cómo se llama.",
    steps: [
      { key:"topic", label:"¿Con qué necesitas ayuda?", help:"Elige la opción que se parezca más a lo que necesitas.", kind:"choice", required:true, options:[["ventas","Vender mi producto"],["produccion","Registrar mi producción"],["transporte","Conseguir transporte"],["uso","Usar NODALTRA"],["otro","Otra cosa"]] },
      { key:"details", label:"Cuéntanos un poco más", help:"Escribe o dicta qué pasó. No compartas contraseñas, datos bancarios ni documentos personales.", kind:"textarea", placeholder:"¿Qué necesitas resolver?" }
    ]
  },
  problem_report: {
    title: "Reportar un problema del campo",
    intro: "Cuéntanos qué está pasando. Puedes dejar el impacto económico sin estimar; no necesitas saber términos técnicos.",
    steps: [
      { key:"issueCode", label:"¿Qué situación quieres reportar?", help:"Elige lo que más se parezca a lo que te está ocurriendo.", kind:"choice", required:true, options:[
        ["input_cost_high","Los insumos están demasiado caros"],["price_below_cost","Me pagan menos de lo que me cuesta producir"],
        ["buyer_unavailable","No encuentro comprador"],["buyer_concentration","Tengo muy pocas opciones de comprador"],
        ["payment_delayed","No me han pagado"],["delivery_rejected","No me recibieron el producto"],
        ["quality_deduction_disputed","No estoy de acuerdo con un descuento o clasificación"],
        ["storage_unavailable","No encuentro dónde almacenar"],["packaging_shortage","Me falta empaque o costales"],
        ["forage_shortage","Me falta alimento o forraje"],["water_unavailable","Tengo problema de acceso al agua"],
        ["transport_unavailable","No encuentro transporte"],["credit_unavailable","No consigo crédito"],
        ["insurance_claim_disputed","Tengo un problema con un seguro"],["production_loss","Tuve una pérdida de producción"],
        ["equipment_unavailable","Me falta maquinaria o refacciones"],["technical_assistance_missing","Necesito asesoría técnica"],
        ["sanitary_movement_restricted","Tengo una restricción sanitaria o de movilización"],
        ["insecurity_or_extortion","Tengo un problema de seguridad"],["labor_unavailable","Me falta personal para trabajar"],
        ["market_requirement_unmet","No puedo cumplir un requisito de venta"],["other","Otra situación"]
      ]},
      { key:"product", label:"¿Qué producto o actividad está involucrada?", help:"Por ejemplo maíz, frijol, bovinos o leche. Puedes dejarlo sin responder.", kind:"text", placeholder:"Producto o actividad" },
      { key:"productionStage", label:"¿En qué parte del trabajo ocurre?", help:"Elige la etapa donde se presenta el problema.", kind:"choice", required:true, options:[
        ["inputs","Compra de insumos"],["production","Producción o crianza"],["harvest","Cosecha o salida"],["storage","Almacenamiento"],["transport","Transporte"],["marketing","Venta o comercialización"],["delivery","Entrega"],["payment","Pago"],["multiple","En varias etapas"],["unknown","No estoy seguro"]
      ]},
      { key:"stateCode", label:"¿En qué estado ocurre?", help:"Selecciona el estado. No necesitamos tu domicilio ni ubicación exacta.", kind:"choice", required:true, options:[["MX-PUE","Puebla"],["MX-QRO","Querétaro"],["MX-MEX","Estado de México"],["MX-VER","Veracruz"],["MX-GRO","Guerrero"],["MX-OAX","Oaxaca"],["MX-HID","Hidalgo"],["MX-TLA","Tlaxcala"],["MX-MOR","Morelos"],["MX-CDM","Ciudad de México"],["MX-JAL","Jalisco"],["MX-GUA","Guanajuato"],["MX-CHP","Chiapas"],["MX-MIC","Michoacán"],["MX-SON","Sonora"],["MX-SIN","Sinaloa"],["MX-CHH","Chihuahua"],["MX-DUR","Durango"],["MX-ZAC","Zacatecas"],["MX-AGU","Aguascalientes"],["MX-NAY","Nayarit"],["MX-COL","Colima"],["MX-TAM","Tamaulipas"],["MX-NLE","Nuevo León"],["MX-COA","Coahuila"],["MX-BCN","Baja California"],["MX-BCS","Baja California Sur"],["MX-ROO","Quintana Roo"],["MX-CAM","Campeche"],["MX-YUC","Yucatán"],["MX-TAB","Tabasco"],["MX-SLP","San Luis Potosí"]]},
      { key:"municipality", label:"¿En qué municipio ocurre?", help:"Indica el municipio. No escribas una dirección exacta.", kind:"text", required:true, placeholder:"Nombre del municipio" },
      { key:"requestedSupport", label:"¿Qué tipo de apoyo buscas?", help:"Elige la ayuda que más te serviría.", kind:"choice", required:true, options:[
        ["information","Información"],["technical_assistance","Asistencia técnica"],["find_buyer","Encontrar comprador"],["find_supplier","Encontrar proveedor"],["find_transport","Encontrar transporte"],["payment_follow_up","Seguimiento de pago"],["financial_guidance","Orientación financiera"],["institutional_guidance","Orientación institucional"],["report_problem","Solo quiero dejar constancia"],["other","Otro tipo de apoyo"]
      ]},
      { key:"details", label:"Cuéntanos qué pasó", help:"Puedes escribir o dictar con tus propias palabras. No incluyas contraseñas, datos bancarios, nombres de presuntos responsables ni ubicaciones exactas.", kind:"textarea", required:true, placeholder:"¿Qué pasó, cuándo ocurrió y cómo te afecta?" }
    ]
  }
};
const fieldLabels = {
  product:"Producto", quantity:"Cantidad", unit:"Unidad", municipality:"Municipio",
  state:"Estado", stateCode:"Estado", issueCode:"Situación", productionStage:"Etapa", requestedSupport:"Apoyo solicitado", notes:"Detalle", observedOn:"Fecha", originMunicipality:"Municipio de salida",
  originState:"Estado de salida", destinationMunicipality:"Municipio de destino",
  destinationState:"Estado de destino", neededOn:"Fecha necesaria", topic:"Tema", details:"Detalle"
};
function today() { const now=new Date(); return new Date(now.getTime()-now.getTimezoneOffset()*60000).toISOString().slice(0,10); }
function notify(message, error=false) {
  const node=$("#field-toast");
  if (!node) return;
  node.textContent=message;
  node.classList.toggle("error",error);
  node.classList.add("visible");
  clearTimeout(state.toastTimer);
  state.toastTimer=setTimeout(()=>node.classList.remove("visible"),4200);
}
async function api(path, options={}, retry=true) {
  const headers=new Headers(options.headers||{});
  if (state.scope) {
    headers.set("x-nodaltra-tenant-id",state.scope.tenantId);
    headers.set("x-nodaltra-location-id",state.scope.locationId);
  }
  if (options.body && !headers.has("content-type")) headers.set("content-type","application/json");
  let response=await fetch(path,{...options,headers,credentials:"same-origin",cache:"no-store"});
  if (response.status===401 && retry && !["/api/auth/refresh","/api/auth/login"].includes(path)) {
    const refreshed=await fetch("/api/auth/refresh",{method:"POST",credentials:"same-origin",cache:"no-store"});
    if (refreshed.ok) response=await fetch(path,{...options,headers,credentials:"same-origin",cache:"no-store"});
  }
  const body=await response.json().catch(()=>({}));
  if (!response.ok) {
    const error=new Error(body.message||body.error||"No se pudo completar. Intenta otra vez.");
    error.status=response.status; error.code=body.error; throw error;
  }
  return body;
}
function pendingInvitation() {
  const params=new URLSearchParams(location.hash.startsWith("#")?location.hash.slice(1):"");
  const token=params.get("token"),tenantId=params.get("tenantId"),locationId=params.get("locationId");
  return token&&tenantId&&locationId?{token,tenantId,locationId}:null;
}
async function acceptPendingInvitation() {
  const invitation=pendingInvitation();
  if (!invitation) return false;
  await api("/api/members/invitations/accept",{method:"POST",body:JSON.stringify(invitation)},false);
  history.replaceState(null,"",location.pathname+location.search);
  return true;
}
function showWelcome(message="",mode="login") {
  document.title="NODALTRA Acompaña — Ayuda para el campo";
  const invitation=Boolean(pendingInvitation());
  const signupMode=mode==="signup"&&invitation;
  const authForm=signupMode
    ? '<form id="field-signup-form"><label for="field-name">¿Cómo te llamas? (opcional)</label><input id="field-name" name="displayName" type="text" maxlength="160" autocomplete="name">'+
      '<label for="field-email">Correo electrónico de la invitación</label><input id="field-email" name="email" type="email" autocomplete="email" inputmode="email" required>'+
      '<label for="field-password">Crea una contraseña</label><input id="field-password" name="password" type="password" autocomplete="new-password" minlength="12" maxlength="128" required>'+
      '<small>Usa al menos 12 caracteres. La contraseña se envía directamente a Supabase Auth; NODALTRA no la almacena.</small>'+
      '<button class="field-button field-button-primary" type="submit">Crear cuenta y confirmar correo</button></form>'+
      '<button class="field-button field-button-secondary" type="button" data-action="login-mode">Ya tengo cuenta · Entrar</button>'
    : '<form id="field-login-form"><label for="field-email">Correo electrónico</label><input id="field-email" name="email" type="email" autocomplete="username" inputmode="email" required>'+
      '<label for="field-password">Contraseña</label><input id="field-password" name="password" type="password" autocomplete="current-password" required>'+
      '<button class="field-button field-button-primary" type="submit">Entrar</button></form>'+
      (invitation?'<button class="field-button field-button-secondary" type="button" data-action="signup-mode">¿Es tu primera vez? Crear cuenta</button>':'');
  const intro=signupMode
    ? "Crea tu cuenta con el mismo correo al que enviaron la invitación."
    : (invitation?"Recibiste una invitación. Entra con el correo al que fue enviada.":"Usa la cuenta que te compartió el equipo de NODALTRA.");
  root.innerHTML=
    '<main class="field-auth"><header class="field-brand"><span class="field-mark">N.</span><span><strong>NODALTRA</strong><small>AYUDA PARA EL CAMPO</small></span></header>'+
    '<section class="field-welcome"><span class="field-kicker">AQUÍ TE ACOMPAÑAMOS</span><h1>Tu trabajo en el campo, con más apoyo.</h1>'+
    '<p>No necesitas saber usar tecnología. Cuéntanos qué necesitas y te guiamos paso a paso.</p>'+
    '<button class="field-button field-button-light" type="button" data-action="about">¿Qué hace NODALTRA?</button></section>'+
    '<section class="field-login"><h2>'+(signupMode?"Crear mi cuenta":"Entrar a mi espacio")+'</h2><p>'+intro+'</p>'+
    (message?'<p class="field-error" role="alert">'+esc(message)+'</p>':'')+authForm+
    '<p class="field-small">El acceso se concede mediante una invitación vigente y asociada a tu correo. Confirma tu correo antes de aceptar la invitación. No compartas tu contraseña con nadie.</p></section>'+
    '<div id="field-toast" class="field-toast" role="status" aria-live="polite"></div></main>';
}
function showNoScope() {
  root.innerHTML=
    '<main class="field-auth"><header class="field-brand"><span class="field-mark">N.</span><span><strong>NODALTRA</strong><small>AYUDA PARA EL CAMPO</small></span></header>'+
    '<section class="field-login"><span class="field-kicker">ACCESO PENDIENTE</span><h1>Tu cuenta todavía no tiene un espacio asignado.</h1>'+
    '<p>Pide al equipo de NODALTRA que te envíe una invitación. No necesitas crear otra cuenta.</p>'+
    '<button class="field-button field-button-secondary" data-action="logout" type="button">Salir</button></section>'+
    '<div id="field-toast" class="field-toast" role="status" aria-live="polite"></div></main>';
}
function scopeOptions() {
  return state.scopes.map((scope,index)=>
    '<button class="field-action-card" data-scope-index="'+index+'" type="button"><strong>'+esc(scope.tenantName)+'</strong><span>'+esc(scope.locationName)+'</span></button>'
  ).join("");
}
function chooseScopeScreen() {
  root.innerHTML=
    '<main class="field-page"><header class="field-top"><a class="field-brand" href="/campo"><span class="field-mark">N.</span><span><strong>NODALTRA</strong><small>AYUDA PARA EL CAMPO</small></span></a></header>'+
    '<section class="field-card"><span class="field-kicker">TU ESPACIO</span><h1>¿En cuál lugar quieres trabajar?</h1><p>Elige el nombre de tu organización o unidad de trabajo.</p><div class="field-actions">'+scopeOptions()+'</div></section>'+
    '<div id="field-toast" class="field-toast" role="status" aria-live="polite"></div></main>';
}
function showNoFieldPermission() {
  root.innerHTML=
    '<main class="field-auth"><header class="field-brand"><span class="field-mark">N.</span><span><strong>NODALTRA</strong><small>AYUDA PARA EL CAMPO</small></span></header>'+
    '<section class="field-login"><span class="field-kicker">ACCESO LIMITADO</span><h1>Tu cuenta todavía no puede enviar solicitudes.</h1>'+
    '<p>Pide al responsable de tu organización que te habilite el acceso para registrar producción y solicitar servicios. No necesitas crear otra cuenta.</p>'+
    '<button class="field-button field-button-secondary" data-action="logout" type="button">Salir</button></section>'+
    '<div id="field-toast" class="field-toast" role="status" aria-live="polite"></div></main>';
}
function setScope(scope) {
  state.scope=scope;
  try { localStorage.setItem("nodaltra-field-scope",JSON.stringify({tenantId:scope.tenantId,locationId:scope.locationId})); } catch {}
  if (!scope.permissions?.includes("field.intake.submit")) return showNoFieldPermission();
  renderHome();
}
function draftKey() {
  return "nodaltra-field-drafts:v1:" + state.user.id + ":" + state.scope.tenantId + ":" + state.scope.locationId;
}
function readDrafts() {
  try {
    const value=JSON.parse(localStorage.getItem(draftKey())||"[]");
    return Array.isArray(value)?value.slice(0,15):[];
  } catch { return []; }
}
function writeDrafts(drafts) {
  try {
    localStorage.setItem(draftKey(),JSON.stringify(drafts.slice(0,15)));
    return true;
  } catch { return false; }
}
function persistDraft() {
  // Problem reports can include safety-sensitive details. Never copy them to
  // browser storage on shared producer devices.
  if (!state.flow || state.flow.type === "problem_report") return false;
  const draft={id:state.flow.id,type:state.flow.type,stepIndex:state.flow.stepIndex,answers:state.flow.answers,updatedAt:new Date().toISOString()};
  const drafts=readDrafts().filter(item=>item.id!==draft.id);
  drafts.unshift(draft);
  return writeDrafts(drafts);
}
function removeDraft(id) {
  writeDrafts(readDrafts().filter(item=>item.id!==id));
}
function renderAssistantHistory() {
  const messages=state.assistant.messages.slice(-8);
  if (!messages.length) return '<p class="field-agent-empty">Puedes preguntarme cómo vender, registrar tu producción, conseguir transporte o entender información agropecuaria.</p>';
  return messages.map(message=>
    '<article class="field-agent-message '+(message.role==="user"?"user":"assistant")+'"><span>'+(message.role==="user"?"Tú":"NODALTRA")+'</span><p>'+esc(message.content)+'</p></article>'
  ).join("");
}
function myIntakesMarkup() {
  const labels={received:"Recibida",reviewed:"En revisión",contacted:"Ya te contactamos",completed:"Atendida"};
  if (!state.myIntakesLoaded) return '<p class="field-small">Consultando tus solicitudes…</p>';
  if (!state.myIntakes.length) return '<p class="field-small">Todavía no tienes solicitudes enviadas.</p>';
  return state.myIntakes.map(item=>
    '<article class="field-request-card"><div><strong>'+esc(FLOW_DEFS[item.intakeType]?.title||"Solicitud")+'</strong><small>Folio '+esc(String(item.intakeId).slice(0,8).toUpperCase())+' · '+esc(new Date(item.createdAt).toLocaleDateString("es-MX"))+'</small></div><span class="field-request-status '+esc(item.status)+'">'+esc(labels[item.status]||item.status)+'</span>'+
    (item.latestPublicMessage?'<p>'+esc(item.latestPublicMessage)+'</p>':'')+'</article>'
  ).join("");
}
async function loadMyIntakes() {
  if (!$("#field-my-intakes")) return;
  try {
    const result=await api("/api/field/my-intakes");
    state.myIntakes=result.intakes||[];
    state.myIntakesLoaded=true;
  } catch {
    state.myIntakes=[];
    state.myIntakesLoaded=true;
  }
  const current=$("#field-my-intakes");
  if(current)current.innerHTML=myIntakesMarkup();
}
async function loadMySignals() {
  const node=$("#field-my-signals");
  if(!node)return;
  try{
    const result=await api("/api/field/my-signals");
    const labels={received:"Recibido",reviewed:"Revisado",referred:"Canalizado",closed:"Cerrado"};
    const items=result.signals||[];
    node.innerHTML=items.length
      ? '<h3 class="field-small">Mis reportes de problemas</h3>'+items.map(item=>'<article class="field-request-card"><div><strong>'+esc(item.summary)+'</strong><small>Folio '+esc(String(item.signalId).slice(0,8).toUpperCase())+' · '+new Date(item.createdAt).toLocaleDateString("es-MX")+'</small></div><span class="field-request-status '+esc(item.status)+'">'+esc(labels[item.status]||item.status)+'</span>'+(item.latestPublicMessage?'<p>'+esc(item.latestPublicMessage)+'</p>':'')+'</article>').join("")
      : '<p class="field-small">Todavía no has enviado reportes de problemas.</p>';
  }catch{
    node.innerHTML='<p class="field-small">No pudimos consultar tus reportes en este momento.</p>';
  }
}
async function askAgent(message=null) {
  const input=$("#field-agent-input");
  const text=String(message??input?.value??"").trim();
  if(!text){notify("Escribe o dicta lo que necesitas resolver.",true);return;}
  if(state.assistant.busy)return;
  state.assistant.messages.push({role:"user",content:text.slice(0,1200)});
  state.assistant.messages=state.assistant.messages.slice(-8);
  state.assistant.busy=true;
  state.assistant.suggestedFlow=null;
  renderHome();
  try {
    const result=await api("/api/agents/assist",{method:"POST",body:JSON.stringify({messages:state.assistant.messages})});
    state.assistant.messages.push({role:"assistant",content:result.reply||"No pude preparar una respuesta. Puedes elegir una de las tareas."});
    state.assistant.messages=state.assistant.messages.slice(-8);
    state.assistant.suggestedFlow=result.suggestedFlow||null;
    state.assistant.provider=result.provider||"";
  } catch(error) {
    state.assistant.messages.push({role:"assistant",content:error.message||"La ayuda inteligente no está disponible en este momento. Puedes usar las tareas guiadas."});
    state.assistant.messages=state.assistant.messages.slice(-8);
    state.assistant.suggestedFlow=null;
    state.assistant.provider="unavailable";
  } finally {
    state.assistant.busy=false;
    renderHome();
  }
}
function startFlow(type) {
  const definition=FLOW_DEFS[type];
  if (!definition) return;
  state.receipt=null;
  state.flow={id:crypto.randomUUID(),type,stepIndex:0,answers:{}};
  renderStep();
}
function resumeDraft(id) {
  const draft=readDrafts().find(item=>item.id===id);
  if (!draft || !FLOW_DEFS[draft.type]) return;
  state.flow={id:draft.id,type:draft.type,stepIndex:Math.min(Number(draft.stepIndex)||0,FLOW_DEFS[draft.type].steps.length-1),answers:draft.answers||{}};
  renderStep();
}
function renderHome() {
  document.title="NODALTRA Acompaña — Ayuda para el campo";
  const name=(state.user.displayName||state.user.email||"").split(/[ @]/)[0];
  const drafts=readDrafts();
  root.innerHTML=
    '<main class="field-page"><header class="field-top"><a class="field-brand" href="/campo" aria-label="NODALTRA inicio"><span class="field-mark">N.</span><span><strong>NODALTRA</strong><small>AYUDA PARA EL CAMPO</small></span></a>'+
    '<button class="field-icon-button" data-action="about" type="button">¿Qué es?</button></header>'+
    '<section class="field-hello"><span class="field-kicker">ESTAMOS CONTIGO</span><h1>Hola'+(name?', '+esc(name):'')+'. ¿Qué necesitas hacer?</h1><p>Elige una opción. Te iremos diciendo qué hacer en cada paso.</p>'+
    '</section>'+
    '<section class="field-agent-panel"><div class="field-agent-heading"><span class="field-kicker">ASISTENTE NODALTRA</span><h2>Cuéntame qué necesitas</h2><p>Te puedo orientar y consultar referencias oficiales. Tú decides qué solicitud enviar.</p></div>'+
     '<div id="field-agent-history" class="field-agent-history">'+renderAssistantHistory()+'</div>'+
     (state.assistant.busy?'<p class="field-agent-thinking" role="status">Estoy revisando tu pregunta…</p>':'')+
     '<div class="field-agent-input-row"><input id="field-agent-input" type="text" maxlength="1200" placeholder="Ej. ¿qué referencia hay para vender ganado?"><button class="field-agent-send" data-action="ask-agent" type="button" '+(state.assistant.busy?'disabled':'')+'>Preguntar</button><button class="field-mic" data-action="listen-intent" type="button" aria-label="Dictar pregunta al asistente">🎙</button></div>'+
     (state.assistant.suggestedFlow?'<button class="field-button field-button-secondary" data-agent-flow="'+esc(state.assistant.suggestedFlow)+'" type="button">Abrir formulario guiado →</button>':'')+
     '<p class="field-small">El chat no guarda un historial en el servidor. No compartas contraseñas, datos bancarios ni documentos personales. La IA puede equivocarse; los datos consultados muestran su fuente y fecha.</p></section>'+
     '<section class="field-section"><h2>¿Qué quieres hacer?</h2><div class="field-actions">'+
    '<button class="field-action-card" data-flow="sale_request" type="button"><span class="field-action-icon">🌾</span><strong>Quiero vender</strong><span>Mi cosecha o mis productos.</span></button>'+
    '<button class="field-action-card" data-flow="production_record" type="button"><span class="field-action-icon">🧺</span><strong>Registrar producción</strong><span>Anotar cuánto produje.</span></button>'+
    '<button class="field-action-card" data-flow="transport_request" type="button"><span class="field-action-icon">🚚</span><strong>Necesito transporte</strong><span>Mover mis productos.</span></button>'+
    '<button class="field-action-card" data-flow="support_request" type="button"><span class="field-action-icon">🤝</span><strong>Necesito ayuda</strong><span>Algo no me queda claro.</span></button>'+
    '<button class="field-action-card" data-flow="problem_report" type="button"><span class="field-action-icon">📝</span><strong>Reportar un problema</strong><span>Compartir una dificultad que estoy viviendo.</span></button></div></section>'+
    '<section class="field-section"><h2>Mis solicitudes</h2><div id="field-my-intakes" class="field-my-requests">'+myIntakesMarkup()+'</div><div id="field-my-signals" class="field-my-requests"></div></section>'+
     (drafts.length?'<section class="field-section"><h2>Lo que dejaste pendiente</h2><p class="field-small">Estos borradores están guardados en este teléfono.</p><div class="field-drafts">'+drafts.map(item=>'<article class="field-draft"><div><strong>'+esc(FLOW_DEFS[item.type]?.title||"Borrador")+'</strong><small>Guardado '+new Date(item.updatedAt).toLocaleDateString("es-MX")+'</small></div><button class="field-button field-button-secondary" data-resume="'+esc(item.id)+'" type="button">Continuar</button></article>').join("")+'</div><p class="field-small">En un teléfono compartido, otras personas que puedan abrirlo también podrían ver estos borradores.</p></section>':'')+
    '<footer class="field-footer"><span>'+esc(state.scope.tenantName)+' · '+esc(state.scope.locationName)+'</span><button data-action="logout" type="button">Salir de mi cuenta</button></footer>'+
    '<button class="field-help-fab" data-action="help" type="button">Necesito ayuda</button>'+
    '<div id="field-toast" class="field-toast" role="status" aria-live="polite"></div></main>';
  loadMyIntakes();
  loadMySignals();
}
function currentStep() {
  const definition=FLOW_DEFS[state.flow.type];
  return definition.steps[state.flow.stepIndex];
}
function renderStep() {
  const definition=FLOW_DEFS[state.flow.type];
  const step=currentStep();
  const current=state.flow.stepIndex+1;
  const progress=Math.round((current/definition.steps.length)*100);
  let control="";
  if (step.kind==="choice") {
    control='<div class="field-choice-list" data-help-id="answer" role="group" aria-label="'+esc(step.label)+'" tabindex="-1">'+step.options.map(option=>
      '<button type="button" class="field-choice" aria-pressed="'+(state.flow.answers[step.key]===option[0]?'true':'false')+'" data-choice="'+esc(option[0])+'">'+
      (state.flow.answers[step.key]===option[0]?'✓ ':'')+esc(option[1])+'</button>'
    ).join("")+'</div>';
  } else if (step.kind==="textarea") {
    control='<textarea id="field-answer" data-help-id="answer" rows="4" maxlength="500" placeholder="'+esc(step.placeholder||"")+'">'+esc(state.flow.answers[step.key]||"")+'</textarea>';
  } else {
    const type=step.kind==="number"?"number":step.kind==="date"?"date":"text";
    const extra=step.kind==="number"?' inputmode="decimal" min="0" step="any"':'';
    control='<input id="field-answer" data-help-id="answer" type="'+type+'"'+extra+' maxlength="120" placeholder="'+esc(step.placeholder||"")+'" value="'+esc(state.flow.answers[step.key]||(step.kind==="date"&&step.key==="observedOn"?today():""))+'">';
  }
  root.innerHTML=
    '<main class="field-page"><header class="field-top"><button class="field-back" data-action="cancel-flow" type="button">← Inicio</button><span class="field-step-label">PASO '+current+' DE '+definition.steps.length+'</span></header>'+
    '<section class="field-card field-flow-card"><div class="field-progress"><span style="width:'+progress+'%"></span></div><span class="field-kicker">'+esc(definition.title)+'</span><h1>'+esc(step.label)+'</h1><p>'+esc(step.help)+'</p>'+
    '<div class="field-control"><label for="field-answer">'+esc(fieldLabels[step.key]||"Tu respuesta")+'</label>'+control+'</div>'+
    '<div class="field-guide-actions"><button class="field-text-action" data-action="speak-step" type="button">🔊 Escuchar explicación</button><button class="field-text-action" data-action="highlight" type="button">◎ Muéstrame dónde tocar</button>'+
    ((step.kind==="text"||step.kind==="textarea")?'<button class="field-text-action" data-action="listen-answer" type="button">🎙 Dictar respuesta</button>':'')+'</div>'+
    '<p class="field-small" id="field-help-note">Puedes pedir que te lo expliquemos otra vez. No tienes que escribir más de lo necesario.</p>'+
    '<div class="field-step-actions"><button class="field-button field-button-primary" data-action="next-step" type="button">Continuar</button>'+
    '<button class="field-button field-button-secondary" data-action="previous-step" type="button" '+(state.flow.stepIndex===0?'disabled':'')+'>Volver</button>'+
    (!step.required?'<button class="field-skip" data-action="skip-step" type="button">No lo sé todavía</button>':'')+'</div>'+
    (state.flow.type==="problem_report"?'<p class="field-small">Por privacidad, los reportes de problemas no se guardan en este teléfono. Si cierras la página, tendrás que volver a escribirlos.</p>':'<button class="field-save-link" data-action="save-draft" type="button">Guardar y continuar después</button>')+'</section>'+
    '<div id="field-toast" class="field-toast" role="status" aria-live="polite"></div></main>';
  const target=$("#field-answer")||$('[data-help-id="answer"]');
  if (target?.focus) target.focus({preventScroll:true});
}
function stepValue() {
  const step=currentStep();
  if (step.kind==="choice") return state.flow.answers[step.key]||"";
  return ($("#field-answer")?.value||"").trim();
}
function persistStepValue() {
  const step=currentStep();
  state.flow.answers[step.key]=stepValue();
}
function nextStep() {
  const step=currentStep();
  const value=stepValue();
  if (step.required && !value) {
    notify("Todavía falta esta respuesta. También puedes dictarla.",true);
    $("#field-answer")?.focus();
    return;
  }
  persistStepValue();
  if (state.flow.stepIndex< FLOW_DEFS[state.flow.type].steps.length-1) {
    state.flow.stepIndex+=1;
    persistDraft();
    renderStep();
  } else {
    persistDraft();
    renderReview();
  }
}
function summaryRows() {
  const answers=state.flow.answers;
  return Object.entries(answers).filter(([,value])=>value!==""&&value!==undefined&&value!==null).map(([key,value])=>
    '<div class="field-summary-row"><span>'+esc(fieldLabels[key]||key)+'</span><strong>'+esc(value)+'</strong></div>'
  ).join("")||'<p class="field-small">Todavía no agregaste detalles.</p>';
}
function renderReview() {
  const definition=FLOW_DEFS[state.flow.type];
  const isProblemReport=state.flow.type==="problem_report";
  const securityIssue=state.flow.answers.issueCode==="insecurity_or_extortion";
  const consent=isProblemReport
    ? '<div class="field-consent-stack"><label class="field-consent"><input id="field-consent-store" type="checkbox"><span>Autorizo guardar este reporte para que el equipo autorizado de mi organización pueda revisarlo.</span></label>'+
      '<label class="field-consent"><input id="field-consent-contact" type="checkbox"><span>Autorizo que me contacten para dar seguimiento. (Opcional)</span></label>'+
      '<label class="field-consent"><input id="field-consent-research" type="checkbox"><span>Autorizo que mi reporte se use en análisis estadístico anónimo. (Opcional)</span></label>'+
      (securityIssue?'<p class="field-small">Por tratarse de un tema de seguridad, el reporte tendrá acceso restringido y no se publicará.</p>':'<label class="field-consent"><input id="field-consent-publish" type="checkbox"><span>Autorizo que mi reporte pueda considerarse para un resumen estadístico anónimo, sujeto a revisión. Esto no lo publica ni comparte automáticamente. (Opcional)</span></label>')+
      '</div>'
    : '<label class="field-consent"><input id="field-consent" type="checkbox"><span>Autorizo enviar la información anterior, junto con el nombre y correo de mi cuenta, al equipo de mi organización en NODALTRA para que pueda dar seguimiento a mi solicitud.</span></label>';
  root.innerHTML=
    '<main class="field-page"><header class="field-top"><button class="field-back" data-action="cancel-flow" type="button">← Inicio</button><span class="field-step-label">REVISAR</span></header>'+
    '<section class="field-card"><span class="field-kicker">ANTES DE ENVIAR</span><h1>¿Así está bien?</h1><p>Revisa lo que nos contaste. Puedes volver y cambiar cualquier respuesta.</p>'+
    '<div class="field-summary">'+summaryRows()+'</div>'+consent+
    '<p class="field-small">'+(isProblemReport?"Tu reporte es privado. No se mostrará a compradores ni se convertirá automáticamente en una reclamación o intervención.":"No se publicará un producto ni se contratará transporte automáticamente. El equipo debe revisar y confirmar los siguientes pasos contigo.")+'</p>'+
    '<button class="field-button field-button-primary" data-action="submit-intake" type="button">Enviar al equipo NODALTRA</button>'+
    '<button class="field-button field-button-secondary" data-action="previous-step" data-review="true" type="button">Volver a revisar</button>'+
    (isProblemReport?'<p class="field-small">Por privacidad, este reporte no se guarda en el teléfono. Envíalo cuando estés listo; si cierras la página tendrás que volver a escribirlo.</p>':'<button class="field-save-link" data-action="save-draft" type="button">Guardar sin enviar</button>')+'</section>'+
    '<div id="field-toast" class="field-toast" role="status" aria-live="polite"></div></main>';
}
async function submitIntake(button) {
  const isProblemReport=state.flow.type==="problem_report";
  if(isProblemReport){
    if(!$("#field-consent-store")?.checked){notify("Autoriza guardar el reporte para poder enviarlo.",true);return;}
    if($("#field-consent-publish")?.checked&&!$("#field-consent-research")?.checked){notify("Para considerar un resumen anónimo también debes autorizar el análisis estadístico anónimo.",true);return;}
  }else if(!$("#field-consent")?.checked){
    notify("Marca la autorización para enviar tu información.",true);return;
  }
  if(state.busy)return;
  state.busy=true;
  if(button){button.disabled=true;button.textContent="Enviando…";}
  try{
    let result;
    if(isProblemReport){
      const answers=state.flow.answers;
      const issueCode=answers.issueCode;
      const domains={
        input_cost_high:"financial",price_below_cost:"commercial",buyer_unavailable:"commercial",
        buyer_concentration:"commercial",payment_delayed:"financial",delivery_rejected:"commercial",
        quality_deduction_disputed:"commercial",storage_unavailable:"logistics",packaging_shortage:"production",
        forage_shortage:"animal_health",water_unavailable:"water_climate",transport_unavailable:"logistics",
        credit_unavailable:"financial",insurance_claim_disputed:"financial",production_loss:"production",
        equipment_unavailable:"production",technical_assistance_missing:"production",
        sanitary_movement_restricted:"animal_health",insecurity_or_extortion:"security",
        labor_unavailable:"labor_social",market_requirement_unmet:"commercial",other:"other"
      };
      const summaryLabels={
        input_cost_high:"Costo elevado de insumos",price_below_cost:"Precio por debajo del costo",
        buyer_unavailable:"Falta de comprador",buyer_concentration:"Pocas opciones de comprador",
        payment_delayed:"Pago retrasado",delivery_rejected:"Producto no recibido",
        quality_deduction_disputed:"Descuento o calidad en disputa",storage_unavailable:"Falta de almacenamiento",
        packaging_shortage:"Falta de empaque",forage_shortage:"Falta de forraje",water_unavailable:"Problema de agua",
        transport_unavailable:"Falta de transporte",credit_unavailable:"Falta de crédito",
        insurance_claim_disputed:"Problema con seguro",production_loss:"Pérdida de producción",
        equipment_unavailable:"Falta de equipo",technical_assistance_missing:"Falta de asistencia técnica",
        sanitary_movement_restricted:"Restricción sanitaria",insecurity_or_extortion:"Problema de seguridad",
        labor_unavailable:"Falta de mano de obra",market_requirement_unmet:"Requisito de mercado",
        other:"Otra dificultad"
      };
      const safetySensitive=issueCode==="insecurity_or_extortion";
      const signal={
        schemaVersion:1,issueCode,domain:domains[issueCode]||"other",
        summary:(summaryLabels[issueCode]||"Reporte de productor")+(answers.product?" · "+answers.product:""),
        narrative:answers.details,
        reportedAt:new Date().toISOString(),
        geography:{stateCode:answers.stateCode,municipality:answers.municipality},
        reporterContext:{participantRole:"not_disclosed",scale:"unknown",productionSector:"unknown",...(answers.product?{product:answers.product}:{})},
        productionStage:answers.productionStage,
        requestedSupport:answers.requestedSupport,
        attemptedActions:[],
        consent:{
          storeReport:true,
          contactForFollowUp:$("#field-consent-contact")?.checked===true,
          useInAnonymizedResearch:$("#field-consent-research")?.checked===true,
          publishAnonymizedSummary:$("#field-consent-publish")?.checked===true
        },
        privacyMode:safetySensitive?"restricted":"tenant_only",
        safetySensitive,
        captureChannel:"field_portal"
      };
      result=await api("/api/field/signals",{method:"POST",body:JSON.stringify({signalId:state.flow.id,signal})});
      state.receipt={signalId:result.signal.signalId,intakeId:result.signal.signalId,status:result.signal.status};
    }else{
      const body={intakeId:state.flow.id,intakeType:state.flow.type,...state.flow.answers};
      result=await api("/api/field/intakes",{method:"POST",body:JSON.stringify(body)});
      state.receipt=result.intake;
    }
    removeDraft(state.flow.id);state.flow=null;renderSuccess();
  }catch(error){
    notify(error.status===403
      ?"Tu cuenta todavía no tiene permiso para enviar este reporte. Pide al administrador de tu organización que habilite este acceso."
      :error.message||"No se pudo enviar. Tu información sigue guardada en este teléfono.",true);
    if(button){button.disabled=false;button.textContent="Intentar enviar otra vez";}
  }finally{state.busy=false;}
}
function renderSuccess() {
  root.innerHTML=
    '<main class="field-page"><header class="field-top"><span class="field-brand"><span class="field-mark">N.</span><span><strong>NODALTRA</strong><small>AYUDA PARA EL CAMPO</small></span></span></header>'+
    '<section class="field-card field-success"><div class="field-success-mark">✓</div><span class="field-kicker">INFORMACIÓN RECIBIDA</span><h1>Listo. Ya llegó tu solicitud.</h1>'+
    '<p>El equipo de tu organización puede revisar la información y dar seguimiento contigo.</p>'+
    '<div class="field-receipt"><span>Folio de recepción</span><strong>'+esc(String(state.receipt?.intakeId||state.receipt?.signalId||"").slice(0,8).toUpperCase())+'</strong><small>Estado: Recibido</small></div>'+
    '<p class="field-small">Esto no significa que ya exista un comprador, una venta o un transporte confirmado. Te avisaremos cuando el equipo tenga una respuesta.</p>'+
    '<button class="field-button field-button-primary" data-action="home" type="button">Volver al inicio</button></section>'+
    '<div id="field-toast" class="field-toast" role="status" aria-live="polite"></div></main>';
}
function aboutText() {
  return "NODALTRA ayuda a las personas que trabajan en el campo a organizar su producción, preparar solicitudes de venta, pedir apoyo para transporte y conectar con servicios. No necesitas saber utilizar tecnología: te acompañamos paso a paso. Tú decides qué información compartir y qué operaciones aceptar.";
}
function renderInfo(kind) {
  const isHelp=kind==="help";
  root.innerHTML=
    '<main class="field-page"><header class="field-top"><button class="field-back" data-action="home" type="button">← Volver</button><span class="field-step-label">'+(isHelp?'TE ACOMPAÑAMOS':'CONÓCENOS')+'</span></header>'+
    '<section class="field-card"><span class="field-kicker">NODALTRA</span><h1>'+(isHelp?'No tienes que resolverlo solo.':'¿Qué hace NODALTRA?')+'</h1>'+
    '<p>'+esc(isHelp?'Puedes volver a elegir una tarea, escuchar las instrucciones o guardar un borrador para seguir después. Si no sabes qué opción elegir, selecciona “Necesito ayuda”.':aboutText())+'</p>'+
    '<div class="field-info-list"><div><strong>Organizar</strong><span>Registrar lo que produces y lo que necesitas.</span></div><div><strong>Conectar</strong><span>Preparar solicitudes para compradores y servicios.</span></div><div><strong>Acompañar</strong><span>Explicarte cada paso con palabras sencillas.</span></div></div>'+
    '<button class="field-button field-button-primary" data-action="home" type="button">Entendido</button><button class="field-text-action" data-action="speak-about" type="button">🔊 Escuchar explicación</button></section>'+
    '<div id="field-toast" class="field-toast" role="status" aria-live="polite"></div></main>';
}
function speak(text) {
  if (!("speechSynthesis" in window) || !("SpeechSynthesisUtterance" in window)) {
    notify("Este navegador no puede leer el texto en voz alta.",true); return;
  }
  window.speechSynthesis.cancel();
  const utterance=new SpeechSynthesisUtterance(text);
  utterance.lang="es-MX"; utterance.rate=0.9;
  window.speechSynthesis.speak(utterance);
}
function startVoice(targetId) {
  const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition;
  if (!Recognition) {
    notify("La escritura por voz no está disponible en este navegador. Puedes escribir o elegir un botón.",true); return;
  }
  const recognition=new Recognition();
  recognition.lang="es-MX"; recognition.interimResults=false; recognition.maxAlternatives=1;
  recognition.onresult=event=>{
    const transcript=event.results?.[0]?.[0]?.transcript||"";
    const target=targetId?$("#"+targetId):null;
    if (target) {
      target.value=transcript;
      target.dispatchEvent(new Event("input",{bubbles:true}));
      target.focus();
      notify("Tomé tu respuesta. Revísala antes de continuar.");
    } else {
      askAgent(transcript);
    }
  };
  recognition.onerror=event=>notify(event.error==="not-allowed"?"El micrófono no tiene permiso. Puedes escribir tu respuesta.":"No pude entender el audio. Intenta otra vez o escribe.",true);
  recognition.start();
}
function highlightAnswer() {
  const target=$("#field-answer")||$('[data-help-id="answer"]');
  if (!target) return;
  target.classList.remove("field-highlight");
  void target.offsetWidth;
  target.classList.add("field-highlight");
  target.scrollIntoView({behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth",block:"center"});
  if (target.focus) target.focus({preventScroll:true});
}
async function afterLogin() {
  const identity=await api("/api/auth/me");
  state.user=identity.user;
  state.scopes=(identity.scopes||[]).filter(scope=>scope.permissions?.includes("field.intake.submit"));
  if (!state.scopes.length) {
    if ((identity.scopes||[]).length) showNoFieldPermission();
    else showNoScope();
    return;
  }
  let saved=null;
  try { saved=JSON.parse(localStorage.getItem("nodaltra-field-scope")||"null"); } catch {}
  state.scope=state.scopes.find(scope=>scope.tenantId===saved?.tenantId&&scope.locationId===saved?.locationId)||null;
  if (!state.scope && state.scopes.length===1) state.scope=state.scopes[0];
  if (!state.scope) { chooseScopeScreen(); return; }
  renderHome();
}
async function start() {
  showWelcome();
  try {
    if (pendingInvitation()) {
      try {
        await api("/api/auth/me",{},false);
        await acceptPendingInvitation();
      } catch(error) {
        if (error.status!==401) throw error;
      }
    }
    await afterLogin();
  } catch(error) {
    if (error.status===401) return showWelcome();
    showWelcome(error.message||"No se pudo conectar. Revisa tu conexión e intenta de nuevo.");
  }
}
root.addEventListener("submit",async event=>{
  const form=event.target;
  if (!["field-login-form","field-signup-form"].includes(form.id)) return;
  event.preventDefault();
  const signup=form.id==="field-signup-form";
  const button=form.querySelector("button[type=submit]");
  if (button) { button.disabled=true; button.textContent=signup?"Creando cuenta…":"Entrando…"; }
  if (signup) {
    const invitation=pendingInvitation();
    if (!invitation) return showWelcome("Necesitas abrir un enlace de invitación vigente para crear una cuenta.");
    try {
      await api("/api/auth/signup",{method:"POST",body:JSON.stringify({
        ...invitation,
        email:form.elements.email.value.trim(),
        password:form.elements.password.value,
        displayName:form.elements.displayName.value.trim()
      })},false);
      showWelcome("La cuenta quedó creada. Revisa tu correo y confirma la dirección. Después, vuelve a abrir el enlace de invitación e inicia sesión para activar tu acceso.");
    } catch(error) {
      showWelcome(error.message||"No se pudo crear la cuenta.", "signup");
    }
    return;
  }
  try {
    await api("/api/auth/login",{method:"POST",body:JSON.stringify({
      email:form.elements.email.value.trim(),
      password:form.elements.password.value
    })},false);
    if (pendingInvitation()) await acceptPendingInvitation();
    await afterLogin();
  } catch(error) {
    showWelcome(error.message||"No se pudo iniciar sesión.");
  }
});
root.addEventListener("click",async event=>{
  const button=event.target.closest("button");
  if (!button) return;
  if (button.dataset.flow) return startFlow(button.dataset.flow);
  if (button.dataset.scopeIndex!==undefined) return setScope(state.scopes[Number(button.dataset.scopeIndex)]);
  if (button.dataset.resume) return resumeDraft(button.dataset.resume);
  if (button.dataset.choice!==undefined) {
    const step=currentStep();
    state.flow.answers[step.key]=button.dataset.choice;
    return nextStep();
  }
  if (button.dataset.agentFlow) return startFlow(button.dataset.agentFlow);
  const action=button.dataset.action;
  if (!action) return;
  if (action==="about") return renderInfo("about");
  if (action==="signup-mode") return showWelcome("", "signup");
  if (action==="login-mode") return showWelcome();
  if (action==="help") return renderInfo("help");
  if (action==="home") { state.flow=null; state.receipt=null; return renderHome(); }
  if (action==="logout") {
    try { await api("/api/auth/logout",{method:"POST"},false); } catch {}
    state.user=null; state.scopes=[]; state.scope=null; state.flow=null; state.assistant={messages:[],busy:false,suggestedFlow:null,provider:""}; state.myIntakes=[]; state.myIntakesLoaded=false; return showWelcome();
  }
  if (action==="ask-agent") return askAgent();
  if (button.dataset.agentFlow) return startFlow(button.dataset.agentFlow);
  if (action==="listen-intent") return startVoice(null);
  if (action==="listen-answer") return startVoice("field-answer");
  if (action==="speak-step") return speak(currentStep().label+". "+currentStep().help);
  if (action==="speak-about") return speak(aboutText());
  if (action==="highlight") return highlightAnswer();
  if (action==="next-step") return nextStep();
  if (action==="skip-step") {
    const step=currentStep(); state.flow.answers[step.key]="";
    return nextStep();
  }
  if (action==="previous-step") {
    if (!state.flow) return;
    if (button.dataset.review==="true") state.flow.stepIndex=FLOW_DEFS[state.flow.type].steps.length-1;
    else state.flow.stepIndex=Math.max(0,state.flow.stepIndex-1);
    persistDraft(); return renderStep();
  }
  if (action==="cancel-flow") { persistDraft(); state.flow=null; return renderHome(); }
  if (action==="save-draft") {
    const saved=persistDraft(); state.flow=null;
    renderHome();
    notify(saved?"Tu borrador quedó guardado en este teléfono.":"No pude guardar el borrador. Revisa el espacio disponible del teléfono.",!saved);
    return;
  }
  if (action==="submit-intake") return submitIntake(button);
});
root.addEventListener("keydown",event=>{
  if (event.key==="Enter" && event.target.id==="field-agent-input") {
    event.preventDefault(); askAgent(event.target.value);
  }
});
void start();
