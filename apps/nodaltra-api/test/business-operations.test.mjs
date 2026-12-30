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


test("procurement links supplier SKUs to Agro inputs and freezes the selected input context",()=>{
 const html=renderProcurementView({
  suppliers:[{supplierId:"supplier-1",displayName:"Forrajes del Bajío",status:"active",defaultCurrency:"MXN",paymentTermsDays:15}],
  supplierItems:[{supplierItemId:"sku-1",supplierId:"supplier-1",supplierName:"Forrajes del Bajío",name:"Alfalfa en paca",baseUnit:"kg",purchaseUnit:"sack",unitPriceMinor:50000,currency:"MXN",status:"active"}],
  agroInputItems:[{inputItemId:"input-1",name:"Alfalfa",inputCategory:"feed",baseUnit:"kg",status:"active"}],
  orders:[],canManage:true,canManageAgroLinks:true
 });
 assert.match(html,/id="agro-supplier-item-form"/);
 assert.match(html,/name="agroInputItemId"/);
 assert.match(html,/name="inventoryQuantityPerPurchaseUnit"/);
 assert.match(html,/id="purchase-order-supplier-item"/);
 assert.match(html,/data-supplier-id="supplier-1"/);
 assert.match(html,/SKU del proveedor/);
 assert.match(html,/factor de compra congelado/);
});

test("Agro storekeeper can receive a scoped input order without supplier or purchase-order write privileges",()=>{
 const html=renderProcurementView({
  suppliers:[],
  supplierItems:[],
  agroInputItems:[],
  orders:[{purchaseOrderId:"po-1",orderNumber:"PO-AGRO-001",supplierName:"Proveedor Agro",status:"ordered",totalMinor:150000,currency:"MXN"}],
  selectedOrder:{
   purchaseOrderId:"po-1",orderNumber:"PO-AGRO-001",supplierName:"Proveedor Agro",
   status:"ordered",currency:"MXN",totalMinor:150000,
   lines:[{
    lineId:"line-1",name:"Alfalfa",sku:"ALF-25",quantityOrdered:"3",quantityReceived:"0",
    purchaseUnit:"sack",agroInputItemId:"input-1",agroInputBaseUnit:"kg",
    agroInputConversionFactor:"25",requiresSupplierBatch:true,expiryRequired:true
   }]
  },
  canManage:false,canManageAgroLinks:false,canCreateOrder:false,canSubmitOrder:false,
  canApproveOrder:false,canIssueOrder:false,canCancelOrder:false,canReceiveOrder:true,
  canManageSuppliers:false
 });
 assert.match(html,/id="purchase-order-receive-form"/);
 assert.match(html,/name="supplierLotCode"[^>]*required/);
 assert.match(html,/name="expiresOn"[^>]*required/);
 assert.match(html,/name="inspectionStatus"/);
 assert.match(html,/name="storageArea"/);
 assert.doesNotMatch(html,/id="purchase-order-form"/);
 assert.doesNotMatch(html,/id="supplier-form"/);
 assert.doesNotMatch(html,/id="agro-supplier-item-form"/);
 assert.doesNotMatch(html,/data-po-transition=/);
});
