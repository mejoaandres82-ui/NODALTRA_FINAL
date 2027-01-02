const accessStates = new Set(["restricted", "error", "unavailable"]);

function sourceState(source) {
  if (!source) return "restricted";
  if (accessStates.has(source.state)) return source.state;
  if (source.state === "available" || Array.isArray(source.items)) return "available";
  return "unavailable";
}

function metric(source, label, emptyDetail, predicate = () => true) {
  const state = sourceState(source);
  if (state === "restricted") return { state, label: "Acceso restringido", detail: "Tu cuenta no tiene permiso para consultar este dato." };
  if (state === "error") return { state, label: "No se pudo consultar", detail: "El servicio no respondió. Actualiza el diagrama para volver a intentarlo." };
  if (state === "unavailable") return { state, label: "Dato no disponible", detail: "Esta información no está disponible en el módulo de tu organización." };
  const count = source.items.filter(predicate).length;
  return count > 0
    ? { state: "recorded", label: count === 1 ? "1 registro" : count + " " + label, detail: "Resumen agregado de registros de tu organización." }
    : { state: "empty", label: "Sin registros", detail: emptyDetail };
}

function manual(label, detail) {
  return { state: "manual", label, detail };
}

function reportMetric(source, ready, readyLabel, blockedLabel, detail) {
  const state = sourceState(source);
  if (state !== "available") return metric(source, "reportes", "Todavía no hay un reporte disponible.");
  if (!source.report) return { state: "empty", label: "Sin reporte", detail: "Selecciona un lote y consulta su evaluación económica." };
  return ready
    ? { state: "recorded", label: readyLabel, detail }
    : { state: "blocked", label: blockedLabel, detail };
}

export function buildProcessSnapshot(guideId, sources = {}, updatedAt = new Date().toISOString()) {
  const stepsByGuide = {
    production: [
      metric(sources.units, "unidades", "Registra la primera unidad productiva."),
      metric(sources.cycles, "ciclos", "Crea un ciclo o temporada para organizar la producción."),
      metric(sources.lots, "lotes", "Registra un lote productivo para continuar."),
      metric(sources.quality, "lotes con estado de calidad", "Todavía no hay lotes con un estado de calidad registrado.", item => Boolean(item.qualityStatus)),
      metric(sources.lots, "lotes con disponibilidad", "Registra un lote con cantidad disponible antes de publicar una oferta.", item => Number(item.quantityAvailable || 0) > 0),
      metric(sources.fulfillments, "entregas registradas", "El seguimiento aparecerá cuando exista una operación con entrega.")
    ],
    costs: [
      metric(sources.costEntries, "costos registrados", "Captura el primer gasto o consumo."),
      metric(sources.costEntries, "registros con estado de evidencia", "Los estados de evidencia aparecerán al registrar costos.", item => Boolean(item.evidenceStatus)),
      metric(sources.costEntries, "costos con asignación", "Asigna los costos a un lote para incorporarlos a su cálculo.", item => Number(item.allocatedMinor || 0) !== 0),
      metric(sources.movements, "movimientos de insumos", "Registra una recepción o consumo de insumos."),
      reportMetric(sources.netback, sources.netback?.report?.costBasis?.costEntryCount > 0, "Costo del lote calculado", "Cálculo pendiente de cobertura", "El reporte económico del lote contiene costos asignados."),
      reportMetric(sources.netback, sources.netback?.report?.decisionStatus === "price_floor_ready", "Piso de equilibrio disponible", "Precio neto todavía bloqueado", "La evaluación usa cobertura y registros disponibles; revisa sus límites antes de decidir."),
      manual("Decisión de la persona", "NODALTRA presenta información y bloqueos; la aceptación o negociación sigue siendo responsabilidad humana.")
    ],
    inventory: [
      metric(sources.inputItems, "insumos registrados", "Da de alta el primer insumo."),
      metric(sources.inputLots, "lotes de insumo", "Registra una recepción para crear el primer lote de inventario."),
      metric(sources.inputLots, "lotes con existencia disponible", "No hay lotes con existencia positiva.", item => Number(item.availableQuantity ?? item.quantityAvailable ?? 0) > 0),
      metric(sources.movements, "movimientos", "Las entradas y salidas quedarán registradas aquí."),
      metric(sources.movements, "movimientos vinculados a costos", "Vincula el consumo con el costo de producción.", item => Boolean(item.costEntryId))
    ],
    sales: [
      metric(sources.lots, "lotes con disponibilidad para ofrecer", "Registra producción con cantidad disponible antes de publicar una oferta.", item => Number(item.quantityAvailable || 0) > 0),
      metric(sources.demands, "solicitudes de compra abiertas", "Las solicitudes abiertas aparecerán aquí cuando existan."),
      metric(sources.orders, "pedidos B2B", "Los pedidos aparecen cuando un comprador acepta una operación."),
      metric(sources.shipments, "envíos registrados", "Registra un envío para iniciar el seguimiento logístico."),
      metric(sources.fulfillments, "entregas registradas", "Confirma la entrega para cerrar el seguimiento."),
      metric(sources.payments, "pagos registrados", "Los pagos aparecerán cuando el módulo financiero esté habilitado y existan registros.")
    ],
    market: [
      metric(sources.lots, "lotes propios", "Registra producción para comparar tu contexto económico."),
      metric(sources.marketQuotes, "referencias de mercado", "No hay cotizaciones de mercado en la consulta actual."),
      metric(sources.marketQuotes, "referencias con calidad, presentación y unidad", "Faltan referencias con atributos suficientes para comparar.", item => Boolean((item.qualityGrade || item.quality_grade) && item.presentation && Number(item.normalizedModePerKg ?? item.normalized_mode_per_kg) > 0)),
      reportMetric(sources.netback, sources.netback?.report?.costBasis?.costEntryCount > 0, "Costo de referencia con registros asignados", "Costo todavía no respaldado", "El reporte económico del lote muestra los costos asignados disponibles."),
      manual("Negociación humana", "Las referencias ayudan a comparar; no son ofertas ni sustituyen el acuerdo con el comprador.")
    ],
    quality: [
      metric(sources.lots, "lotes", "Registra un lote para iniciar su trazabilidad."),
      metric(sources.quality, "lotes con calidad registrada", "Aún no hay estados de calidad registrados.", item => Boolean(item.qualityStatus)),
      { ...metric(sources.quality, "lotes con calidad verificada", "La verificación independiente todavía no aparece.", item => item.qualityStatus === "verified"), detail: "Cuenta solo lotes cuyo estado figura como verificado; no inspecciona archivos individuales." },
      metric(sources.quality, "lotes verificados", "La información verificada podrá compartirse cuando se publique una oferta.", item => item.qualityStatus === "verified")
    ]
  };
  const steps = stepsByGuide[guideId] || [];
  const withProgress = steps.map((step, index) => ({
    ...step,
    index,
    stateLabel: ({
      recorded: "Con actividad",
      empty: "Sin actividad",
      restricted: "Sin permiso",
      error: "Error de consulta",
      unavailable: "No disponible",
      blocked: "Bloqueado",
      manual: "Paso humano"
    })[step.state] || "Sin estado"
  }));
  return {
    guideId,
    updatedAt,
    steps: withProgress,
    activeSteps: withProgress.filter(step => step.state === "recorded").length,
    totalSteps: withProgress.length,
    hasErrors: withProgress.some(step => step.state === "error")
  };
}
