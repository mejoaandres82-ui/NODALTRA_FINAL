import test from "node:test";
import assert from "node:assert/strict";
import {
  renderProcurementView,
  renderLogisticsView,
  renderFinanceView
} from "../src/business-operations.mjs";

test("procurement escapes supplier-provided text and hides write actions in read-only mode", () => {
  const html = renderProcurementView({
    suppliers: [{
      supplierId: "supplier-1",
      displayName: "<img src=x onerror=alert(1)>",
      legalName: null,
      status: "active",
      paymentTermsDays: 0,
      defaultCurrency: "MXN"
    }],
    orders: [],
    canManage: false
  });
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.doesNotMatch(html, /id="supplier-form"/);
  assert.doesNotMatch(html, /id="purchase-order-form"/);
});

test("procurement enables supplier and purchase order forms only for managers", () => {
  const html = renderProcurementView({ suppliers: [], orders: [], canManage: true });
  assert.match(html, /id="supplier-form"/);
  assert.match(html, /id="purchase-order-form"/);
  assert.match(html, /La orden queda como borrador/);
});

test("logistics shows dispatch controls only for manageable planned routes with stops", () => {
  const data = {
    carriers: [],
    routes: [{ routeId: "route-1", routeCode: "RUTA-01", status: "planned", stopCount: 1 }],
    shipments: [],
    selectedRoute: { routeId: "route-1", routeCode: "RUTA-01", status: "planned" },
    stops: [],
    canManage: true,
    canCarriers: false,
    canRoutes: true
  };
  const html = renderLogisticsView(data);
  assert.match(html, /data-route-dispatch="route-1"/);
  const readOnly = renderLogisticsView({ ...data, canManage: false });
  assert.doesNotMatch(readOnly, /data-route-dispatch=/);
});

test("finance makes manual recording explicit and omits settlement actions for read-only users", () => {
  const html = renderFinanceView({
    payments: [{ paymentId: "payment-1", direction: "payable", amountMinor: 10000, currency: "MXN", method: "bank_transfer", status: "pending", sourceType: "manual" }],
    reconciliations: [],
    canManage: false
  });
  assert.match(html, /no se ejecutan transferencias/);
  assert.doesNotMatch(html, /data-payment-status=/);
});

