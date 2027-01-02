async function loadTab(){
 if(state.flowUnmount){state.flowUnmount();state.flowUnmount=null;}
 const page=$("#page");if(!page)return;page.innerHTML='<div class="loading"><span class="spinner"></span> Actualizando datos…</div>';
 try{
  if(state.tab==="agro-network"&&!canReadAgroNetwork()){
   state.tab="overview";
   page.innerHTML=heading("ACCESO RESTRINGIDO","Red B2B no disponible","Tu cuenta no tiene permiso para consultar la red B2B de esta organización.");
   return;
  }
  if(!state.businessProfile&&state.tab!=="organization"&&state.tab!=="flows"&&state.tab!=="security-audit"&&state.tab!=="field-cases"){
   page.innerHTML=heading("CONFIGURACIÓN PENDIENTE","Tu espacio necesita un perfil","El propietario de la organización debe seleccionar el giro y la estructura operativa.")+'<section class="panel"><p class="muted">Hasta que exista un modelo de negocio configurado, NODALTRA mantendrá bloqueadas las funciones operativas.</p>'+(state.scope?.permissions?.includes("platform.organization.manage")?'<button class="button primary" data-tab="organization">Configurar organización →</button>':'<p class="empty">Solicita al propietario que complete la configuración de Organización.</p>')+'</section>';
   return;
  }
  if(state.tab==="field-cases"){
   if(!state.scope?.permissions?.includes("field.assigned.read")){page.innerHTML=heading("ACCESO RESTRINGIDO","Casos no disponibles","Tu cuenta no tiene casos asignados.");return;}
   await loadAssignedCasesTab(page);return;
  }
  if(state.tab==="security-audit"){
   if(!state.scope?.permissions?.includes("security.audit.read")){page.innerHTML=heading("ACCESO RESTRINGIDO","Auditoría no disponible","Tu cuenta no tiene permiso para consultar la auditoría.");return;}
   const data=await api("/api/security/audit-events?limit=100");
   const rows=(data.events||[]).map(e=>'<tr><td>'+date(e.occurredAt)+'</td><td><strong>'+esc(e.action)+'</strong><small>'+esc(e.resourceType)+' · '+esc(e.resourceId||e.assignmentId||"—")+'</small></td><td>'+esc(e.decision)+'</td><td>'+esc(e.actorMembershipId)+'</td></tr>').join("");
   page.innerHTML=heading("GOBERNANZA / SEGURIDAD","Auditoría de accesos","Registro inmutable de asignaciones y revocaciones. La vista está limitada a la organización y sucursal activas.")+'<section class="panel"><header><div><span class="eyebrow">EVENTOS RECIENTES</span><h2>Historial de seguridad</h2></div><b>'+(data.events||[]).length+'</b></header><div class="table-wrap"><table><thead><tr><th>Fecha</th><th>Acción / recurso</th><th>Decisión</th><th>Membresía actora</th></tr></thead><tbody>'+(rows||'<tr><td colspan="4" class="empty">Todavía no hay eventos de auditoría.</td></tr>')+'</tbody></table></div><p class="muted">Los eventos son de solo inserción para el runtime de NODALTRA; no contienen documentos completos, contraseñas ni tokens.</p></section>';
   $("#updated-at").textContent="Auditoría · "+date(new Date().toISOString());return;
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
}else if(state.tab==="agro-network"){
   if(!canReadAgroNetwork()){
    page.innerHTML=heading("ACCESO RESTRINGIDO","Red de mercado","El perfil no tiene habilitado el permiso b2b.read para este módulo.");return;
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
   const resourceOptions=resources.map(r=>'<option value="'+esc(r.type+"::"+r.id)+'">'+esc(r.label)+'</option>').join("");
   const memberOptions=members.filter(m=>m.status==="active").map(m=>'<option value="'+esc(m.membership_id)+'">'+esc(m.display_name||m.email||m.membership_id)+' · '+esc(m.email||"")+'</option>').join("");
   const resourceLabels=new Map(resources.map(r=>[r.type+"::"+r.id,r.label]));
   const memberLabels=new Map(members.map(m=>[m.membership_id,m.display_name||m.email||m.membership_id]));
   const assignmentRows=(assignmentData.assignments||[]).map(a=>{
    const label=resourceLabels.get(a.resourceType+"::"+a.resourceId)||a.resourceType+" · "+a.resourceId;
    const member=memberLabels.get(a.membershipId)||a.membershipId;
    return '<tr><td>'+esc(label)+'</td><td><strong>'+esc(member)+'</strong><small>'+esc(a.workRole)+'</small></td><td>'+(a.expiresAt?date(a.expiresAt):"Sin vencimiento")+'</td><td><button class="text-link danger" data-revoke-assignment="'+esc(a.resourceType+"::"+a.assignmentId)+'">Revocar</button></td></tr>';
   }).join("");
   const assignmentPanel=canManageAssignments?
    '<section class="panel"><header><div><span class="eyebrow">RBAC / REBAC</span><h2>Asignaciones por recurso</h2></div><b>'+(assignmentData.assignments||[]).length+'</b></header><p class="muted">Asigna pedidos, rutas, envíos y expedientes a miembros activos. El colaborador solo podrá leer recursos vinculados a su membresía mientras la asignación siga vigente.</p><form id="resource-assignment-form" class="device-form"><label>Recurso<select name="resourceRef" id="assignment-resource" required>'+(resourceOptions||'<option value="">No hay recursos disponibles en esta sucursal</option>')+'</select></label><label>Colaborador<select name="membershipId" required>'+(memberOptions||'<option value="">No hay miembros activos</option>')+'</select></label><label>Función<select name="workRole" id="assignment-work-role" required><option value="procurement_clerk">Auxiliar de compras</option><option value="observer">Observador</option><option value="driver">Conductor</option><option value="dispatcher">Coordinador de despacho</option><option value="field_advisor">Técnico de campo</option><option value="quality_inspector">Inspector de calidad</option><option value="case_owner">Responsable del expediente</option></select></label><label>Vence (opcional)<input name="expiresAt" type="datetime-local"></label><button class="button primary" type="submit" '+(!resources.length||!memberOptions?"disabled":"")+' >Asignar recurso →</button></form><div class="table-wrap"><table><thead><tr><th>Recurso</th><th>Colaborador / función</th><th>Vigencia</th><th></th></tr></thead><tbody>'+(assignmentRows||'<tr><td colspan="4" class="empty">No hay asignaciones activas.</td></tr>')+'</tbody></table></div></section>':'';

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
  const price=Number(values.unitPriceMxn),tax=Number(values.taxMxn||0);
  if(!Number.isFinite(price)||price<0||price*100>Number.MAX_SAFE_INTEGER||
     !Number.isFinite(tax)||tax<0||tax*100>Number.MAX_SAFE_INTEGER){
   toast("Revisa el precio y el impuesto de la orden.",true);return;
  }
  const body={
   supplierId:values.supplierId,currency:"MXN",expectedAt:values.expectedAt||null,notes:values.notes||null,
   taxMinor:Math.round(tax*100),idempotencyKey:crypto.randomUUID(),
   lines:[{name:values.lineName,quantity:values.quantity,purchaseUnit:values.purchaseUnit,
    unitPriceMinor:Math.round(price*100),inventoryQuantityPerPurchaseUnit:"1"}]
  };
  try{
   const result=await api("/api/economic/purchase-orders",{method:"POST",body:JSON.stringify(body)});
   state.selectedPurchaseOrderId=result.purchaseOrder.purchaseOrderId;
   toast("Borrador de compra guardado · "+result.purchaseOrder.orderNumber);
   await loadTab();
  }catch(error){toast(error.message,true);}
  return;
 }
 if(event.target.id==="purchase-order-receive-form"){
  event.preventDefault();
  const form=event.target,values=new FormData(form),ids=values.getAll("purchaseOrderLineId");
  const accepted=values.getAll("acceptedQuantity"),rejected=values.getAll("rejectedQuantity"),reasons=values.getAll("rejectionReason");
  const lines=ids.map((purchaseOrderLineId,index)=>({
   purchaseOrderLineId,
   acceptedQuantity:String(accepted[index]||"0").trim(),
   rejectedQuantity:String(rejected[index]||"0").trim(),
   rejectionReason:String(reasons[index]||"").trim()||null
  }));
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
   if(pendingInvitation()){
    try{await acceptPendingInvitation();if(!state.scopes.length)throw new Error("La invitación se aceptó pero no devolvió una sucursal activa.");await enterWorkspace();return;}
    catch(inviteError){showLogin(inviteError.message);return;}
   }
   const status=await api("/api/auth/bootstrap-status",{},false);
   if(!state.scopes.length&&status.bootstrapRequired&&status.bootstrapAvailable){showBootstrap();return;}
   if(!state.scopes.length){showNoAccess(status.bootstrapRequired);return;}
   await enterWorkspace();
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
  event.preventDefault();const values=Object.fromEntries(new FormData(event.target).entries());
  const body={...values,productionCycleId:values.productionCycleId||null,attributes:{presentation:values.presentation.trim(),qualityGrade:values.qualityGrade.trim()}};
  delete body.presentation;delete body.qualityGrade;
  try{await api("/api/agro/network/lots",{method:"POST",body:JSON.stringify(body)});toast("Lote registrado con presentación y calidad declaradas.");await loadTab();}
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
  event.preventDefault();const v=Object.fromEntries(new FormData(event.target).entries()),price=Number(v.targetPriceMxn);
  const body={productName:v.productName,productCategory:v.productCategory,quantity:v.quantity,quantityUnit:v.quantityUnit,targetPriceMinor:v.targetPriceMxn===""?null:Math.round(price*100),currency:"MXN",destinationStateCode:"MX-QRO",destinationMunicipalityCode:"22-014",destinationMunicipalityName:v.destinationMunicipalityName,visibility:"public"};
  try{await api("/api/agro/network/demand",{method:"POST",body:JSON.stringify(body)});toast("Necesidad publicada.");await loadTab();}
  catch(e){toast(e.message,true);}
 }

 if(event.target.matches(".agro-cost-form")){
  event.preventDefault();
  const form=event.target,v=Object.fromEntries(new FormData(form).entries()),lotId=form.dataset.lotId;
  const amount=Number(v.amount);
  if(!Number.isFinite(amount)||amount<=0||amount*100>Number.MAX_SAFE_INTEGER){toast("El importe debe ser mayor que cero y estar dentro del límite permitido.",true);return;}
  if(v.allocationStatus==="allocated"&&(!v.allocationMethod||!v.allocationNote.trim())){toast("Un costo distribuido requiere método y explicación.",true);return;}
  const body={costCode:v.costCode,description:v.description,recordBasis:v.recordBasis,evidenceStatus:v.evidenceStatus,allocationStatus:v.allocationStatus,allocationMethod:v.allocationMethod||null,allocationNote:v.allocationNote||null,amountMinor:String(Math.round(amount*100)),currency:form.dataset.currency||"MXN",occurredOn:v.occurredOn||new Date().toISOString().slice(0,10),sourceRef:v.sourceRef,evidenceRefs:v.evidenceRef.trim()?[v.evidenceRef.trim()]:[],idempotencyKey:crypto.randomUUID()};
  try{
   const result=await api("/api/agro/network/lots/"+encodeURIComponent(lotId)+"/costs",{method:"POST",body:JSON.stringify(body)});
   toast(result.costEntry?.replayed?"Este costo ya estaba registrado.":"Costo capturado y pendiente de revisión independiente.");
   await loadTab();
  }catch(e){toast(e.message,true);}
 }
 if(event.target.matches(".agro-cost-review-form")){
  event.preventDefault();
  const form=event.target,v=Object.fromEntries(new FormData(form).entries()),lotId=form.dataset.lotId,entryId=form.dataset.costEntryId;
  const refs=v.evidenceRef.trim()?[v.evidenceRef.trim()]:[];
  if(v.reviewStatus==="verified"&&!refs.length){toast("La verificación requiere una referencia documental.",true);return;}
  try{
   await api("/api/agro/network/lots/"+encodeURIComponent(lotId)+"/costs/"+encodeURIComponent(entryId)+"/reviews",{method:"POST",body:JSON.stringify({reviewStatus:v.reviewStatus,reviewNote:v.reviewNote,evidenceRefs:refs,idempotencyKey:crypto.randomUUID()})});
   toast("La revisión quedó registrada como un evento inmutable.");
   await loadTab();
  }catch(e){toast(e.message,true);}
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
  const body={status:values.status,checkType:values.checkType,method:values.method,notes:values.notes,results:{capturedIn:"NODALTRA Agro"},evidence:[]};
  try{
   await api("/api/agro/network/lots/"+encodeURIComponent(lotId)+"/quality-checks",{method:"POST",body:JSON.stringify(body)});
   toast("Control de calidad guardado en la trazabilidad del lote.");
   await loadTab();
  }catch(e){toast(e.message,true);}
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

  const economicsButton=event.target.closest("[data-agro-economics]");
  if(economicsButton){
   const lotId=economicsButton.dataset.agroEconomics,target=$("#agro-economics-"+lotId);
   try{
    const [decision,costs]=await Promise.all([
     api("/api/intelligence/agro/lots/"+encodeURIComponent(lotId)+"/decision-context"),
     api("/api/agro/network/lots/"+encodeURIComponent(lotId)+"/costs").catch(error=>{
      if(error.status===403)return {canManage:false,costEntries:[]};
      throw error;
     })
    ]);
    const detail=decision.economicDetail||{},assessment=decision.context?.economicAssessment||{},calculation=detail.calculation||{};
    const money=(value,currency="MXN")=>value===null||value===undefined?"—":new Intl.NumberFormat("es-MX",{style:"currency",currency:currency||"MXN",maximumFractionDigits:2}).format(Number(value)/100);
    const costRows=(costs.costEntries||[]).map(item=>{
     const reviewForm=costs.canManage&&item.canReview&&item.reviewStatus==="pending_review"?'<form class="device-form agro-cost-review-form" data-lot-id="'+esc(lotId)+'" data-cost-entry-id="'+esc(item.costEntryId)+'"><div class="form-grid"><label>Decisión<select name="reviewStatus"><option value="verified">Verificar documento</option><option value="rejected">Rechazar evidencia</option></select></label><label>Referencia revisada<input name="evidenceRef" maxlength="240" placeholder="Documento cotejado"></label></div><label>Motivo de revisión<input name="reviewNote" maxlength="1000" required placeholder="Qué se verificó o por qué se rechazó"></label><button class="button secondary small" type="submit">Guardar revisión independiente</button></form>':'';
     return '<article class="list-card"><div><strong>'+esc(item.costCode)+' · '+esc(item.description)+'</strong><small>'+money(item.amountMinor,item.currency)+' '+esc(item.currency)+' · '+esc(item.recordBasis)+' · '+esc(item.allocationStatus)+'</small><small>'+esc(item.occurredOn)+' · evidencia '+esc(item.captureEvidenceStatus)+' · revisión '+esc(item.reviewStatus)+'</small></div>'+reviewForm+'</article>';
    }).join("");
    const quoteRows=(detail.sniimReferences||[]).map(q=>'<article class="list-card"><div><strong>'+esc(q.productName)+' · '+esc(q.marketName)+'</strong><small>'+esc(q.observedOn)+' · '+esc(q.origin)+' · '+esc(q.qualityGrade)+' · '+esc(q.presentation)+'</small><small>Referencia mayorista '+(q.normalizedModePerKg?money(Math.round(Number(q.normalizedModePerKg)*100),q.currencyCode)+"/kg":"sin conversión de unidad")+' · '+esc(q.freshness)+'</small></div><span class="pill">No es oferta</span></article>').join("");
    const ownPriceRows=(detail.ownAskingPrices||[]).map(item=>'<article class="list-card"><div><strong>Precio solicitado por el vendedor</strong><small>'+esc(item.quantityAvailable)+' '+esc(item.quantityUnit)+' disponibles en la oferta · '+money(item.priceMinor,item.currency)+' / '+esc(item.quantityUnit)+' '+esc(item.currency)+'</small><small>Estado '+esc(item.status)+' · actualizado '+date(item.updatedAt)+'</small></div><span class="pill">No es demanda</span></article>').join("");
    const demandRows=(detail.publicDemandSignals||[]).map(item=>'<article class="list-card"><div><strong>'+esc(item.productName)+' · solicitud pública</strong><small>'+esc(item.quantityOpen)+' '+esc(item.quantityUnit)+' · destino '+esc(item.destinationMunicipalityName||item.destinationStateCode)+'</small><small>Precio objetivo '+money(item.targetPriceMinor,item.currency)+' / '+esc(item.quantityUnit)+' '+esc(item.currency)+' · entrega '+esc(item.deliveryFrom||"sin fecha")+' a '+esc(item.deliveryUntil||"sin fecha")+'</small></div><span class="pill">No es oferta</span></article>').join("");
    const historicRows=(detail.siapHistorical||[]).map(row=>'<article class="list-card"><div><strong>SIAP · '+esc(row.cropName)+' · '+esc(row.agriculturalYear)+'</strong><small>'+esc(row.productionVolume)+' '+esc(row.productionUnit)+' · PMR '+esc(row.averageRuralPriceMxn||"—")+' '+esc(row.priceUnit||"")+'</small></div><span class="pill">Histórico</span></article>').join("");
    const missing=(assessment.missingInputs||[]).map(item=>'<li>'+esc(item)+'</li>').join("");
    const alternatives=(calculation.alternatives||[]).map(item=>'<article class="list-card"><div><strong>'+esc(item.label)+'</strong><small>Comparabilidad: '+(item.comparable?"sí":"no")+' · precio '+esc(item.priceBasis)+'</small><small>Ingreso bruto indicativo: '+money(item.grossRevenueMinor,assessment.currencyCode||"MXN")+' · neto: '+money(item.netProceedsMinor,assessment.currencyCode||"MXN")+'</small><small>'+esc((item.warnings||[]).join(" · "))+'</small></div></article>').join("");
    if(target)target.innerHTML='<section class="panel"><header><div><span class="eyebrow">ANÁLISIS ECONÓMICO DEL LOTE</span><h3>Estado: '+esc(assessment.status||"insufficient")+'</h3><p class="muted">No se recomienda vender hasta acreditar costos, comparabilidad y una oferta firme verificable.</p></div><span class="pill">'+(calculation.recommendationReady?"Listo para revisión":"Sin recomendación")+'</span></header><h4>Costos y revisión independiente</h4><div class="panel-list">'+(costs.canManage===false||detail.costLedgerVisible===false?'<p class="empty">Tu rol no tiene permiso para consultar los costos privados de este lote. Solicita acceso operations.manage al propietario de la organización.</p>':detail.costLedgerAvailable===false||costs.schemaAvailable===false?'<p class="empty">El ledger de costos requiere aplicar la migración 051 en la base de datos.</p>':costRows||'<p class="empty">No hay costos capturados para este lote.</p>')+'</div><h4>Precio solicitado por el vendedor</h4><div class="panel-list">'+(detail.ownOffersVisible===false?'<p class="empty">Tu rol no tiene permiso para consultar los precios internos de las ofertas de esta organización.</p>':ownPriceRows||'<p class="empty">No hay un precio solicitado registrado por el vendedor.</p>')+'</div><h4>Referencias mayoristas</h4><div class="panel-list">'+(quoteRows||(detail.marketReferenceAvailable===false?'<p class="empty">La referencia SNIIM requiere aplicar la migración 048.</p>':'<p class="empty">Sin cotización SNIIM revisada para coincidencia exacta de nombre y estado.</p>'))+'</div><h4>Solicitudes públicas de compra</h4><div class="panel-list">'+(demandRows||'<p class="empty">No hay solicitudes públicas compatibles. Un precio objetivo no es oferta ni compromiso.</p>')+'</div><h4>Producción histórica SIAP</h4><div class="panel-list">'+(historicRows||(detail.historicalReferenceAvailable===false?'<p class="empty">La referencia SIAP municipal requiere aplicar la migración 047.</p>':'<p class="empty">Sin cierre municipal con coincidencia exacta del cultivo.</p>'))+'</div><h4>Alternativas calculadas</h4><div class="panel-list">'+(alternatives||'<p class="empty">No existen alternativas comparables suficientes.</p>')+'</div><h4>Datos faltantes</h4><ul>'+(missing||'<li>Sin faltantes declarados.</li>')+'</ul></section>';
   }catch(e){toast(e.message,true);}
   return;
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
   if(target)target.innerHTML=(result.matches||[]).map(match=>'<article class="list-card"><div><strong>'+esc(match.productName)+'</strong><small>'+esc(match.quantityAvailable)+' '+esc(match.quantityUnit)+' · '+esc(match.stateCode)+' · coincidencia '+Number(match.matchScore).toFixed(0)+'/100</small><small>'+esc(match.scoreBreakdown?JSON.stringify(match.scoreBreakdown):"")+'</small></div><b>'+money(match.priceMinor,match.currency)+'</b><button class="button primary" data-agro-order-match="'+esc(match.matchId)+'" type="button">Solicitar lote</button></article>').join("")||'<p class="empty">No se encontraron ofertas compatibles.</p>';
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
 if(event.target.id==="assignment-resource"){
  const type=String(event.target.value||"").split("::")[0];
  const roles={
   "purchase-order":[["procurement_clerk","Auxiliar de compras"],["observer","Observador"]],
   "shipment":[["driver","Conductor"],["dispatcher","Coordinador de despacho"],["observer","Observador"]],
   "route":[["driver","Conductor"],["dispatcher","Coordinador de despacho"],["observer","Observador"]],
   "problem-case":[["field_advisor","Técnico de campo"],["quality_inspector","Inspector de calidad"],["case_owner","Responsable del expediente"]]
  }[type]||[];
  const select=$("#assignment-work-role");
  if(select)select.innerHTML=roles.map(([value,label])=>'<option value="'+value+'">'+label+'</option>').join("");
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
  const identity=await api("/api/auth/me");
  state.user=identity.user;state.scopes=identity.scopes||[];
  if(pendingInvitation()){
   try{await acceptPendingInvitation();if(!state.scopes.length)throw new Error("La invitación se aceptó pero no devolvió una sucursal activa.");await enterWorkspace();return;}
   catch(inviteError){showLogin(inviteError.message);return;}
  }
  if(state.scopes.length){await enterWorkspace();return;}
  const status=await api("/api/auth/bootstrap-status",{},false);
  if(status.bootstrapRequired&&status.bootstrapAvailable){showBootstrap();return;}
  showNoAccess(status.bootstrapRequired);
 }catch(error){
  if(error.status===401){showLogin();return;}
  toast(error.message||"Servicio temporalmente no disponible.",true);
 }
}
root.addEventListener("click",event=>{if(event.target.closest('[data-action="retry"]'))start();});
void start();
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
  if(!state.businessProfile&&state.tab!=="organization"&&state.tab!=="flows"){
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
}else if(state.tab==="agro-network"){
   if(!canReadAgroNetwork()){
    page.innerHTML=heading("ACCESO RESTRINGIDO","Red de mercado","El perfil no tiene habilitado el permiso b2b.read para este módulo.");return;
   }
   await loadAgroNetworkTab(page);
  }else if(state.tab==="team"){
   const [roleData,inviteData,memberData]=await Promise.all([api("/api/members/roles"),api("/api/members/invitations"),api("/api/members")]);
   const roles=roleData.roles||[],invitations=inviteData.invitations||[],members=memberData.members||[];
   const canManageTenant=state.scope?.permissions?.includes("platform.organization.manage");
   const scopeOptions='<option value="location">Solo esta sucursal</option>'+(canManageTenant?'<option value="tenant">Toda la organización</option>':"");
   const roleOptions=roles.map(r=>'<option value="'+esc(r.roleId)+'">'+esc(r.name)+' · '+esc(r.code)+'</option>').join("");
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
    '<section class="panel"><header><div><span class="eyebrow">CONTROL DE ACCESO</span><h2>Invitaciones</h2></div><b>'+invitations.length+'</b></header><div class="table-wrap"><table><thead><tr><th>Persona / Rol</th><th>Alcance</th><th>Estado</th><th>Vence</th><th></th></tr></thead><tbody>'+(inviteRows||'<tr><td colspan="5" class="empty">No hay invitaciones.</td></tr>')+'</tbody></table></div></section>';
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
  const price=Number(values.unitPriceMxn),tax=Number(values.taxMxn||0);
  if(!Number.isFinite(price)||price<0||price*100>Number.MAX_SAFE_INTEGER||
     !Number.isFinite(tax)||tax<0||tax*100>Number.MAX_SAFE_INTEGER){
   toast("Revisa el precio y el impuesto de la orden.",true);return;
  }
  const body={
   supplierId:values.supplierId,currency:"MXN",expectedAt:values.expectedAt||null,notes:values.notes||null,
   taxMinor:Math.round(tax*100),idempotencyKey:crypto.randomUUID(),
   lines:[{name:values.lineName,quantity:values.quantity,purchaseUnit:values.purchaseUnit,
    unitPriceMinor:Math.round(price*100),inventoryQuantityPerPurchaseUnit:"1"}]
  };
  try{
   const result=await api("/api/economic/purchase-orders",{method:"POST",body:JSON.stringify(body)});
   state.selectedPurchaseOrderId=result.purchaseOrder.purchaseOrderId;
   toast("Borrador de compra guardado · "+result.purchaseOrder.orderNumber);
   await loadTab();
  }catch(error){toast(error.message,true);}
  return;
 }
 if(event.target.id==="purchase-order-receive-form"){
  event.preventDefault();
  const form=event.target,values=new FormData(form),ids=values.getAll("purchaseOrderLineId");
  const accepted=values.getAll("acceptedQuantity"),rejected=values.getAll("rejectedQuantity"),reasons=values.getAll("rejectionReason");
  const lines=ids.map((purchaseOrderLineId,index)=>({
   purchaseOrderLineId,
   acceptedQuantity:String(accepted[index]||"0").trim(),
   rejectedQuantity:String(rejected[index]||"0").trim(),
   rejectionReason:String(reasons[index]||"").trim()||null
  }));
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
   if(pendingInvitation()){
    try{await acceptPendingInvitation();if(!state.scopes.length)throw new Error("La invitación se aceptó pero no devolvió una sucursal activa.");await enterWorkspace();return;}
    catch(inviteError){showLogin(inviteError.message);return;}
   }
   const status=await api("/api/auth/bootstrap-status",{},false);
   if(!state.scopes.length&&status.bootstrapRequired&&status.bootstrapAvailable){showBootstrap();return;}
   if(!state.scopes.length){showNoAccess(status.bootstrapRequired);return;}
   await enterWorkspace();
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
  event.preventDefault();const values=Object.fromEntries(new FormData(event.target).entries());
  const body={...values,productionCycleId:values.productionCycleId||null,attributes:{presentation:values.presentation.trim(),qualityGrade:values.qualityGrade.trim()}};
  delete body.presentation;delete body.qualityGrade;
  try{await api("/api/agro/network/lots",{method:"POST",body:JSON.stringify(body)});toast("Lote registrado con presentación y calidad declaradas.");await loadTab();}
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
  event.preventDefault();const v=Object.fromEntries(new FormData(event.target).entries()),price=Number(v.targetPriceMxn);
  const body={productName:v.productName,productCategory:v.productCategory,quantity:v.quantity,quantityUnit:v.quantityUnit,targetPriceMinor:v.targetPriceMxn===""?null:Math.round(price*100),currency:"MXN",destinationStateCode:"MX-QRO",destinationMunicipalityCode:"22-014",destinationMunicipalityName:v.destinationMunicipalityName,visibility:"public"};
  try{await api("/api/agro/network/demand",{method:"POST",body:JSON.stringify(body)});toast("Necesidad publicada.");await loadTab();}
  catch(e){toast(e.message,true);}
 }

 if(event.target.matches(".agro-cost-form")){
  event.preventDefault();
  const form=event.target,v=Object.fromEntries(new FormData(form).entries()),lotId=form.dataset.lotId;
  const amount=Number(v.amount);
  if(!Number.isFinite(amount)||amount<=0||amount*100>Number.MAX_SAFE_INTEGER){toast("El importe debe ser mayor que cero y estar dentro del límite permitido.",true);return;}
  if(v.allocationStatus==="allocated"&&(!v.allocationMethod||!v.allocationNote.trim())){toast("Un costo distribuido requiere método y explicación.",true);return;}
  const body={costCode:v.costCode,description:v.description,recordBasis:v.recordBasis,evidenceStatus:v.evidenceStatus,allocationStatus:v.allocationStatus,allocationMethod:v.allocationMethod||null,allocationNote:v.allocationNote||null,amountMinor:String(Math.round(amount*100)),currency:form.dataset.currency||"MXN",occurredOn:v.occurredOn||new Date().toISOString().slice(0,10),sourceRef:v.sourceRef,evidenceRefs:v.evidenceRef.trim()?[v.evidenceRef.trim()]:[],idempotencyKey:crypto.randomUUID()};
  try{
   const result=await api("/api/agro/network/lots/"+encodeURIComponent(lotId)+"/costs",{method:"POST",body:JSON.stringify(body)});
   toast(result.costEntry?.replayed?"Este costo ya estaba registrado.":"Costo capturado y pendiente de revisión independiente.");
   await loadTab();
  }catch(e){toast(e.message,true);}
 }
 if(event.target.matches(".agro-cost-review-form")){
  event.preventDefault();
  const form=event.target,v=Object.fromEntries(new FormData(form).entries()),lotId=form.dataset.lotId,entryId=form.dataset.costEntryId;
  const refs=v.evidenceRef.trim()?[v.evidenceRef.trim()]:[];
  if(v.reviewStatus==="verified"&&!refs.length){toast("La verificación requiere una referencia documental.",true);return;}
  try{
   await api("/api/agro/network/lots/"+encodeURIComponent(lotId)+"/costs/"+encodeURIComponent(entryId)+"/reviews",{method:"POST",body:JSON.stringify({reviewStatus:v.reviewStatus,reviewNote:v.reviewNote,evidenceRefs:refs,idempotencyKey:crypto.randomUUID()})});
   toast("La revisión quedó registrada como un evento inmutable.");
   await loadTab();
  }catch(e){toast(e.message,true);}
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
  const body={status:values.status,checkType:values.checkType,method:values.method,notes:values.notes,results:{capturedIn:"NODALTRA Agro"},evidence:[]};
  try{
   await api("/api/agro/network/lots/"+encodeURIComponent(lotId)+"/quality-checks",{method:"POST",body:JSON.stringify(body)});
   toast("Control de calidad guardado en la trazabilidad del lote.");
   await loadTab();
  }catch(e){toast(e.message,true);}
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

  const economicsButton=event.target.closest("[data-agro-economics]");
  if(economicsButton){
   const lotId=economicsButton.dataset.agroEconomics,target=$("#agro-economics-"+lotId);
   try{
    const [decision,costs]=await Promise.all([
     api("/api/intelligence/agro/lots/"+encodeURIComponent(lotId)+"/decision-context"),
     api("/api/agro/network/lots/"+encodeURIComponent(lotId)+"/costs").catch(error=>{
      if(error.status===403)return {canManage:false,costEntries:[]};
      throw error;
     })
    ]);
    const detail=decision.economicDetail||{},assessment=decision.context?.economicAssessment||{},calculation=detail.calculation||{};
    const money=(value,currency="MXN")=>value===null||value===undefined?"—":new Intl.NumberFormat("es-MX",{style:"currency",currency:currency||"MXN",maximumFractionDigits:2}).format(Number(value)/100);
    const costRows=(costs.costEntries||[]).map(item=>{
     const reviewForm=costs.canManage&&item.canReview&&item.reviewStatus==="pending_review"?'<form class="device-form agro-cost-review-form" data-lot-id="'+esc(lotId)+'" data-cost-entry-id="'+esc(item.costEntryId)+'"><div class="form-grid"><label>Decisión<select name="reviewStatus"><option value="verified">Verificar documento</option><option value="rejected">Rechazar evidencia</option></select></label><label>Referencia revisada<input name="evidenceRef" maxlength="240" placeholder="Documento cotejado"></label></div><label>Motivo de revisión<input name="reviewNote" maxlength="1000" required placeholder="Qué se verificó o por qué se rechazó"></label><button class="button secondary small" type="submit">Guardar revisión independiente</button></form>':'';
     return '<article class="list-card"><div><strong>'+esc(item.costCode)+' · '+esc(item.description)+'</strong><small>'+money(item.amountMinor,item.currency)+' '+esc(item.currency)+' · '+esc(item.recordBasis)+' · '+esc(item.allocationStatus)+'</small><small>'+esc(item.occurredOn)+' · evidencia '+esc(item.captureEvidenceStatus)+' · revisión '+esc(item.reviewStatus)+'</small></div>'+reviewForm+'</article>';
    }).join("");
    const quoteRows=(detail.sniimReferences||[]).map(q=>'<article class="list-card"><div><strong>'+esc(q.productName)+' · '+esc(q.marketName)+'</strong><small>'+esc(q.observedOn)+' · '+esc(q.origin)+' · '+esc(q.qualityGrade)+' · '+esc(q.presentation)+'</small><small>Referencia mayorista '+(q.normalizedModePerKg?money(Math.round(Number(q.normalizedModePerKg)*100),q.currencyCode)+"/kg":"sin conversión de unidad")+' · '+esc(q.freshness)+'</small></div><span class="pill">No es oferta</span></article>').join("");
    const ownPriceRows=(detail.ownAskingPrices||[]).map(item=>'<article class="list-card"><div><strong>Precio solicitado por el vendedor</strong><small>'+esc(item.quantityAvailable)+' '+esc(item.quantityUnit)+' disponibles en la oferta · '+money(item.priceMinor,item.currency)+' / '+esc(item.quantityUnit)+' '+esc(item.currency)+'</small><small>Estado '+esc(item.status)+' · actualizado '+date(item.updatedAt)+'</small></div><span class="pill">No es demanda</span></article>').join("");
    const demandRows=(detail.publicDemandSignals||[]).map(item=>'<article class="list-card"><div><strong>'+esc(item.productName)+' · solicitud pública</strong><small>'+esc(item.quantityOpen)+' '+esc(item.quantityUnit)+' · destino '+esc(item.destinationMunicipalityName||item.destinationStateCode)+'</small><small>Precio objetivo '+money(item.targetPriceMinor,item.currency)+' / '+esc(item.quantityUnit)+' '+esc(item.currency)+' · entrega '+esc(item.deliveryFrom||"sin fecha")+' a '+esc(item.deliveryUntil||"sin fecha")+'</small></div><span class="pill">No es oferta</span></article>').join("");
    const historicRows=(detail.siapHistorical||[]).map(row=>'<article class="list-card"><div><strong>SIAP · '+esc(row.cropName)+' · '+esc(row.agriculturalYear)+'</strong><small>'+esc(row.productionVolume)+' '+esc(row.productionUnit)+' · PMR '+esc(row.averageRuralPriceMxn||"—")+' '+esc(row.priceUnit||"")+'</small></div><span class="pill">Histórico</span></article>').join("");
    const missing=(assessment.missingInputs||[]).map(item=>'<li>'+esc(item)+'</li>').join("");
    const alternatives=(calculation.alternatives||[]).map(item=>'<article class="list-card"><div><strong>'+esc(item.label)+'</strong><small>Comparabilidad: '+(item.comparable?"sí":"no")+' · precio '+esc(item.priceBasis)+'</small><small>Ingreso bruto indicativo: '+money(item.grossRevenueMinor,assessment.currencyCode||"MXN")+' · neto: '+money(item.netProceedsMinor,assessment.currencyCode||"MXN")+'</small><small>'+esc((item.warnings||[]).join(" · "))+'</small></div></article>').join("");
    if(target)target.innerHTML='<section class="panel"><header><div><span class="eyebrow">ANÁLISIS ECONÓMICO DEL LOTE</span><h3>Estado: '+esc(assessment.status||"insufficient")+'</h3><p class="muted">No se recomienda vender hasta acreditar costos, comparabilidad y una oferta firme verificable.</p></div><span class="pill">'+(calculation.recommendationReady?"Listo para revisión":"Sin recomendación")+'</span></header><h4>Costos y revisión independiente</h4><div class="panel-list">'+(costs.canManage===false||detail.costLedgerVisible===false?'<p class="empty">Tu rol no tiene permiso para consultar los costos privados de este lote. Solicita acceso operations.manage al propietario de la organización.</p>':detail.costLedgerAvailable===false||costs.schemaAvailable===false?'<p class="empty">El ledger de costos requiere aplicar la migración 051 en la base de datos.</p>':costRows||'<p class="empty">No hay costos capturados para este lote.</p>')+'</div><h4>Precio solicitado por el vendedor</h4><div class="panel-list">'+(detail.ownOffersVisible===false?'<p class="empty">Tu rol no tiene permiso para consultar los precios internos de las ofertas de esta organización.</p>':ownPriceRows||'<p class="empty">No hay un precio solicitado registrado por el vendedor.</p>')+'</div><h4>Referencias mayoristas</h4><div class="panel-list">'+(quoteRows||(detail.marketReferenceAvailable===false?'<p class="empty">La referencia SNIIM requiere aplicar la migración 048.</p>':'<p class="empty">Sin cotización SNIIM revisada para coincidencia exacta de nombre y estado.</p>'))+'</div><h4>Solicitudes públicas de compra</h4><div class="panel-list">'+(demandRows||'<p class="empty">No hay solicitudes públicas compatibles. Un precio objetivo no es oferta ni compromiso.</p>')+'</div><h4>Producción histórica SIAP</h4><div class="panel-list">'+(historicRows||(detail.historicalReferenceAvailable===false?'<p class="empty">La referencia SIAP municipal requiere aplicar la migración 047.</p>':'<p class="empty">Sin cierre municipal con coincidencia exacta del cultivo.</p>'))+'</div><h4>Alternativas calculadas</h4><div class="panel-list">'+(alternatives||'<p class="empty">No existen alternativas comparables suficientes.</p>')+'</div><h4>Datos faltantes</h4><ul>'+(missing||'<li>Sin faltantes declarados.</li>')+'</ul></section>';
   }catch(e){toast(e.message,true);}
   return;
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
   if(target)target.innerHTML=(result.matches||[]).map(match=>'<article class="list-card"><div><strong>'+esc(match.productName)+'</strong><small>'+esc(match.quantityAvailable)+' '+esc(match.quantityUnit)+' · '+esc(match.stateCode)+' · coincidencia '+Number(match.matchScore).toFixed(0)+'/100</small><small>'+esc(match.scoreBreakdown?JSON.stringify(match.scoreBreakdown):"")+'</small></div><b>'+money(match.priceMinor,match.currency)+'</b><button class="button primary" data-agro-order-match="'+esc(match.matchId)+'" type="button">Solicitar lote</button></article>').join("")||'<p class="empty">No se encontraron ofertas compatibles.</p>';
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
  const identity=await api("/api/auth/me");
  state.user=identity.user;state.scopes=identity.scopes||[];
  if(pendingInvitation()){
   try{await acceptPendingInvitation();if(!state.scopes.length)throw new Error("La invitación se aceptó pero no devolvió una sucursal activa.");await enterWorkspace();return;}
   catch(inviteError){showLogin(inviteError.message);return;}
  }
  if(state.scopes.length){await enterWorkspace();return;}
  const status=await api("/api/auth/bootstrap-status",{},false);
  if(status.bootstrapRequired&&status.bootstrapAvailable){showBootstrap();return;}
  showNoAccess(status.bootstrapRequired);
 }catch(error){
  if(error.status===401){showLogin();return;}
  toast(error.message||"Servicio temporalmente no disponible.",true);
 }
}
root.addEventListener("click",event=>{if(event.target.closest('[data-action="retry"]'))start();});
void start();
}
