import { calculateDemoScenario, DEMO_BUYERS, normalizeDemoScenario } from "./demo-model.js";

const $ = (selector) => document.querySelector(selector);
const form = $("#scenario-form");
const feedback = $("#simulation-feedback");
const currency = new Intl.NumberFormat("es-MX", {
  style: "currency",
  currency: "MXN",
  maximumFractionDigits: 0
});
const tonnes = (value) => String(Number(value).toLocaleString("es-MX", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1
})) + " t";
let selectedNode = "capture";
let guideOpen = false;
let scenario = calculateDemoScenario({});

const nodeCopy = {
  capture: {
    index: "01 / 05",
    title: "Captura de producción",
    description: "El productor registra el producto y el volumen disponible. En un entorno real, la operación se asociaría a su organización y a los permisos correspondientes.",
    condition: () => tonnes(scenario.harvestTonnes) + " de " + scenario.cropLabel.toLocaleLowerCase("es-MX") + " en el escenario."
  },
  stock: {
    index: "02 / 05",
    title: "Disponibilidad comercial",
    description: "El cálculo descuenta la merma estimada del volumen capturado. El resultado sirve para explorar qué cantidad podría ofrecerse, no para confirmar existencias reales.",
    condition: () => tonnes(scenario.availableTonnes) + " disponibles después de una merma estimada de " + tonnes(scenario.lossTonnes) + "."
  },
  loss: {
    index: "03 / 05",
    title: "Merma y calidad",
    description: "La condición se marca para revisión cuando la merma estimada supera los umbrales ilustrativos. En producción, las reglas tendrían que validarse con datos y responsables técnicos.",
    condition: () => scenario.lossPercent.toLocaleString("es-MX", { maximumFractionDigits: 1 }) + "% estimado · " + currency.format(scenario.lossValueMxn) + " de valor potencial asociado al volumen perdido."
  },
  buyers: {
    index: "04 / 05",
    title: "Compatibilidad de compradores",
    description: "Se comparan el cultivo y el volumen disponible con rangos ficticios de compra. Una coincidencia no representa una cotización, pedido ni compromiso comercial.",
    condition: () => scenario.buyerCount
      ? String(scenario.buyerCount) + " coincidencia(s) ilustrativa(s) para " + tonnes(scenario.availableTonnes) + "."
      : "No hay compradores ficticios compatibles con este producto y volumen."
  },
  delivery: {
    index: "05 / 05",
    title: "Preparación de entrega",
    description: "Este paso representa la preparación conceptual de una entrega. No hay transportista, ruta, reserva, pago ni despacho conectado en esta demo.",
    condition: () => scenario.deliveryReady
      ? "Preparación de entrega simulada; no se ha solicitado transporte."
      : scenario.mermaStatus === "review_required"
        ? "Revisión humana sugerida por el nivel de merma. No se puede preparar la entrega en este escenario."
        : "Pendiente: primero debe existir una coincidencia y después simular la oferta."
  }
};

function setText(selector, value) {
  const node = $(selector);
  if (node) node.textContent = value;
}

function statusNode(id, status, label) {
  const node = document.querySelector('[data-node="' + id + '"]');
  if (!node) return;
  node.classList.remove("is-complete", "is-review", "is-waiting");
  node.classList.add(status === "review" ? "is-review" : status === "waiting" ? "is-waiting" : "is-complete");
  const state = node.querySelector(".flow-state");
  if (state) state.textContent = label;
}

function renderFlow() {
  const stockStatus = scenario.availableTonnes > 0 ? "complete" : "waiting";
  const lossStatus = scenario.mermaStatus === "review_required" || scenario.mermaStatus === "attention" ? "review" : "complete";
  const buyerStatus = scenario.buyerCount > 0 ? "complete" : "waiting";
  const deliveryStatus = scenario.deliveryReady ? "complete" : scenario.mermaStatus === "review_required" ? "review" : "waiting";

  statusNode("capture", "complete", "Recibido · demo");
  statusNode("stock", stockStatus, stockStatus === "complete" ? "Calculada" : "Sin volumen");
  statusNode("loss", lossStatus, scenario.mermaStatus === "review_required" ? "Revisión sugerida" : scenario.mermaStatus === "attention" ? "Atención sugerida" : "En rango");
  statusNode("buyers", buyerStatus, scenario.buyerCount ? String(scenario.buyerCount) + " coincidencia(s)" : "Sin coincidencia");
  statusNode("delivery", deliveryStatus, scenario.deliveryReady ? "Preparación simulada" : scenario.mermaStatus === "review_required" ? "Bloqueada · revisión" : "No iniciada");

  document.querySelectorAll(".flow-step").forEach((node) => {
    const isSelected = node.dataset.node === selectedNode;
    node.classList.toggle("is-selected", isSelected);
    node.setAttribute("aria-pressed", String(isSelected));
  });

  const detail = nodeCopy[selectedNode] || nodeCopy.capture;
  setText("#inspector-index", detail.index);
  setText("#inspector-title", detail.title);
  setText("#inspector-description", detail.description);
  setText("#inspector-condition", detail.condition());
}

function renderBuyers() {
  const list = $("#buyer-list");
  const compatible = new Set(scenario.compatibleBuyers.map((buyer) => buyer.id));
  const cards = DEMO_BUYERS.map((buyer) => {
    const matched = compatible.has(buyer.id);
    const card = document.createElement("article");
    card.className = "buyer-card" + (matched ? " is-match" : "");

    const type = document.createElement("span");
    type.className = "buyer-type";
    type.textContent = buyer.type;
    const name = document.createElement("strong");
    name.textContent = buyer.name;
    const description = document.createElement("p");
    description.textContent = buyer.description;
    const status = document.createElement("span");
    status.className = "buyer-status";
    status.textContent = matched ? "Coincidencia potencial · demo" : "Sin coincidencia en este escenario";

    card.append(type, name, description, status);
    return card;
  });
  list.replaceChildren(...cards);
  setText("#match-count", String(scenario.buyerCount).padStart(2, "0") + " coincidencias");
  setText("#buyers-summary", scenario.buyerCount
    ? "El producto y volumen coinciden con " + scenario.buyerCount + " perfil(es) ficticio(s) de compra."
    : "No existe una coincidencia en los perfiles ficticios con estas condiciones.");
}

function renderMetrics() {
  setText("#metric-harvest", tonnes(scenario.harvestTonnes));
  setText("#metric-available", tonnes(scenario.availableTonnes));
  setText("#metric-loss", tonnes(scenario.lossTonnes));
  setText("#metric-loss-note", scenario.lossPercent.toLocaleString("es-MX", { maximumFractionDigits: 1 }) + "% del volumen");
  setText("#metric-value", currency.format(scenario.potentialValueMxn));
  setText("#volume-output", tonnes(scenario.harvestTonnes));
  setText("#loss-output", scenario.lossPercent.toLocaleString("es-MX", { maximumFractionDigits: 1 }) + "%");
}


function renderInventory() {
  const fmt = (value) => tonnes(value);
  setText("#opening-stock-output", fmt(scenario.openingStockTonnes));
  setText("#reserved-stock-output", fmt(scenario.reservedStockTonnes));
  setText("#inventory-open", fmt(scenario.openingStockTonnes));
  setText("#inventory-entry", fmt(scenario.harvestTonnes));
  setText("#inventory-loss", fmt(scenario.lossTonnes));
  setText("#inventory-reserved", fmt(scenario.reservedStockTonnes));
  setText("#inventory-balance", fmt(scenario.inventoryAvailableTonnes));

  const status = $("#inventory-status");
  status.classList.remove("is-healthy", "is-low", "is-negative");
  if (scenario.inventoryStatus === "negative") {
    status.classList.add("is-negative");
    status.textContent = "Déficit · revisar";
    setText("#inventory-explanation", "Las reservas superan el saldo proyectado. El escenario señala una inconsistencia que requiere revisión; no confirma faltantes físicos.");
  } else if (scenario.inventoryStatus === "low") {
    status.classList.add("is-low");
    status.textContent = "Bajo umbral ilustrativo";
    setText("#inventory-explanation", "El saldo proyectado es de 20 toneladas o menos. El umbral es ilustrativo y debe configurarse por producto y unidad productiva.");
  } else {
    status.classList.add("is-healthy");
    status.textContent = "Disponible en escenario";
    setText("#inventory-explanation", "El saldo proyectado supera el umbral ilustrativo de 20 toneladas. No es un conteo físico ni un registro persistido.");
  }
}

function renderEconomics() {
  const money = (value) => currency.format(value);
  setText("#cost-output", money(scenario.costPerTonne) + " / t");
  setText("#gross-contribution-unit", money(scenario.grossContributionPerTonneMxn));
  setText("#gross-contribution-total", money(scenario.grossContributionMxn));
  setText("#gross-margin-percent", scenario.grossContributionPercent.toLocaleString("es-MX", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + "%");

  const status = $("#economic-status");
  status.classList.remove("is-positive", "is-break-even", "is-negative");
  if (scenario.economicsStatus === "cost_exceeds_price") {
    status.classList.add("is-negative");
    status.textContent = "El costo declarado supera el precio objetivo";
    setText("#economic-explanation", "El escenario muestra una contribución negativa de " + money(Math.abs(scenario.grossContributionPerTonneMxn)) + " por tonelada disponible. Revisa precio y costos antes de tomar decisiones.");
  } else if (scenario.economicsStatus === "break_even") {
    status.classList.add("is-break-even");
    status.textContent = "Equilibrio entre precio y costo declarado";
    setText("#economic-explanation", "Precio objetivo y costo declarado son iguales. El cálculo todavía no considera logística, financiamiento, impuestos ni otros costos.");
  } else {
    status.classList.add("is-positive");
    status.textContent = "Contribución positiva en el escenario";
    setText("#economic-explanation", "La diferencia entre precio objetivo y costo declarado es positiva. No equivale a utilidad neta y no descuenta logística, financiamiento, impuestos ni otros costos.");
  }
}

function readForm() {
  return normalizeDemoScenario({
    crop: $("#crop").value,
    harvestTonnes: $("#volume").value,
    lossPercent: $("#loss").value,
    pricePerTonne: $("#price").value || scenario.pricePerTonne,
    costPerTonne: $("#cost").value || scenario.costPerTonne,
    openingStockTonnes: $("#opening-stock").value,
    reservedStockTonnes: $("#reserved-stock").value,
    published: false
  });
}

function render() {
  scenario = calculateDemoScenario(scenario);
  renderMetrics();
  renderFlow();
  renderInventory();
  renderEconomics();
  renderBuyers();
}

function updateScenario() {
  scenario = calculateDemoScenario(readForm());
  $("#price").value = String(scenario.pricePerTonne);
  $("#cost").value = String(scenario.costPerTonne);
  render();
  feedback.textContent = "Escenario recalculado en este navegador. No se enviaron datos; cualquier oferta simulada anterior se reinició.";
}

function resetScenario() {
  form.reset();
  $("#opening-stock").value = "40";
  $("#reserved-stock").value = "25";
  $("#cost").value = "3900";
  scenario = calculateDemoScenario({ published: false });
  selectedNode = "capture";
  render();
  feedback.textContent = "Escenario restablecido. No se ha publicado ninguna oferta.";
}

const demoInputIds = new Set(["crop", "volume", "loss", "price", "cost", "opening-stock", "reserved-stock"]);
document.addEventListener("input", (event) => {
  if (demoInputIds.has(event.target?.id)) updateScenario();
});
form.addEventListener("submit", (event) => {
  event.preventDefault();
  updateScenario();
});

document.addEventListener("click", (event) => {
  const node = event.target.closest("[data-node]");
  if (node) {
    selectedNode = node.dataset.node;
    renderFlow();
    return;
  }

  const actionNode = event.target.closest("[data-action]");
  const action = actionNode ? actionNode.dataset.action : "";
  if (!action) return;

  if (action === "reset") resetScenario();

  if (action === "guide") {
    guideOpen = !guideOpen;
    const content = $("#guide-content");
    const toggle = document.querySelector('[data-action="guide"]');
    content.hidden = !guideOpen;
    toggle.setAttribute("aria-expanded", String(guideOpen));
    toggle.querySelector("span").textContent = guideOpen ? "−" : "＋";
  }

  if (action === "publish") {
    if (!scenario.buyerCount) {
      feedback.textContent = "No hay coincidencias en este escenario. Ajusta el producto o el volumen; no se ha publicado nada.";
      selectedNode = "buyers";
    } else if (scenario.mermaStatus === "review_required") {
      feedback.textContent = "La merma estimada requiere revisión humana antes de continuar. No se ha preparado ni enviado ninguna oferta.";
      selectedNode = "loss";
    } else {
      scenario = calculateDemoScenario({ ...scenario, published: true });
      feedback.textContent = "Oferta preparada en modo demo para " + scenario.buyerCount + " perfil(es) ficticio(s). No se envió ni registró ninguna oferta real.";
      selectedNode = "delivery";
    }
    render();
  }
});

render();