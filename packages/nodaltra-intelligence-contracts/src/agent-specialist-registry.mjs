const CODE = /^[a-z][a-z0-9_.-]{1,63}$/;
const SYSTEM_TYPES = new Set(["nodaltra_native","accounting","inventory","erp","spreadsheet","sensor","government_portal","transport","messaging","manual","other"]);
const DATA_CLASSES = new Set([
  "operational_metric","product_catalog","inventory_availability","product_specification","quality_summary",
  "commercial_quote","buyer_demand_aggregate","logistics_capacity","delivery_status","financial_summary",
  "personal_data","identity_contact","tax_document","credential_reference","raw_source_document",
  "employee_data","internal_cost_ledger","internal_margin","full_ledger_record"
]);
const ACTOR_ROLES = new Set([
  "producer","buyer","seller","supplier","commercial_agent","intermediary","carrier","warehouse_operator",
  "processor","service_provider","platform_operator","public_authority","professional_reviewer"
]);

function error(code, message) {
  throw Object.assign(new TypeError(message), { code });
}

function uniqueCodes(values, field, allowed = null, minimum = 0) {
  if (!Array.isArray(values) || values.length < minimum || values.length > 50) {
    error("INVALID_AGENT_PROFILE_LIST", field + " debe ser una lista de entre " + minimum + " y 50 elementos.");
  }
  const result = values.map((value, index) => {
    if (typeof value !== "string" || !CODE.test(value)) {
      error("INVALID_AGENT_PROFILE_CODE", field + "[" + index + "] no es un código válido.");
    }
    if (allowed && !allowed.has(value)) error("INVALID_AGENT_PROFILE_ENUM", field + "[" + index + "] no pertenece al catálogo permitido.");
    return value;
  });
  if (new Set(result).size !== result.length) error("DUPLICATE_AGENT_PROFILE_VALUE", field + " no admite duplicados.");
  return result;
}

function deepFreeze(value) {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}

const profiles = [
  {
    schemaVersion: 1,
    agentId: "crop_production",
    serviceId: "agro_crop_production_monitoring",
    serviceVersion: 1,
    displayName: "Producción agrícola",
    domain: "production",
    lifecycleStatus: "research_pending",
    runtimeStatus: "catalog_only",
    grantable: false,
    intendedRoles: ["producer", "seller", "processor"],
    requiredSystemTypes: ["nodaltra_native", "erp", "spreadsheet", "sensor"],
    requiredDataClasses: ["operational_metric", "inventory_availability", "quality_summary"],
    purposeCodes: ["operational_monitoring", "production_planning"],
    processes: [
      {
        activityCode: "crop_cycle_monitoring",
        pathwayId: "crop_cycle_monitoring",
        sequence: ["cycle_registration", "stage_observation", "plant_stand_sampling"],
        requiredDataClasses: ["operational_metric"],
        monitoredVariables: ["maize_phenological_stage", "maize_stand_count_plants", "maize_stand_sample_area_m2"]
      },
      {
        activityCode: "crop_water_demand",
        pathwayId: "crop_water_demand",
        sequence: ["meteorological_source_validation", "reference_et0_observation", "crop_coefficient_source_review", "stage_alignment"],
        requiredDataClasses: ["operational_metric"],
        monitoredVariables: ["maize_reference_et0_mm_day", "maize_crop_coefficient_kc", "maize_kc_stage_code"]
      },
      {
        activityCode: "maize_harvest_sampling",
        pathwayId: "maize_harvest_sampling",
        sequence: ["sample_area_measurement", "net_grain_mass_measurement", "grain_moisture_measurement", "yield_normalization"],
        requiredDataClasses: ["operational_metric", "quality_summary", "inventory_availability"],
        monitoredVariables: ["maize_grain_mass_kg", "maize_harvest_sample_area_m2", "maize_grain_moisture_pct"]
      },
      {
        activityCode: "crop_water_demand",
        pathwayId: "crop_water_demand",
        sequence: ["meteorological_source_validation", "reference_et0_observation", "crop_coefficient_source_review", "stage_alignment"],
        requiredDataClasses: ["operational_metric"],
        monitoredVariables: ["maize_reference_et0_mm_day", "maize_crop_coefficient_kc", "maize_kc_stage_code"]
      },
      {
        activityCode: "maize_harvest_sampling",
        pathwayId: "maize_harvest_sampling",
        sequence: ["sample_area_measurement", "net_grain_mass_measurement", "grain_moisture_measurement", "yield_normalization"],
        requiredDataClasses: ["operational_metric", "quality_summary", "inventory_availability"],
        monitoredVariables: ["maize_grain_mass_kg", "maize_harvest_sample_area_m2", "maize_grain_moisture_pct"]
      }
    ],
    decisionOutputs: ["measured_phenological_stage", "sampled_stand_density", "sampled_grain_yield_at_14pct", "standard_crop_et_demand", "input_variance_report"],
    humanApprovalRequiredFor: ["changing a production plan", "purchasing or applying inputs", "harvest commitments", "sale or delivery commitments"],
    toolMappings: [],
    boundaries: {
      businessSideEffects: false,
      crossTenantAccess: false,
      externalDisclosure: false,
      modelTraining: false,
      maximumRuntimeActionLevel: null,
      prohibitedActions: ["automatically purchase inputs", "change field instructions", "certify yield or harvest", "commit or publish a sale"]
    }
  },
  {
    schemaVersion: 1,
    agentId: "livestock_operations",
    serviceId: "agro_livestock_cycle_monitoring",
    serviceVersion: 1,
    displayName: "Operación pecuaria",
    domain: "livestock",
    lifecycleStatus: "research_pending",
    runtimeStatus: "catalog_only",
    grantable: false,
    intendedRoles: ["producer", "seller", "processor", "supplier"],
    requiredSystemTypes: ["nodaltra_native", "erp", "spreadsheet", "sensor"],
    requiredDataClasses: ["operational_metric", "inventory_availability", "product_specification", "quality_summary"],
    purposeCodes: ["operational_monitoring", "livestock_cycle_analysis"],
    processes: [
      {
        activityCode: "livestock_cycle_monitoring",
        pathwayId: "livestock_cycle_monitoring",
        sequence: ["herd_or_batch_registration", "matched_start_and_end_weighing", "cohort_identity_check", "average_daily_gain_calculation"],
        requiredDataClasses: ["operational_metric", "inventory_availability"],
        monitoredVariables: ["bovine_growth_cohort_id", "bovine_start_weight_kg", "bovine_end_weight_kg", "bovine_start_scale_id", "bovine_end_scale_id", "bovine_start_weighing_protocol", "bovine_end_weighing_protocol"]
      },
      {
        activityCode: "livestock_feed_efficiency",
        pathwayId: "livestock_feed_efficiency",
        sequence: ["cohort_feed_balance", "dry_matter_evidence", "animal_days_calculation", "mortality_and_feed_efficiency_calculation"],
        requiredDataClasses: ["operational_metric"],
        monitoredVariables: ["bovine_feed_cohort_id", "bovine_feed_offered_kg_as_fed", "bovine_feed_refused_kg_as_fed", "bovine_feed_dry_matter_fraction", "bovine_animal_days", "bovine_deaths_count"]
      },
      {
        activityCode: "livestock_feed_efficiency",
        pathwayId: "livestock_feed_efficiency",
        sequence: ["cohort_feed_balance", "dry_matter_evidence", "animal_days_calculation", "mortality_and_feed_efficiency_calculation"],
        requiredDataClasses: ["operational_metric"],
        monitoredVariables: ["bovine_feed_cohort_id", "bovine_feed_offered_kg_as_fed", "bovine_feed_refused_kg_as_fed", "bovine_feed_dry_matter_fraction", "bovine_animal_days", "bovine_deaths_count"]
      },
      {
        activityCode: "livestock_lot_traceability",
        pathwayId: "livestock_lot_traceability",
        sequence: ["lot_origin", "movement_record", "weight_and_quality_record", "availability_review"],
        requiredDataClasses: ["product_specification", "quality_summary", "inventory_availability"],
        monitoredVariables: ["lot_head_count", "lot_live_weight_kg", "origin_reference", "movement_event_status", "quality_status"]
      }
    ],
    decisionOutputs: ["measured_average_daily_gain", "dry_matter_intake_per_head_day", "feed_to_gain_ratio", "mortality_per_1000_animal_days", "lot_availability_context", "missing_record_alert"],
    humanApprovalRequiredFor: ["veterinary diagnosis or treatment", "medication or withdrawal-period decisions", "animal movement authorization", "purchase, sale or transport commitments"],
    toolMappings: [],
    boundaries: {
      businessSideEffects: false,
      crossTenantAccess: false,
      externalDisclosure: false,
      modelTraining: false,
      maximumRuntimeActionLevel: null,
      prohibitedActions: ["diagnose disease", "prescribe or administer medication", "certify animal health", "authorize animal movement or sale"]
    }
  },
  {
    schemaVersion: 1,
    agentId: "inventory_availability",
    serviceId: "agro_inventory_monitoring",
    serviceVersion: 1,
    displayName: "Inventario y disponibilidad",
    domain: "inventory",
    lifecycleStatus: "candidate",
    runtimeStatus: "restricted_tool_mapped",
    grantable: true,
    intendedRoles: ["producer", "seller", "warehouse_operator", "processor", "supplier"],
    requiredSystemTypes: ["nodaltra_native"],
    requiredDataClasses: ["inventory_availability"],
    purposeCodes: ["operational_monitoring"],
    processes: [
      {
        activityCode: "inventory_to_sale",
        pathwayId: "inventory_to_sale",
        sequence: ["lot_registration", "quantity_and_location_review", "quality_and_traceability_context", "availability_assessment"],
        requiredDataClasses: ["inventory_availability"],
        monitoredVariables: ["lot_available_quantity", "lot_reserved_quantity", "lot_remaining_quantity", "lot_location", "lot_quality_status", "lot_traceability_status"]
      }
    ],
    decisionOutputs: ["lot_availability_context", "inventory_data_gap_alert", "quantity_discrepancy_flag"],
    humanApprovalRequiredFor: ["inventory adjustments", "reservations", "price or offer publication", "sale, dispatch or delivery commitments"],
    toolMappings: [
      {
        systemId: "nodaltra_agro_inventory",
        systemType: "nodaltra_native",
        pathwayId: "inventory_to_sale",
        resourceType: "lot_inventory_summary",
        dataClass: "inventory_availability",
        purposeCode: "operational_monitoring",
        toolCode: "get_agro_lot_decision_context",
        actionCode: "inventory_read",
        actionLevel: "L1"
      }
    ],
    boundaries: {
      businessSideEffects: false,
      crossTenantAccess: false,
      externalDisclosure: false,
      modelTraining: false,
      maximumRuntimeActionLevel: "L1",
      prohibitedActions: ["write or correct inventory", "reserve or release stock", "publish an offer", "confirm a sale or shipment"]
    }
  },
  {
    schemaVersion: 1,
    agentId: "quality_traceability",
    serviceId: "agro_quality_traceability_monitoring",
    serviceVersion: 1,
    displayName: "Calidad y trazabilidad",
    domain: "quality",
    lifecycleStatus: "research_pending",
    runtimeStatus: "catalog_only",
    grantable: false,
    intendedRoles: ["producer", "seller", "buyer", "processor", "warehouse_operator"],
    requiredSystemTypes: ["nodaltra_native", "erp", "spreadsheet", "sensor"],
    requiredDataClasses: ["quality_summary", "product_specification", "inventory_availability", "delivery_status"],
    purposeCodes: ["quality_assurance", "traceability_monitoring"],
    processes: [
      {
        activityCode: "lot_quality_control",
        pathwayId: "lot_quality_control",
        sequence: ["specification_capture", "quality_measurement", "exception_record", "release_review"],
        requiredDataClasses: ["product_specification", "quality_summary"],
        monitoredVariables: ["moisture_pct", "temperature_c", "grade_code", "defect_rate_pct", "sampled_quantity_kg", "quality_check_status"]
      },
      {
        activityCode: "lot_traceability_monitoring",
        pathwayId: "lot_traceability_monitoring",
        sequence: ["origin_event", "custody_event", "transformation_event", "dispatch_event", "delivery_event"],
        requiredDataClasses: ["inventory_availability", "delivery_status"],
        monitoredVariables: ["origin_reference", "custody_event_count", "missing_traceability_events", "dispatch_status", "delivery_status"]
      }
    ],
    decisionOutputs: ["specification_deviation_alert", "traceability_gap_report", "lot_evidence_summary", "quality_exception_queue"],
    humanApprovalRequiredFor: ["accepting or rejecting a quality lot", "issuing certificates", "regulatory declarations", "customer quality commitments"],
    toolMappings: [],
    boundaries: {
      businessSideEffects: false,
      crossTenantAccess: false,
      externalDisclosure: false,
      modelTraining: false,
      maximumRuntimeActionLevel: null,
      prohibitedActions: ["certify compliance", "alter test results", "issue a certificate", "release a lot without human authorization"]
    }
  },
  {
    schemaVersion: 1,
    agentId: "commercial_intelligence",
    serviceId: "agro_commercial_decision_support",
    serviceVersion: 1,
    displayName: "Inteligencia comercial",
    domain: "commercial",
    lifecycleStatus: "research_pending",
    runtimeStatus: "catalog_only",
    grantable: false,
    intendedRoles: ["producer", "seller", "commercial_agent", "intermediary"],
    requiredSystemTypes: ["nodaltra_native", "erp", "accounting", "spreadsheet"],
    requiredDataClasses: ["commercial_quote", "buyer_demand_aggregate", "internal_margin", "financial_summary"],
    purposeCodes: ["commercial_analysis", "market_intelligence"],
    processes: [
      {
        activityCode: "market_price_monitoring",
        pathwayId: "market_price_monitoring",
        sequence: ["official_reference_capture", "local_quote_capture", "unit_and_period_normalization", "source_freshness_check"],
        requiredDataClasses: ["commercial_quote", "buyer_demand_aggregate"],
        monitoredVariables: ["reference_price_mxn_per_unit", "quote_unit", "quote_market_level", "quote_period", "quote_source", "source_freshness_minutes"]
      },
      {
        activityCode: "sales_scenario_evaluation",
        pathwayId: "sales_scenario_evaluation",
        sequence: ["available_volume", "quality_and_delivery_cost", "netback_calculation", "scenario_comparison"],
        requiredDataClasses: ["commercial_quote", "internal_margin", "financial_summary"],
        monitoredVariables: ["offered_quantity", "logistics_cost_mxn_per_unit", "fees_mxn_per_unit", "netback_mxn_per_unit", "margin_pct", "payment_term_days"]
      }
    ],
    decisionOutputs: ["price_corridor_with_confidence", "netback_scenario", "sale_window_comparison", "margin_sensitivity", "buyer_signal_summary"],
    humanApprovalRequiredFor: ["setting or accepting a sale price", "sending or accepting an offer", "exclusivity", "credit terms", "contract or payment commitments"],
    toolMappings: [],
    boundaries: {
      businessSideEffects: false,
      crossTenantAccess: false,
      externalDisclosure: false,
      modelTraining: false,
      maximumRuntimeActionLevel: null,
      prohibitedActions: ["invent an origin price", "treat public target prices as firm offers", "send quotes", "accept a sale", "guarantee a margin or payment"]
    }
  },
  {
    schemaVersion: 1,
    agentId: "buyer_procurement",
    serviceId: "agro_buyer_procurement_support",
    serviceVersion: 1,
    displayName: "Abastecimiento y compras",
    domain: "procurement",
    lifecycleStatus: "research_pending",
    runtimeStatus: "catalog_only",
    grantable: false,
    intendedRoles: ["buyer", "processor", "intermediary"],
    requiredSystemTypes: ["nodaltra_native", "erp", "spreadsheet"],
    requiredDataClasses: ["buyer_demand_aggregate", "product_specification", "commercial_quote", "inventory_availability"],
    purposeCodes: ["procurement_planning", "supplier_comparison"],
    processes: [
      {
        activityCode: "buyer_demand_planning",
        pathwayId: "buyer_demand_planning",
        sequence: ["demand_forecast", "specification_definition", "volume_and_window", "approval"],
        requiredDataClasses: ["buyer_demand_aggregate", "product_specification"],
        monitoredVariables: ["required_quantity", "required_unit", "quality_specification", "delivery_window", "destination_region", "demand_confidence"]
      },
      {
        activityCode: "procurement_comparison",
        pathwayId: "procurement_comparison",
        sequence: ["supplier_availability", "quote_normalization", "logistics_and_quality_comparison", "human_selection"],
        requiredDataClasses: ["commercial_quote", "inventory_availability"],
        monitoredVariables: ["supplier_available_quantity", "unit_price", "delivery_cost", "lead_time_days", "quality_match_pct", "quote_validity"]
      }
    ],
    decisionOutputs: ["supplier_shortlist", "specification_gap_report", "landed_cost_comparison", "procurement_risk_flags"],
    humanApprovalRequiredFor: ["supplier selection", "purchase order creation", "price acceptance", "deposits and payment", "contractual commitments"],
    toolMappings: [],
    boundaries: {
      businessSideEffects: false,
      crossTenantAccess: false,
      externalDisclosure: false,
      modelTraining: false,
      maximumRuntimeActionLevel: null,
      prohibitedActions: ["issue purchase orders", "reserve supplier stock", "transfer funds", "share buyer identity or confidential demand"]
    }
  },
  {
    schemaVersion: 1,
    agentId: "supplier_capacity",
    serviceId: "agro_supplier_capacity_monitoring",
    serviceVersion: 1,
    displayName: "Capacidad de proveedores",
    domain: "supplier",
    lifecycleStatus: "research_pending",
    runtimeStatus: "catalog_only",
    grantable: false,
    intendedRoles: ["supplier", "seller", "producer", "service_provider"],
    requiredSystemTypes: ["nodaltra_native", "inventory", "erp", "spreadsheet"],
    requiredDataClasses: ["inventory_availability", "commercial_quote", "logistics_capacity", "delivery_status", "product_specification"],
    purposeCodes: ["availability_monitoring", "supplier_performance"],
    processes: [
      {
        activityCode: "supplier_capacity_monitoring",
        pathwayId: "supplier_capacity_monitoring",
        sequence: ["catalog_and_capacity", "available_quantity", "lead_time", "fulfillment_history"],
        requiredDataClasses: ["inventory_availability", "logistics_capacity", "delivery_status"],
        monitoredVariables: ["available_quantity", "daily_capacity", "minimum_order_quantity", "lead_time_days", "on_time_delivery_pct", "rejection_rate_pct"]
      },
      {
        activityCode: "supplier_offer_preparation",
        pathwayId: "supplier_offer_preparation",
        sequence: ["request_match", "unit_and_quality_match", "logistics_review", "offer_draft"],
        requiredDataClasses: ["commercial_quote", "product_specification", "inventory_availability"],
        monitoredVariables: ["requested_quantity", "available_quantity", "quality_match_code", "quote_unit_price", "delivery_window", "quote_validity"]
      }
    ],
    decisionOutputs: ["capacity_gap_alert", "availability_calendar", "supplier_performance_trend", "offer_draft"],
    humanApprovalRequiredFor: ["capacity commitment", "price quotation", "stock reservation", "delivery guarantee", "contract acceptance"],
    toolMappings: [],
    boundaries: {
      businessSideEffects: false,
      crossTenantAccess: false,
      externalDisclosure: false,
      modelTraining: false,
      maximumRuntimeActionLevel: null,
      prohibitedActions: ["publish or send an offer", "reserve supplier inventory", "claim unverified capacity", "commit delivery"]
    }
  },
  {
    schemaVersion: 1,
    agentId: "logistics_fulfillment",
    serviceId: "agro_logistics_fulfillment_monitoring",
    serviceVersion: 1,
    displayName: "Logística y entregas",
    domain: "logistics",
    lifecycleStatus: "research_pending",
    runtimeStatus: "catalog_only",
    grantable: false,
    intendedRoles: ["carrier", "warehouse_operator", "supplier", "seller", "buyer"],
    requiredSystemTypes: ["nodaltra_native", "transport", "erp", "spreadsheet", "sensor"],
    requiredDataClasses: ["logistics_capacity", "delivery_status", "product_specification"],
    purposeCodes: ["logistics_monitoring", "traceability_monitoring"],
    processes: [
      {
        activityCode: "dispatch_to_delivery",
        pathwayId: "dispatch_to_delivery",
        sequence: ["load_readiness", "route_and_capacity_review", "dispatch_event", "in_transit_event", "delivery_evidence"],
        requiredDataClasses: ["logistics_capacity", "delivery_status"],
        monitoredVariables: ["load_quantity", "vehicle_capacity", "route_distance_km", "planned_departure", "planned_arrival", "actual_arrival", "delivery_exception_code"]
      },
      {
        activityCode: "shipment_traceability",
        pathwayId: "shipment_traceability",
        sequence: ["custody_start", "checkpoint_events", "condition_observations", "delivery_confirmation"],
        requiredDataClasses: ["delivery_status", "product_specification"],
        monitoredVariables: ["custody_event_count", "missing_checkpoints", "temperature_c", "seal_status", "delivery_evidence_ref"]
      }
    ],
    decisionOutputs: ["capacity_mismatch_alert", "arrival_window_estimate", "shipment_exception_queue", "traceability_gap_report"],
    humanApprovalRequiredFor: ["carrier assignment", "route dispatch", "changes to destination", "freight price acceptance", "proof-of-delivery disputes"],
    toolMappings: [],
    boundaries: {
      businessSideEffects: false,
      crossTenantAccess: false,
      externalDisclosure: false,
      modelTraining: false,
      maximumRuntimeActionLevel: null,
      prohibitedActions: ["book or dispatch transport", "change route or destination", "confirm delivery without evidence", "issue freight payment"]
    }
  },
  {
    schemaVersion: 1,
    agentId: "economic_intelligence",
    serviceId: "agro_regional_economic_intelligence",
    serviceVersion: 1,
    displayName: "Inteligencia económica regional",
    domain: "economic_intelligence",
    lifecycleStatus: "research_pending",
    runtimeStatus: "catalog_only",
    grantable: false,
    intendedRoles: ["producer", "buyer", "seller", "commercial_agent", "professional_reviewer"],
    requiredSystemTypes: ["government_portal", "nodaltra_native", "spreadsheet"],
    requiredDataClasses: ["operational_metric", "commercial_quote", "buyer_demand_aggregate"],
    purposeCodes: ["market_intelligence", "economic_scenario_analysis"],
    processes: [
      {
        activityCode: "regional_market_monitoring",
        pathwayId: "regional_market_monitoring",
        sequence: ["source_and_period_capture", "unit_normalization", "regional_comparison", "freshness_and_coverage_check"],
        requiredDataClasses: ["commercial_quote", "buyer_demand_aggregate"],
        monitoredVariables: ["reference_price", "unit", "market_level", "region_code", "period_start", "period_end", "source_id", "freshness_minutes"]
      },
      {
        activityCode: "economic_scenario_analysis",
        pathwayId: "economic_scenario_analysis",
        sequence: ["baseline_indicator", "sensitivity_assumptions", "scenario_range", "uncertainty_report"],
        requiredDataClasses: ["operational_metric"],
        monitoredVariables: ["production_cost_index", "price_index", "volume_index", "seasonality_index", "exchange_rate_reference", "scenario_confidence"]
      }
    ],
    decisionOutputs: ["regional_market_brief", "source_freshness_alert", "price_and_cost_scenario", "coverage_gap_report"],
    humanApprovalRequiredFor: ["using a market signal as a transaction price", "financial commitments", "credit or investment decisions", "public economic claims"],
    toolMappings: [],
    boundaries: {
      businessSideEffects: false,
      crossTenantAccess: false,
      externalDisclosure: false,
      modelTraining: false,
      maximumRuntimeActionLevel: null,
      prohibitedActions: ["present reference prices as guaranteed purchase prices", "invent market coverage", "make lending or investment decisions", "publish customer data"]
    }
  },
  {
    schemaVersion: 1,
    agentId: "fiscal_compliance",
    serviceId: "agro_fiscal_compliance_assistance",
    serviceVersion: 1,
    displayName: "Control fiscal y documental",
    domain: "technical_assistance",
    lifecycleStatus: "research_pending",
    runtimeStatus: "catalog_only",
    grantable: false,
    intendedRoles: ["producer", "seller", "supplier", "processor", "professional_reviewer"],
    requiredSystemTypes: ["accounting", "government_portal", "spreadsheet", "nodaltra_native"],
    requiredDataClasses: ["tax_document", "financial_summary", "identity_contact"],
    purposeCodes: ["document_control", "fiscal_compliance_monitoring"],
    processes: [
      {
        activityCode: "fiscal_obligation_control",
        pathwayId: "fiscal_obligation_control",
        sequence: ["obligation_catalog_version", "period_and_due_date", "evidence_status", "professional_review"],
        requiredDataClasses: ["tax_document", "financial_summary"],
        monitoredVariables: ["obligation_code", "tax_period", "due_date", "document_status", "source_effective_date", "review_status"]
      },
      {
        activityCode: "invoice_reconciliation",
        pathwayId: "invoice_reconciliation",
        sequence: ["invoice_reference", "purchase_or_sale_match", "amount_and_tax_review", "exception_for_accountant"],
        requiredDataClasses: ["tax_document", "financial_summary"],
        monitoredVariables: ["document_uuid", "subtotal_minor", "tax_minor", "currency", "counterparty_match_status", "reconciliation_difference_minor"]
      }
    ],
    decisionOutputs: ["missing_document_alert", "deadline_calendar", "reconciliation_exception", "accountant_review_bundle"],
    humanApprovalRequiredFor: ["tax interpretation", "invoice issuance or cancellation", "tax return preparation or filing", "payments, declarations and legal representations"],
    toolMappings: [],
    boundaries: {
      businessSideEffects: false,
      crossTenantAccess: false,
      externalDisclosure: false,
      modelTraining: false,
      maximumRuntimeActionLevel: null,
      prohibitedActions: ["act as the taxpayer's accountant", "submit SAT forms", "issue or cancel CFDI", "access credentials or e.firma", "provide an unreviewed legal or tax conclusion"]
    }
  }
];

export const AGENT_SPECIALIST_PROFILES = deepFreeze(profiles);
const PROFILE_BY_ID = new Map(AGENT_SPECIALIST_PROFILES.map(profile => [profile.agentId, profile]));

export function getSpecialistAgentCatalog() {
  return JSON.parse(JSON.stringify(AGENT_SPECIALIST_PROFILES));
}

export function getSpecialistAgentProfile(agentId) {
  const profile = PROFILE_BY_ID.get(agentId);
  return profile ? JSON.parse(JSON.stringify(profile)) : null;
}

/** Validates all registry entries at process start and in tests. */
export function validateSpecialistAgentCatalog(input = AGENT_SPECIALIST_PROFILES) {
  if (!Array.isArray(input) || input.length < 1 || input.length > 100) {
    error("INVALID_AGENT_CATALOG", "El catálogo debe contener entre 1 y 100 perfiles.");
  }
  const ids = new Set();
  const services = new Set();
  for (const profile of input) {
    if (!profile || typeof profile !== "object" || Array.isArray(profile)) error("INVALID_AGENT_PROFILE", "Cada perfil debe ser un objeto.");
    const expected = [
      "schemaVersion","agentId","serviceId","serviceVersion","displayName","domain","lifecycleStatus","runtimeStatus",
      "grantable","intendedRoles","requiredSystemTypes","requiredDataClasses","purposeCodes","processes",
      "decisionOutputs","humanApprovalRequiredFor","toolMappings","boundaries"
    ];
    const unknown = Object.keys(profile).filter(key => !expected.includes(key));
    if (unknown.length || expected.some(key => !Object.prototype.hasOwnProperty.call(profile,key))) {
      error("AGENT_PROFILE_SHAPE_INVALID", "El perfil contiene campos faltantes o no permitidos.");
    }
    if (profile.schemaVersion !== 1 || !Number.isInteger(profile.serviceVersion) || profile.serviceVersion < 1) {
      error("AGENT_PROFILE_VERSION_INVALID", "La versión del contrato o servicio no es válida.");
    }
    uniqueCodes([profile.agentId], "agentId");
    uniqueCodes([profile.serviceId], "serviceId");
    uniqueCodes([profile.domain], "domain");
    if (typeof profile.displayName !== "string" || !profile.displayName.trim() || profile.displayName.length > 100) {
      error("AGENT_PROFILE_NAME_INVALID", "displayName debe ser texto no vacío de hasta 100 caracteres.");
    }
    if (!new Set(["candidate","research_pending","implementation_in_progress"]).has(profile.lifecycleStatus)) {
      error("AGENT_PROFILE_STATUS_INVALID", "lifecycleStatus no pertenece al ciclo de vida del catálogo.");
    }
    if (!new Set(["catalog_only","restricted_tool_mapped"]).has(profile.runtimeStatus)) {
      error("AGENT_RUNTIME_STATUS_INVALID", "runtimeStatus no pertenece a los estados admitidos.");
    }
    if (typeof profile.grantable !== "boolean") error("AGENT_GRANTABLE_FLAG_INVALID", "grantable debe ser booleano explícito.");
    uniqueCodes(profile.intendedRoles, "intendedRoles", ACTOR_ROLES, 1);
    uniqueCodes(profile.requiredSystemTypes, "requiredSystemTypes", SYSTEM_TYPES, 1);
    uniqueCodes(profile.requiredDataClasses, "requiredDataClasses", DATA_CLASSES, 1);
    uniqueCodes(profile.purposeCodes, "purposeCodes", null, 1);
    uniqueCodes(profile.decisionOutputs, "decisionOutputs", null, 1);
    if (!Array.isArray(profile.humanApprovalRequiredFor) || profile.humanApprovalRequiredFor.length < 1) {
      error("AGENT_HUMAN_REVIEW_POLICY_REQUIRED", "Cada perfil requiere decisiones reservadas a revisión humana.");
    }
    if (!Array.isArray(profile.processes) || profile.processes.length < 1) error("AGENT_PROCESS_PATHWAYS_REQUIRED", "Cada perfil requiere procesos explícitos.");
    const processIds = new Set();
    for (const process of profile.processes) {
      if (!process || typeof process !== "object" || !CODE.test(process.activityCode) || !CODE.test(process.pathwayId)) {
        error("AGENT_PROCESS_IDENTIFIER_INVALID", "Cada proceso requiere activityCode y pathwayId estables.");
      }
      if (processIds.has(process.activityCode)) error("DUPLICATE_AGENT_PROCESS", "Un activityCode no puede repetirse en el mismo agente.");
      processIds.add(process.activityCode);
      uniqueCodes(process.sequence, "process.sequence", null, 2);
      uniqueCodes(process.requiredDataClasses, "process.requiredDataClasses", DATA_CLASSES, 1);
      uniqueCodes(process.monitoredVariables, "process.monitoredVariables", null, 1);
      if (process.requiredDataClasses.some(value => !profile.requiredDataClasses.includes(value))) {
        error("AGENT_PROCESS_DATA_CLASS_OUTSIDE_PROFILE", "Un proceso excede las clases de datos declaradas por su perfil.");
      }
    }
    if (!profile.boundaries || typeof profile.boundaries !== "object" || Array.isArray(profile.boundaries)) {
      error("AGENT_BOUNDARY_POLICY_REQUIRED", "Cada agente requiere límites explícitos.");
    }
    for (const field of ["businessSideEffects","crossTenantAccess","externalDisclosure","modelTraining"]) {
      if (profile.boundaries[field] !== false) error("AGENT_BOUNDARY_EXPANSION_DENIED", "Los perfiles no pueden conceder " + field + ".");
    }
    if (!Array.isArray(profile.toolMappings)) error("AGENT_TOOL_MAPPING_LIST_REQUIRED", "toolMappings debe ser una lista.");
    if (profile.grantable !== (profile.toolMappings.length > 0)
      || (profile.grantable && profile.runtimeStatus !== "restricted_tool_mapped")
      || (!profile.grantable && profile.runtimeStatus !== "catalog_only")) {
      error("AGENT_RUNTIME_STATE_MISMATCH", "Solo un perfil con herramientas server-side mapeadas puede solicitar grants.");
    }
    if (profile.grantable) {
      if (profile.toolMappings.length > 5 || profile.boundaries.maximumRuntimeActionLevel !== "L1") {
        error("AGENT_RUNTIME_ACTION_CEILING_INVALID", "El runtime de agente v1 solo habilita herramientas L1 explícitas.");
      }
      for (const mapping of profile.toolMappings) {
        for (const field of ["systemId","pathwayId","resourceType","dataClass","purposeCode","toolCode","actionCode"]) {
          if (typeof mapping[field] !== "string" || !CODE.test(mapping[field])) error("AGENT_TOOL_MAPPING_INVALID", "El mapeo de herramienta requiere " + field + ".");
        }
        if (!SYSTEM_TYPES.has(mapping.systemType) || !DATA_CLASSES.has(mapping.dataClass) || mapping.actionLevel !== "L1") {
          error("AGENT_TOOL_MAPPING_INVALID", "El mapeo debe respetar systemType, dataClass y nivel L1.");
        }
      }
    } else if (profile.boundaries.maximumRuntimeActionLevel !== null) {
      error("AGENT_CATALOG_ONLY_ACTION_CEILING_INVALID", "Un agente sin runtime no puede declarar un nivel ejecutable.");
    }
    if (ids.has(profile.agentId) || services.has(profile.serviceId)) error("DUPLICATE_AGENT_PROFILE", "agentId y serviceId deben ser únicos.");
    ids.add(profile.agentId);
    services.add(profile.serviceId);
  }
  return true;
}

function sorted(values) {
  return [...values].sort();
}

function sameSet(actual, expected) {
  return Array.isArray(actual)
    && actual.length === expected.length
    && JSON.stringify(sorted(actual)) === JSON.stringify(sorted(expected));
}

/**
 * Only exact server-authored tool mappings can be issued as grants.
 * A catalog profile without an implemented mapping is never grantable.
 */
export function validateSpecialistAgentGrant(grant) {
  const profile = PROFILE_BY_ID.get(grant?.agentId);
  if (!profile || !profile.grantable || profile.runtimeStatus !== "restricted_tool_mapped") {
    error("AGENT_PROFILE_NOT_GRANTABLE", "La especialidad no tiene una integración de herramienta aprobada para solicitar grants.");
  }
  if (grant.serviceId !== profile.serviceId || grant.serviceVersion !== profile.serviceVersion) {
    error("AGENT_GRANT_SERVICE_MISMATCH", "El servicio o su versión no coinciden con el perfil especializado.");
  }
  const mappings = profile.toolMappings;
  const exact = {
    systemIds: mappings.map(item => item.systemId),
    pathwayIds: mappings.map(item => item.pathwayId),
    resourceTypes: mappings.map(item => item.resourceType),
    dataClasses: mappings.map(item => item.dataClass),
    purposeCodes: mappings.map(item => item.purposeCode),
    toolCodes: mappings.map(item => item.toolCode),
    allowedActionLevels: mappings.map(item => item.actionLevel)
  };
  for (const [field, expected] of Object.entries(exact)) {
    if (!sameSet(grant.scope?.[field] ?? grant[field], expected)) {
      error("AGENT_GRANT_EXCEEDS_REGISTERED_PROFILE", "El campo " + field + " debe coincidir exactamente con el mapeo server-side del agente.");
    }
  }
  if (!Array.isArray(grant.actionGrants) || grant.actionGrants.length !== mappings.length) {
    error("AGENT_GRANT_EXCEEDS_REGISTERED_PROFILE", "actionGrants debe contener exactamente las acciones registradas por el servidor.");
  }
  for (const mapping of mappings) {
    const matching = grant.actionGrants.find(item =>
      item.actionCode === mapping.actionCode
      && item.toolCode === mapping.toolCode
      && item.actionLevel === mapping.actionLevel
      && item.purposeCode === mapping.purposeCode
      && sameSet(item.resourceTypes, [mapping.resourceType])
    );
    if (!matching) error("AGENT_GRANT_EXCEEDS_REGISTERED_PROFILE", "El grant incluye una acción no registrada por el servidor.");
  }
  return true;
}

/** Runtime request values are authored by the server and must match the same registry. */
export function validateSpecialistAgentRuntimeRequest({ agentId, serviceId, serviceVersion, request } = {}) {
  const profile = PROFILE_BY_ID.get(agentId);
  if (!profile || !profile.grantable || profile.runtimeStatus !== "restricted_tool_mapped") {
    error("AGENT_PROFILE_NOT_EXECUTABLE", "La especialidad todavía no tiene una herramienta de runtime implementada.");
  }
  if (serviceId !== profile.serviceId || serviceVersion !== profile.serviceVersion) {
    error("AGENT_RUNTIME_SERVICE_MISMATCH", "El servicio o la versión no coinciden con el catálogo server-side.");
  }
  const matches = profile.toolMappings.some(mapping =>
    request?.systemId === mapping.systemId
    && request?.pathwayId === mapping.pathwayId
    && request?.resourceType === mapping.resourceType
    && request?.dataClass === mapping.dataClass
    && request?.purposeCode === mapping.purposeCode
    && request?.toolCode === mapping.toolCode
    && request?.actionCode === mapping.actionCode
    && request?.actionLevel === mapping.actionLevel
  );
  if (!matches) error("AGENT_RUNTIME_REQUEST_NOT_REGISTERED", "La herramienta, recurso, pathway, finalidad o nivel no coinciden con el mapeo autorizado.");
  return true;
}

/** Recheck the approved tenant-local baseline against the registry's precise tool mapping. */
export function validateSpecialistAgentBaselineBinding(grant, baseline) {
  validateSpecialistAgentGrant(grant);
  for (const mapping of PROFILE_BY_ID.get(grant.agentId).toolMappings) {
    const system = baseline?.systems?.find(item => item.systemId === mapping.systemId);
    const pathway = baseline?.pathways?.find(item => item.pathwayId === mapping.pathwayId);
    if (!system || system.systemType !== mapping.systemType || system.accessMode !== "read_only"
      || !(system.dataClasses || []).includes(mapping.dataClass)
      || !pathway || !(pathway.systemRefs || []).includes(mapping.systemId)
      || !(pathway.dataClasses || []).includes(mapping.dataClass)
      || !(baseline.dataPolicy?.permittedDataClasses || []).includes(mapping.dataClass)
      || !(baseline.dataPolicy?.permittedPurposes || []).includes(mapping.purposeCode)
      || !(baseline.monitoringConsent?.purposeCodes || []).includes(mapping.purposeCode)) {
      error("AGENT_PROFILE_BASELINE_MISMATCH", "El baseline debe registrar el sistema NODALTRA de solo lectura, el pathway y la clase de datos exactos del perfil.");
    }
  }
  return true;
}

validateSpecialistAgentCatalog();
