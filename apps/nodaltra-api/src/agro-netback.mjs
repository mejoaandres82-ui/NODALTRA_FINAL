/**
 * Deterministic netback and break-even preflight for a single Agro output lot.
 * It never treats wholesale quotes as farm-gate prices or missing costs as zero.
 */
import { normalizeAgroCostEvidence } from "./agro-costs.mjs";
import { compareAgroCommercialSpecifications } from "./agro-product-specs.mjs";

const COST_CODES = Object.freeze([
  "seed","fertilizer","crop_protection","feed","veterinary","medicine","breeding",
  "labor","family_labor","water","energy","fuel","machinery_rental",
  "machinery_depreciation","land_rent","land_opportunity","harvesting",
  "packaging","sorting","storage","cold_storage","transport","commission",
  "insurance","maintenance","financing","administration","other"
]);
const MAX_MARGIN_BPS = 9000;

function scaled(value) {
  const [whole,fraction=""] = String(value).split(".");
  if (!/^\d+$/.test(whole) || !/^\d{0,6}$/.test(fraction)) throw new TypeError("Cantidad decimal inválida.");
  return BigInt(whole)*1000000n+BigInt((fraction+"000000").slice(0,6));
}
function fixed(value,scale=6) {
  const negative=value<0n,abs=negative?-value:value,base=10n**BigInt(scale);
  const whole=abs/base, fraction=(abs%base).toString().padStart(scale,"0");
  return (negative?"-":"")+whole.toString()+"."+fraction;
}
function unitMajorPrice(amountMinor,quantity) {
  const qty=scaled(quantity);
  if(qty<=0n)throw new TypeError("La cantidad comercializable debe ser positiva.");
  // NODALTRA cost amounts use two-digit minor units (e.g. centavos for MXN).
  return fixed((BigInt(amountMinor)*10000n*1000000n+qty/2n)/qty,6);
}
function targetPrice(unitCostMajor,targetMarginBps) {
  const [whole,fraction=""]=String(unitCostMajor).split(".");
  const unitMicros=BigInt(whole)*1000000n+BigInt((fraction+"000000").slice(0,6));
  const denominator=10000n-BigInt(targetMarginBps);
  return fixed((unitMicros*10000n+denominator-1n)/denominator,6);
}

export function calculateAgroUnitCost(amountMinor,commercializableQuantity) {
  if(!/^[0-9]+$/.test(String(amountMinor))||BigInt(amountMinor)<0n)throw new TypeError("amountMinor debe ser entero no negativo.");
  return unitMajorPrice(String(amountMinor),commercializableQuantity);
}
export function calculateAgroTargetPrice(unitCostMajor,targetMarginBps) {
  if(!Number.isInteger(targetMarginBps)||targetMarginBps<100||targetMarginBps>MAX_MARGIN_BPS)
    throw new TypeError("targetMarginBps debe estar entre 100 y 9000.");
  return targetPrice(unitCostMajor,targetMarginBps);
}

async function loadNetbackCommercialSchema(client,schemaCode,schemaVersion){
 const schema=await client.query(
  "SELECT schema_code AS \"schemaCode\",schema_version AS \"schemaVersion\",product_category AS \"productCategory\",product_code AS \"productCode\",schema_name AS \"schemaName\",schema_status AS \"schemaStatus\" FROM public.nodaltra_agro_ref_product_spec_schemas WHERE schema_code=$1 AND schema_version=$2",
  [schemaCode,schemaVersion]
 );
 if(!schema.rowCount||schema.rows[0].schemaStatus!=="active")return null;
 const dimensions=await client.query(
  "SELECT d.dimension_code AS \"dimensionCode\",d.display_name AS \"displayName\",d.value_mode AS \"valueMode\",d.unit_code AS \"unitCode\",d.comparison_rule AS \"comparisonRule\",d.required_for_comparability AS \"requiredForComparability\",d.tolerance::text AS tolerance,d.minimum_value::text AS \"minimumValue\",d.maximum_value::text AS \"maximumValue\",COALESCE((SELECT jsonb_agg(jsonb_build_object('valueCode',v.value_code,'valueNamespace',v.value_namespace,'displayLabel',v.display_label) ORDER BY v.display_order,v.value_code) FROM public.nodaltra_agro_ref_product_spec_values v WHERE v.schema_code=d.schema_code AND v.schema_version=d.schema_version AND v.dimension_code=d.dimension_code),'[]'::jsonb) AS values FROM public.nodaltra_agro_ref_product_spec_dimensions d WHERE d.schema_code=$1 AND d.schema_version=$2 ORDER BY d.display_order,d.dimension_code",
  [schemaCode,schemaVersion]
 );
 return {...schema.rows[0],dimensions:dimensions.rows};
}

function dayDistance(earlier,later) {
  const a=new Date(String(earlier).slice(0,10)+"T00:00:00Z").getTime();
  const b=new Date(String(later).slice(0,10)+"T00:00:00Z").getTime();
  return Math.floor((b-a)/86400000);
}

export async function readAgroLotNetback(client,{tenantId,locationId,productionLotId,targetMarginBps=null,now=new Date()}={}) {
  if(!client||typeof client.query!=="function")throw new TypeError("Se requiere un cliente PostgreSQL.");
  if(!tenantId||!locationId||!productionLotId)throw new TypeError("Se requiere scope y productionLotId.");
  if(targetMarginBps!==null&&(!Number.isInteger(targetMarginBps)||targetMarginBps<100||targetMarginBps>MAX_MARGIN_BPS))
    throw new TypeError("targetMarginBps debe estar entre 100 y 9000.");

  const lotResult=await client.query(
    "SELECT production_lot_id AS \"productionLotId\",production_unit_id AS \"productionUnitId\",production_cycle_id AS \"productionCycleId\",lot_code AS \"lotCode\",product_category AS \"productCategory\",product_code AS \"productCode\",product_name AS \"productName\",quantity_produced::text AS \"quantityProduced\",quantity_lost::text AS \"quantityLost\",quantity_unit AS \"quantityUnit\",quality_status AS \"qualityStatus\",currency,state_code AS \"stateCode\",municipality_code AS \"municipalityCode\",municipality_name AS \"municipalityName\",produced_on AS \"producedOn\",harvest_on AS \"harvestOn\",status FROM public.nodaltra_agro_lots WHERE tenant_id=$1 AND location_id=$2 AND production_lot_id=$3",
    [tenantId,locationId,productionLotId]
  );
  if(!lotResult.rowCount) {
    const error=new Error("El lote de producción no existe en esta sucursal.");
    error.code="AGRO_OUTPUT_LOT_NOT_FOUND";error.status=404;throw error;
  }
  const lot=lotResult.rows[0];
  const commercializable=scaled(lot.quantityProduced)-scaled(lot.quantityLost);
  const output={
    ok:true,modelVersion:"agro-netback-v1.0.0",generatedAt:now.toISOString(),
    productionLot:lot,costCoverage:null,costBasis:null,priceFloor:null,targetMarginScenario:null,
    realizedSales:[],marketReference:null,decisionStatus:"blocked",blockers:[],
    interpretation:[
      "El precio piso se calcula desde costos reales asignados y una atestación explícita de cobertura; no se extrapolan costos faltantes.",
      "El efectivo recibido por unidad solo se confirma cuando el volumen fue entregado y los cobros están liquidados y conciliados.",
      "Una cotización mayorista normalizada por kg es contexto de mercado, no precio recibido en origen."
    ]
  };
  if(commercializable<=0n) {
    output.blockers.push({code:"NO_COMMERCIALIZABLE_OUTPUT",message:"El lote no tiene producción comercializable positiva después de mermas registradas."});
    return output;
  }

  const coverageResult=await client.query(
    "SELECT attestation_id AS \"attestationId\",coverage_status AS \"coverageStatus\",cost_scope AS \"costScope\",period_start AS \"periodStart\",period_end AS \"periodEnd\",included_cost_codes AS \"includedCostCodes\",excluded_cost_codes AS \"excludedCostCodes\",note,evidence,created_at AS \"createdAt\" FROM public.nodaltra_agro_cost_coverage_attestations WHERE tenant_id=$1 AND location_id=$2 AND production_lot_id=$3 ORDER BY created_at DESC,attestation_id DESC LIMIT 1",
    [tenantId,locationId,productionLotId]
  );
  if(coverageResult.rowCount)output.costCoverage=coverageResult.rows[0];
  const coverage=coverageResult.rows[0]??null;
  if(!coverage||coverage.coverageStatus!=="complete") {
    output.blockers.push({code:"COST_COVERAGE_NOT_ATTESTED",message:"El propietario o gerente debe declarar que los costos del periodo están completos y clasificar cada concepto como incluido o no aplicable."});
  }

  const costResult=await client.query(
    "SELECT e.currency,COALESCE(sum(a.allocated_amount_minor-COALESCE(rev.amount_minor,0)),0)::text AS \"netAllocatedMinor\",count(DISTINCT e.cost_entry_id)::integer AS \"costEntryCount\",min(e.incurred_at::date) AS \"firstCostDate\",max(e.incurred_at::date) AS \"lastCostDate\",array_agg(DISTINCT e.cost_code ORDER BY e.cost_code) AS \"costCodes\",array_agg(DISTINCT e.recognition_basis ORDER BY e.recognition_basis) AS \"recognitionBases\" FROM public.nodaltra_agro_cost_allocations a JOIN public.nodaltra_agro_cost_entries e ON e.tenant_id=a.tenant_id AND e.location_id=a.location_id AND e.cost_entry_id=a.cost_entry_id LEFT JOIN LATERAL (SELECT COALESCE(sum(x.allocated_amount_minor),0)::bigint AS amount_minor FROM public.nodaltra_agro_cost_allocations x WHERE x.tenant_id=a.tenant_id AND x.location_id=a.location_id AND x.reversal_of_allocation_id=a.allocation_id AND x.allocation_type='reversal') rev ON true WHERE a.tenant_id=$1 AND a.location_id=$2 AND a.target_type='production_lot' AND a.production_lot_id=$3 AND a.allocation_type='allocation' AND e.entry_type='cost' AND e.record_basis='actual' GROUP BY e.currency",
    [tenantId,locationId,productionLotId]
  );
  output.costBasis={
    costEntryCount:costResult.rows.reduce((sum,row)=>sum+row.costEntryCount,0),
    netAllocatedMinorByCurrency:costResult.rows.map(row=>({
      currency:row.currency,amountMinor:row.netAllocatedMinor,costCodes:row.costCodes,
      firstCostDate:row.firstCostDate,lastCostDate:row.lastCostDate
    }))
  };
  if(!costResult.rowCount||costResult.rows.every(row=>BigInt(row.netAllocatedMinor)<=0n))
    output.blockers.push({code:"NO_ACTUAL_COST_ALLOCATED_TO_LOT",message:"No existen costos reales netos asignados directamente a este lote."});
  if(costResult.rows.length>1)
    output.blockers.push({code:"MIXED_COST_CURRENCIES",message:"El lote tiene costos en varias monedas; no se suman ni convierten automáticamente."});
  if(coverage&&coverage.coverageStatus==="complete"){
    const included=new Set(coverage.includedCostCodes||[]),excluded=new Set(coverage.excludedCostCodes||[]);
    const captured=[...new Set(costResult.rows.flatMap(row=>row.costCodes||[]))];
    const excludedCaptured=captured.filter(code=>excluded.has(code));
    const unclassified=captured.filter(code=>!included.has(code)&&!excluded.has(code));
    if(excludedCaptured.length)
      output.blockers.push({code:"ATTESTATION_EXCLUDES_CAPTURED_COSTS",message:"La declaración excluye conceptos que sí tienen costos reales asignados: "+excludedCaptured.join(", ")+". Revisa la declaración y los costos."});
    if(unclassified.length)
      output.blockers.push({code:"UNCLASSIFIED_CAPTURED_COST_CODES",message:"Hay costos reales sin clasificar en la atestación: "+unclassified.join(", ")+". Actualiza el alcance antes del cálculo."});
    const recognitionBases=new Set(costResult.rows.flatMap(row=>row.recognitionBases||[]));
    if(coverage.costScope==="cash_operating"&&["capital_service","imputed_labor","opportunity_cost"].some(code=>recognitionBases.has(code)))
      output.blockers.push({code:"NONCASH_RECOGNITION_IN_CASH_SCOPE",message:"Hay costos imputados o de oportunidad asignados al lote. Separa la base de caja de la base económica antes de calcular."});
  }
  const parentCostResult=await client.query(
    "SELECT a.target_type,count(DISTINCT a.cost_entry_id)::integer AS cost_entry_count,COALESCE(sum(a.allocated_amount_minor-COALESCE(rev.amount_minor,0)),0)::text AS allocated_minor FROM public.nodaltra_agro_cost_allocations a JOIN public.nodaltra_agro_cost_entries e ON e.tenant_id=a.tenant_id AND e.location_id=a.location_id AND e.cost_entry_id=a.cost_entry_id LEFT JOIN LATERAL (SELECT COALESCE(sum(x.allocated_amount_minor),0)::bigint AS amount_minor FROM public.nodaltra_agro_cost_allocations x WHERE x.tenant_id=a.tenant_id AND x.location_id=a.location_id AND x.reversal_of_allocation_id=a.allocation_id AND x.allocation_type='reversal') rev ON true WHERE a.tenant_id=$1 AND a.location_id=$2 AND e.entry_type='cost' AND e.record_basis='actual' AND ($5::date IS NULL OR e.incurred_at::date>=$5::date) AND ($6::date IS NULL OR e.incurred_at::date<=$6::date) AND a.allocation_type='allocation' AND ((a.target_type='production_cycle' AND a.production_cycle_id=$3::uuid) OR (a.target_type='production_unit' AND a.production_unit_id=$4::uuid)) GROUP BY a.target_type HAVING sum(a.allocated_amount_minor-COALESCE(rev.amount_minor,0))>0",
    [tenantId,locationId,lot.productionCycleId,lot.productionUnitId,coverage?.periodStart??null,coverage?.periodEnd??null]
  );  if(parentCostResult.rowCount)
    output.blockers.push({code:"PARENT_COSTS_NOT_ALLOCATED_TO_LOT",message:"Hay costos reales asignados al ciclo o unidad productiva, no directamente al lote. Distribúyelos con un driver medido y una asignación auditable antes de fijar precio."});
  if(costResult.rows.length===1&&costResult.rows[0].currency.trim()!==lot.currency.trim())
    output.blockers.push({code:"COST_OUTPUT_CURRENCY_MISMATCH",message:"La moneda del costo no coincide con la moneda configurada para el lote; se requiere conversión FX explícita."});
  if(coverage&&coverage.coverageStatus==="complete"&&costResult.rows.length===1) {
    const cost=costResult.rows[0];
    if(cost.firstCostDate<coverage.periodStart||cost.lastCostDate>coverage.periodEnd)
      output.blockers.push({code:"COST_COVERAGE_PERIOD_MISMATCH",message:"La atestación no cubre todas las fechas de costo registradas en el lote."});
  }

  const salesResult=await client.query(
    "SELECT o.order_id AS \"orderId\",o.status AS \"orderStatus\",o.quantity::text AS \"orderedQuantity\",o.total_minor::text AS \"contractTotalMinor\",o.currency,count(DISTINCT ol.line_id)::integer AS \"orderLineCount\",min(ol.unit) AS \"orderUnit\",COALESCE(sum(CASE WHEN f.status='delivered' THEN f.quantity ELSE 0 END),0)::text AS \"deliveredQuantity\",count(f.fulfillment_id)::integer AS \"fulfillmentCount\" FROM public.nodaltra_agro_fulfillments f JOIN public.nodaltra_b2b_orders o ON o.buyer_tenant_id=f.buyer_tenant_id AND o.buyer_location_id=f.buyer_location_id AND o.order_id=f.order_id AND o.seller_tenant_id=f.seller_tenant_id AND o.seller_location_id=f.seller_location_id JOIN public.nodaltra_b2b_order_lines ol ON ol.buyer_tenant_id=o.buyer_tenant_id AND ol.buyer_location_id=o.buyer_location_id AND ol.order_id=o.order_id WHERE f.seller_tenant_id=$1 AND f.seller_location_id=$2 AND f.production_lot_id=$3 GROUP BY o.order_id,o.status,o.quantity,o.total_minor,o.currency ORDER BY max(o.created_at) DESC",
    [tenantId,locationId,productionLotId]
  );
  for(const order of salesResult.rows) {
    const fulfillmentResult=await client.query(
      "SELECT fulfillment_id AS \"fulfillmentId\",production_lot_id AS \"productionLotId\",quantity::text AS quantity,quantity_unit AS \"quantityUnit\",status FROM public.nodaltra_agro_fulfillments WHERE seller_tenant_id=$1 AND seller_location_id=$2 AND order_id=$3 ORDER BY created_at,fulfillment_id",
      [tenantId,locationId,order.orderId]
    );
    const settlementResult=await client.query(
      "SELECT h.settlement_id AS \"settlementId\",h.statement_reference AS \"statementReference\",h.issued_on AS \"issuedOn\",h.currency,h.production_lot_id AS \"productionLotId\",h.expected_fulfillment_count AS \"expectedFulfillmentCount\",h.expected_quantity::text AS \"expectedQuantity\",h.expected_gross_minor::text AS \"expectedGrossMinor\",count(l.line_id)::integer AS \"lineCount\",COALESCE(sum(l.quantity_settled),0)::text AS \"settledQuantity\",COALESCE(sum(l.gross_amount_minor),0)::text AS \"grossAmountMinor\",COALESCE(sum(l.discount_minor),0)::text AS \"discountMinor\",COALESCE(sum(l.returns_minor),0)::text AS \"returnsMinor\",COALESCE(sum(l.rebate_minor),0)::text AS \"rebateMinor\",COALESCE(sum(l.withholding_minor),0)::text AS \"withholdingMinor\",COALESCE(sum(l.tax_withheld_minor),0)::text AS \"taxWithheldMinor\",COALESCE(sum(l.penalty_minor),0)::text AS \"penaltyMinor\",COALESCE(sum(l.commission_minor),0)::text AS \"commissionMinor\",COALESCE(sum(l.freight_minor),0)::text AS \"freightMinor\",COALESCE(sum(l.other_deduction_minor),0)::text AS \"otherDeductionMinor\",COALESCE(sum(l.net_payable_minor),0)::text AS \"netPayableMinor\",COALESCE(jsonb_agg(jsonb_build_object('fulfillmentId',l.fulfillment_id,'productionLotId',l.production_lot_id,'quantity',l.quantity_settled::text,'quantityUnit',l.quantity_unit,'grossAmountMinor',l.gross_amount_minor::text,'discountMinor',l.discount_minor::text,'returnsMinor',l.returns_minor::text,'rebateMinor',l.rebate_minor::text,'withholdingMinor',l.withholding_minor::text,'taxWithheldMinor',l.tax_withheld_minor::text,'penaltyMinor',l.penalty_minor::text,'commissionMinor',l.commission_minor::text,'freightMinor',l.freight_minor::text,'otherDeductionMinor',l.other_deduction_minor::text,'netPayableMinor',l.net_payable_minor::text) ORDER BY l.fulfillment_id) FILTER(WHERE l.line_id IS NOT NULL),'[]'::jsonb) AS lines FROM public.nodaltra_agro_b2b_settlements h LEFT JOIN public.nodaltra_agro_b2b_settlement_lines l ON l.tenant_id=h.tenant_id AND l.location_id=h.location_id AND l.settlement_id=h.settlement_id WHERE h.tenant_id=$1 AND h.location_id=$2 AND h.order_id=$3 AND h.production_lot_id=$4 GROUP BY h.settlement_id,h.statement_reference,h.issued_on,h.currency,h.production_lot_id,h.expected_fulfillment_count,h.expected_quantity,h.expected_gross_minor",
      [tenantId,locationId,order.orderId,productionLotId]
    );
    const statement=settlementResult.rows[0]??null;
    const settlementComplete=Boolean(statement&&Number(statement.lineCount)===Number(statement.expectedFulfillmentCount)&&scaled(statement.settledQuantity)===scaled(statement.expectedQuantity)&&BigInt(statement.grossAmountMinor)===BigInt(statement.expectedGrossMinor));
    const settlement=statement?{
      settlementId:statement.settlementId,statementReference:statement.statementReference,issuedOn:statement.issuedOn,
      currency:statement.currency,productionLotId:statement.productionLotId,expectedFulfillmentCount:statement.expectedFulfillmentCount,
      grossAmountMinor:statement.grossAmountMinor,
      totalDeductionsMinor:String(BigInt(statement.discountMinor)+BigInt(statement.returnsMinor)+BigInt(statement.rebateMinor)+BigInt(statement.withholdingMinor)+BigInt(statement.taxWithheldMinor)+BigInt(statement.penaltyMinor)+BigInt(statement.commissionMinor)+BigInt(statement.freightMinor)+BigInt(statement.otherDeductionMinor)),
      deductions:{discountMinor:statement.discountMinor,returnsMinor:statement.returnsMinor,rebateMinor:statement.rebateMinor,withholdingMinor:statement.withholdingMinor,taxWithheldMinor:statement.taxWithheldMinor,penaltyMinor:statement.penaltyMinor,commissionMinor:statement.commissionMinor,freightMinor:statement.freightMinor,otherDeductionMinor:statement.otherDeductionMinor},
      netPayableMinor:statement.netPayableMinor,lines:statement.lines,complete:settlementComplete
    }:null;
    const payment=await client.query(
      "SELECT count(*)::integer AS \"paymentCount\",count(*) FILTER (WHERE p.status='settled')::integer AS \"settledPaymentCount\",count(*) FILTER (WHERE p.status='settled' AND EXISTS (SELECT 1 FROM public.nodaltra_reconciliation_lines rl JOIN public.nodaltra_reconciliation_batches rb ON rb.tenant_id=rl.tenant_id AND rb.location_id=rl.location_id AND rb.batch_id=rl.batch_id WHERE rl.tenant_id=p.tenant_id AND rl.location_id=p.location_id AND rl.payment_id=p.payment_id AND rl.match_status='matched' AND rb.status='reconciled' AND rb.currency=p.currency AND rl.currency=p.currency AND rl.statement_amount_minor=p.amount_minor AND rl.payment_amount_minor=p.amount_minor))::integer AS \"matchedSettledPaymentCount\",COALESCE(sum(p.amount_minor) FILTER (WHERE p.status='settled'),0)::text AS \"settledAmountMinor\",COALESCE(sum(p.amount_minor) FILTER (WHERE p.status='settled' AND EXISTS (SELECT 1 FROM public.nodaltra_reconciliation_lines rl JOIN public.nodaltra_reconciliation_batches rb ON rb.tenant_id=rl.tenant_id AND rb.location_id=rl.location_id AND rb.batch_id=rl.batch_id WHERE rl.tenant_id=p.tenant_id AND rl.location_id=p.location_id AND rl.payment_id=p.payment_id AND rl.match_status='matched' AND rb.status='reconciled' AND rb.currency=p.currency AND rl.currency=p.currency AND rl.statement_amount_minor=p.amount_minor AND rl.payment_amount_minor=p.amount_minor)),0)::text AS \"reconciledAmountMinor\" FROM public.nodaltra_payment_records p WHERE p.tenant_id=$1 AND p.location_id=$2 AND p.direction='receivable' AND p.source_type='b2b_order' AND p.source_id=$3::uuid",
      [tenantId,locationId,order.orderId]
    );
    const p=payment.rows[0];
    const fullDelivery=order.orderLineCount===1&&order.orderUnit===lot.quantityUnit&&scaled(order.deliveredQuantity)===scaled(order.orderedQuantity)&&fulfillmentResult.rows.length===Number(order.fulfillmentCount)&&fulfillmentResult.rows.length>0&&fulfillmentResult.rows.every(row=>row.status==="delivered"&&row.quantityUnit===lot.quantityUnit&&row.productionLotId===productionLotId);
    const fullyReconciled=Boolean(fullDelivery&&settlementComplete&&Number(p.paymentCount)>0&&p.paymentCount===p.settledPaymentCount&&p.paymentCount===p.matchedSettledPaymentCount&&BigInt(p.reconciledAmountMinor)===BigInt(statement.netPayableMinor));
    const cashPrice=fullyReconciled?unitMajorPrice(p.reconciledAmountMinor,order.deliveredQuantity):null;
    const netSettlementPrice=fullDelivery&&settlementComplete?unitMajorPrice(statement.netPayableMinor,statement.settledQuantity):null;
    output.realizedSales.push({
      orderId:order.orderId,orderStatus:order.orderStatus,orderedQuantity:order.orderedQuantity,deliveredQuantity:order.deliveredQuantity,
      quantityUnit:order.orderUnit,contractTotalMinor:order.contractTotalMinor,currency:order.currency,
      settledAmountMinor:p.settledAmountMinor,reconciledAmountMinor:p.reconciledAmountMinor,fullyDelivered:fullDelivery,
      fullySettledAndReconciled:fullyReconciled,settlement,settlementStatus:!settlement?"missing":!settlementComplete?"incomplete":"complete",
      netSettlementPerDeliveredUnit:netSettlementPrice,cashReceivedPerDeliveredUnit:cashPrice,fulfillments:fulfillmentResult.rows,
      readiness:!fullDelivery?"delivery_incomplete":!settlement?"settlement_statement_missing":!settlementComplete?"settlement_incomplete":!fullyReconciled?"settlement_not_fully_reconciled":"verified_net_settlement"
    });
  }

  if(lot.quantityUnit==="kg"&&lot.productCode) {
    const quote=await client.query(
      "SELECT q.quote_id AS \"quoteId\",q.source_code AS \"sourceCode\",s.source_name AS \"sourceName\",s.authority,q.observed_on AS \"observedOn\",q.market_code AS \"marketCode\",q.market_name AS \"marketName\",q.origin,q.quality_grade AS \"qualityGrade\",q.presentation,q.normalized_min_per_kg::text AS \"normalizedMinPerKg\",q.normalized_max_per_kg::text AS \"normalizedMaxPerKg\",q.normalized_mode_per_kg::text AS \"normalizedModePerKg\",q.currency_code AS currency,q.normalization_method AS \"normalizationMethod\",q.source_url AS \"sourceUrl\",q.notes FROM public.nodaltra_agro_ref_market_quotes q JOIN public.nodaltra_agro_ref_sources s USING(source_code) WHERE q.state_code=$1 AND q.product_code=$2 AND q.currency_code=$3 AND q.normalized_mode_per_kg IS NOT NULL ORDER BY q.observed_on DESC,q.imported_at DESC LIMIT 5",
      [lot.stateCode,lot.productCode,lot.currency]
    );
    const latest=quote.rows[0]??null;
    if(latest) {
      const ageDays=dayDistance(latest.observedOn,now.toISOString());
      const futureDated=ageDays<0;
      const freshness=futureDated?"invalid_future_date":ageDays<=14?"current":ageDays<=30?"aging":"stale";
      const lotSpecResult=await client.query(
        "SELECT s.snapshot_id AS \"snapshotId\",s.schema_code AS \"schemaCode\",s.schema_version AS \"schemaVersion\",s.specification,s.revision,r.decision AS \"reviewDecision\",r.reviewed_at AS \"reviewedAt\" FROM (SELECT snapshot_id,schema_code,schema_version,specification,revision FROM public.nodaltra_agro_lot_spec_snapshots WHERE tenant_id=$1 AND location_id=$2 AND production_lot_id=$3 ORDER BY revision DESC,created_at DESC LIMIT 1) s LEFT JOIN public.nodaltra_agro_lot_spec_reviews r ON r.tenant_id=$1 AND r.location_id=$2 AND r.snapshot_id=s.snapshot_id",
        [tenantId,locationId,productionLotId]
      );
      const lotSpec=lotSpecResult.rows[0]??null;
      let mapping=null,commercialComparison={eligible:false,status:"insufficient_evidence",matchedDimensions:[],missingDimensions:[],mismatchedDimensions:[]};
      let specSchema=null;
      if(lotSpec?.reviewDecision==="verified") {
        const mappingResult=await client.query(
          "SELECT mapping_status AS \"mappingStatus\",normalized_specification AS \"normalizedSpecification\",mapping_method AS \"mappingMethod\",mapping_evidence_reference AS \"mappingEvidenceReference\",revision,mapped_at AS \"mappedAt\",reviewed_at AS \"reviewedAt\" FROM public.nodaltra_agro_ref_market_quote_spec_mappings WHERE quote_id=$1 AND schema_code=$2 AND schema_version=$3 ORDER BY revision DESC LIMIT 1",
          [latest.quoteId,lotSpec.schemaCode,lotSpec.schemaVersion]
        );
        mapping=mappingResult.rows[0]??null;
        if(mapping?.mappingStatus==="verified") {
          specSchema=await loadNetbackCommercialSchema(client,lotSpec.schemaCode,lotSpec.schemaVersion);
          if(specSchema&&specSchema.productCategory===lot.productCategory&&specSchema.productCode===lot.productCode) {
            commercialComparison=compareAgroCommercialSpecifications(lotSpec.specification,mapping.normalizedSpecification,specSchema);
          } else {
            commercialComparison={eligible:false,status:"schema_mismatch",matchedDimensions:[],missingDimensions:[],mismatchedDimensions:[]};
          }
        }
      } else if(lotSpec) {
        commercialComparison={eligible:false,status:"lot_spec_unverified",matchedDimensions:[],missingDimensions:[],mismatchedDimensions:[]};
      } else {
        commercialComparison={eligible:false,status:"lot_spec_missing",matchedDimensions:[],missingDimensions:[],mismatchedDimensions:[]};
      }
      if(lotSpec?.reviewDecision==="verified"&&!mapping) {
        commercialComparison={eligible:false,status:"quote_mapping_missing",matchedDimensions:[],missingDimensions:[],mismatchedDimensions:[]};
      } else if(lotSpec?.reviewDecision==="verified"&&mapping&&mapping.mappingStatus!=="verified") {
        commercialComparison={eligible:false,status:"quote_mapping_unverified",matchedDimensions:[],missingDimensions:[],mismatchedDimensions:[]};
      }
      const comparable=Boolean(!futureDated&&freshness==="current"&&commercialComparison.eligible);
      const reasons={
        lot_spec_missing:"El lote todavía no tiene una especificación comercial declarada.",
        lot_spec_unverified:"La especificación del lote está pendiente o fue rechazada por revisión independiente.",
        quote_mapping_missing:"La cotización de mercado todavía no tiene un mapeo taxonómico revisado.",
        quote_mapping_unverified:"El mapeo de la cotización está pendiente o fue rechazado por revisión independiente.",
        schema_mismatch:"La cotización y el lote no usan la misma versión de taxonomía.",
        incompatible:"Una o más dimensiones comerciales no coinciden entre el lote y la cotización.",
        insufficient_evidence:"Faltan dimensiones para demostrar equivalencia comercial."
      };
      output.marketReference={
        ...latest,ageDays,freshness,status:futureDated?"invalid_date":freshness==="stale"?"stale":comparable?"comparable":"context_only",
        comparability:{
          productCode:"matched",state:"matched",currency:"matched",normalizedUnit:"kg",
          schemaCode:lotSpec?.schemaCode??null,schemaVersion:lotSpec?.schemaVersion??null,
          lotSpecificationStatus:lotSpec?.reviewDecision??"missing",
          quoteMappingStatus:mapping?.mappingStatus??"missing",
          matchedDimensions:commercialComparison.matchedDimensions??[],
          missingDimensions:commercialComparison.missingDimensions??[],
          mismatchedDimensions:commercialComparison.mismatchedDimensions??[],
          status:commercialComparison.status,
          farmGateEquivalent:false
        },
        priceComparison:null,
        useAsFarmGatePrice:false,
        warning:futureDated
          ?"La fecha de la cotización es posterior a la fecha de evaluación; se conserva sin uso decisorio."
          :freshness==="stale"
            ?"La cotización supera 30 días y no puede alimentar una decisión de precio."
            :freshness==="aging"
              ?"La cotización tiene entre 15 y 30 días: puede consultarse como contexto, pero no alimenta una decisión de precio."
              :comparable
                ?"La especificación del lote y el mapeo de la cotización coinciden en todas las dimensiones obligatorias. La cotización sigue siendo un precio de mercado, no precio recibido en origen ni recomendación de venta."
                :(reasons[commercialComparison.status]||"La cotización se conserva como contexto; no se ha demostrado equivalencia comercial. No se calcula una brecha ni una recomendación de precio.")
      };
    } else output.marketReference={status:"missing",warning:"No se encontró una cotización por producto, estado, moneda y kg."};
  } else output.marketReference={status:"not_comparable",warning:"La unidad o el código de producto no permite comparar esta cotización por kg sin una conversión explícita."};

  const cost=costResult.rows.length===1?costResult.rows[0]:null;
  const datesCovered=coverage&&coverage.coverageStatus==="complete"&&cost&&
    cost.firstCostDate>=coverage.periodStart&&cost.lastCostDate<=coverage.periodEnd;
  const floorReady=Boolean(output.blockers.length===0&&coverage&&coverage.coverageStatus==="complete"&&cost&&
    BigInt(cost.netAllocatedMinor)>0n&&commercializable>0n&&datesCovered&&
    cost.currency.trim()===lot.currency.trim());
  if(floorReady) {
    const saleableQuantity=(commercializable/1000000n)+"."+String(commercializable%1000000n).padStart(6,"0");
    const unitCost=unitMajorPrice(cost.netAllocatedMinor,saleableQuantity);
    output.priceFloor={
      costScope:coverage.costScope,amountPerUnit:unitCost,currency:lot.currency,
      quantityUnit:lot.quantityUnit,method:"net actual allocated cost / commercializable output",
      coverageAttestationId:coverage.attestationId,
      note:coverage.costScope==="full_economic"
        ?"Piso de equilibrio económico basado en costos declarados completos."
        :"Piso de equilibrio de caja/operación; no incluye costos económicos excluidos del alcance."
    };
    if(targetMarginBps!==null)output.targetMarginScenario={
      targetMarginBps,targetMarginPercent:(targetMarginBps/100).toFixed(2),
      minimumAskPricePerUnit:targetPrice(unitCost,targetMarginBps),
      currency:lot.currency,quantityUnit:lot.quantityUnit,
      formula:"unit_cost / (1 - target_margin)",
      note:"Escenario matemático a partir del margen objetivo indicado; no es un pronóstico de demanda ni una orden automática de venta."
    };
  }
  output.decisionStatus=floorReady?"price_floor_ready":"blocked";
  return output;
}

export function validateAgroCostCoverageAttestation(input) {
  if(!input||typeof input!=="object"||Array.isArray(input))throw new TypeError("La atestación debe ser un objeto.");
  const allowed=new Set(["productionLotId","coverageStatus","costScope","periodStart","periodEnd","includedCostCodes","excludedCostCodes","evidence","note","idempotencyKey"]);
  const unknown=Object.keys(input).filter(key=>!allowed.has(key));
  if(unknown.length)throw Object.assign(new TypeError("Campos no permitidos: "+unknown.join(", ")),{code:"UNKNOWN_COVERAGE_FIELD"});
  if(!["partial","complete"].includes(input.coverageStatus))throw Object.assign(new TypeError("coverageStatus no válido."),{code:"INVALID_COVERAGE_STATUS"});
  if(!["cash_operating","full_economic"].includes(input.costScope))throw Object.assign(new TypeError("costScope no válido."),{code:"INVALID_COST_SCOPE"});
  const valid=new Set(COST_CODES),include=input.includedCostCodes,exclude=input.excludedCostCodes??[];
  if(!Array.isArray(include)||!include.length||include.some(x=>!valid.has(x))||new Set(include).size!==include.length)throw Object.assign(new TypeError("includedCostCodes debe listar categorías únicas del catálogo."),{code:"INVALID_INCLUDED_COST_CODES"});
  if(!Array.isArray(exclude)||exclude.some(x=>!valid.has(x))||new Set(exclude).size!==exclude.length||exclude.some(x=>include.includes(x)))throw Object.assign(new TypeError("excludedCostCodes debe listar categorías únicas y no solapadas."),{code:"INVALID_EXCLUDED_COST_CODES"});
  if(input.coverageStatus==="complete"&&COST_CODES.some(x=>!include.includes(x)&&!exclude.includes(x)))throw Object.assign(new TypeError("La cobertura completa debe clasificar todos los conceptos como incluidos o no aplicables."),{code:"INCOMPLETE_COST_CODE_CLASSIFICATION"});
  if(input.costScope==="cash_operating"&&include.some(code=>["family_labor","machinery_depreciation","land_opportunity"].includes(code)))
    throw Object.assign(new TypeError("La base de caja no puede incluir trabajo imputado, depreciación ni costo de oportunidad de la tierra."),{code:"CASH_SCOPE_INCLUDES_NONCASH_COST"});
  for(const field of ["periodStart","periodEnd"]) {
    const value=input[field],date=new Date(value+"T00:00:00.000Z");
    if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(value)||!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==value)
      throw Object.assign(new TypeError(field+" debe ser fecha ISO YYYY-MM-DD."),{code:"INVALID_"+field.toUpperCase()});
  }
  if(input.periodEnd<input.periodStart)throw Object.assign(new TypeError("periodEnd no puede ser anterior a periodStart."),{code:"INVALID_COVERAGE_PERIOD"});
  if(typeof input.note!=="string"||input.note.trim().length<12||input.note.trim().length>1200)throw Object.assign(new TypeError("La nota debe explicar la cobertura (12 a 1200 caracteres)."),{code:"INVALID_COVERAGE_NOTE"});
  const key=input.idempotencyKey;
  if(typeof key!=="string"||!/^[A-Za-z0-9][A-Za-z0-9._:-]{11,179}$/.test(key))throw Object.assign(new TypeError("idempotencyKey no válida."),{code:"INVALID_IDEMPOTENCY_KEY"});
  const lot=input.productionLotId;
  if(typeof lot!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(lot))throw Object.assign(new TypeError("productionLotId no válido."),{code:"INVALID_PRODUCTION_LOT_ID"});
  let evidence;
  try { evidence=normalizeAgroCostEvidence(input.evidence??[],8192); }
  catch(error) { throw Object.assign(new TypeError(error.message),{code:error.code||"INVALID_COVERAGE_EVIDENCE"}); }
  return Object.freeze({
    productionLotId:lot,coverageStatus:input.coverageStatus,costScope:input.costScope,
    periodStart:input.periodStart,periodEnd:input.periodEnd,
    includedCostCodes:[...include].sort(),excludedCostCodes:[...exclude].sort(),
    evidence,note:input.note.trim(),idempotencyKey:key
  });
}
