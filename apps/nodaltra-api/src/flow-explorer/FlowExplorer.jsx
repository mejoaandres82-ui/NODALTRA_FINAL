import React,{useCallback,useEffect,useMemo,useState} from "react";
import {ReactFlow,Background,Controls,MiniMap,Handle,Position,MarkerType} from "@xyflow/react";
import * as dagre from "@dagrejs/dagre";
import "@xyflow/react/dist/style.css";
import "./flow-explorer.css";

const outcomes={
  succeeded:{label:"Completado",tone:"done"},
  waiting:{label:"En espera",tone:"waiting"},
  review_required:{label:"Revisión humana",tone:"warning"},
  rejected:{label:"Rechazado",tone:"error"},
  failed:{label:"Fallido",tone:"error"},
  blocked:{label:"Bloqueado",tone:"error"},
  skipped:{label:"No aplicable",tone:"skipped"}
};
const sourceNames={
  "nodaltra-core":"NODALTRA Core",
  "nodaltra-agro":"Agro y pecuario",
  "nodaltra-economic-network":"Red económica",
  accountant:"Accountant OS",
  "economic-acquisition":"Economic Acquisition"
};
const formatDate=v=>v?new Intl.DateTimeFormat("es-MX",{dateStyle:"medium",timeStyle:"short"}).format(new Date(v)):"Sin fecha";
const titleFor=e=>String(e.stageKey||e.eventType||"Etapa").replace(/[._-]+/g," ").replace(/\b\w/g,c=>c.toUpperCase());

function FlowNode({data,selected}){
  const meta=outcomes[data.outcome]||outcomes.waiting;
  return <div className={"flow-node flow-node--"+meta.tone+(selected?" is-selected":"")} aria-label={data.title+". "+meta.label}>
    <Handle type="target" position={Position.Left} isConnectable={false}/>
    <div className="flow-node__top"><span>{data.overline}</span><i/></div>
    <strong>{data.title}</strong><p>{data.subtitle}</p><small>{meta.label}</small>
    <Handle type="source" position={Position.Right} isConnectable={false}/>
  </div>;
}
const nodeTypes={flow:FlowNode};

function buildGraph(events){
  const sorted=[...events].sort((a,b)=>Number(a.sequence)-Number(b.sequence)||String(a.occurredAt).localeCompare(String(b.occurredAt)));
  const nodes=sorted.map((event,index)=>({
    id:event.eventId,type:"flow",width:216,height:102,
    data:{
      overline:String(index+1).padStart(2,"0")+" / "+String(event.sourceSystem||"").toUpperCase(),
      title:titleFor(event),
      subtitle:formatDate(event.occurredAt),
      outcome:event.outcome,
      description:"Origen: "+(sourceNames[event.sourceSystem]||event.sourceSystem)+".\nFamilia: "+event.flowKey+".\nEtapa: "+event.stageKey+".\nResultado: "+(outcomes[event.outcome]?.label||event.outcome)+"."+(event.deliveryStatus?"\nEntrega: "+event.deliveryStatus+". Intentos: "+Number(event.attempts||0)+".":"") ,
      event,
      deliveryStatus:event.deliveryStatus||null,
      attempts:Number(event.attempts||0)
    }
  }));
  const edges=sorted.slice(1).map((event,index)=>({
    id:"edge-"+index,source:sorted[index].eventId,target:event.eventId,type:"smoothstep",
    label:"siguiente etapa",markerEnd:{type:MarkerType.ArrowClosed,color:"#c69a86"},
    style:{stroke:"#c69a86",strokeWidth:1.8},labelStyle:{fill:"#b8aaa2",fontSize:9},
    labelBgStyle:{fill:"#11100f",fillOpacity:.92}
  }));
  const lastEvent=sorted.at(-1);
  const deliveryStates={
    published:{label:"Publicado",outcome:"succeeded"},
    pending:{label:"En cola",outcome:"waiting"},
    delivering:{label:"En proceso de entrega",outcome:"waiting"},
    retry_scheduled:{label:"Reintento programado",outcome:"review_required"},
    dead_lettered:{label:"Dead letter",outcome:"failed"},
    no_outbox:{label:"Sin registro Outbox",outcome:"skipped"}
  };
  if(lastEvent?.deliveryStatus){
    const meta=deliveryStates[lastEvent.deliveryStatus]||deliveryStates.no_outbox;
    const transportId="delivery-"+lastEvent.eventId;
    nodes.push({
      id:transportId,type:"flow",width:216,height:102,
      data:{
        overline:"TRANSPORTE / OUTBOX",
        title:meta.label,
        subtitle:Number(lastEvent.attempts||0)+" intento(s) · "+Number(lastEvent.consumerAcknowledgements||0)+" acuse(s)",
        outcome:meta.outcome,
        deliveryStatus:lastEvent.deliveryStatus,
        attempts:Number(lastEvent.attempts||0),
        consumerAcknowledgements:Number(lastEvent.consumerAcknowledgements||0),
        description:"Estado real de entrega derivado de la fila Outbox. Publicar no equivale a recibir: Consumer Inbox registra los acuses por separado."
      }
    });
    edges.push({
      id:"edge-transport-"+lastEvent.eventId,
      source:lastEvent.eventId,target:transportId,type:"smoothstep",
      label:"entrega del evento",markerEnd:{type:MarkerType.ArrowClosed,color:"#c69a86"},
      style:{stroke:"#c69a86",strokeWidth:1.8},labelStyle:{fill:"#b8aaa2",fontSize:9},
      labelBgStyle:{fill:"#11100f",fillOpacity:.92}
    });
  }
  const graph=new dagre.graphlib.Graph();graph.setDefaultEdgeLabel(()=>({}));
  graph.setGraph({rankdir:"LR",ranksep:72,nodesep:38,edgesep:18,marginx:24,marginy:26});
  nodes.forEach(n=>graph.setNode(n.id,{width:n.width,height:n.height}));
  edges.forEach(e=>graph.setEdge(e.source,e.target));
  dagre.layout(graph);
  return {
    nodes:nodes.map(n=>{const p=graph.node(n.id);return {...n,position:{x:p.x-n.width/2,y:p.y-n.height/2},draggable:false,selectable:true,focusable:true};}),
    edges
  };
}

export default function FlowExplorer({loadEvents}){
  const [view,setView]=useState("mine");
  const [sourceSystem,setSourceSystem]=useState("");
  const [flowKey,setFlowKey]=useState("");
  const [events,setEvents]=useState([]);
  const [selectedFlowRunId,setSelectedFlowRunId]=useState("");
  const [selectedNode,setSelectedNode]=useState(null);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const [updatedAt,setUpdatedAt]=useState(null);

  const refresh=useCallback(async()=>{
    setLoading(true);setError("");
    try{
      const result=await loadEvents({view,limit:200,sourceSystem,flowKey});
      const next=Array.isArray(result?.events)?result.events:[];
      setEvents(next);
      const runs=[...new Set(next.map(e=>e.flowRunId))];
      setSelectedFlowRunId(current=>runs.includes(current)?current:(runs[0]||""));
      setUpdatedAt(new Date());
    }catch(e){setError(e instanceof Error?e.message:"No se pudo leer la trazabilidad.");}
    finally{setLoading(false);}
  },[loadEvents,view,sourceSystem,flowKey]);

  useEffect(()=>{
    void refresh();
    const timer=window.setInterval(()=>{if(document.visibilityState==="visible")void refresh();},15000);
    return ()=>window.clearInterval(timer);
  },[refresh]);

  const flows=useMemo(()=>{
    const map=new Map();
    for(const event of events){
      const prior=map.get(event.flowRunId);
      if(prior){prior.events.push(event);continue;}
      map.set(event.flowRunId,{flowRunId:event.flowRunId,sourceSystem:event.sourceSystem,flowKey:event.flowKey,events:[event]});
    }
    return [...map.values()].map(flow=>({...flow,events:flow.events.sort((a,b)=>a.sequence-b.sequence)}))
      .sort((a,b)=>String(b.events.at(-1)?.occurredAt||"").localeCompare(String(a.events.at(-1)?.occurredAt||"")));
  },[events]);
  const selectedFlow=flows.find(f=>f.flowRunId===selectedFlowRunId)||null;
  const graph=useMemo(()=>selectedFlow?buildGraph(selectedFlow.events):{nodes:[],edges:[]},[selectedFlow]);
  const summary=useMemo(()=>events.reduce((s,e)=>{s.total++;s[e.outcome]=(s[e.outcome]||0)+1;s[e.sourceSystem]=(s[e.sourceSystem]||0)+1;return s;},{total:0}),[events]);
  const sources=useMemo(()=>[...new Set(events.map(e=>e.sourceSystem))].sort(),[events]);
  const flowKeys=useMemo(()=>[...new Set(events.map(e=>e.flowKey))].sort(),[events]);
  const onNodeClick=useCallback((_,node)=>setSelectedNode(node.data),[]);
  const onPaneClick=useCallback(()=>setSelectedNode(null),[]);
  function changeView(next){setSelectedNode(null);setView(next);}

  return <section className="flow-explorer" aria-label="Explorador unificado de flujos">
    <div className="flow-toolbar">
      <div className="flow-toolbar__copy"><span className="flow-eyebrow">OBSERVABILIDAD / VERTICALES</span><h2>Recorridos de datos</h2>
        <p>Etapas confirmadas de Agro, Red Económica y Core. Cada ejecución conserva su ámbito y fuente de verdad.</p></div>
      <div className="flow-toolbar__actions">
        <div className="flow-segment" role="group" aria-label="Ámbito">
          <button type="button" className={view==="mine"?"is-active":""} aria-pressed={view==="mine"} onClick={()=>changeView("mine")}>Mi actividad</button>
          <button type="button" className={view==="location"?"is-active":""} aria-pressed={view==="location"} onClick={()=>changeView("location")}>Toda la sucursal</button>
        </div>
        <button className="flow-refresh" onClick={()=>void refresh()} disabled={loading}>↻ {loading?"Actualizando…":"Actualizar"}</button>
      </div>
    </div>
    <div className="flow-filter-row">
      <label><span>SISTEMA</span><select value={sourceSystem} onChange={e=>setSourceSystem(e.target.value)}><option value="">Todos los sistemas</option>{sources.map(s=><option key={s} value={s}>{sourceNames[s]||s}</option>)}</select></label>
      <label><span>TIPO DE PROCESO</span><select value={flowKey} onChange={e=>setFlowKey(e.target.value)}><option value="">Todos los procesos</option>{flowKeys.map(k=><option key={k} value={k}>{k.replace(/[._-]+/g," ")}</option>)}</select></label>
      <div className="flow-last-updated"><i/>{updatedAt?"Sincronizado "+formatDate(updatedAt):"Sin sincronizar"}</div>
    </div>
    <div className="flow-metrics">
      <div><span>ETAPAS OBSERVADAS</span><strong>{summary.total||0}</strong></div>
      <div><span>FLUJOS INDEPENDIENTES</span><strong>{flows.length}</strong></div>
      <div><span>REQUIEREN REVISIÓN</span><strong>{summary.review_required||0}</strong></div>
      <div><span>FALLAS / BLOQUEOS</span><strong>{(summary.failed||0)+(summary.blocked||0)}</strong></div>
    </div>
    {error&&<div className="flow-error" role="alert"><strong>No se pudo actualizar la trazabilidad.</strong><span>{error}</span><button onClick={()=>void refresh()}>Reintentar</button></div>}
    <div className="flow-workbench">
      <aside className="flow-event-rail" aria-label="Flujos recientes">
        <div className="flow-event-rail__head"><div><span className="flow-eyebrow">RECORRIDOS RECIENTES</span><strong>Actividad</strong></div><span>{flows.length}</span></div>
        {loading&&!flows.length?<div className="flow-empty">Leyendo etapas del ámbito autorizado…</div>:!flows.length?
          <div className="flow-empty"><span>⌁</span><strong>No hay recorridos en esta vista</strong><p>Las etapas aparecerán al registrar operaciones en los módulos instrumentados.</p></div>:
          <div className="flow-event-list">{flows.map(flow=>{
            const last=flow.events.at(-1),outcome=outcomes[last?.outcome]||outcomes.waiting;
            return <button key={flow.flowRunId} className={"flow-event-item"+(flow.flowRunId===selectedFlowRunId?" is-selected":"")} aria-pressed={flow.flowRunId===selectedFlowRunId}
              onClick={()=>{setSelectedFlowRunId(flow.flowRunId);setSelectedNode(null);}}>
              <span className="flow-event-item__top"><strong>{flow.flowKey.replace(/[._-]+/g," ")}</strong><i className={"flow-status-dot is-"+outcome.tone}/></span>
              <span className="flow-event-item__meta">{sourceNames[flow.sourceSystem]||flow.sourceSystem} · {flow.events.length} etapas</span>
              <span className="flow-event-item__foot"><small>{formatDate(last?.occurredAt)}</small><em className={"flow-status is-"+outcome.tone}>{outcome.label}</em></span>
            </button>;
          })}</div>}
        <div className="flow-rail-note">Los identificadores visibles son referencias pseudónimas. No se muestran datos de documentos ni payloads empresariales.</div>
      </aside>
      <div className="flow-main">
        {selectedFlow?<><div className="flow-selected-head"><div><span className="flow-eyebrow">RECORRIDO SELECCIONADO</span><strong>{selectedFlow.flowKey.replace(/[._-]+/g," ")}</strong>
          <small>{sourceNames[selectedFlow.sourceSystem]||selectedFlow.sourceSystem} · {selectedFlow.events.length} etapas</small></div></div>
          <div className="flow-canvas"><ReactFlow key={selectedFlow.flowRunId} nodes={graph.nodes} edges={graph.edges} nodeTypes={nodeTypes}
            onNodeClick={onNodeClick} onPaneClick={onPaneClick} nodesDraggable={false} nodesConnectable={false}
            elementsSelectable nodesFocusable fitView fitViewOptions={{padding:.18}} minZoom={.35} maxZoom={1.65} zoomOnDoubleClick={false} deleteKeyCode={null}>
            <Background variant="dots" gap={20} size={1} color="#39312d"/>
            <MiniMap pannable zoomable nodeColor={n=>({done:"#70b89a",waiting:"#c4aa81",warning:"#d6a16f",error:"#c96e6e",skipped:"#635b56"}[outcomes[n.data?.outcome]?.tone]||"#635b56")} maskColor="rgba(0,0,0,.68)"/>
            <Controls showInteractive={false}/>
          </ReactFlow></div>
          <div className="flow-inspector"><div className="flow-inspector__heading"><div><span className="flow-eyebrow">INSPECTOR DE ETAPA</span><strong>{selectedNode?.title||"Selecciona una etapa"}</strong></div>
            {selectedNode&&<span className={"flow-status is-"+(outcomes[selectedNode.outcome]?.tone||"muted")}>{outcomes[selectedNode.outcome]?.label||selectedNode.outcome}</span>}</div>
            <p>{selectedNode?.description||"Selecciona un nodo para consultar la etapa, el sistema de origen y la condición registrada."}</p>
          </div>
        </>:<div className="flow-empty flow-empty--main"><span>⌁</span><strong>Selecciona un recorrido</strong><p>El diagrama se construye con eventos persistidos, no con pasos ficticios.</p></div>}
      </div>
    </div>
    <p className="flow-footnote">El contrato es común; las bases de Core, Accountant y Economic Acquisition siguen separadas. La federación de fuentes remotas requiere conexiones de servicio independientes.</p>
  </section>;
}
