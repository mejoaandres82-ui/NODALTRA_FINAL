const esc = value => String(value ?? "").replace(/[&<>"']/g, character => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
}[character]));
const dateLabel = value => value ? new Intl.DateTimeFormat("es-MX", {
  day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit"
}).format(new Date(value)) : "—";
const moneyLabel = (minor, currency = "MXN") => new Intl.NumberFormat("es-MX", {
  style: "currency", currency, maximumFractionDigits: 2
}).format(Number(minor || 0) / 100);
const title = (eyebrow, heading, description) =>
  '<header class="page-heading"><div><span class="eyebrow">' + esc(eyebrow) +
  '</span><h1>' + esc(heading) + '</h1><p>' + esc(description) + '</p></div>' +
  '<button class="button secondary" data-action="refresh" type="button">↻ Actualizar</button></header>';
const panel = (eyebrow, heading, count, body) =>
  '<section class="panel ops-panel"><header><div><span class="eyebrow">' + esc(eyebrow) +
  '</span><h2>' + esc(heading) + '</h2></div>' +
  (count == null ? "" : '<b>' + esc(count) + '</b>') +
  '</header>' + body + '</section>';
const noRows = message => '<p class="empty">' + esc(message) + '</p>';
const selectOptions = (items, valueKey, labelKey, placeholder) =>
  '<option value="">' + esc(placeholder) + '</option>' +
  items.map(item => {
    const label = typeof labelKey === "function" ? labelKey(item) : item[labelKey];
    return '<option value="' + esc(item[valueKey]) + '">' + esc(label) + '</option>';
  }).join("");

const purchaseStatus = status => ({
  draft: "Borrador", submitted: "En revisión", approved: "Aprobada",
  ordered: "Emitida", partially_received: "Recepción parcial",
  received: "Recibida", cancelled: "Cancelada"
}[status] || status);
const paymentStatus = status => ({
  pending: "Pendiente", settled: "Liquidado (registro)", failed: "Fallido",
  voided: "Anulado", reversed: "Reversado"
}[status] || status);
const shipmentStatus = status => ({
  ready: "Listo", dispatched: "Despachado", in_transit: "En tránsito",
  delivered: "Entregado", failed: "Incidencia", returned: "Devuelto",
  cancelled: "Cancelado"
}[status] || status);
const routeStatus = status => ({
  draft: "Borrador", planned: "Planificada", dispatched: "Despachada",
  in_progress: "En curso", completed: "Completada", cancelled: "Cancelada"
}[status] || status);

export function renderProcurementView({ suppliers = [], supplierItems = [], agroInputItems = [], orders = [], selectedOrder = null, canManage = false, canManageAgroLinks = false, canCreateOrder = canManage, canSubmitOrder = canManage, canApproveOrder = canManage, canIssueOrder = canManage, canCancelOrder = canManage, canReceiveOrder = canManage, canManageSuppliers = canManage }) {
  const supplierRows = suppliers.map(supplier =>
    '<article class="ops-row"><div><strong>' + esc(supplier.displayName) + '</strong>' +
    '<small>' + esc(supplier.legalName || "Proveedor") + ' · ' + esc(supplier.email || supplier.phone || "Sin contacto") +
    '</small><small>' + esc(supplier.verificationStatus || "pending") + ' · ' +
    esc(supplier.paymentTermsDays) + ' días · ' + esc(supplier.defaultCurrency) + '</small></div>' +
    '<span class="status ' + (supplier.status === "active" ? "ready" : "cancelled") + '">' +
    (supplier.status === "active" ? "Activo" : esc(supplier.status)) + '</span></article>'
  ).join("");
  const orderRows = orders.map(order =>
    '<article class="ops-row"><div><strong>' + esc(order.orderNumber) + ' · ' + esc(order.supplierName) +
    '</strong><small>' + dateLabel(order.createdAt) + ' · entrega: ' + dateLabel(order.expectedAt) + '</small>' +
    '<small>' + moneyLabel(order.totalMinor, order.currency) + ' · ' + esc(purchaseStatus(order.status)) + '</small></div>' +
    '<span class="status ' + (["received"].includes(order.status) ? "ready" : ["cancelled"].includes(order.status) ? "cancelled" : "received") + '">' +
    esc(purchaseStatus(order.status)) + '</span><button class="text-link" type="button" data-po-open="' +
    esc(order.purchaseOrderId) + '">Abrir →</button></article>'
  ).join("");
  const orderActions = selectedOrder ? ([
    ...(selectedOrder.status === "draft" && canSubmitOrder ? [["submit","Enviar a revisión"]] : []),
    ...(selectedOrder.status === "submitted" && canApproveOrder ? [["approve","Aprobar orden"]] : []),
    ...(selectedOrder.status === "approved" && canIssueOrder ? [["order","Emitir al proveedor"]] : [])
  ].map(([action,label]) =>
    '<button class="button primary small" data-po-transition="' + action + '" data-po-id="' +
    esc(selectedOrder.purchaseOrderId) + '" type="button">' + label + ' →</button>'
  ).join("") +
  (canCancelOrder && ["draft","submitted","approved"].includes(selectedOrder.status)
    ? '<button class="button secondary small" data-po-transition="cancel" data-po-id="' +
      esc(selectedOrder.purchaseOrderId) + '" type="button">Cancelar</button>' : "")) : "";
  const orderLines = selectedOrder?.lines || [];
  const detailLines = orderLines.map(line =>
    '<tr><td><strong>' + esc(line.name) + '</strong><small>' + esc(line.sku || "Sin SKU") + '</small></td>' +
    '<td>' + esc(line.quantityOrdered) + ' ' + esc(line.purchaseUnit) + '</td>' +
    '<td>' + esc(line.quantityReceived) + ' ' + esc(line.purchaseUnit) + '</td>' +
    '<td>' + moneyLabel(line.lineTotalMinor, selectedOrder.currency) + '</td></tr>'
  ).join("");
  const receiveForm = selectedOrder && canReceiveOrder && ["ordered", "partially_received"].includes(selectedOrder.status)
    ? '<form id="purchase-order-receive-form" class="device-form ops-form" data-po-id="' + esc(selectedOrder.purchaseOrderId) + '">' +
      '<span class="eyebrow">RECEPCIÓN FÍSICA</span><h3>Registrar cantidades recibidas</h3>' +
      orderLines.map(line => {
        const remaining = Math.max(0, Number(line.quantityOrdered) - Number(line.quantityReceived));
        return '<div class="ops-receipt-line"><strong>' + esc(line.name) + '</strong><small>Pendiente: ' + esc(remaining) + ' ' + esc(line.purchaseUnit) + '</small>' +
          '<input type="hidden" name="purchaseOrderLineId" value="' + esc(line.lineId) + '">' +
          '<input type="hidden" name="agroInputItemId" value="' + esc(line.agroInputItemId || "") + '">' +
          '<div class="form-grid"><label>Aceptada<input name="acceptedQuantity" inputmode="decimal" value="' + esc(remaining) + '" required></label>' +
          '<label>Rechazada<input name="rejectedQuantity" inputmode="decimal" value="0" required></label>' +
          '<label>Motivo de rechazo<input name="rejectionReason" maxlength="500" placeholder="Opcional"></label></div>' +
          (line.agroInputItemId ? '<div class="agro-receipt-fields"><small>LOTE DE INSUMO AGRO · Unidad base: ' + esc(line.agroInputBaseUnit || "—") + ' · Conversión congelada: ' + esc(line.agroInputConversionFactor || "—") + '</small>' +
            '<div class="form-grid"><label>Lote del proveedor' + (line.requiresSupplierBatch ? ' · obligatorio' : '') + '<input name="supplierLotCode" maxlength="120" ' + (line.requiresSupplierBatch ? 'required' : '') + ' placeholder="Lote impreso en envase"></label>' +
            '<label>Inspección<select name="inspectionStatus"><option value="quarantined" selected>Cuarentena · revisar antes de usar</option><option value="accepted">Aceptado</option><option value="rejected">Rechazado</option></select></label>' +
            '<label>Fabricación<input name="manufacturedOn" type="date"></label>' +
            '<label>Caducidad' + (line.expiryRequired ? ' · obligatoria' : '') + '<input name="expiresOn" type="date" ' + (line.expiryRequired ? 'required' : '') + '></label>' +
            '<label>Área de almacén<input name="storageArea" maxlength="120" placeholder="Bodega seca A / anaquel 3"></label>' +
            '<label>Folio de certificado / análisis<input name="certificateReference" maxlength="180" placeholder="Solo referencia declarada"></label></div></div>' : '') + '</div>';
      }).join("") +
      '<label>Referencia / remisión<input name="reference" maxlength="120" placeholder="Folio de entrega o remisión"></label>' +
      '<button class="button primary" type="submit">Confirmar recepción →</button>' +
      '<p class="muted">La recepción queda en el ledger; únicamente las cantidades aceptadas se contabilizan en inventario cuando la línea está vinculada a un insumo.</p></form>'
    : "";
  const selectedMarkup = selectedOrder
    ? '<section class="panel ops-panel"><header><div><span class="eyebrow">ORDEN ' + esc(selectedOrder.orderNumber) +
      '</span><h2>' + esc(selectedOrder.supplierName || "Detalle de compra") + '</h2></div><span class="status">' +
      esc(purchaseStatus(selectedOrder.status)) + '</span></header><div class="ops-toolbar">' + orderActions + '</div>' +
      '<div class="table-wrap"><table><thead><tr><th>Artículo</th><th>Ordenado</th><th>Recibido</th><th>Importe</th></tr></thead><tbody>' +
      (detailLines || '<tr><td colspan="4">Sin líneas.</td></tr>') + '</tbody></table></div>' +
      '<div class="ops-summary"><span>Total</span><strong>' + moneyLabel(selectedOrder.totalMinor, selectedOrder.currency) + '</strong></div>' +
      receiveForm + '</section>'
    : '<section class="panel ops-panel"><p class="empty">Abre una orden para revisar sus líneas, aprobarla, emitirla o registrar una recepción parcial.</p></section>';
  const supplierOptionsMarkup=suppliers.filter(item=>item.status==="active").map(item=>
    '<option value="'+esc(item.supplierId)+'" data-currency="'+esc(item.defaultCurrency||"MXN")+'">'+esc(item.displayName)+'</option>'
  ).join("");
  const supplierItemOptions=supplierItems.filter(item=>item.status==="active").map(item=>
    '<option value="'+esc(item.supplierItemId)+'" data-supplier-id="'+esc(item.supplierId)+'">'+esc(item.supplierName)+' · '+esc(item.name)+' · '+esc(item.baseUnit)+'/'+esc(item.purchaseUnit)+' · '+moneyLabel(item.unitPriceMinor,item.currency)+'</option>'
  ).join("");
  const createOrder = canCreateOrder && suppliers.some(item => item.status === "active")
    ? '<form id="purchase-order-form" class="device-form ops-form"><span class="eyebrow">NUEVA ORDEN</span><h3>Crear orden de compra</h3>' +
      '<div class="form-grid"><label>Proveedor<select name="supplierId" id="purchase-order-supplier" required><option value="">Selecciona proveedor</option>'+supplierOptionsMarkup+'</select></label>' +
      '<label>Moneda<select name="currency"><option value="MXN">MXN</option><option value="USD">USD</option></select></label>' +
      '<label>Fecha esperada<input name="expectedAt" type="date"></label>' +
      '<label>SKU del proveedor (opcional)<select name="supplierItemId" id="purchase-order-supplier-item"><option value="">Artículo manual / sin vínculo</option>'+supplierItemOptions+'</select></label>' +
      '<label>Artículo / insumo manual<input name="lineName" maxlength="180" placeholder="Ej. Semilla certificada"></label>' +
      '<label>Cantidad de compra<input name="quantity" inputmode="decimal" placeholder="100" required></label>' +
      '<label>Unidad de compra manual<input name="purchaseUnit" maxlength="40" placeholder="kg, saco, caja..."></label>' +
      '<label>Precio unitario manual (moneda seleccionada)<input name="unitPriceMxn" type="number" min="0" step="0.01" placeholder="250.00"></label>' +
      '<label>Impuesto (MXN)<input name="taxMxn" type="number" min="0" step="0.01" value="0"></label></div>' +
      '<label>Notas<input name="notes" maxlength="2000" placeholder="Condiciones, entrega, especificaciones"></label>' +
      '<button class="button primary" type="submit">Guardar borrador →</button>' +
      '<p class="muted">Elige un SKU vinculado a un insumo Agro para crear una orden trazable; las líneas manuales no afectan inventario automáticamente. La orden queda como borrador y requiere aprobación antes de emitirla.</p></form>'
    : '<p class="empty">No tienes proveedores activos o permiso de captura de órdenes en esta sucursal.</p>';
  const createAgroSupplierItem=canManageAgroLinks&&suppliers.some(item=>item.status==="active")&&agroInputItems.some(item=>item.status==="active")
    ? '<form id="agro-supplier-item-form" class="device-form ops-form"><span class="eyebrow">CATÁLOGO DE ABASTO AGRO</span><h3>Vincular SKU de proveedor a un insumo</h3>' +
      '<div class="form-grid"><label>Proveedor<select name="supplierId" id="agro-supplier-item-supplier" required><option value="">Selecciona proveedor</option>'+supplierOptionsMarkup+'</select></label>' +
      '<label>Moneda<select name="currency"><option value="MXN">MXN</option><option value="USD">USD</option></select></label>' +
      '<label>Insumo Agro<select name="agroInputItemId" required>'+agroInputItems.filter(item=>item.status==="active").map(item=>'<option value="'+esc(item.inputItemId)+'" data-input-name="'+esc(item.name)+'" data-base-unit="'+esc(item.baseUnit)+'">'+esc(item.name)+' · '+esc(item.inputCategory)+' · '+esc(item.baseUnit)+'</option>').join("")+'</select></label>' +
      '<label>SKU del proveedor<input name="supplierSku" maxlength="80" placeholder="Código en catálogo del proveedor"></label>' +
      '<label>Unidad de compra<input name="purchaseUnit" maxlength="40" placeholder="saco, paca, caja..." required></label>' +
      '<label>Unidades base por unidad de compra<input name="inventoryQuantityPerPurchaseUnit" inputmode="decimal" value="1" required></label>' +
      '<label>Precio por unidad de compra<input name="unitPriceMxn" type="number" min="0" step="0.01" required></label>' +
      '<label>Pedido mínimo<input name="minimumOrderQuantity" inputmode="decimal" value="1" required></label>' +
      '<label>Plazo de entrega (días)<input name="leadTimeDays" type="number" min="0" max="365" value="0"></label>' +
      '</div><p class="muted">La unidad base se toma del catálogo Agro y no se puede cambiar en el SKU. El factor de conversión queda congelado en cada orden de compra.</p>' +
      '<button class="button secondary" type="submit">Vincular SKU →</button></form>'
    : "";
  const createSupplier = canManageSuppliers
    ? '<form id="supplier-form" class="device-form ops-form"><span class="eyebrow">ALTA DE PROVEEDOR</span><h3>Registrar proveedor</h3>' +
      '<div class="form-grid"><label>Nombre comercial<input name="displayName" maxlength="180" required></label>' +
      '<label>Razón social<input name="legalName" maxlength="240"></label>' +
      '<label>RFC (opcional)<input name="taxId" maxlength="24"></label>' +
      '<label>Correo<input name="email" type="email" maxlength="254"></label>' +
      '<label>Teléfono<input name="phone" maxlength="40"></label>' +
      '<label>Días de crédito<input name="paymentTermsDays" type="number" min="0" max="365" value="0"></label>' +
      '<label>Moneda<select name="defaultCurrency"><option value="MXN">MXN</option><option value="USD">USD</option></select></label></div>' +
      '<button class="button primary" type="submit">Guardar proveedor →</button></form>'
    : '<p class="empty">Tu cuenta puede consultar proveedores, pero no darlos de alta.</p>';
  return title("CADENA DE SUMINISTRO / ABASTO", "Proveedores y compras",
      "Administra proveedores, prepara órdenes de compra, aprueba pedidos y registra recepciones reales.")
    + '<section class="dash-stats"><div class="dash-stat"><span>Proveedores</span><strong>' + suppliers.length + '</strong><small>En esta sucursal</small></div>' +
      '<div class="dash-stat"><span>Órdenes abiertas</span><strong>' + orders.filter(item => !["received", "cancelled"].includes(item.status)).length + '</strong><small>En el ciclo de compra</small></div>' +
      '<div class="dash-stat"><span>Órdenes recibidas</span><strong>' + orders.filter(item => item.status === "received").length + '</strong><small>Recepción completa</small></div></section>' +
    '<section class="columns"><div>' + panel("01 / PROVEEDORES", "Registro y contactos", suppliers.length,
      '<div class="panel-list">' + (supplierRows || noRows("Aún no hay proveedores registrados.")) + '</div>' + createSupplier) + '</div>' +
      '<div>' + panel("02 / ABASTO", "Órdenes de compra", orders.length,
      '<div class="panel-list">' + (orderRows || noRows("Aún no hay órdenes de compra.")) + '</div>' + createOrder) + '</div></section>' +
      (createAgroSupplierItem ? '<section class="panel ops-panel"><header><div><span class="eyebrow">INSUMOS AGRO · PROVEEDORES</span><h2>Relacionar artículos y unidades</h2><p class="muted">Este vínculo permite que las recepciones creen lotes de insumos Agro con trazabilidad y factor de compra congelado.</p></div></header>'+createAgroSupplierItem+'</section>' : '') +
      selectedMarkup +
      '<p class="ops-footnote">Las compras no generan pagos bancarios. Los estados y recepciones se guardan en PostgreSQL con aislamiento por organización y sucursal.</p>';
}

export function renderLogisticsView({ carriers = [], routes = [], shipments = [], selectedRoute = null, stops = [], canManage = false, canCarriers = false, canRoutes = false }) {
  const carrierRows = carriers.map(carrier =>
    '<article class="ops-row"><div><strong>' + esc(carrier.name) + '</strong><small>' +
    (carrier.carrierType === "own_fleet" ? "Flota propia" : "Transportista tercero") + ' · ' +
    esc(carrier.contactName || carrier.phone || carrier.email || "Sin contacto") + '</small></div>' +
    '<span class="status ' + (carrier.status === "active" ? "ready" : "cancelled") + '">' + esc(carrier.status) + '</span></article>'
  ).join("");
  const routeRows = routes.map(route =>
    '<article class="ops-row"><div><strong>' + esc(route.routeCode) + '</strong><small>' +
    esc(route.carrierName || "Sin transportista") + ' · ' + esc(route.stopCount) + ' paradas · ' +
    dateLabel(route.plannedStart) + '</small></div><span class="status">' + esc(routeStatus(route.status)) + '</span>' +
    '<button class="text-link" type="button" data-route-open="' + esc(route.routeId) + '">Paradas →</button>' +
    (canManage && ["planned", "in_progress"].includes(route.status) && Number(route.stopCount) > 0 ?
      '<button class="button primary small" data-route-dispatch="' + esc(route.routeId) + '" type="button">Despachar</button>' : '') +
    '</article>'
  ).join("");
  const stopRows = stops.map(stop => {
    const active = canManage && ["dispatched", "in_progress"].includes(selectedRoute?.status);
    const action = (status, label, primary = false) =>
      '<button class="button ' + (primary ? "primary" : "secondary") + ' small" data-stop-status="' + status +
      '" data-route-id="' + esc(selectedRoute.routeId) + '" data-stop-id="' + esc(stop.stopId) +
      '" type="button">' + label + '</button>';
    const actions = !active ? "" : [
      ...(stop.status === "pending" ? [action("arrived", "Llegué"), action("failed", "Incidencia")] : []),
      ...(stop.status === "pending" ? [action("skipped", "Omitir")] : []),
      ...(stop.status === "arrived" ? [action("completed", "Completar", true), action("failed", "Incidencia")] : [])
    ].join("");
    return '<article class="ops-row"><div><strong>' + esc(stop.sequence) + '. ' + esc(stop.stopType) + ' · ' +
      esc(stop.address?.address || stop.address?.city || "Ubicación") + '</strong><small>' +
      esc(stop.address?.city || "") + ' · ' + esc(stop.contactName || "Sin contacto") + ' · ' +
      dateLabel(stop.plannedArrival) + '</small>' +
      (stop.notes ? '<small>Nota: ' + esc(stop.notes) + '</small>' : '') +
      '</div><span class="status">' + esc(stop.status) + '</span>' + actions + '</article>';
  }).join("");
  const carrierForm = canManage && canCarriers
    ? '<form id="carrier-form" class="device-form ops-form"><span class="eyebrow">TRANSPORTISTAS</span><h3>Registrar transportista</h3>' +
      '<div class="form-grid"><label>Nombre<input name="name" maxlength="180" required></label>' +
      '<label>Tipo<select name="carrierType"><option value="third_party">Tercero</option><option value="own_fleet">Flota propia</option></select></label>' +
      '<label>Contacto<input name="contactName" maxlength="120"></label><label>Teléfono<input name="phone" maxlength="40"></label>' +
      '<label>Correo<input name="email" type="email" maxlength="254"></label></div>' +
      '<button class="button primary" type="submit">Guardar transportista →</button></form>'
    : "";
  const routeForm = canManage && canRoutes
    ? '<form id="route-form" class="device-form ops-form"><span class="eyebrow">PLANIFICACIÓN MANUAL</span><h3>Crear ruta</h3>' +
      '<div class="form-grid"><label>Código de ruta<input name="routeCode" maxlength="64" required placeholder="RUTA-001"></label>' +
      '<label>Transportista<select name="carrierId">' + selectOptions(carriers.filter(item => item.status === "active"), "carrierId", "name", "Sin asignar") + '</select></label>' +
      '<label>Inicio planificado<input name="plannedStart" type="datetime-local"></label>' +
      '<label>Conductor<input name="driverName" maxlength="120"></label><label>Vehículo<input name="vehicleReference" maxlength="80"></label></div>' +
      '<button class="button primary" type="submit">Crear ruta →</button></form>'
    : "";
  const stopForm = selectedRoute && canManage && canRoutes && ["draft", "planned"].includes(selectedRoute.status)
    ? '<form id="route-stop-form" class="device-form ops-form" data-route-id="' + esc(selectedRoute.routeId) + '">' +
      '<span class="eyebrow">PARADAS DE RUTA</span><h3>Agregar parada</h3><div class="form-grid">' +
      '<label>Secuencia<input name="sequence" type="number" min="1" value="' + (stops.length + 1) + '" required></label>' +
      '<label>Tipo<select name="stopType"><option value="pickup">Recolección</option><option value="dropoff">Entrega</option><option value="waypoint">Escala</option></select></label>' +
      '<label>Calle y número<input name="address" maxlength="300" required></label><label>Ciudad / municipio<input name="city" maxlength="120" required></label>' +
      '<label>Estado<input name="state" maxlength="120" value="Querétaro"></label><label>País<input name="country" maxlength="100" value="México"></label>' +
      '<label>Contacto<input name="contactName" maxlength="180"></label><label>Teléfono<input name="contactPhone" maxlength="40"></label>' +
      '<label>Hora estimada<input name="plannedArrival" type="datetime-local"></label></div>' +
      '<button class="button primary" type="submit">Guardar parada →</button></form>' : "";
  const shipmentRows = shipments.map(shipment => {
    const action = (status, label, primary = false) =>
      '<button class="button ' + (primary ? "primary" : "secondary") + ' small" data-shipment-status="' + status +
      '" data-shipment-id="' + esc(shipment.shipmentId) + '" type="button">' + label + '</button>';
    let actions = "";
    if (canManage && shipment.status === "ready") actions = action("dispatched", "Despachar") + (shipment.sourceType === "b2b_order" ? "" : action("cancelled", "Cancelar"));
    if (canManage && shipment.status === "dispatched") actions = action("in_transit", "En tránsito", true) + action("failed", "Incidencia") + action("returned", "Devolver");
    if (canManage && shipment.status === "in_transit") actions = action("delivered", "Entregado", true) + action("failed", "Incidencia") + action("returned", "Devolver");
    if (canManage && shipment.status === "failed") actions = action("returned", "Marcar devuelto") + action("cancelled", "Cerrar envío");
    return '<article class="ops-row"><div><strong>' + esc(shipment.recipientName) + '</strong><small>' +
      esc(shipment.address?.city || "") + ' · ' + esc(shipment.trackingNumber || "Sin guía") + '</small><small>' +
      esc(shipment.sourceType) + ' · ' + dateLabel(shipment.createdAt) + '</small></div><span class="status">' +
      esc(shipmentStatus(shipment.status)) + '</span>' + actions + '</article>';
  }).join("");
  const shipmentForm = canManage && canRoutes
    ? '<form id="shipment-form" class="device-form ops-form"><span class="eyebrow">ENVÍO DIRECTO</span><h3>Registrar envío</h3><div class="form-grid">' +
      '<label>Destinatario<input name="recipientName" maxlength="180" required></label><label>Dirección<input name="address" maxlength="300" required></label>' +
      '<label>Ciudad<input name="city" maxlength="120" required></label><label>Estado<input name="state" maxlength="120" value="Querétaro"></label>' +
      '<label>Transportista<select name="carrierId">' + selectOptions(carriers.filter(item => item.status === "active"), "carrierId", "name", "Sin asignar") + '</select></label>' +
      '<label>Guía / rastreo<input name="trackingNumber" maxlength="120"></label><label>Entrega esperada<input name="expectedDeliveryAt" type="datetime-local"></label></div>' +
      '<button class="button primary" type="submit">Crear envío →</button></form>' : "";
  const selectedStops = selectedRoute
    ? panel("RUTA " + selectedRoute.routeCode, "Paradas y seguimiento", stops.length,
      '<div class="panel-list">' + (stopRows || noRows("La ruta no tiene paradas.")) + '</div>' + stopForm)
    : "";
  return title("CADENA LOGÍSTICA / DISTRIBUCIÓN", "Transportistas, rutas y entregas",
    "Planifica rutas, asigna transportistas y registra los avances reales de cada entrega.")
    + '<section class="dash-stats"><div class="dash-stat"><span>Transportistas</span><strong>' + carriers.length + '</strong><small>Propios y externos</small></div>' +
      '<div class="dash-stat"><span>Rutas</span><strong>' + routes.length + '</strong><small>Planificadas e históricas</small></div>' +
      '<div class="dash-stat"><span>Envíos</span><strong>' + shipments.length + '</strong><small>Con estado operativo</small></div></section>' +
    '<section class="columns"><div>' + panel("01 / TRANSPORTE", "Transportistas", carriers.length,
      '<div class="panel-list">' + (carrierRows || noRows("No hay transportistas registrados.")) + '</div>' + carrierForm) + '</div>' +
      '<div>' + panel("02 / DISTRIBUCIÓN", "Rutas", routes.length,
      '<div class="panel-list">' + (routeRows || noRows("No hay rutas planificadas.")) + '</div>' + routeForm) + '</div></section>' +
    selectedStops +
    '<section class="columns"><div>' + panel("03 / ENVÍOS", "Entregas y seguimiento", shipments.length,
      '<div class="panel-list">' + (shipmentRows || noRows("No hay envíos registrados.")) + '</div>') + '</div>' +
      '<div>' + panel("04 / NUEVO", "Salida directa", null, shipmentForm || noRows("Tu perfil no permite crear envíos.")) + '</div></section>' +
    '<p class="ops-footnote">La planificación es manual. No hay contratación automática de transportistas ni optimización geoespacial sin una integración externa.</p>';
}

export function renderFinanceView({
  payments = [], reconciliations = [], purchaseOrders = [], marketplaceOrders = [],
  currentTenantId = "", canManage = false
}) {
  const rows = payments.map(payment =>
    '<article class="ops-row"><div><strong>' + esc(payment.direction === "payable" ? "Por pagar" : "Por cobrar") +
    ' · ' + moneyLabel(payment.amountMinor, payment.currency) + '</strong><small>' +
    esc(payment.sourceType) + ' · ' + esc(payment.method) + ' · ' + dateLabel(payment.createdAt) + '</small>' +
    '<small>' + esc(payment.externalReference || "Sin referencia externa") + '</small></div><span class="status ' +
    (payment.status === "settled" ? "ready" : payment.status === "failed" ? "cancelled" : "received") + '">' +
    esc(paymentStatus(payment.status)) + '</span>' +
    (canManage && payment.status === "pending" ?
      '<button class="button primary small" data-payment-status="settled" data-payment-id="' + esc(payment.paymentId) + '" type="button">Marcar liquidado</button>' +
      '<button class="button secondary small" data-payment-status="failed" data-payment-id="' + esc(payment.paymentId) + '" type="button">Incidencia</button>' : '') +
    (canManage && payment.status === "settled" ?
      '<button class="button secondary small" data-payment-status="reversed" data-payment-id="' + esc(payment.paymentId) + '" type="button">Reversar</button>' : '') +
    '</article>'
  ).join("");
  const paymentSourceOptions = [
    ...purchaseOrders.filter(order => ["approved", "ordered", "partially_received", "received"].includes(order.status)).map(order => ({
      value: "purchase_order:" + order.purchaseOrderId,
      direction: "payable",
      label: "Compra · " + order.orderNumber + " · " + (order.supplierName || "Proveedor") +
        " · " + moneyLabel(order.totalMinor, order.currency) + " · " + purchaseStatus(order.status)
    })),
    ...marketplaceOrders.filter(order => ["accepted", "processing", "ready", "dispatched", "delivered", "completed"].includes(order.status)).map(order => {
      const isBuyer = order.buyerTenantId === currentTenantId;
      const item = order.item || {};
      return {
        value: "b2b_order:" + order.orderId,
        direction: isBuyer ? "payable" : "receivable",
        label: (isBuyer ? "Compra B2B · " : "Venta B2B · ") +
          (item.title || item.productName || order.orderId) + " · " +
          moneyLabel(order.totalMinor, order.currency) + " · " + order.status
      };
    })
  ];
  const paymentSourceSelect = '<label>Vincular a una operación<select name="sourceRef" id="payment-source">' +
    '<option value="" data-direction="">Registro manual / sin orden</option>' +
    paymentSourceOptions.map(source =>
      '<option value="' + esc(source.value) + '" data-direction="' + source.direction + '">' +
      esc(source.label) + '</option>'
    ).join("") + '</select></label>';
  const paymentForm = canManage
    ? '<form id="payment-form" class="device-form ops-form"><span class="eyebrow">REGISTRO CONTABLE</span><h3>Registrar pago o cuenta pendiente</h3>' +
      paymentSourceSelect +
      '<div class="form-grid"><label>Tipo<select name="direction" id="payment-direction"><option value="payable">Por pagar</option><option value="receivable">Por cobrar</option></select></label>' +
      '<label>Importe (MXN)<input name="amountMxn" type="number" min="0.01" step="0.01" required></label>' +
      '<label>Método<select name="method"><option value="bank_transfer">Transferencia</option><option value="cash">Efectivo</option><option value="card_terminal">Terminal</option><option value="external_processor">Procesador externo</option><option value="other">Otro</option></select></label>' +
      '<label>Referencia externa<input name="externalReference" maxlength="180"></label></div>' +
      '<label>Notas<input name="notes" maxlength="1000"></label>' +
      '<button class="button primary" type="submit">Guardar registro pendiente →</button>' +
      '<p class="muted">Al vincular una compra o venta B2B, NODALTRA determina automáticamente si corresponde a pagar o cobrar según tu rol. Esto registra el movimiento; no transfiere dinero, no cobra tarjetas ni dispersa fondos.</p></form>'
    : '<p class="empty">Tu cuenta tiene permiso de consulta, pero no de registrar pagos.</p>';
  const reconciliationForm = canManage
    ? '<form id="reconciliation-form" class="device-form ops-form"><span class="eyebrow">CONCILIACIÓN MANUAL</span><h3>Comparar movimiento con estado de cuenta</h3>' +
      '<div class="form-grid"><label>Origen<select name="source"><option value="bank_statement">Estado de cuenta bancario</option><option value="cash_closure">Cierre de caja</option><option value="processor_report">Reporte de procesador</option><option value="manual">Otro</option></select></label>' +
      '<label>Folio de estado de cuenta<input name="statementReference" maxlength="180"></label>' +
      '<label>Importe del estado de cuenta (MXN)<input name="statementAmountMxn" type="number" min="0" step="0.01" required></label>' +
      '<label>Pago a comparar<select name="paymentId">' + selectOptions(payments, "paymentId", item => (item.direction === "payable" ? "Por pagar" : "Por cobrar") + " · " + moneyLabel(item.amountMinor, item.currency) + " · " + paymentStatus(item.status), "Sin asociar pago") + '</select></label></div>' +
      '<button class="button primary" type="submit">Ejecutar comparación →</button>' +
      '<p class="muted">La comparación registra coincidencia, diferencia o línea sin asociar. No modifica movimientos bancarios.</p></form>'
    : "";
  const reconciliationRows = reconciliations.map(batch =>
    '<article class="ops-row"><div><strong>' + esc(batch.statementReference || batch.source) + '</strong><small>' +
    moneyLabel(batch.totalMatchedMinor, batch.currency) + ' conciliado de ' +
    moneyLabel(batch.totalStatementMinor, batch.currency) + '</small><small>' + dateLabel(batch.createdAt) + '</small></div>' +
    '<span class="status ' + (batch.status === "reconciled" ? "ready" : "received") + '">' +
    esc(batch.status === "reconciled" ? "Completa" : "Parcial") + '</span></article>'
  ).join("");
  return title("FINANZAS / CONTROL DE PAGOS", "Pagos registrados y conciliación",
    "Controla saldos por pagar y cobrar, registra evidencias y compara movimientos manualmente.")
    + '<section class="dash-stats"><div class="dash-stat"><span>Registros</span><strong>' + payments.length + '</strong><small>En esta sucursal</small></div>' +
      '<div class="dash-stat"><span>Pendientes</span><strong>' + payments.filter(p => p.status === "pending").length + '</strong><small>Por revisar</small></div>' +
      '<div class="dash-stat"><span>Conciliaciones</span><strong>' + reconciliations.length + '</strong><small>Por estado de cuenta</small></div></section>' +
    '<section class="columns"><div>' + panel("01 / CUENTAS", "Pagos y saldos", payments.length,
      '<div class="panel-list">' + (rows || noRows("Aún no hay registros de pago.")) + '</div>' + paymentForm) + '</div>' +
      '<div>' + panel("02 / CONTROL", "Conciliación", reconciliations.length,
      '<div class="panel-list">' + (reconciliationRows || noRows("Aún no hay conciliaciones.")) + '</div>' + reconciliationForm) + '</div></section>' +
    '<p class="ops-footnote">NODALTRA conserva registros y evidencias. La liquidación efectiva ocurre fuera de la plataforma y debe documentarse; no se ejecutan transferencias ni pagos automáticos.</p>';
}
