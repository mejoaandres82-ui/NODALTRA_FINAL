import React,{useCallback,useEffect,useMemo,useState} from "react";
import {ReactFlow,Background,Controls,Handle,Position,MarkerType} from "@xyflow/react";
import * as dagre from "@dagrejs/dagre";
import "@xyflow/react/dist/style.css";
import "./process-atlas.css";

const guides=[
  {
    id:"production",title:"Registrar una producción",subtitle:"De la unidad productiva a un lote disponible para comercializar.",targetTab:"agro-network",
    steps:[
      {id:"unit",title:"Unidad productiva",short:"Dónde produces",who:"Tú",you:"Identifica la unidad o explotación donde se realiza la producción.",system:"NODALTRA relaciona la operación con tu organización y sucursal.",result:"La producción queda ubicada en el contexto correcto."},
      {id:"cycle",title:"Ciclo o temporada",short:"Qué estás produciendo",who:"Tú",you:"Registra el cultivo, actividad pecuaria o temporada correspondiente.",system:"El sistema relaciona el ciclo con la unidad productiva.",result:"Puedes organizar la producción por periodo."},
      {id:"lot",title:"Lote productivo",short:"La producción concreta",who:"Tú",you:"Abre un lote con producto, cantidad y unidad de medida.",system:"NODALTRA asigna un identificador para dar seguimiento al lote.",result:"Existe una unidad de producción que puedes consultar."},
      {id:"evidence",title:"Evidencia y calidad",short:"Qué puedes demostrar",who:"Tú",you:"Captura las mediciones disponibles y adjunta la evidencia correspondiente.",system:"Los datos de calidad se mantienen vinculados al lote y a su revisión.",result:"El comprador puede distinguir datos capturados de datos verificados."},
      {id:"offer",title:"Disponibilidad",short:"Qué puedes ofrecer",who:"Tú",you:"Indica qué cantidad está disponible y bajo qué especificaciones.",system:"La oferta queda asociada al producto, lote y cantidad registrada.",result:"La disponibilidad puede compararse con la demanda."},
      {id:"follow",title:"Seguimiento",short:"Qué pasa después",who:"Ambos",you:"Consulta coincidencias, pedidos y el avance de la entrega.",system:"NODALTRA conserva los cambios de estado y la trazabilidad disponible.",result:"Puedes seguir la operación sin perder de vista el lote."}
    ]
  },
  {
    id:"costs",title:"Entender costos y rentabilidad",subtitle:"Convierte gastos e insumos en un costo por lote y una referencia para decidir.",targetTab:"agro-costs",
    steps:[
      {id:"capture",title:"Capturar un gasto",short:"Registrar el costo",who:"Tú",you:"Registra el concepto, fecha, importe y la evidencia que tengas.",system:"El gasto queda guardado con su categoría y referencia.",result:"Tienes un registro consultable del costo."},
      {id:"review",title:"Revisar evidencia",short:"Comprobar el registro",who:"Tú / responsable",you:"Revisa que el importe y el comprobante correspondan al gasto.",system:"La revisión se conserva separada de la captura original.",result:"Puedes distinguir registros pendientes de registros revisados."},
      {id:"allocate",title:"Asignar al lote",short:"Relacionar costo y producción",who:"Tú",you:"Asigna el gasto al lote que lo originó o define un método de reparto.",system:"NODALTRA guarda la asignación para evitar mezclar costos de lotes distintos.",result:"El lote recibe su parte del costo."},
      {id:"inputs",title:"Conciliar insumos",short:"Considerar lo consumido",who:"Tú",you:"Registra entradas y salidas de insumos vinculadas a la producción.",system:"Los movimientos permiten relacionar inventario y consumo con el lote.",result:"El cálculo puede considerar los insumos registrados."},
      {id:"unit-cost",title:"Calcular costo unitario",short:"Cuánto cuesta producir",who:"NODALTRA",you:"Confirma cantidad producida y costos asignados antes de interpretar el resultado.",system:"El cálculo divide los costos considerados entre la cantidad producida y señala faltantes.",result:"Obtienes un costo de referencia por unidad, sujeto a la cobertura de los datos."},
      {id:"netback",title:"Comparar precio neto",short:"Qué queda después de vender",who:"Ambos",you:"Compara el costo con el precio y considera transporte, descuentos y liquidación.",system:"La vista de rentabilidad integra los importes disponibles y muestra bloqueos o datos faltantes.",result:"Puedes ver un precio de equilibrio y el margen estimado cuando hay datos suficientes."},
      {id:"decision",title:"Tomar una decisión",short:"Decisión humana",who:"Tú",you:"Decide si aceptar, negociar, esperar o ajustar la oferta.",system:"NODALTRA aporta contexto; no acepta ni promete rentabilidad por ti.",result:"La decisión sigue bajo control de la persona responsable."}
    ]
  },
  {
    id:"inventory",title:"Controlar insumos y almacén",subtitle:"Sigue cada insumo desde su recepción hasta su uso en producción.",targetTab:"agro-inputs",
    steps:[
      {id:"catalog",title:"Dar de alta el insumo",short:"Identificar el producto",who:"Tú",you:"Registra el nombre, categoría, unidad y datos necesarios para reconocer el insumo.",system:"El catálogo mantiene una referencia única para los movimientos.",result:"El equipo identifica qué insumo está manejando."},
      {id:"receive",title:"Registrar recepción",short:"Lo que llegó",who:"Tú",you:"Captura cantidad recibida, proveedor o referencia y lote de entrada cuando aplique.",system:"La recepción genera un movimiento de entrada y conserva la referencia del insumo.",result:"El inventario aumenta con un movimiento identificable."},
      {id:"stock",title:"Consultar existencias",short:"Lo que tienes",who:"NODALTRA",you:"Revisa cantidad disponible y movimientos antes de planear el consumo.",system:"El sistema calcula existencias a partir de movimientos registrados.",result:"Puedes detectar faltantes o diferencias antes de usarlos."},
      {id:"issue",title:"Entregar a producción",short:"Lo que se consume",who:"Tú",you:"Registra la salida o consumo e indica el lote productivo relacionado.",system:"El movimiento reduce existencias y conserva su vínculo con la producción.",result:"El consumo queda rastreable."},
      {id:"cost",title:"Relacionar con el costo",short:"Efecto económico",who:"NODALTRA",you:"Verifica que el movimiento esté asociado al lote correcto.",system:"La información disponible puede alimentar el contexto de costos del lote.",result:"El costo de producción se acerca más al consumo registrado."}
    ]
  },
  {
    id:"sales",title:"Vender y entregar",subtitle:"Desde publicar disponibilidad hasta confirmar la entrega.",targetTab:"agro-network",
    steps:[
      {id:"offer",title:"Publicar oferta",short:"Qué vendes",who:"Tú",you:"Indica producto, cantidad disponible, ubicación, unidad y especificaciones.",system:"La oferta queda asociada a la información que has registrado.",result:"Los compradores pueden encontrar disponibilidad comparable."},
      {id:"match",title:"Encontrar coincidencias",short:"Conectar con demanda",who:"NODALTRA",you:"Revisa las solicitudes y compara producto, calidad, volumen y ubicación.",system:"La búsqueda prioriza coincidencias comparables y distingue señales que no deben mezclarse.",result:"Tienes opciones de comprador con contexto, no una venta garantizada."},
      {id:"terms",title:"Revisar condiciones",short:"Acordar la operación",who:"Ambos",you:"Confirma precio, volumen, entrega y condiciones antes de aceptar.",system:"El pedido registra la decisión y los datos acordados.",result:"La operación tiene condiciones explícitas."},
      {id:"dispatch",title:"Preparar despacho",short:"Organizar transporte",who:"Tú / transportista",you:"Prepara el lote, asigna el transporte y registra la salida.",system:"La logística conserva el estado del envío y sus referencias.",result:"El pedido puede seguirse durante el traslado."},
      {id:"delivery",title:"Confirmar entrega",short:"Cerrar la entrega",who:"Ambos",you:"Registra la entrega o documenta una incidencia.",system:"Los cambios de estado se guardan para la trazabilidad del envío.",result:"Queda constancia del resultado logístico."},
      {id:"payment",title:"Conciliar pago",short:"Cerrar el cobro",who:"Tú / responsable",you:"Compara el pago recibido con el importe esperado y registra diferencias.",system:"La conciliación relaciona el pago con la operación cuando el módulo financiero está habilitado.",result:"Puedes identificar importes pendientes o conciliados."}
    ]
  },
  {
    id:"market",title:"Tomar decisiones de mercado",subtitle:"Interpreta precios y demanda sin comparar productos que no son equivalentes.",targetTab:"agro-market",
    steps:[
      {id:"product",title:"Elegir producto",short:"Definir qué comparar",who:"Tú",you:"Selecciona el producto, presentación, calidad y unidad que realmente comercializas.",system:"La consulta conserva esos atributos como contexto de comparación.",result:"Evitas mezclar productos distintos."},
      {id:"sources",title:"Revisar fuentes",short:"De dónde viene el dato",who:"NODALTRA",you:"Consulta fecha, mercado, origen y tipo de referencia.",system:"La inteligencia reúne fuentes identificadas y muestra su fecha o cobertura.",result:"Sabes si miras una referencia, una oferta o una señal de demanda."},
      {id:"normalize",title:"Validar comparabilidad",short:"Misma unidad y calidad",who:"NODALTRA",you:"Confirma que presentación, calidad y unidad sean comparables.",system:"Las referencias incompatibles se excluyen de una recomendación de precio.",result:"No se presenta como equivalente un dato que no lo es."},
      {id:"cost",title:"Agregar tu costo",short:"Tu realidad productiva",who:"Tú",you:"Relaciona el lote con sus costos y costos logísticos conocidos.",system:"El contexto económico incorpora solo los costos disponibles y señala lo que falta.",result:"La comparación considera tu punto de equilibrio."},
      {id:"decide",title:"Negociar con contexto",short:"Decidir con evidencia",who:"Tú",you:"Usa las referencias para negociar, ajustar o esperar.",system:"NODALTRA presenta contexto y limitaciones; la decisión sigue siendo tuya.",result:"Una decisión explicable, no una promesa de precio."}
    ]
  },
  {
    id:"quality",title:"Demostrar calidad y trazabilidad",subtitle:"Conecta atributos medidos y evidencia verificable con un lote.",targetTab:"agro-network",
    steps:[
      {id:"lot",title:"Seleccionar lote",short:"Identificar producto",who:"Tú",you:"Selecciona el lote al que pertenecen las mediciones.",system:"La calidad queda vinculada a la unidad de producción correcta.",result:"La información no se mezcla entre lotes."},
      {id:"measure",title:"Capturar mediciones",short:"Registrar atributos",who:"Tú",you:"Captura únicamente los atributos que realmente mediste y sus unidades.",system:"NODALTRA guarda valor, unidad y fecha como datos separados.",result:"Los atributos pueden revisarse individualmente."},
      {id:"evidence",title:"Adjuntar evidencia",short:"Respaldar el dato",who:"Tú",you:"Relaciona el documento, muestra o evidencia con la medición.",system:"La evidencia se mantiene asociada al registro que respalda.",result:"Queda claro qué dato tiene respaldo."},
      {id:"review",title:"Verificar",short:"Revisión independiente",who:"Responsable",you:"Una persona autorizada coteja la evidencia y registra el resultado.",system:"La revisión no reemplaza ni borra la captura original.",result:"Se distingue información pendiente, verificada o rechazada."},
      {id:"share",title:"Compartir con control",short:"Qué ve el comprador",who:"NODALTRA",you:"Decide qué oferta publicar y revisa qué atributos están verificados.",system:"Solo la información permitida y validada se incorpora a la vista compartida.",result:"La confianza se apoya en evidencia, no solo en declaraciones."}
    ]
  }
];


function StepNode({data,selected}){
  const state=data.status||"loading";
  return <div className={"atlas-node status-"+state+((selected||data.selected)?" is-selected":"")}>
    <Handle type="target" position={Position.Left} isConnectable={false}/>
    <span className="atlas-node__index">{String(data.index+1).padStart(2,"0")}</span>
    <div className="atlas-node__body">
      <small>{data.who}</small>
      <strong>{data.title}</strong>
      <span>{data.short}</span>
      <span className="atlas-node__status">{data.statusLabel||"Consultando…"}{data.label?" · "+data.label:""}</span>
    </div>
    <Handle type="source" position={Position.Right} isConnectable={false}/>
  </div>;
}
const nodeTypes={step:StepNode};

function buildGraph(guide,selectedStep,snapshot=null){
  const graph=new dagre.graphlib.Graph();
  graph.setDefaultEdgeLabel(()=>({}));
  graph.setGraph({rankdir:"LR",ranksep:58,nodesep:38,edgesep:18,marginx:24,marginy:24});
  const nodes=guide.steps.map((step,index)=>({id:step.id,type:"step",width:218,height:112,position:{x:0,y:0},data:{...step,index,selected:index===selectedStep,...(snapshot?.steps?.[index]||{state:"loading",stateLabel:"Consultando datos",label:""})}}));
  const edges=guide.steps.slice(1).map((step,index)=>({id:"atlas-edge-"+index,source:guide.steps[index].id,target:step.id,type:"smoothstep",label:"siguiente",markerEnd:{type:MarkerType.ArrowClosed,color:"#b48a75"},style:{stroke:"#7c6558",strokeWidth:1.8},labelStyle:{fill:"#bca89b",fontSize:9},labelBgStyle:{fill:"#10100f",fillOpacity:.94}}));
  nodes.forEach(node=>graph.setNode(node.id,{width:node.width,height:node.height}));
  edges.forEach(edge=>graph.setEdge(edge.source,edge.target));
  dagre.layout(graph);
  return {nodes:nodes.map(node=>{const point=graph.node(node.id);return {...node,position:{x:point.x-node.width/2,y:point.y-node.height/2},draggable:false,selectable:true,focusable:true};}),edges};
}


export default function ProcessAtlas({availableTabs=[],onNavigateTab=()=>{},loadSnapshot=null,initialGuideId="production",initialStep=0}){
  const firstGuide=guides.some(item=>item.id===initialGuideId)?initialGuideId:"production";
  const [guideId,setGuideId]=useState(firstGuide);
  const [selectedStep,setSelectedStep]=useState(()=>Math.max(0,Math.min((guides.find(item=>item.id===firstGuide)?.steps.length||1)-1,Number(initialStep)||0)));
  const [snapshot,setSnapshot]=useState(null);
  const [snapshotLoading,setSnapshotLoading]=useState(false);
  const [snapshotError,setSnapshotError]=useState("");
  const guide=guides.find(item=>item.id===guideId)||guides[0];
  const liveSnapshot=snapshot?.guideId===guide.id?snapshot:null;
  const graph=useMemo(()=>buildGraph(guide,selectedStep,liveSnapshot),[guide,selectedStep,liveSnapshot]);
  const currentStep=guide.steps[selectedStep]||guide.steps[0];
  const currentMetric=liveSnapshot?.steps?.[selectedStep]||null;
  const selectedIndex=Math.max(0,selectedStep);
  const openModule=availableTabs.includes(guide.targetTab);

  const refreshSnapshot=useCallback(async()=>{
    if(typeof loadSnapshot!=="function"){setSnapshot(null);return;}
    setSnapshotLoading(true);
    setSnapshotError("");
    try{
      const result=await loadSnapshot(guide.id);
      setSnapshot(result||null);
    }catch{
      setSnapshotError("No se pudieron consultar los datos de esta organización. Puedes reintentar sin perder el paso seleccionado.");
    }finally{
      setSnapshotLoading(false);
    }
  },[loadSnapshot,guide.id]);

  useEffect(()=>{void refreshSnapshot();},[refreshSnapshot]);
  useEffect(()=>{
    if(typeof loadSnapshot!=="function")return undefined;
    const interval=window.setInterval(()=>{void refreshSnapshot();},60000);
    return ()=>window.clearInterval(interval);
  },[refreshSnapshot,loadSnapshot]);

  const chooseGuide=useCallback(id=>{
    const next=guides.find(item=>item.id===id);
    if(!next)return;
    setGuideId(id);
    setSelectedStep(0);
  },[]);
  const chooseNode=useCallback((_,node)=>{
    const index=guide.steps.findIndex(step=>step.id===node.id);
    if(index>=0)setSelectedStep(index);
  },[guide]);
  const moveStep=direction=>setSelectedStep(index=>Math.min(guide.steps.length-1,Math.max(0,index+direction)));
  const updatedLabel=liveSnapshot?.updatedAt?new Date(liveSnapshot.updatedAt).toLocaleTimeString("es-MX",{hour:"2-digit",minute:"2-digit"}):"Sin lectura reciente";

  return <section className="process-atlas" aria-label="Guía visual de procesos NODALTRA">
    <header className="atlas-heading">
      <div><span className="atlas-eyebrow">GUÍA VISUAL INTERACTIVA</span><h2>Así funciona NODALTRA</h2><p>Elige un proceso y recorre sus etapas. El diagrama consulta conteos reales de tu organización y distingue actividad, pendientes y datos sin permiso.</p></div>
      <span className="atlas-guide-count">{guides.length} procesos explicados</span>
    </header>
    <nav className="atlas-guide-picker" aria-label="Procesos disponibles">
      {guides.map(item=><button key={item.id} type="button" className={item.id===guide.id?"is-active":""} aria-pressed={item.id===guide.id} onClick={()=>chooseGuide(item.id)}><span>{item.title}</span><small>{item.steps.length} etapas</small></button>)}
    </nav>
    <div className="atlas-process-intro">
      <div><span className="atlas-eyebrow">PROCESO SELECCIONADO</span><strong>{guide.title}</strong><p>{guide.subtitle}</p></div>
      <span className="atlas-progress">{selectedIndex+1} / {guide.steps.length}</span>
    </div>
    <div className="atlas-live-summary">
      <div><span className="atlas-eyebrow">ESTADO DE TU ORGANIZACIÓN</span><strong>{snapshotLoading&&!liveSnapshot?"Consultando actividad…":liveSnapshot?(liveSnapshot.activeSteps+" de "+liveSnapshot.totalSteps+" etapas con actividad"):"Esperando datos operativos"}</strong><p>{liveSnapshot?"Conteos resumidos · última actualización "+updatedLabel:"La guía no crea registros. La lectura respeta los permisos de tu cuenta."}</p></div>
      <button type="button" onClick={()=>void refreshSnapshot()} disabled={snapshotLoading}>{snapshotLoading?"Actualizando…":"↻ Actualizar datos"}</button>
    </div>
    {snapshotError?<p className="atlas-snapshot-error" role="status">{snapshotError}</p>:null}
    <div className="atlas-workspace">
      <div className="atlas-canvas" aria-label="Diagrama interactivo del proceso">
        <ReactFlow key={guide.id} nodes={graph.nodes} edges={graph.edges} nodeTypes={nodeTypes} onNodeClick={chooseNode}
          nodesDraggable={false} nodesConnectable={false} elementsSelectable nodesFocusable fitView fitViewOptions={{padding:.16}}
          minZoom={.28} maxZoom={1.4} zoomOnDoubleClick={false} deleteKeyCode={null}>
          <Background variant="dots" gap={22} size={1} color="#39332f"/>
          <Controls showInteractive={false}/>
        </ReactFlow>
      </div>
      <aside className="atlas-inspector">
        <div className="atlas-inspector__top"><span className="atlas-eyebrow">ETAPA {String(selectedIndex+1).padStart(2,"0")}</span><span className="atlas-who">{currentStep.who}</span></div>
        <h3>{currentStep.title}</h3>
        <p className="atlas-step-short">{currentStep.short}</p>
        <div className={"atlas-live-state state-"+(currentMetric?.state||"loading")}><strong>{currentMetric?.stateLabel||"Consultando datos"}</strong><span>{currentMetric?.label||"El estado aparecerá al terminar la consulta."}</span><p>{currentMetric?.detail||"Los datos se muestran como conteos resumidos, no como archivos o información personal."}</p></div>
        <div className="atlas-explanation"><span>QUÉ HACES</span><p>{currentStep.you}</p></div>
        <div className="atlas-explanation"><span>QUÉ HACE NODALTRA</span><p>{currentStep.system}</p></div>
        <div className="atlas-result"><span>RESULTADO ESPERADO</span><p>{currentStep.result}</p></div>
        <div className="atlas-step-controls"><button type="button" onClick={()=>moveStep(-1)} disabled={selectedIndex===0}>← Anterior</button><button type="button" onClick={()=>moveStep(1)} disabled={selectedIndex===guide.steps.length-1}>Siguiente →</button></div>
        {openModule?<button type="button" className="atlas-open-module" onClick={()=>onNavigateTab(guide.targetTab)}>Abrir módulo relacionado →</button>:<p className="atlas-module-note">El módulo relacionado no aparece entre tus accesos actuales. Puedes consultar esta guía aunque no tengas ese permiso.</p>}
      </aside>
    </div>
    <p className="atlas-disclaimer">Los estados se consultan desde los servicios de NODALTRA, dentro de la organización y sucursal activas. “Sin actividad” significa que la consulta no encontró registros; “sin permiso” no se interpreta como cero. La decisión comercial y las verificaciones humanas no se automatizan.</p>
  </section>;
}
