import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import {
  calculateDemoScenario,
  DEMO_BUYERS,
  normalizeDemoScenario
} from "../public/demo-model.js";

test("normalizes the demo inputs and clamps values to the documented limits", () => {
  const scenario = normalizeDemoScenario({
    crop: "not-a-crop",
    harvestTonnes: 900,
    lossPercent: -10,
    pricePerTonne: 90000
  });

  assert.equal(scenario.crop, "corn");
  assert.equal(scenario.harvestTonnes, 500);
  assert.equal(scenario.lossPercent, 0);
  assert.equal(scenario.pricePerTonne, 20000);
  assert.equal(scenario.published, false);
  assert.equal(normalizeDemoScenario({ pricePerTonne: "" }).pricePerTonne, 5200);
});

test("calculates rounded tonnes and illustrative value consistently", () => {
  const scenario = calculateDemoScenario({
    crop: "corn",
    harvestTonnes: 180,
    lossPercent: 5.2,
    pricePerTonne: 5200
  });

  assert.equal(scenario.lossTonnes, 9.4);
  assert.equal(scenario.availableTonnes, 170.6);
  assert.equal(scenario.potentialValueMxn, 887120);
  assert.equal(scenario.lossValueMxn, 48880);
  assert.equal(scenario.mermaStatus, "in_range");
  assert.equal(scenario.availableTonnes + scenario.lossTonnes, scenario.harvestTonnes);
});

test("returns only fictional buyers whose product and lot ranges match", () => {
  const corn = calculateDemoScenario({ crop: "corn", harvestTonnes: 180, lossPercent: 0 });
  assert.deepEqual(corn.compatibleBuyers.map((buyer) => buyer.id), [
    "buyer-wholesale-a",
    "buyer-collection-b"
  ]);

  const alfalfa = calculateDemoScenario({ crop: "alfalfa", harvestTonnes: 180, lossPercent: 0 });
  assert.deepEqual(alfalfa.compatibleBuyers.map((buyer) => buyer.id), ["buyer-livestock-c"]);
  assert.equal(DEMO_BUYERS.length, 3);
});

test("marks higher loss ratios for human review and blocks the delivery preview", () => {
  const scenario = calculateDemoScenario({ lossPercent: 12, published: true });
  assert.equal(scenario.mermaStatus, "review_required");
  assert.equal(scenario.deliveryReady, false);
});

test("does not mark delivery as ready unless a compatible offer is simulated", () => {
  const noMatch = calculateDemoScenario({
    crop: "alfalfa",
    harvestTonnes: 4,
    published: true
  });
  const match = calculateDemoScenario({
    crop: "corn",
    harvestTonnes: 180,
    published: true
  });

  assert.equal(noMatch.deliveryReady, false);
  assert.equal(match.deliveryReady, true);
});

test("the commercial demo is explicit about synthetic data and has no network/storage calls", async () => {
  const demoPath = fileURLToPath(new URL("../public/demo.js", import.meta.url));
  const htmlPath = fileURLToPath(new URL("../public/demo.html", import.meta.url));
  const [script, html] = await Promise.all([
    readFile(demoPath, "utf8"),
    readFile(htmlPath, "utf8")
  ]);

  assert.match(html, /DEMO · DATOS SIMULADOS/);
  assert.match(html, /src="\/demo\.js"/);
  assert.doesNotMatch(script, /\bfetch\s*\(/);
  assert.doesNotMatch(script, /\blocalStorage\b/);
  assert.doesNotMatch(script, /\bsessionStorage\b/);
});

test("projects inventory from opening stock, harvest, merma and reservations", () => {
  const scenario = calculateDemoScenario({
    openingStockTonnes: 40,
    harvestTonnes: 180,
    lossPercent: 5.2,
    reservedStockTonnes: 25
  });

  assert.equal(scenario.inventoryAvailableTonnes, 185.6);
  assert.equal(scenario.inventoryStatus, "healthy");
});

test("flags inventory deficit and low stock without inventing physical inventory", () => {
  const deficit = calculateDemoScenario({
    openingStockTonnes: 0,
    harvestTonnes: 10,
    lossPercent: 0,
    reservedStockTonnes: 30
  });
  const low = calculateDemoScenario({
    openingStockTonnes: 0,
    harvestTonnes: 25,
    lossPercent: 0,
    reservedStockTonnes: 10
  });

  assert.equal(deficit.inventoryAvailableTonnes, -20);
  assert.equal(deficit.inventoryStatus, "negative");
  assert.equal(low.inventoryAvailableTonnes, 15);
  assert.equal(low.inventoryStatus, "low");
});

test("calculates gross contribution from user-entered target price and declared cost", () => {
  const scenario = calculateDemoScenario({
    harvestTonnes: 180,
    lossPercent: 5.2,
    pricePerTonne: 5200,
    costPerTonne: 3900
  });

  assert.equal(scenario.grossContributionPerTonneMxn, 1300);
  assert.equal(scenario.grossContributionMxn, 221780);
  assert.equal(scenario.grossContributionPercent, 25);
  assert.equal(scenario.economicsStatus, "positive");
});

test("flags costs above the target price and preserves a negative contribution", () => {
  const scenario = calculateDemoScenario({
    harvestTonnes: 100,
    lossPercent: 0,
    pricePerTonne: 3500,
    costPerTonne: 4200
  });

  assert.equal(scenario.grossContributionPerTonneMxn, -700);
  assert.equal(scenario.grossContributionMxn, -70000);
  assert.equal(scenario.economicsStatus, "cost_exceeds_price");
});

test("commercial demo links real authenticated sources without calling them", async () => {
  const demoPath = fileURLToPath(new URL("../public/demo.js", import.meta.url));
  const htmlPath = fileURLToPath(new URL("../public/demo.html", import.meta.url));
  const [script, html] = await Promise.all([
    readFile(demoPath, "utf8"),
    readFile(htmlPath, "utf8")
  ]);

  assert.match(html, /SIAP/);
  assert.match(html, /INEGI/);
  assert.match(html, /SNIIM/);
  assert.match(html, /inventario agropecuario/i);
  assert.match(html, /contribución bruta estimada/i);
  assert.doesNotMatch(script, /\bfetch\s*\(/);
  assert.doesNotMatch(script, /\blocalStorage\b/);
  assert.doesNotMatch(script, /\bsessionStorage\b/);
});


test("Cloudflare Preview omits runtime bindings while staging has an isolated target", async () => {
  const configPath = fileURLToPath(new URL("../cloudflare.config.ts", import.meta.url));
  const config = await readFile(configPath, "utf8");

  assert.match(config, /defineConfig\(\(\{\s*mode\s*,\s*isPreview\s*\}\)\s*=>/);
  assert.match(config, /ASSETS:\s*bindings\.assets\(\)/);
  assert.match(config, /const staging = mode === "staging"/);
  assert.match(config, /const productionOnly = staging !== true && isPreview !== true/);
  assert.match(config, /requiresRuntimeBindings\s*\?\s*\{/);
  assert.match(config, /workerName: "nodaltra-api-staging"/);
  assert.match(config, /https:\/\/xsiwxnjrfnnlujgfctsn\.supabase\.co/);
  assert.match(config, /bindings\.hyperdrive/);
  assert.match(config, /SUPABASE_PUBLISHABLE_KEY:\s*bindings\.secret\(\)/);
  assert.match(config, /AUTH_LOGIN_LIMITER/);
  assert.match(config, /MUTATION_LIMITER/);
  assert.match(config, /triggers:\s*requiresRuntimeBindings\s*\?\s*\[/);
  assert.match(config, /triggers\.scheduled\(\{\s*schedule:\s*"17 \\*\\/6 \\* \\* \\*"\s*\}\)/);
  assert.match(config, /:\s*\[\]/);
});

test("manual preview workflow uses real GitHub expressions and requires explicit opt-in on main", async () => {
  const workflowPath = fileURLToPath(new URL("../../../.github/workflows/nodaltra-commercial-demo-preview.yml", import.meta.url));
  const workflow = await readFile(workflowPath, "utf8");

  assert.match(workflow, /workflow_dispatch:/);
  assert.match(workflow, /confirm_public_preview:[\s\S]*default: false/);
  assert.match(workflow, /if: github\.ref == 'refs\/heads\/main' && inputs\.confirm_public_preview == true/);
  assert.match(workflow, /CLOUDFLARE_API_TOKEN:\s*\$\{\{\s*secrets\.CLOUDFLARE_API_TOKEN\s*\}\}/);
  assert.match(workflow, /CLOUDFLARE_ACCOUNT_ID:\s*\$\{\{\s*vars\.CLOUDFLARE_ACCOUNT_ID\s*\}\}/);
  assert.match(workflow, /cf previews deploy --preview-name nodaltra-commercial-demo/);
  assert.doesNotMatch(workflow, /cf deploy\b/);
});
