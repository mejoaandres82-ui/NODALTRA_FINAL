import test from "node:test";
import assert from "node:assert/strict";
import {
  assertBusinessModelModule,
  getBusinessModel,
  listBusinessModels,
  resolveBusinessModel
} from "../src/index.mjs";

const agroCodes = [
  "agro_input_supplier","cold_storage_operator","cooperative_aggregator",
  "crop_producer","food_processor","hybrid_food_network",
  "livestock_producer","logistics_operator","mixed_agro_producer",
  "packing_processor","producer_manufacturer","supplier_distributor",
  "wholesale_buyer"
];

test("publica solo perfiles Agro y comerciales", () => {
  const codes = listBusinessModels().map(model => model.code).sort();
  assert.deepEqual(codes, agroCodes);
  assert.equal(getBusinessModel("restaurant"), null);
  assert.equal(getBusinessModel("cafe"), null);
  assert.equal(getBusinessModel("bakery"), null);
});

test("los perfiles Agro habilitan operaciones propias y nunca activan Restaurant OS", () => {
  for (const code of agroCodes) {
    const model = getBusinessModel(code);
    assert.equal(model.defaultSettings.inventoryMode, "none");
    assert.ok(model.defaultSettings.channels.every(channel => ["wholesale","pickup","delivery"].includes(channel)));
    assert.equal(model.defaultModules.includes("orders_basic"), false);
    assert.equal(model.defaultModules.includes("kitchen_kds"), false);
    assert.equal(model.defaultModules.includes("inventory_ingredient_ledger"), false);
  }
  for (const code of ["crop_producer","livestock_producer","mixed_agro_producer"]) {
    const profile = getBusinessModel(code);
    for (const module of ["agro_production","agro_marketplace","agro_traceability","b2b_network","logistics_dispatch"]) {
      assert.ok(profile.defaultModules.includes(module), code + " debe habilitar " + module);
    }
  }
  const buyer = getBusinessModel("wholesale_buyer");
  assert.ok(buyer.defaultModules.includes("agro_marketplace"));
  assert.ok(buyer.defaultModules.includes("b2b_network"));
  assert.equal(buyer.defaultModules.includes("agro_production"), false);
});

test("resuelve productor agrícola con canales y moneda MXN normalizados", () => {
  const result = resolveBusinessModel({
    industryCode: "crop_producer",
    organizationStructure: "single_location",
    settings: {
      currencyCode: "MXN",
      timeZone: "America/Mexico_City",
      channels: ["delivery","wholesale"],
      inventoryMode: "none"
    }
  });
  assert.equal(result.industryCode, "crop_producer");
  assert.equal(result.structureStatus, "implemented");
  assert.deepEqual(result.settings.channels, ["delivery","wholesale"]);
  assert.deepEqual(result.enabledModules, ["agro_marketplace","agro_production","agro_traceability","b2b_network","identity_access","logistics_dispatch"]);
});

test("permite clasificar una organización multi-sucursal sin afirmar que su gestión integral está completa", () => {
  const result = resolveBusinessModel({
    industryCode: "crop_producer",
    organizationStructure: "multi_location"
  });
  assert.equal(result.structureStatus, "partial");
  assert.match(result.structureLimitation, /administración integral/);
});

test("aplica canales y modo de inventario seguros por giro", () => {
  const producer = resolveBusinessModel({ industryCode: "livestock_producer" });
  assert.deepEqual(producer.settings.channels, ["delivery","wholesale"]);
  assert.equal(producer.settings.inventoryMode, "none");
  const logistics = resolveBusinessModel({ industryCode: "logistics_operator" });
  assert.ok(logistics.settings.channels.includes("pickup"));
});

test("rechaza perfiles y canales del vertical de restaurantes", () => {
  assert.throws(() => resolveBusinessModel({ industryCode: "restaurant" }), { code: "UNKNOWN_INDUSTRY" });
  assert.throws(() => resolveBusinessModel({ industryCode: "cafe" }), { code: "UNKNOWN_INDUSTRY" });
  assert.throws(() => resolveBusinessModel({ industryCode: "crop_producer", settings: { channels: ["counter"] } }), { code: "INVALID_CHANNELS" });
  assert.throws(() => resolveBusinessModel({ industryCode: "crop_producer", settings: { channels: ["table_service"] } }), { code: "INVALID_CHANNELS" });
});

test("permite habilitar módulos económicos implementados en perfiles B2B", () => {
  const result = resolveBusinessModel({
    industryCode: "supplier_distributor",
    enabledModules: ["procurement","carrier_network","logistics_dispatch","finance_cash_payments","b2b_network"]
  });
  for (const code of ["procurement","carrier_network","logistics_dispatch","finance_cash_payments","b2b_network"]) {
    assert.ok(result.enabledModules.includes(code));
    assert.equal(result.modules.find(module => module.code === code).status, "implemented");
  }
});

test("bloquea permanentemente la activación de pedidos, cocina e inventario de ingredientes", () => {
  for (const code of ["orders_basic","kitchen_kds","inventory_ingredient_ledger"]) {
    assert.throws(
      () => resolveBusinessModel({ industryCode: "crop_producer", enabledModules: [code] }),
      { code: "VERTICAL_DISABLED", status: 403 }
    );
    assert.throws(
      () => assertBusinessModelModule({ enabledModules: [code] }, code),
      { code: "VERTICAL_DISABLED", status: 404 }
    );
  }
});

test("rechaza estructuras de franquicia que aún no tienen reglas ni permisos", () => {
  assert.throws(
    () => resolveBusinessModel({ industryCode: "crop_producer", organizationStructure: "franchise" }),
    { code: "ORGANIZATION_STRUCTURE_NOT_IMPLEMENTED" }
  );
});

test("rechaza campos de configuración que no pertenecen al contrato versionado", () => {
  assert.throws(
    () => resolveBusinessModel({ industryCode: "crop_producer", settings: { arbitrarySql: "DROP TABLE" } }),
    { code: "UNKNOWN_MODEL_SETTING" }
  );
});

test("valida zona horaria, moneda, canales y modo de inventario", () => {
  assert.throws(() => resolveBusinessModel({ industryCode: "crop_producer", settings: { timeZone: "Not/AZone" } }), { code: "INVALID_TIME_ZONE" });
  assert.throws(() => resolveBusinessModel({ industryCode: "crop_producer", settings: { currencyCode: "mxn" } }), { code: "INVALID_CURRENCY" });
  assert.throws(() => resolveBusinessModel({ industryCode: "crop_producer", settings: { channels: ["wholesale","wholesale"] } }), { code: "INVALID_CHANNELS" });
  assert.throws(() => resolveBusinessModel({ industryCode: "crop_producer", settings: { inventoryMode: "ingredients" } }), { code: "INVALID_INVENTORY_MODE" });
});

test("el servidor permite módulos Agro solo cuando el perfil y los permisos los habilitan", () => {
  const profile = resolveBusinessModel({ industryCode: "crop_producer" });
  assert.equal(assertBusinessModelModule(profile, "agro_production"), true);
  assert.equal(assertBusinessModelModule(profile, "agro_marketplace"), true);
  assert.equal(assertBusinessModelModule(profile, "agro_traceability"), true);
  assert.throws(() => assertBusinessModelModule(profile, "procurement"), { code: "MODULE_NOT_ENABLED", status: 403 });
  const enabled = resolveBusinessModel({ industryCode: "supplier_distributor", enabledModules: ["b2b_network","procurement"] });
  assert.equal(assertBusinessModelModule(enabled, "b2b_network"), true);
  assert.throws(() => assertBusinessModelModule(enabled, "production_bom"), { code: "MODULE_NOT_IMPLEMENTED", status: 403 });
  assert.throws(() => assertBusinessModelModule(null, "agro_production"), { code: "BUSINESS_MODEL_NOT_CONFIGURED", status: 409 });
});

test("rechaza inventarios de mercancía o mixtos mientras sus ledgers siguen sin implementarse", () => {
  assert.throws(
    () => resolveBusinessModel({ industryCode: "supplier_distributor", settings: { inventoryMode: "goods" } }),
    { code: "INVENTORY_MODE_NOT_IMPLEMENTED", status: 403 }
  );
  assert.throws(
    () => resolveBusinessModel({ industryCode: "crop_producer", settings: { inventoryMode: "mixed" } }),
    { code: "INVENTORY_MODE_NOT_IMPLEMENTED", status: 403 }
  );
});

test("cooperatives and processors include lot handling and fulfillment capabilities", () => {
  for (const code of ["cooperative_aggregator","packing_processor"]) {
    const model=resolveBusinessModel({industryCode:code});
    for (const module of ["agro_production","agro_marketplace","agro_traceability","b2b_network","procurement","logistics_dispatch"]) {
      assert.ok(model.enabledModules.includes(module), code + " debe habilitar " + module);
    }
    assert.equal(model.settings.inventoryMode,"none");
  }
});
