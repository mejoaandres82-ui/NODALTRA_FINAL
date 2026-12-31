import test from "node:test";
import assert from "node:assert/strict";
import {
  operatingSystemTemplates,
  parseOperatingCsvHeaders,
  renderOperatingCsvColumnMapping,
  renderOperatingSystemsPage
} from "../src/operating-system-workspace.mjs";

test("operating system templates are role-specific and expose distinct real pathways and metrics", () => {
  const expected = {
    producer:["production_to_sale","saleable_share_pct"],
    buyer:["demand_to_receipt","supplier_fill_rate_pct"],
    supplier:["quote_to_delivery","otif_pct"],
    carrier:["dispatch_to_delivery","otif_pct"],
    warehouse:["receiving_to_dispatch","shrink_rate_pct"]
  };
  for (const [role,[pathwayId,metricId]] of Object.entries(expected)) {
    const template = operatingSystemTemplates[role];
    assert.equal(template.pathwayId,pathwayId);
    assert.equal(template.metricId,metricId);
    assert.ok(template.pathwayName.length > 20);
    assert.ok(template.controlRequirement.length > 40);
  }
  assert.notEqual(operatingSystemTemplates.producer.pathwayId,operatingSystemTemplates.buyer.pathwayId);
  assert.notEqual(operatingSystemTemplates.supplier.metricId,operatingSystemTemplates.warehouse.metricId);
});

test("CSV mapping preview handles quoted headers and maps each pathway metric to a source column", () => {
  const headers = parseOperatingCsvHeaders('"Fecha de registro",Producto,"Merma, %"\n');
  assert.deepEqual(headers,["Fecha de registro","Producto","Merma, %"]);
  const baseline = {
    pathways:[{
      pathwayId:"production_to_sale",
      metrics:[{metricId:"saleable_share_pct",unit:"%"}]
    }]
  };
  const preview = renderOperatingCsvColumnMapping(headers,baseline,"production_to_sale");
  assert.match(preview,/name="observedAtColumn"/);
  assert.match(preview,/name="metricColumn__saleable_share_pct"/);
  assert.match(preview,/Fecha de registro/);
  assert.match(preview,/Merma, %/);
});

test("operating systems page renders an owner review action only for an owner-pending baseline", () => {
  const baseline = {
    baselineId:"operating_system_baseline",version:1,status:"owner_review_pending",
    businessProfile:{organizationType:"producer"},
    systems:[],pathways:[]
  };
  const html = renderOperatingSystemsPage({
    baselines:[baseline],selectedBaselineId:baseline.baselineId,
    canManage:true,canWrite:false
  });
  assert.match(html,/data-os-approve="operating_system_baseline"/);
  assert.match(html,/Sistemas operativos/);
});

test("readiness status presentation distinguishes warning and danger from neutral states", () => {
  const html = renderOperatingSystemsPage({
    baselines:[{
      baselineId:"operating_system_baseline",version:1,status:"approved",
      businessProfile:{organizationType:"producer"},systems:[],pathways:[]
    }],
    selectedBaselineId:"operating_system_baseline",
    readiness:{status:"monitoring_degraded",reasons:["Fuente obsoleta"],observationCount:3},
    canManage:false
  });
  assert.match(html,/os-tone-danger/);
  assert.match(html,/Monitoreo degradado/);
});
