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