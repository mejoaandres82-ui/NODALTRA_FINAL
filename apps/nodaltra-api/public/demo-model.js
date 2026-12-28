export const DEMO_CROPS = Object.freeze({
  corn: Object.freeze({ label: "Maíz grano" }),
  sorghum: Object.freeze({ label: "Sorgo" }),
  alfalfa: Object.freeze({ label: "Alfalfa" })
});

export const DEMO_BUYERS = Object.freeze([
  Object.freeze({
    id: "buyer-wholesale-a",
    type: "MAYOREO · DEMO",
    name: "Comprador mayorista A",
    products: ["corn", "sorghum"],
    minimumTonnes: 60,
    maximumTonnes: 250,
    description: "Maíz y sorgo · lote de 60 a 250 t"
  }),
  Object.freeze({
    id: "buyer-collection-b",
    type: "ACOPIO · DEMO",
    name: "Acopiadora regional B",
    products: ["corn"],
    minimumTonnes: 20,
    maximumTonnes: 500,
    description: "Maíz · lote de 20 a 500 t"
  }),
  Object.freeze({
    id: "buyer-livestock-c",
    type: "FORRAJE · DEMO",
    name: "Comprador pecuario C",
    products: ["sorghum", "alfalfa"],
    minimumTonnes: 25,
    maximumTonnes: 180,
    description: "Sorgo y alfalfa · lote de 25 a 180 t"
  })
]);

function boundedNumber(value, fallback, minimum, maximum) {
  if (value === "" || value === null || value === undefined) return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(maximum, Math.max(minimum, parsed));
}

export function normalizeDemoScenario(input = {}) {
  const crop = Object.hasOwn(DEMO_CROPS, input.crop) ? input.crop : "corn";
  return Object.freeze({
    crop,
    harvestTonnes: boundedNumber(input.harvestTonnes, 180, 1, 500),
    lossPercent: boundedNumber(input.lossPercent, 5.2, 0, 25),
    pricePerTonne: boundedNumber(input.pricePerTonne, 5200, 1, 20000),
    costPerTonne: boundedNumber(input.costPerTonne, 3900, 1, 20000),
    openingStockTonnes: boundedNumber(input.openingStockTonnes, 40, 0, 500),
    reservedStockTonnes: boundedNumber(input.reservedStockTonnes, 25, 0, 500),
    published: input.published === true
  });
}

export function calculateDemoScenario(input = {}) {
  const scenario = normalizeDemoScenario(input);
  const lossTonnes = Math.round((scenario.harvestTonnes * scenario.lossPercent / 100) * 10) / 10;
  const availableTonnes = Math.max(0, Math.round((scenario.harvestTonnes - lossTonnes) * 10) / 10);
  const potentialValueMxn = Math.round(availableTonnes * scenario.pricePerTonne);
  const lossValueMxn = Math.round(lossTonnes * scenario.pricePerTonne);
  const inventoryAvailableTonnes = Math.round((scenario.openingStockTonnes + scenario.harvestTonnes - lossTonnes - scenario.reservedStockTonnes) * 10) / 10;
  const inventoryStatus = inventoryAvailableTonnes < 0 ? "negative" : inventoryAvailableTonnes <= 20 ? "low" : "healthy";
  const grossContributionPerTonneMxn = scenario.pricePerTonne - scenario.costPerTonne;
  const grossContributionMxn = Math.round(grossContributionPerTonneMxn * availableTonnes);
  const grossContributionPercent = Math.round((grossContributionPerTonneMxn / scenario.pricePerTonne) * 1000) / 10;
  const economicsStatus = grossContributionPerTonneMxn < 0 ? "cost_exceeds_price" : grossContributionPerTonneMxn === 0 ? "break_even" : "positive";
  const mermaStatus = scenario.lossPercent >= 10
    ? "review_required"
    : scenario.lossPercent >= 7
      ? "attention"
      : "in_range";
  const compatibleBuyers = DEMO_BUYERS.filter((buyer) =>
    buyer.products.includes(scenario.crop) &&
    availableTonnes >= buyer.minimumTonnes &&
    availableTonnes <= buyer.maximumTonnes
  );

  return Object.freeze({
    ...scenario,
    cropLabel: DEMO_CROPS[scenario.crop].label,
    lossTonnes,
    availableTonnes,
    potentialValueMxn,
    lossValueMxn,
    inventoryAvailableTonnes,
    inventoryStatus,
    grossContributionPerTonneMxn,
    grossContributionMxn,
    grossContributionPercent,
    economicsStatus,
    mermaStatus,
    compatibleBuyers,
    buyerCount: compatibleBuyers.length,
    deliveryReady: scenario.published &&
      compatibleBuyers.length > 0 &&
      mermaStatus !== "review_required"
  });
}

export function createAgroWorkspaceState() {
 return {
  farm:{name:"Unidad demostrativa El Mezquite",region:"El Marqués · Querétaro",hectares:48,plantedHectares:36,crop:"corn",variety:"Híbrido amarillo",season:"Primavera–verano 2026",soil:"Franco arcilloso",irrigation:"Rodado + riego de apoyo",parcels:[{id:"P-01",name:"Parcela Norte",crop:"corn",hectares:14,status:"En desarrollo"},{id:"P-02",name:"Parcela Centro",crop:"corn",hectares:12,status:"En desarrollo"},{id:"P-03",name:"Parcela Sur",crop:"alfalfa",hectares:10,status:"Corte programado"}]},
  cycle:{stage:"Desarrollo vegetativo",sowingDate:"2026-06-18",expectedHarvest:"2027-01-18",yieldTarget:5.1,plantPopulation:72000,seedKgPerHa:22,notes:"Revisar humedad antes del siguiente riego."},
  climate:{rainfall7d:8,et0:5.1,soilMoisture:34,irrigationMm:18,temperature:27,wind:14},
  costs:{seed:18000,fertilizer:59400,cropProtection:14500,fuel:12500,labor:23700,machinery:16800,water:9800,other:8500},
  inputs:[{id:"I-01",name:"Semilla híbrida",category:"Semilla",stock:210,unit:"kg",reorder:80,price:74},{id:"I-02",name:"Urea",category:"Fertilizante",stock:680,unit:"kg",reorder:250,price:12.8},{id:"I-03",name:"Fosfato MAP",category:"Fertilizante",stock:180,unit:"kg",reorder:100,price:22.5},{id:"I-04",name:"Control biológico",category:"Sanidad",stock:12,unit:"L",reorder:5,price:340},{id:"I-05",name:"Diésel",category:"Energía",stock:145,unit:"L",reorder:60,price:25.4}],
  tasks:[{id:"T-104",date:"2026-12-26",type:"Monitoreo de cultivo",parcel:"Parcela Norte",hectares:14,laborHours:3,cost:850,status:"Completada",note:"Revisión de humedad y desarrollo."},{id:"T-103",date:"2026-12-24",type:"Riego",parcel:"Parcela Centro",hectares:12,laborHours:4,cost:1260,status:"Completada",note:"Riego de apoyo."},{id:"T-102",date:"2026-12-22",type:"Fertilización",parcel:"Parcela Norte",hectares:14,laborHours:5,cost:2480,status:"Completada",note:"Aplicación fraccionada."}],
  harvest:{recordedTonnes:118,lossPercent:6.8,qualityPercent:91,targetPrice:5200,cutNumber:1},
  losses:[{id:"M-014",cause:"Daño mecánico",quantity:1.4,unit:"t",date:"2026-12-18",action:"Ajuste de calibración"},{id:"M-013",cause:"Humedad fuera de rango",quantity:0.8,unit:"t",date:"2026-12-12",action:"Separación y secado"}],
  lots:[{id:"L-026-014",crop:"corn",name:"Maíz grano · lote 014",produced:118,lost:8.02,reserved:18,sold:0,available:91.98,unit:"t",quality:"Primera",harvestDate:"2026-12-18",status:"Disponible"},{id:"L-026-011",crop:"alfalfa",name:"Alfalfa · corte 011",produced:25,lost:1.2,reserved:4,sold:8,available:11.8,unit:"t",quality:"Forraje seco",harvestDate:"2026-12-10",status:"Disponible"}],
  quality:{moisture:14.2,impurities:1.8,grade:"Primera",check:"Pendiente de validación física"},
  market:{targetPrice:5200,product:"corn",deliveryWindow:"2027-01-05 / 2027-01-20",destination:"Querétaro",minimumQuality:"Primera"},
  offers:[],logistics:{distanceKm:52,truckCapacity:30,costPerKm:24,loadingHours:2,unloadingHours:1.5,destination:"Centro de acopio · Querétaro",status:"Sin despacho"},
  livestock:{heads:42,feedKgPerHeadDay:8.5,feedPricePerKg:6.3,dailyMilkLitres:0,dailyWaterLitres:65,healthIncidents:1,mortalityPercent:0.4},
  issues:[{id:"S-021",type:"Estrés hídrico",severity:"Atención",parcel:"Parcela Norte",date:"2026-12-26",action:"Verificar humedad en 48 h",closed:false}],
  events:[{id:"EV-104",date:"2026-12-26 09:15",type:"Monitoreo",title:"Inspección registrada",detail:"Parcela Norte · 14 ha",status:"Registrado"},{id:"EV-103",date:"2026-12-24 14:30",type:"Agua",title:"Riego aplicado",detail:"Parcela Centro · 18 mm estimados",status:"Registrado"},{id:"EV-102",date:"2026-12-22 11:20",type:"Insumos",title:"Fertilización capturada",detail:"Aplicación fraccionada",status:"Registrado"},{id:"EV-101",date:"2026-12-18 16:45",type:"Cosecha",title:"Corte de maíz registrado",detail:"118 toneladas brutas · escenario",status:"Registrado"}],
  shipment:{id:"TR-026-01",status:"Planeación",trips:4,dispatched:false,delivered:false},guide:{topic:"today",answer:""}
 };
}
function appendWorkspaceEvent(state,type,title,detail) {
 state.events.unshift({id:"EV-"+String(Date.now()).slice(-6),date:new Date().toISOString().slice(0,16).replace("T"," "),type,title,detail,status:"Capturado en la demo"});
 state.events=state.events.slice(0,30);
}
export function calculateAgroWorkspace(state) {
 const hectares=Math.max(.1,Number(state.farm.plantedHectares)||0);
 const expectedTonnes=hectares*Math.max(0,Number(state.cycle.yieldTarget)||0);
 const harvestedTonnes=Math.max(0,Number(state.harvest.recordedTonnes)||0);
 const lossTonnes=harvestedTonnes*Math.max(0,Number(state.harvest.lossPercent)||0)/100;
 const marketableTonnes=Math.max(0,harvestedTonnes-lossTonnes);
 const availableTonnes=state.lots.reduce((sum,lot)=>sum+Math.max(0,Number(lot.available)||0),0);
 const productAvailableTonnes=state.lots.filter(lot=>lot.crop===state.market.product).reduce((sum,lot)=>sum+Math.max(0,Number(lot.available)||0),0);
 const reservedTonnes=state.lots.reduce((sum,lot)=>sum+Math.max(0,Number(lot.reserved)||0),0);
 const soldTonnes=state.lots.reduce((sum,lot)=>sum+Math.max(0,Number(lot.sold)||0),0);
 const taskCosts=state.tasks.reduce((sum,task)=>sum+Math.max(0,Number(task.cost)||0),0);
 const baseCosts=Object.values(state.costs).reduce((sum,value)=>sum+Math.max(0,Number(value)||0),0);
 const totalCosts=baseCosts+taskCosts,targetPrice=Math.max(0,Number(state.market.targetPrice)||0);
 const estimatedRevenue=marketableTonnes*targetPrice,estimatedContribution=estimatedRevenue-totalCosts;
 const costPerHectare=totalCosts/hectares,costPerExpectedTonne=expectedTonnes>0?totalCosts/expectedTonnes:0;
 const marginPercent=estimatedRevenue>0?estimatedContribution/estimatedRevenue*100:0;
 const weeklyWaterDemand=Math.max(0,Number(state.climate.et0)||0)*7,effectiveRainfall=Math.max(0,Number(state.climate.rainfall7d)||0)*.8;
 const waterDeficit=Math.max(0,weeklyWaterDemand-effectiveRainfall-Math.max(0,Number(state.climate.irrigationMm)||0));
 const moisture=Number(state.climate.soilMoisture)||0;
 const waterRisk=moisture<25?"critical":moisture<40||waterDeficit>15?"attention":"normal";
 const compatibleBuyers=DEMO_BUYERS.filter(buyer=>buyer.products.includes(state.market.product)&&productAvailableTonnes>=buyer.minimumTonnes&&productAvailableTonnes<=buyer.maximumTonnes);
 const dailyFeedKg=Math.max(0,Number(state.livestock.heads)||0)*Math.max(0,Number(state.livestock.feedKgPerHeadDay)||0);
 const dailyFeedCost=dailyFeedKg*Math.max(0,Number(state.livestock.feedPricePerKg)||0);
 const transportCost=Math.max(0,Number(state.logistics.distanceKm)||0)*Math.max(0,Number(state.logistics.costPerKm)||0)*2;
 const trips=reservedTonnes>0?Math.ceil(reservedTonnes/Math.max(1,Number(state.logistics.truckCapacity)||1)):0;
 const freightPerTonne=reservedTonnes>0?transportCost*trips/reservedTonnes:0;
 return {hectares,expectedTonnes,harvestedTonnes,lossTonnes,marketableTonnes,availableTonnes,productAvailableTonnes,reservedTonnes,soldTonnes,totalCosts,taskCosts,estimatedRevenue,estimatedContribution,costPerHectare,costPerExpectedTonne,marginPercent,weeklyWaterDemand,effectiveRainfall,waterDeficit,waterRisk,compatibleBuyers,dailyFeedKg,dailyFeedCost,transportCost,trips,freightPerTonne,cropLabel:DEMO_CROPS[state.farm.crop]?.label||"Producto"};
}
export function applyAgroWorkspaceAction(input,action) {
 const state=structuredClone(input);
 if(!action||typeof action.type!=="string")throw new TypeError("Acción de operación no válida.");
 if(action.type==="task") {
  const task={id:"T-"+String(Date.now()).slice(-5),date:action.date||new Date().toISOString().slice(0,10),type:action.taskType,parcel:action.parcel,hectares:Number(action.hectares)||0,laborHours:Number(action.laborHours)||0,cost:Number(action.cost)||0,status:"Completada",note:action.note||""};
  state.tasks.unshift(task);appendWorkspaceEvent(state,"Bitácora",action.taskType+" capturada",task.parcel+" · "+task.hectares+" ha");
 } else if(action.type==="harvest") {
  const tonnes=Math.max(0,Number(action.tonnes)||0),lossPercent=Math.min(100,Math.max(0,Number(action.lossPercent)||0)),lost=tonnes*lossPercent/100,net=tonnes-lost;
  state.harvest.recordedTonnes+=tonnes;state.harvest.lossPercent=lossPercent;state.harvest.qualityPercent=Number(action.qualityPercent)||state.harvest.qualityPercent;
  if(lost>0)state.losses.unshift({id:"M-"+String(Date.now()).slice(-5),cause:action.lossCause||"Otra causa",quantity:lost,unit:"t",date:action.date||new Date().toISOString().slice(0,10),action:"Revisar y conciliar el lote"});
  const lotNumber=String(state.lots.length+15).padStart(3,"0");
  state.lots.unshift({id:"L-"+new Date().getFullYear()+"-"+lotNumber,crop:state.farm.crop,name:DEMO_CROPS[state.farm.crop].label+" · lote "+lotNumber,produced:tonnes,lost,reserved:0,sold:0,available:net,unit:"t",quality:action.quality||"Pendiente de revisión",harvestDate:action.date||new Date().toISOString().slice(0,10),status:"Pendiente de clasificación"});
  appendWorkspaceEvent(state,"Cosecha","Nuevo corte capturado",tonnes.toFixed(1)+" t brutas · "+net.toFixed(1)+" t netas en lote");
  appendWorkspaceEvent(state,"Merma","Merma asociada al corte",lost.toFixed(1)+" t · "+lossPercent.toFixed(1)+"%");
 } else if(action.type==="irrigation") {
  const mm=Math.max(0,Number(action.millimetres)||0);state.climate.irrigationMm=Math.min(500,state.climate.irrigationMm+mm);state.climate.soilMoisture=Math.min(100,state.climate.soilMoisture+mm*.55);
  appendWorkspaceEvent(state,"Agua","Riego capturado",mm.toFixed(1)+" mm · humedad de suelo actualizada en escenario");
 } else if(action.type==="issue") {
  state.issues.unshift({id:"S-"+String(Date.now()).slice(-5),type:action.issueType,severity:action.severity,parcel:action.parcel,date:action.date||new Date().toISOString().slice(0,10),action:action.response||"Pendiente de revisión",closed:false});
  appendWorkspaceEvent(state,"Sanidad","Incidencia registrada",action.issueType+" · "+action.severity);
 } else if(action.type==="offer") {
  const match=calculateAgroWorkspace(state).compatibleBuyers[0];
  const offer={id:"OF-"+String(Date.now()).slice(-5),product:DEMO_CROPS[state.market.product]?.label||"Producto",tonnes:Number(action.tonnes)||0,price:Number(action.price)||state.market.targetPrice,buyer:match?match.name:"Sin comprador compatible",status:match?"Borrador local":"Requiere revisar volumen"};
  state.offers.unshift(offer);appendWorkspaceEvent(state,"Comercial","Borrador de oferta simulado",offer.product+" · "+offer.tonnes+" t · no enviado");
 } else if(action.type==="reserve") {
  const lot=state.lots.find(item=>item.id===action.lotId),quantity=Math.max(0,Number(action.quantity)||0);
  if(!lot||quantity>lot.available)throw new RangeError("El volumen solicitado supera el saldo disponible del lote.");
  lot.available-=quantity;lot.reserved+=quantity;appendWorkspaceEvent(state,"Inventario","Volumen reservado en el escenario",lot.name+" · "+quantity+" t");
 } else if(action.type==="shipment") {
  if(calculateAgroWorkspace(state).reservedTonnes<=0)throw new RangeError("Primero reserva el volumen que va a salir.");
  state.shipment.dispatched=true;state.shipment.status="En tránsito · simulación";appendWorkspaceEvent(state,"Logística","Despacho simulado",action.destination||state.logistics.destination);
 } else if(action.type==="delivered") {
  if(!state.shipment.dispatched)throw new RangeError("Primero registra el despacho.");
  for(const lot of state.lots){lot.sold+=lot.reserved;lot.reserved=0;}
  state.shipment.delivered=true;state.shipment.status="Entrega simulada";appendWorkspaceEvent(state,"Logística","Entrega simulada",action.note||"Recepción registrada localmente; reservas movidas a vendido");
 } else throw new TypeError("Acción de operación no reconocida: "+action.type);
 return state;
}
