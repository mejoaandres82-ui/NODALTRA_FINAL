import test from "node:test";
import assert from "node:assert/strict";
import { resolveBusinessModel } from "../src/index.mjs";

test("owner can explicitly enable implemented optional modules for an Agro producer", () => {
  const profile = resolveBusinessModel({
    industryCode: "crop_producer",
    organizationStructure: "single_location",
    enabledModules: ["procurement", "carrier_network", "finance_cash_payments"],
    settings: {
      currencyCode: "MXN",
      timeZone: "America/Mexico_City",
      channels: ["wholesale"],
      inventoryMode: "none"
    }
  });

  for (const moduleCode of [
    "procurement",
    "carrier_network",
    "finance_cash_payments",
    "agro_production",
    "agro_marketplace",
    "agro_traceability"
  ]) {
    assert.ok(profile.enabledModules.includes(moduleCode), moduleCode + " must be enabled");
  }
});

test("non-procurement optional modules remain off until explicitly requested", () => {
  const profile = resolveBusinessModel({
    industryCode: "crop_producer",
    organizationStructure: "single_location"
  });
  assert.equal(profile.enabledModules.includes("finance_cash_payments"), false);
  assert.equal(profile.enabledModules.includes("procurement"), true);
});

test("planned or excluded vertical modules cannot be enabled through the profile UI contract", () => {
  assert.throws(
    () => resolveBusinessModel({
      industryCode: "crop_producer",
      organizationStructure: "single_location",
      enabledModules: ["analytics_advanced"]
    }),
    { code: "MODULE_NOT_IMPLEMENTED" }
  );
  assert.throws(
    () => resolveBusinessModel({
      industryCode: "crop_producer",
      organizationStructure: "single_location",
      enabledModules: ["kitchen_kds"]
    }),
    { code: "VERTICAL_DISABLED" }
  );
});

