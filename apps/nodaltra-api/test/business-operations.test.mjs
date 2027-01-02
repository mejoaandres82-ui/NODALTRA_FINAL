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

test("procurement enables supplier and purchase order forms only for managers with an active supplier", () => {
  const html = renderProcurementView({ suppliers: [{ supplierId: "supplier-1", displayName: "Proveedor", status: "active", paymentTermsDays: 0, defaultCurrency: "MXN" }], orders: [], canManage: true });
  assert.match(html, /id="supplier-form"/);
  assert.match(html, /id="purchase-order-form"/);
  assert.match(html, /La orden queda como borrador/);
});

test("procurement exposes maker and checker actions independently without granting issue or receive", () => {
  const order = { purchaseOrderId: "po-1", orderNumber: "PO-001", supplierName: "Proveedor", status: "submitted", currency: "MXN", totalMinor: 10000, lines: [] };
  const approver = renderProcurementView({
    suppliers: [], orders: [order], selectedOrder: order,
    canApproveOrder: true, canCreateOrder: false, canSubmitOrder: false,
    canIssueOrder: false, canCancelOrder: false, canReceiveOrder: false,
    canManageSuppliers: false
  });
  assert.match(approver, /data-po-transition="approve"/);
  assert.doesNotMatch(approver, /data-po-transition="order"/);
  assert.doesNotMatch(approver, /data-po-transition="cancel"/);
  assert.doesNotMatch(approver, /purchase-order-receive-form/);

  const preparer = renderProcurementView({
    suppliers: [{ supplierId: "supplier-1", displayName: "Proveedor", status: "active", paymentTermsDays: 0, defaultCurrency: "MXN" }],
    orders: [], canCreateOrder: true, canSubmitOrder: true, canApproveOrder: false,
    canIssueOrder: false, canCancelOrder: false, canReceiveOrder: false, canManageSuppliers: false
  });
  assert.match(preparer, /id="purchase-order-form"/);
  assert.doesNotMatch(preparer, /id="supplier-form"/);
  assert.doesNotMatch(preparer, /data-po-transition="approve"/);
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

test("logistics exposes the server-supported route and shipment exception transitions", () => {
  const html = renderLogisticsView({
    carriers: [],
    routes: [{ routeId: "route-2", routeCode: "RUTA-02", status: "in_progress", stopCount: 1 }],
    shipments: [{
      shipmentId: "shipment-2",
      recipientName: "Centro de acopio",
      address: { city: "Querétaro" },
      status: "in_transit",
      sourceType: "manual"
    }, {
      shipmentId: "shipment-b2b",
      recipientName: "Comprador Agro",
      address: { city: "San Juan del Río" },
      status: "ready",
      sourceType: "b2b_order"
    }],
    selectedRoute: { routeId: "route-2", routeCode: "RUTA-02", status: "in_progress" },
    stops: [{ stopId: "stop-2", sequence: 1, stopType: "dropoff", status: "pending", address: { city: "Querétaro" } }],
    canManage: true,
    canCarriers: true,
    canRoutes: true
  });
  assert.match(html, /data-stop-status="failed"/);
  assert.match(html, /data-stop-status="skipped"/);
  assert.match(html, /data-shipment-status="failed"/);
  assert.match(html, /data-shipment-status="returned"/);
  assert.match(html, /data-shipment-status="delivered"/);
  const b2bStart = html.indexOf("shipment-b2b");
  const b2bCard = html.slice(html.lastIndexOf("<article", b2bStart), html.indexOf("</article>", b2bStart));
  assert.doesNotMatch(b2bCard, /data-shipment-status="cancelled"/);
});

test("finance links payment records to purchase orders and B2B orders with participant-derived direction", () => {
  const html = renderFinanceView({
    payments: [],
    reconciliations: [],
    purchaseOrders: [{
      purchaseOrderId: "purchase-1",
      orderNumber: "OC-001",
      supplierName: "Proveedor Norte",
      totalMinor: 250000,
      currency: "MXN",
      status: "approved"
    }, {
      purchaseOrderId: "purchase-cancelled",
      orderNumber: "OC-002",
      supplierName: "Proveedor cancelado",
      totalMinor: 100000,
      currency: "MXN",
      status: "cancelled"
    }],
    marketplaceOrders: [{
      orderId: "b2b-buy-1",
      buyerTenantId: "tenant-current",
      sellerTenantId: "tenant-supplier",
      item: { title: "Maíz blanco" },
      totalMinor: 510000,
      currency: "MXN",
      status: "accepted"
    }, {
      orderId: "b2b-sell-1",
      buyerTenantId: "tenant-customer",
      sellerTenantId: "tenant-current",
      item: { title: "Frijol negro" },
      totalMinor: 180000,
      currency: "MXN",
      status: "accepted"
    }, {
      orderId: "b2b-rejected",
      buyerTenantId: "tenant-customer",
      sellerTenantId: "tenant-current",
      item: { title: "Pedido rechazado" },
      totalMinor: 90000,
      currency: "MXN",
      status: "rejected"
    }],
    currentTenantId: "tenant-current",
    canManage: true
  });
  assert.match(html, /value="purchase_order:purchase-1" data-direction="payable"/);
  assert.match(html, /value="b2b_order:b2b-buy-1" data-direction="payable"/);
  assert.match(html, /value="b2b_order:b2b-sell-1" data-direction="receivable"/);
  assert.doesNotMatch(html, /purchase_order:purchase-cancelled/);
  assert.doesNotMatch(html, /b2b_order:b2b-rejected/);
  assert.match(html, /id="payment-source"/);
  assert.match(html, /id="payment-direction"/);
  assert.match(html, /determina automáticamente/);
});


test("Agro storekeeper can receive only all-Agro purchase orders and must capture traceability", () => {
  const order = {
    purchaseOrderId: "po-agro", orderNumber: "PO-AGRO", supplierName: "Proveedor", status: "ordered",
    currency: "MXN", totalMinor: 10000,
    lines: [{
      lineId: "line-1", name: "Fertilizante", quantityOrdered: "10", quantityReceived: "0",
      purchaseUnit: "saco", agroInputItemId: "input-1", agroInputItemName: "NPK 18-46-00",
      requiresSupplierBatch: true, expiryRequired: true
    }]
  };
  const storekeeper = renderProcurementView({
    suppliers: [], orders: [order], selectedOrder: order,
    canCreateOrder: false, canSubmitOrder: false, canApproveOrder: false,
    canIssueOrder: false, canCancelOrder: false, canReceiveOrder: false,
    canReceiveAgroInputs: true, canManageSuppliers: false
  });
  assert.match(storekeeper, /id="purchase-order-receive-form"/);
  assert.match(storekeeper, /name="supplierLotCode" maxlength="120" required/);
  assert.match(storekeeper, /name="expiresOn" type="date" required/);
  assert.match(storekeeper, /name="inspectionStatus"/);
  assert.match(storekeeper, /name="certificateReference"/);

  const mixedOrder = { ...order, lines: [...order.lines, {
    lineId: "line-2", name: "Empaque genérico", quantityOrdered: "2", quantityReceived: "0",
    purchaseUnit: "caja", agroInputItemId: null, inventoryIngredientId: "ingredient-1"
  }] };
  const mixed = renderProcurementView({
    suppliers: [], orders: [mixedOrder], selectedOrder: mixedOrder,
    canReceiveOrder: false, canReceiveAgroInputs: true,
    canManageSuppliers: false
  });
  assert.doesNotMatch(mixed, /id="purchase-order-receive-form"/);
});
