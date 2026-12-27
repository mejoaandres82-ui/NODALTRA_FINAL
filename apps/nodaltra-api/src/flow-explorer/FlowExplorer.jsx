import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  Handle,
  Position,
  MarkerType
} from "@xyflow/react";
import * as dagre from "@dagrejs/dagre";
import "@xyflow/react/dist/style.css";
import "./flow-explorer.css";

const statusMeta = {
  done: { label: "Completado", tone: "done" },
  waiting: { label: "En espera", tone: "waiting" },
  active: { label: "En proceso", tone: "active" },
  active: { label: "En proceso", tone: "active" },
  warning: { label: "Reintento", tone: "warning" },
  error: { label: "Atención requerida", tone: "error" },
  skipped: { label: "Ruta no tomada", tone: "skipped" },
  muted: { label: "Sin registro", tone: "muted" }
};

const deliveryMeta = {
  published: { label: "Publicado", tone: "done" },
  pending: { label: "En cola", tone: "waiting" },
  delivering: { label: "En proceso de entrega", tone: "active" },
  delivering: { label: "En proceso de entrega", tone: "active" },
  retry_scheduled: { label: "Reintento programado", tone: "warning" },
  dead_lettered: { label: "En dead letter", tone: "error" },
  no_outbox: { label: "Sin registro Outbox", tone: "muted" }
};

const formatDate = value => value
  ? new Intl.DateTimeFormat("es-MX", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value))
  : "Sin registro";

function FlowNode({ data, selected }) {
  const status = statusMeta[data.status] || statusMeta.muted;
  return (
    <div className={"flow-node flow-node--" + status.tone + (selected ? " is-selected" : "")}
      aria-label={data.label + ". Estado: " + status.label}>
      <Handle type="target" position={Position.Left} isConnectable={false} />
      <div className="flow-node__top">
        <span>{data.overline}</span>
        <i aria-hidden="true" />
      </div>
      <strong>{data.label}</strong>
      <p>{data.subtitle}</p>
      <small>{status.label}</small>
      <Handle type="source" position={Position.Right} isConnectable={false} />
    </div>
  );
}

const nodeTypes = { flow: FlowNode };

function buildGraph(event) {
  const deliveryStatus = event.deliveryStatus;
  const branchState = {
    published: deliveryStatus === "published" ? "done" : "skipped",
    retry: deliveryStatus === "retry_scheduled" ? "warning" : "skipped",
    delivering: deliveryStatus === "delivering" ? "active" : "skipped",
    dead: deliveryStatus === "dead_lettered" ? "error" : "skipped",
    pending: deliveryStatus === "pending" ? "waiting" : "skipped",
    untracked: deliveryStatus === "no_outbox" ? "muted" : "skipped"
  };
  const hasReceipt = Number(event.consumerAcknowledgements || 0) > 0;
  const nodes = [
    {
      id: "command", width: 226, height: 104, position: { x: 0, y: 0 },
      data: {
        overline: "01 / ENTRADA", label: "Comando aceptado",
        subtitle: event.eventType + " · " + event.aggregateType,
        status: "done",
        description: "El backend aceptó el comando y aplicó su operación de dominio. Las solicitudes rechazadas que no generaron un evento no aparecen en esta vista."
      }
    },
    {
      id: "ledger", width: 226, height: 104, position: { x: 0, y: 0 },
      data: {
        overline: "02 / TRAZABILIDAD", label: "Ledger de eventos",
        subtitle: "Versión " + event.aggregateVersion + " · registro append-only",
        status: "done",
        description: "El evento quedó guardado en nodaltra_domain_events. La tabla es inmutable y está protegida por Row-Level Security."
      }
    },
    {
      id: "outbox", width: 226, height: 104, position: { x: 0, y: 0 },
      data: {
        overline: "03 / ENTREGA", label: "Outbox transaccional",
        subtitle: deliveryMeta[deliveryStatus].label + " · " + event.attempts + " intentos",
        status: deliveryStatus === "no_outbox" ? "muted" : (deliveryStatus === "delivering" ? "active" : "done"),
        description: "El Outbox desacopla el guardado del evento de su entrega. La cola mantiene el trabajo pendiente hasta confirmar la publicación o alcanzar la política de reintentos."
      }
    },
    {
      id: "decision", width: 242, height: 106, position: { x: 0, y: 0 },
      data: {
        overline: "04 / CONDICIÓN", label: "Evaluar estado de entrega",
        subtitle: deliveryMeta[deliveryStatus].label,
        status: "done",
        description: "La rama se determina a partir de published_at, locked_until, available_at, attempts y dead_lettered_at del registro real del Outbox. No se infiere a partir de una animación."
      }
    },
    {
      id: "published", width: 190, height: 88, position: { x: 0, y: 0 },
      data: {
        overline: "RUTA A", label: "Publicado",
        subtitle: event.publishedAt ? formatDate(event.publishedAt) : "Sin fecha",
        status: branchState.published,
        description: "El adaptador de entrega confirmó el evento y el Outbox registró published_at."
      }
    },
    {
      id: "retry", width: 190, height: 88, position: { x: 0, y: 0 },
      data: {
        overline: "RUTA B", label: "Reintento programado",
        subtitle: event.attempts + " intentos registrados",
        status: branchState.retry,
        description: "La entrega falló y se programó un nuevo intento con backoff exponencial acotado. El evento permanece durable en la cola."
      }
    },
    {
      id: "delivering", width: 190, height: 88, position: { x: 0, y: 0 },
      data: {
        overline: "RUTA B", label: "En proceso de entrega",
        subtitle: event.lockedUntil ? "Lease hasta " + formatDate(event.lockedUntil) : "Lease activo",
        status: branchState.delivering,
        description: "El worker reclamó el evento y mantiene un lease activo. No debe confundirse con un reintento futuro."
      }
    },
    {
      id: "dead", width: 190, height: 88, position: { x: 0, y: 0 },
      data: {
        overline: "RUTA C", label: "Dead letter",
        subtitle: event.deadLetteredAt ? formatDate(event.deadLetteredAt) : "No aplica",
        status: branchState.dead,
        description: "Se alcanzó el máximo configurado de intentos. Requiere una acción operativa; este visor no reintenta ni modifica el evento."
      }
    },
    {
      id: "pending", width: 190, height: 88, position: { x: 0, y: 0 },
      data: {
        overline: "RUTA D", label: "En cola",
        subtitle: "Esperando al dispatcher",
        status: branchState.pending,
        description: "El evento existe y todavía no está publicado ni tiene un reintento en curso."
      }
    },
    {
      id: "untracked", width: 190, height: 88, position: { x: 0, y: 0 },
      data: {
        overline: "RUTA E", label: "Sin registro Outbox",
        subtitle: "No se muestra una entrega",
        status: branchState.untracked,
        description: "No se encontró un Outbox asociado a este evento. Se muestra como dato no observado, no como un error de entrega confirmado."
      }
    },
    {
      id: "consumer", width: 226, height: 104, position: { x: 0, y: 0 },
      data: {
        overline: "05 / CONSUMIDOR", label: "Acuse en Consumer Inbox",
        subtitle: hasReceipt
          ? event.consumerAcknowledgements + " acuse(s) registrado(s)"
          : "Sin acuse registrado",
        status: hasReceipt ? "done" : ((deliveryStatus === "published" || deliveryStatus === "delivering") ? "waiting" : "skipped"),
        description: hasReceipt
          ? "El consumidor registró la recepción del eventId en nodaltra_consumer_inbox."
          : "No hay un acuse de Consumer Inbox asociado. La ausencia de acuse se muestra como pendiente de observación, no como prueba de pérdida."
      }
    }
  ];

  const edges = [
    ["command", "ledger", "operación aplicada", true],
    ["ledger", "outbox", "evento y entrega", true],
    ["outbox", "decision", "evaluar condición", true],
    ["decision", "published", "published_at", deliveryStatus === "published"],
    ["decision", "retry", "available_at > now", deliveryStatus === "retry_scheduled"],
    ["decision", "delivering", "locked_until > now", deliveryStatus === "delivering"],
    ["decision", "dead", "dead_lettered_at", deliveryStatus === "dead_lettered"],
    ["decision", "pending", "sin publicar", deliveryStatus === "pending"],
    ["decision", "untracked", "sin registro", deliveryStatus === "no_outbox"],
    ["published", "consumer", "acuse", deliveryStatus === "published"]
  ];

  const graph = new dagre.graphlib.Graph();
  graph.setDefaultEdgeLabel(() => ({}));
  graph.setGraph({ rankdir: "LR", ranksep: 68, nodesep: 34, edgesep: 18, marginx: 22, marginy: 24 });
  nodes.forEach(node => graph.setNode(node.id, { width: node.width, height: node.height }));
  edges.forEach(([source, target]) => graph.setEdge(source, target));
  dagre.layout(graph);

  const laidOutNodes = nodes.map(node => {
    const point = graph.node(node.id);
    return {
      id: node.id,
      type: "flow",
      position: { x: point.x - node.width / 2, y: point.y - node.height / 2 },
      data: node.data,
      ariaLabel: node.data.label + ". " + (statusMeta[node.data.status] || statusMeta.muted).label,
      draggable: false,
      selectable: true,
      focusable: true
    };
  });

  const laidOutEdges = edges.map(([source, target, label, active], index) => ({
    id: "edge-" + index,
    source,
    target,
    type: "smoothstep",
    label,
    animated: Boolean(active && (deliveryStatus === "pending" || deliveryStatus === "retry_scheduled" || deliveryStatus === "delivering")),
    markerEnd: { type: MarkerType.ArrowClosed, color: active ? "#c69a86" : "#514844" },
    style: {
      stroke: active ? "#c69a86" : "#514844",
      strokeWidth: active ? 2 : 1,
      opacity: active ? 1 : 0.38
    },
    labelStyle: { fill: "#b8aaa2", fontSize: 10 },
    labelBgStyle: { fill: "#11100f", fillOpacity: 0.92 }
  }));

  return { nodes: laidOutNodes, edges: laidOutEdges };
}

function FlowExplorer({ loadEvents }) {
  const [view, setView] = useState("mine");
  const [eventType, setEventType] = useState("");
  const [events, setEvents] = useState([]);
  const [selectedEventId, setSelectedEventId] = useState("");
  const [selectedNode, setSelectedNode] = useState(null);
  const [simulation, setSimulation] = useState("actual");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [lastUpdated, setLastUpdated] = useState(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await loadEvents({ view, limit: 80, eventType: "" });
      const nextEvents = Array.isArray(result?.events) ? result.events : [];
      setEvents(nextEvents);
      setSelectedEventId(current =>
        nextEvents.some(item => item.eventId === current) ? current : (nextEvents[0]?.eventId || "")
      );
      setLastUpdated(new Date());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo leer la trazabilidad.");
    } finally {
      setLoading(false);
    }
  }, [loadEvents, view]);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, 15000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  const visibleEvents = useMemo(() => eventType ? events.filter(item => item.eventType === eventType) : events, [events, eventType]);
  const selectedEvent = visibleEvents.find(item => item.eventId === selectedEventId) || null;
  const effectiveEvent = useMemo(() => {
    if (!selectedEvent || simulation === "actual") return selectedEvent;
    const simulated = { ...selectedEvent, deliveryStatus: simulation };
    if (simulation === "retry_scheduled" || simulation === "dead_lettered") {
      simulated.attempts = Math.max(2, Number(selectedEvent.attempts || 0));
      simulated.publishedAt = null;
      simulated.deadLetteredAt = simulation === "dead_lettered"
        ? new Date().toISOString()
        : null;
      simulated.consumerAcknowledgements = 0;
    } else if (simulation === "published") {
      simulated.publishedAt = new Date().toISOString();
      simulated.deadLetteredAt = null;
      simulated.consumerAcknowledgements = 1;
    } else if (simulation === "pending") {
      simulated.publishedAt = null;
      simulated.deadLetteredAt = null;
      simulated.consumerAcknowledgements = 0;
    }
    return simulated;
  }, [selectedEvent, simulation]);

  const graph = useMemo(() => effectiveEvent ? buildGraph(effectiveEvent) : { nodes: [], edges: [] }, [effectiveEvent]);
  const summary = useMemo(() => visibleEvents.reduce((result, item) => {
    result.total += 1;
    result[item.deliveryStatus] = (result[item.deliveryStatus] || 0) + 1;
    return result;
  }, { total: 0 }), [visibleEvents]);

  const onNodeClick = useCallback((_, node) => setSelectedNode(node.data), []);
  const onPaneClick = useCallback(() => setSelectedNode(null), []);
  const eventTypes = useMemo(
    () => [...new Set(events.map(item => item.eventType))].sort(),
    [events]
  );

  function changeView(nextView) {
    setSimulation("actual");
    setSelectedNode(null);
    setView(nextView);
  }

  return (
    <section className="flow-explorer" aria-label="Explorador de flujos de datos">
      <div className="flow-toolbar">
        <div className="flow-toolbar__copy">
          <span className="flow-eyebrow">OBSERVABILIDAD / LEDGER</span>
          <h2>Mapa de flujo de datos</h2>
          <p>Entrada, evento durable, entrega y acuse del consumidor. Datos reales del ámbito autorizado.</p>
        </div>
        <div className="flow-toolbar__actions">
          <div className="flow-segment" role="group" aria-label="Ámbito de trazabilidad">
            <button type="button" className={view === "mine" ? "is-active" : ""}
              aria-pressed={view === "mine"} onClick={() => changeView("mine")}>Mi actividad</button>
            <button type="button" className={view === "location" ? "is-active" : ""}
              aria-pressed={view === "location"} onClick={() => changeView("location")}>Toda la sucursal</button>
          </div>
          <button type="button" className="flow-refresh" onClick={() => void refresh()} disabled={loading}>
            <span aria-hidden="true">↻</span> {loading ? "Actualizando…" : "Actualizar"}
          </button>
        </div>
      </div>

      <div className="flow-filter-row">
        <label>
          <span>TIPO DE EVENTO</span>
          <select value={eventType} onChange={event => setEventType(event.target.value)}>
            <option value="">Todos los eventos</option>
            {eventTypes.map(type => <option key={type} value={type}>{type}</option>)}
          </select>
        </label>
        <label>
          <span>ESCENARIO VISUAL</span>
          <select value={simulation} onChange={event => setSimulation(event.target.value)} disabled={!selectedEvent}>
            <option value="actual">Estado real</option>
            <option value="pending">Simular cola pendiente</option>
            <option value="published">Simular publicación y acuse</option>
            <option value="retry_scheduled">Simular reintento</option>
            <option value="dead_lettered">Simular dead letter</option>
          </select>
        </label>
        <div className="flow-last-updated">
          <i aria-hidden="true" />
          {lastUpdated ? "Sincronizado " + formatDate(lastUpdated) : "Sin sincronizar"}
        </div>
      </div>

      {simulation !== "actual" && (
        <div className="flow-simulation" role="status">
          <strong>SIMULACIÓN LOCAL</strong>
          <span>El escenario modifica únicamente este diagrama. No escribe en PostgreSQL ni ejecuta comandos.</span>
          <button type="button" onClick={() => setSimulation("actual")}>Volver a datos reales</button>
        </div>
      )}

      <div className="flow-metrics" aria-label="Resumen de eventos cargados">
        <div><span>EVENTOS EN VISTA</span><strong>{summary.total}</strong></div>
        <div><span>EN COLA</span><strong>{summary.pending || 0}</strong></div>
        <div><span>EN PROCESO</span><strong>{summary.delivering || 0}</strong></div>
        <div><span>REINTENTOS</span><strong>{summary.retry_scheduled || 0}</strong></div>
        <div><span>DEAD LETTER</span><strong>{summary.dead_lettered || 0}</strong></div>
      </div>

      {error && <div className="flow-error" role="alert">
        <strong>No se pudo actualizar la trazabilidad.</strong>
        <span>{error}</span>
        <button type="button" onClick={() => void refresh()}>Reintentar</button>
      </div>}

      <div className="flow-workbench">
        <aside className="flow-event-rail" aria-label="Eventos recientes">
          <div className="flow-event-rail__head">
            <div><span className="flow-eyebrow">TRAZAS RECIENTES</span><strong>Actividad</strong></div>
            <span>{visibleEvents.length}</span>
          </div>
          {loading && visibleEvents.length === 0
            ? <div className="flow-empty">Leyendo eventos del ámbito actual…</div>
            : visibleEvents.length === 0
              ? <div className="flow-empty">
                  <span aria-hidden="true">⌁</span>
                  <strong>{events.length ? "No hay eventos con este filtro" : "No hay eventos en esta vista"}</strong>
                  <p>{events.length ? "Selecciona otro tipo de evento para ampliar la vista." : "Prueba “Toda la sucursal” o vuelve cuando el usuario haya ejecutado una operación compatible con el ledger."}</p>
                </div>
              : <div className="flow-event-list">
                  {visibleEvents.map(item => {
                    const status = deliveryMeta[item.deliveryStatus] || deliveryMeta.no_outbox;
                    return (
                      <button key={item.eventId} type="button"
                        className={"flow-event-item" + (item.eventId === selectedEventId ? " is-selected" : "")}
                        aria-pressed={item.eventId === selectedEventId}
                        onClick={() => { setSelectedEventId(item.eventId); setSelectedNode(null); setSimulation("actual"); }}>
                        <span className="flow-event-item__top">
                          <strong>{item.eventType}</strong><i className={"flow-status-dot is-" + status.tone} />
                        </span>
                        <span className="flow-event-item__meta">{item.aggregateType} · v{item.aggregateVersion}</span>
                        <span className="flow-event-item__foot">
                          <small>{formatDate(item.occurredAt)}</small>
                          <em className={"flow-status is-" + status.tone}>{status.label}</em>
                        </span>
                      </button>
                    );
                  })}
                </div>
          }
          <div className="flow-rail-note">La vista carga hasta 80 eventos recientes. No muestra contenido del evento ni datos de identidad.</div>
        </aside>

        <div className="flow-main">
          {selectedEvent && effectiveEvent
            ? <>
                <div className="flow-selected-head">
                  <div>
                    <span className="flow-eyebrow">TRAZA SELECCIONADA</span>
                    <strong>{selectedEvent.eventType}</strong>
                    <small>{selectedEvent.aggregateType} · versión {selectedEvent.aggregateVersion} · {formatDate(selectedEvent.occurredAt)}</small>
                  </div>
                  <span className={"flow-status is-" + (simulation === "actual"
                    ? (deliveryMeta[selectedEvent.deliveryStatus] || deliveryMeta.no_outbox).tone
                    : "simulation")}>
                    {simulation === "actual"
                      ? (deliveryMeta[selectedEvent.deliveryStatus] || deliveryMeta.no_outbox).label
                      : "Escenario simulado"}
                  </span>
                </div>
                <div className="flow-canvas">
                  <ReactFlow
                    key={selectedEvent.eventId + ":" + simulation}
                    nodes={graph.nodes}
                    edges={graph.edges}
                    nodeTypes={nodeTypes}
                    onNodeClick={onNodeClick}
                    onPaneClick={onPaneClick}
                    nodesDraggable={false}
                    nodesConnectable={false}
                    elementsSelectable
                    nodesFocusable
                    edgesFocusable
                    fitView
                    fitViewOptions={{ padding: 0.18 }}
                    minZoom={0.35}
                    maxZoom={1.65}
                    zoomOnDoubleClick={false}
                    deleteKeyCode={null}
                    aria-label="Diagrama condicional de la entrega del evento"
                  >
                    <Background variant="dots" gap={20} size={1} color="#39312d" />
                    <MiniMap pannable zoomable nodeColor={node => {
                      const status = statusMeta[node.data?.status]?.tone;
                      return status === "done" ? "#70b89a"
                        : status === "active" ? "#75c1c4"
                        : status === "warning" ? "#d6a16f"
                        : status === "error" ? "#c96e6e"
                        : status === "waiting" ? "#c4aa81" : "#635b56";
                    }} maskColor="rgba(0,0,0,.68)" />
                    <Controls showInteractive={false} />
                  </ReactFlow>
                  <div className="flow-canvas-legend">
                    <span><i className="is-done" /> Completado</span>
                    <span><i className="is-active" /> En proceso</span>
                    <span><i className="is-waiting" /> En espera</span>
                    <span><i className="is-warning" /> Reintento</span>
                    <span><i className="is-error" /> Atención</span>
                  </div>
                </div>
                <div className="flow-inspector">
                  <div className="flow-inspector__heading">
                    <div><span className="flow-eyebrow">INSPECTOR</span><strong>{selectedNode?.label || "Selecciona un nodo"}</strong></div>
                    {selectedNode && <span className={"flow-status is-" + (statusMeta[selectedNode.status]?.tone || "muted")}>
                      {(statusMeta[selectedNode.status] || statusMeta.muted).label}
                    </span>}
                  </div>
                  <p>{selectedNode?.description || "Selecciona una etapa del diagrama para consultar qué dato la respalda y qué condición determina su estado."}</p>
                  <div className="flow-inspector__facts">
                    <span>Intentos de entrega <strong>{effectiveEvent.attempts}</strong></span>
                    <span>Acuses de consumidor <strong>{effectiveEvent.consumerAcknowledgements}</strong></span>
                    <span>Disponible <strong>{formatDate(effectiveEvent.availableAt)}</strong></span>
                    <span>Lease hasta <strong>{formatDate(effectiveEvent.lockedUntil)}</strong></span>
                    <span>Publicado <strong>{formatDate(effectiveEvent.publishedAt)}</strong></span>
                    <span>Dead letter <strong>{formatDate(effectiveEvent.deadLetteredAt)}</strong></span>
                  </div>
                </div>
              </>
            : <div className="flow-empty flow-empty--main">
                <span aria-hidden="true">⌁</span>
                <strong>El mapa aparecerá al recibir un evento</strong>
                <p>El lienzo se construye a partir de registros reales del ledger, Outbox y Consumer Inbox. No se precargan operaciones ficticias.</p>
              </div>
          }
        </div>
      </div>
      <p className="flow-footnote">
        Alcance actual: eventos de comandos aceptados que ya escriben en el ledger central. Esta vista no equivale todavía a una auditoría completa de Agro, Red Económica, Economic Acquisition o Accountant; esas verticales deberán emitir sus propias etapas con el mismo contrato de observabilidad.
      </p>
    </section>
  );
}

export default FlowExplorer;
