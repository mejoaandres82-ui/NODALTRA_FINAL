/**
 * Mexico 2026 fiscal baseline — source-indexed candidate rules and arithmetic previews.
 *
 * This is not a legal opinion or a pre-approved tax ruleset. Statutory candidates
 * remain informational until an official source snapshot is archived, its SHA-256
 * is independently checked, and a qualified professional approves a tenant rule
 * through the three-person workflow in migrations 0014.
 */

export interface OfficialSource {
  id: string;
  authority: string;
  instrument: string;
  officialReference: string;
  publicationDate: string | null;
  observedAt?: string;
  effectiveFrom: string | null;
  effectiveTo: string | null;
  applicableFiscalPeriod: { from: string; to: string } | null;
  url: string;
  snapshotSha256: string;
  snapshotPath: string;
  snapshotRetrievedAtUtc: string;
  sourceStatus: "official_source_snapshot_archived_legal_review_pending";
  notes: string[];
}

export interface FiscalRuleCandidate {
  id: string;
  sourceId: string;
  provision: string;
  title: string;
  domain: string;
  conciseEffect: string;
  potentialBeneficiaries: string[];
  requiredFactsToVerify: string[];
  systemControls: string[];
  automationBoundary: string;
  calculator?: string;
  status: "candidate_requires_professional_validation";
}

export const MX_FISCAL_2026_SOURCES: readonly OfficialSource[] = [
  {
    id: "SAT_RMF_2026_INDEX",
    authority: "Servicio de Administración Tributaria",
    instrument: "Official normative index",
    officialReference: "RMF, RGCE y RFA 2026",
    publicationDate: null,
    observedAt: "2026-12-26",
    effectiveFrom: null,
    effectiveTo: null,
    applicableFiscalPeriod: null,
    url: "https://www.sat.gob.mx/minisitio/NormatividadRMFyRGCE/normatividad_rmf_rgce2026.html",
    snapshotSha256: "f3f152e3c6f9e25d34067d4890a67ad74f2d53732b63f0971d8ce90a15101d39",
    snapshotPath: "snapshots/SAT_RMF_2026_INDEX/f3f152e3c6f9e25d34067d4890a67ad74f2d53732b63f0971d8ce90a15101d39.html",
    snapshotRetrievedAtUtc: "2026-12-27T00:49:14Z",
    sourceStatus: "official_source_snapshot_archived_legal_review_pending",
    notes: [
      "The SAT index lists the 2026 RMF and its five modifications, with publication dates 2025-12-28, 2026-07-09, 2026-10-01, 2026-10-02, 2026-10-30 and 2026-12-17.",
      "The index also lists later modifications to several annexes and RGCE; they must be ingested separately when relevant.",
      "For legal support, use the corresponding DOF publication, not only an SAT compilation."
    ]
  },
  {
    id: "SAT_RMF_5TH_2026",
    authority: "Servicio de Administración Tributaria / Secretaría de Hacienda y Crédito Público",
    instrument: "Fifth Resolution of Amendments to the RMF 2026, Annexes 1 and 2",
    officialReference: "Quinta Resolución de Modificaciones a la RMF para 2026",
    publicationDate: "2026-12-17",
    effectiveFrom: "2026-12-18",
    effectiveTo: null,
    applicableFiscalPeriod: null,
    url: "https://www.sat.gob.mx/minisitio/NormatividadRMFyRGCE/documentos2026/rmf/rmf/5aRM_RMF2026_DOF-17122026.pdf",
    snapshotSha256: "6c204c7513613a0aea01db13599dd22333621fe5a6c1ea2a545e3eaccd3d2474",
    snapshotPath: "snapshots/SAT_RMF_5TH_2026/6c204c7513613a0aea01db13599dd22333621fe5a6c1ea2a545e3eaccd3d2474.pdf",
    snapshotRetrievedAtUtc: "2026-12-27T00:49:14Z",
    sourceStatus: "official_source_snapshot_archived_legal_review_pending",
    notes: [
      "The resolution changes RMF rules 2.4.10 and 3.13.1, adds rule 2.1.6 IV and adds weekly diesel-base values to rule 11.7.3.",
      "The second general SAT vacation period runs from 2026-12-18 through 2027-01-04; filings and requests in that period are treated as received on 2027-01-05 under the rule and the SAT Buzón notice."
    ]
  },
  {
    id: "DOF_RFA_2026",
    authority: "Secretaría de Hacienda y Crédito Público / Servicio de Administración Tributaria",
    instrument: "Resolution of Administrative Facilities for 2026",
    officialReference: "Resolución de Facilidades Administrativas 2026, Título 1, Sector Primario",
    publicationDate: "2026-02-17",
    effectiveFrom: "2026-02-18",
    effectiveTo: "2026-12-31",
    applicableFiscalPeriod: { from: "2026-01-01", to: "2026-12-31" },
    url: "https://dof.gob.mx/nota_detalle.php?codigo=5780249&fecha=17/02/2026",
    snapshotSha256: "ac1be26be43ab34e49e36aa8facc64ebd606937987368fbfa4dd563795810a81",
    snapshotPath: "snapshots/DOF_RFA_2026/ac1be26be43ab34e49e36aa8facc64ebd606937987368fbfa4dd563795810a81.html",
    snapshotRetrievedAtUtc: "2026-12-27T00:49:14Z",
    sourceStatus: "official_source_snapshot_archived_legal_review_pending",
    notes: [
      "Transitorio Primero: effective the day after publication and in force through 2026-12-31; the facilities apply to the entire 2026 fiscal year.",
      "This source includes Sector Primario rules 1.1 through 1.16. It also includes unrelated transport-sector provisions not included in this AGAPES pack.",
      "The DOF HTML warns that formatting may be incomplete; archive and compare the official DOF image/PDF before professional approval."
    ]
  },
  {
    id: "DOF_CFF_REFORM_2025",
    authority: "Presidencia de la República / Congreso General",
    instrument: "Decree amending the Federal Fiscal Code",
    officialReference: "Decreto por el que se reforman, adicionan y derogan diversas disposiciones del CFF, DOF 2025-11-07",
    publicationDate: "2025-11-07",
    effectiveFrom: null,
    effectiveTo: null,
    applicableFiscalPeriod: null,
    url: "https://dof.gob.mx/nota_detalle.php?codigo=5772358&fecha=07/11/2025",
    snapshotSha256: "62327a9cac28481fe633d253c42421c1cc1b752aed433a8b334541a1ae46dc1a",
    snapshotPath: "snapshots/DOF_CFF_REFORM_2025/62327a9cac28481fe633d253c42421c1cc1b752aed433a8b334541a1ae46dc1a.html",
    snapshotRetrievedAtUtc: "2026-12-27T00:49:15Z",
    sourceStatus: "official_source_snapshot_archived_legal_review_pending",
    notes: [
      "The decree amends/adds multiple provisions, including 17-H, 17-H Bis, 29-A, 29-A Bis, 30-B, 42, 49 Bis, 59, 81-84, 103-105, 113 Bis, 115 Ter and 141.",
      "Do not assign one blanket effective date: article-level transitory provisions must be checked before any deadline, workflow or penalty is activated.",
      "The 49 Bis procedure must be represented as a formal authority case with its own receipt date, response period, evidence and state transitions, not as a generic CFDI alert."
    ]
  },
  {
    id: "SAT_ANEXO_29_2ND_MOD_2026",
    authority: "Servicio de Administración Tributaria",
    instrument: "Second amendment to Annex 29 of RMF 2026",
    officialReference: "Segunda Modificación al Anexo 29 de la RMF 2026",
    publicationDate: "2026-11-06",
    effectiveFrom: null,
    effectiveTo: null,
    applicableFiscalPeriod: null,
    url: "https://www.sat.gob.mx/minisitio/NormatividadRMFyRGCE/documentos2026/rmf/anexos/SegundaModificacion_Anexo29_DOF-06112026.pdf",
    snapshotSha256: "d263ec1461d3ff71e0d02bd141091cce4c4313b6a127def8d4cfc9c30d100acd",
    snapshotPath: "snapshots/SAT_ANEXO_29_2ND_MOD_2026/d263ec1461d3ff71e0d02bd141091cce4c4313b6a127def8d4cfc9c30d100acd.pdf",
    snapshotRetrievedAtUtc: "2026-12-27T00:49:15Z",
    sourceStatus: "official_source_snapshot_archived_legal_review_pending",
    notes: [
      "The amendment addresses procedures for consulting/downloading LCO, LRFC and L_CNE and adds validations to Annex 20 and electronic invoice complements.",
      "Effective-date and exact validation mapping must be transcribed from the document before changing production CFDI acceptance."
    ]
  }
] as const;

export const MX_AGAPES_RFA_2026_CANDIDATES: readonly FiscalRuleCandidate[] = [
  {
    id: "MX_RFA_2026_1_1_LIVESTOCK_DEFINITION",
    sourceId: "DOF_RFA_2026",
    provision: "RFA 2026, rule 1.1",
    title: "Definition of livestock activities",
    domain: "agapes_profile",
    conciseEffect: "Defines eligible livestock activity to include breeding/fattening of livestock, poultry and animals and first sale of products not industrially transformed; a qualifying buyer exclusively engaged in fattening must own the animals and fatten them for more than three months.",
    potentialBeneficiaries: ["livestock_producer", "livestock_fattening_business"],
    requiredFactsToVerify: ["actual_activity", "animal_ownership", "exclusive_activity", "fattening_period", "industrial_transformation_status"],
    systemControls: ["record animal ownership and lot identity", "record acquisition and fattening dates", "link first sale to production and delivery evidence"],
    automationBoundary: "Do not infer AGAPES status from an industry label or a CFDI product description.",
    status: "candidate_requires_professional_validation",
  },
  {
    id: "MX_RFA_2026_1_2_FIELD_EXPENSE_FACILITY",
    sourceId: "DOF_RFA_2026",
    provision: "RFA 2026, rule 1.2",
    title: "Proof facility for certain primary-sector expenses",
    domain: "isr_deductions",
    conciseEffect: "For qualifying taxpayers under LISR article 74, certain field-labor, livestock-feed and minor expenses may be deducted up to 10% of own income, capped at MXN 800,000 for the year, subject to payment, business nexus, cumulative accounting records and minimum evidence. Each minor expense is capped at MXN 5,000 and the prior-year proportion rule applies. Fuel is excluded.",
    potentialBeneficiaries: ["qualifying_agricultural_person", "qualifying_livestock_person", "qualifying_silvicultural_person", "qualifying_fishing_person", "qualifying_art74_legal_entity"],
    requiredFactsToVerify: ["exclusive_sector_activity", "LISR_article_74_compliance", "payment_evidence", "business_nexus", "cumulative_accounting_record", "minimum_supporting_data", "prior_year_minor_expense_ratio", "other_authorized_deductions", "fuel_exclusion"],
    systemControls: ["separate field labor/feed/minor expense categories", "validate every minor-expense item against MXN 5,000", "retain payee/date/quantity-description/unit value/total", "track year-to-date cap", "require accountant-approved minor-expense adjustment", "exclude fuel"],
    automationBoundary: "The calculator is an arithmetic preview only. Eligibility and the minor-expense prior-year adjustment must be approved by a qualified professional; no deduction is posted or declared automatically.",
    calculator: "previewRfa2026Rule12",
    status: "candidate_requires_professional_validation",
  },
  {
    id: "MX_RFA_2026_1_3_SEMIANNUAL_OPTION",
    sourceId: "DOF_RFA_2026",
    provision: "RFA 2026, rule 1.3",
    title: "Semiannual provisional ISR payments option",
    domain: "tax_calendar",
    conciseEffect: "Certain legal entities taxed under LISR Title II, Chapter VIII may elect semiannual provisional ISR payments, and must align third-party ISR withholdings and VAT returns/payments to the same periods. The 2026 election had a time-limited notice requirement and cannot be changed during the year.",
    potentialBeneficiaries: ["qualifying_agapes_legal_entity"],
    requiredFactsToVerify: ["LISR_article_74_chapter_viii_status", "election_status", "notice_filing_receipt", "withholdings_periods", "vat_periods"],
    systemControls: ["store election and evidence of the filed notice", "lock period cadence for the fiscal year", "reconcile ISR, withholding and VAT calendars"],
    automationBoundary: "Do not enable a historical election or infer that a taxpayer timely filed the notice. 2026 dates are historic by the 2026-12-26 system cut.",
    status: "candidate_requires_professional_validation",
  },
  {
    id: "MX_RFA_2026_1_4_FIELD_WORKER_4_PERCENT",
    sourceId: "DOF_RFA_2026",
    provision: "RFA 2026, rule 1.4",
    title: "Optional 4% ISR withholding for temporary field workers",
    domain: "payroll_withholding",
    conciseEffect: "Qualifying exclusively primary-sector taxpayers meeting articles 74 or 113-E conditions may opt for 4% withholding on payments actually made for temporary field labor, subject to daily per-worker limits: MXN 882 in the Northern Border Free Zone and MXN 630 elsewhere. An individualized 2026 notice is due by 2027-02-15 and payroll CFDI/complements must be issued.",
    potentialBeneficiaries: ["qualifying_art74_taxpayer", "qualifying_art113e_taxpayer"],
    requiredFactsToVerify: ["exclusive_primary_activity", "applicable_lisr_status", "documented_option", "worker_is_temporary_field_worker", "work_location_zone", "daily_payment", "payroll_cfdi_and_complement", "notice_64_isr"],
    systemControls: ["track worker and day-level payments", "validate daily amount against location-specific limit", "segregate workers outside the option", "create 2027-02-15 notice task only where 2026 option was used", "retain payroll CFDI and payment evidence"],
    automationBoundary: "The 4% preview is withheld from use unless a professional confirms eligibility and the option; payments over the applicable cap are routed to ordinary payroll-tax calculation.",
    calculator: "previewRfa2026Rule14",
    status: "candidate_requires_professional_validation",
  },
  {
    id: "MX_RFA_2026_1_5_DISTRIBUTOR_LIQUIDATIONS",
    sourceId: "DOF_RFA_2026",
    provision: "RFA 2026, rule 1.5",
    title: "Distributor liquidations",
    domain: "sales_evidence",
    conciseEffect: "Certain qualifying primary-sector taxpayers operating through foreign distributors without a Mexican permanent establishment or domestic credit unions may use distributor liquidations as sales evidence under the rule's CFDI conditions; copies form part of accounting records.",
    potentialBeneficiaries: ["qualifying_primary_producer_using_distributor"],
    requiredFactsToVerify: ["distributor_type", "residency_and_permanent_establishment_status", "distributor_tax_document", "liquidation_content", "expense_deductibility_if_included"],
    systemControls: ["link liquidation to producer, sales lot, settlement and bank receipt", "store CFDI/distributor references", "restrict expense deductions to eligible supported items"],
    automationBoundary: "Do not treat any marketplace settlement or buyer statement as a qualifying liquidation without review.",
    status: "candidate_requires_professional_validation",
  },
  {
    id: "MX_RFA_2026_1_6_AGRARIAN_ENTITY_EXEMPTION",
    sourceId: "DOF_RFA_2026",
    provision: "RFA 2026, rule 1.6",
    title: "ISR filing facilities for certain agrarian legal entities",
    domain: "tax_obligations",
    conciseEffect: "Certain agrarian-law legal entities under LISR article 74 may have no provisional or annual ISR and related IVA filing obligations for own-activity income when income per member does not exceed 20 annual UMA and aggregate income does not exceed 200 annual UMA; the aggregate 200-UMA ceiling does not apply to ejidos and communities.",
    potentialBeneficiaries: ["eligible_agrarian_legal_entity", "ejido", "community"],
    requiredFactsToVerify: ["agrarian_legal_form", "LISR_article_74_status", "member_count_and_identity", "annual_UMA_value_for_relevant_year", "per_member_income", "aggregate_income", "ejido_or_community_status"],
    systemControls: ["maintain member register and income attribution", "version annual UMA values by effective year", "block exemption when member/aggregate tests are incomplete"],
    automationBoundary: "Do not suppress filing reminders until legal form, income tests and professional approval are complete.",
    status: "candidate_requires_professional_validation",
  },
  {
    id: "MX_RFA_2026_1_7_NON_MEMBER_BUSINESS_FACILITIES",
    sourceId: "DOF_RFA_2026",
    provision: "RFA 2026, rule 1.7",
    title: "Facilities for legal entities not acting on behalf of members",
    domain: "agapes_profile",
    conciseEffect: "Certain legal entities exclusively engaged in primary-sector activities and taxed under LISR Title II, Chapter VIII, which do not carry out business activities on behalf of members, may apply the facilities referred to in the preceding rules.",
    potentialBeneficiaries: ["qualifying_agapes_legal_entity"],
    requiredFactsToVerify: ["exclusive_primary_activity", "LISR_title_II_chapter_VIII_status", "business_activities_on_behalf_of_members"],
    systemControls: ["record whether entity operates for members", "apply only the facilities legally available to its classification"],
    automationBoundary: "Do not assume the same rule set for member-account entities and non-member operating entities.",
    status: "candidate_requires_professional_validation",
  },
  {
    id: "MX_RFA_2026_1_8_SMALL_PAYMENT_METHOD_EXCEPTION",
    sourceId: "DOF_RFA_2026",
    provision: "RFA 2026, rule 1.8",
    title: "Payment-method exception for certain small payments",
    domain: "payments_control",
    conciseEffect: "Certain payments to exclusively primary-sector taxpayers not exceeding MXN 5,000 to the same person in the same calendar month are exempt from the specified named-cheque/card/authorized-wallet payment requirement.",
    potentialBeneficiaries: ["payer_of_qualifying_primary_sector_supplier"],
    requiredFactsToVerify: ["supplier_qualifying_primary_sector_status", "same_payee_monthly_aggregate", "payment_amount"],
    systemControls: ["aggregate by payer/payee/calendar month", "alert before crossing MXN 5,000", "retain supplier qualification evidence"],
    automationBoundary: "Do not interpret this as a general cash-payment allowance or as an exemption from CFDI/recordkeeping requirements.",
    calculator: "checkRfa2026Rule18",
    status: "candidate_requires_professional_validation",
  },
  {
    id: "MX_RFA_2026_1_9_FUEL_PAYMENT_MIX",
    sourceId: "DOF_RFA_2026",
    provision: "RFA 2026, rule 1.9",
    title: "Fuel payment-method facility",
    domain: "fuel_controls",
    conciseEffect: "Certain exclusively primary-sector taxpayers may use alternative payment methods for fuel up to 15% of total activity fuel payments; the CFDI must state the supplier's valid hydrocarbon permit details and the permit must not be suspended when the CFDI is issued.",
    potentialBeneficiaries: ["qualifying_art74_taxpayer", "qualifying_art113e_taxpayer"],
    requiredFactsToVerify: ["exclusive_primary_activity", "LISR_article_74_or_113e_status", "fuel_spend_by_payment_method", "supplier_permit_number", "permit_validity_on_invoice_date", "cfdi_data"],
    systemControls: ["aggregate fuel payment mix year-to-date", "verify supplier permit for invoice date", "flag CFDI missing permit data", "do not include fuel in rule 1.2 expenses"],
    automationBoundary: "A supplier permit is not considered verified based only on user-entered text; retain the official verification evidence.",
    calculator: "checkRfa2026Rule19",
    status: "candidate_requires_professional_validation",
  },
  {
    id: "MX_RFA_2026_1_10_VAT_BY_MEMBERS",
    sourceId: "DOF_RFA_2026",
    provision: "RFA 2026, rule 1.10",
    title: "VAT compliance and liquidation for members",
    domain: "member_accounting",
    conciseEffect: "Certain legal entities meeting article 74 conditions may handle VAT obligations on behalf of members, issue the specified CFDI de retenciones e información de pagos with Complemento de Liquidación, and submit global VAT returns for their operations and members' operations performed through the entity.",
    potentialBeneficiaries: ["qualifying_agapes_legal_entity_operating_for_members"],
    requiredFactsToVerify: ["member_relationship", "member_tax_id_or_curp", "operation_through_entity", "member_income_and_deduction_attribution", "complement_publication_and_version"],
    systemControls: ["member-level subledger", "consecutive liquidation numbering", "member income/deduction/tax attribution", "global-vs-member return reconciliation"],
    automationBoundary: "The Complemento de Liquidación availability and exact version must be checked at the date of issuance; do not fabricate the complement.",
    status: "candidate_requires_professional_validation",
  },
  {
    id: "MX_RFA_2026_1_11_AGAPES_30_PERCENT_REDUCTION",
    sourceId: "DOF_RFA_2026",
    provision: "RFA 2026, rule 1.11",
    title: "30% ISR reduction for qualifying producer entities",
    domain: "isr_calculation",
    conciseEffect: "Certain producer societies/associations and other exclusively primary-sector legal entities made only of individual persons may reduce the tax determined under LISR article 74 by 30% if income per partner does not exceed 423 annual UMA and total entity income does not exceed 4,230 annual UMA.",
    potentialBeneficiaries: ["qualifying_producer_society", "qualifying_primary_sector_legal_entity"],
    requiredFactsToVerify: ["entity_exclusively_primary_sector", "all_members_are_individuals", "annual_income_per_member", "aggregate_annual_income", "annual_UMA_value", "article_74_tax_calculation"],
    systemControls: ["member-by-member annual income aggregation", "version annual UMA", "retain member composition and annual close evidence"],
    automationBoundary: "Do not calculate or apply the reduction until the base ISR calculation, UMA thresholds and member eligibility are professionally approved.",
    status: "candidate_requires_professional_validation",
  },
  {
    id: "MX_RFA_2026_1_12_VAT_SUPPLIER_INFORMATION",
    sourceId: "DOF_RFA_2026",
    provision: "RFA 2026, rule 1.12",
    title: "VAT supplier information timing",
    domain: "vat_reporting",
    conciseEffect: "Taxpayers choosing the semiannual option under rule 1.3 submit the specified VAT supplier information on the same deadlines as their ISR provisional payments; qualifying entities complying for members submit the information globally for the relevant operations.",
    potentialBeneficiaries: ["qualifying_agapes_semiannual_option", "qualifying_agapes_entity_operating_for_members"],
    requiredFactsToVerify: ["valid_rule_1_3_option", "period_calendar", "member_operating_model", "supplier_vat_data"],
    systemControls: ["align DIOT/supplier-information calendar to the approved option", "reconcile global and member transactions"],
    automationBoundary: "Do not change statutory filing cadence from the generic monthly calendar without evidence of a valid option.",
    status: "candidate_requires_professional_validation",
  },
  {
    id: "MX_RFA_2026_1_13_FUEL_TAX_CREDIT",
    sourceId: "DOF_RFA_2026",
    provision: "RFA 2026, rule 1.13",
    title: "Fuel stimulus credit for qualifying primary-sector taxpayers",
    domain: "tax_credits",
    conciseEffect: "Qualifying article 74 primary-sector taxpayers with annual ISR income below MXN 60 million may credit the applicable LIF article 20(A)(II) stimulus against own ISR or specified withholdings, subject to the rule; the facility does not apply to taxpayers requesting the referenced fuel-stimulus refund.",
    potentialBeneficiaries: ["qualifying_art74_primary_sector_taxpayer"],
    requiredFactsToVerify: ["article_74_status", "annual_ISR_income", "fuel_import_or_acquisition", "stimulus_source_and_amount", "refund_request_status", "credit_already_used"],
    systemControls: ["track stimulus source, period and tax application", "prevent duplicate crediting", "include credited stimulus in cumulative income when required"],
    automationBoundary: "Do not calculate the underlying LIF stimulus from this rule alone; separate official LIF, commodity and fuel data validation is required.",
    status: "candidate_requires_professional_validation",
  },
  {
    id: "MX_RFA_2026_1_14_FUEL_STIMULUS_NOTICE",
    sourceId: "DOF_RFA_2026",
    provision: "RFA 2026, rule 1.14",
    title: "Notice after first application of qualifying fuel stimulus",
    domain: "tax_credit_notice",
    conciseEffect: "Taxpayers applying the fuel/diesel stimulus under the specified LIF article 20 provisions must submit the first-use notice within 15 days after filing the first provisional, definitive or annual return in which the stimulus is applied, as applicable.",
    potentialBeneficiaries: ["qualifying_primary_sector_taxpayer_applying_fuel_stimulus"],
    requiredFactsToVerify: ["exact_LIF_article_20_stimulus_used", "first_return_with_stimulus", "return_filing_receipt", "notice_filing_receipt", "stimulus_first_use_date"],
    systemControls: ["derive the notice deadline from the SAT filing receipt", "store the first-use notice and its receipt", "prevent duplicate first-use notices", "distinguish LIF article 20 stimulus from other diesel credits"],
    automationBoundary: "Do not create a fixed annual deadline; the 15-day clock starts after the first return in which the qualifying stimulus is applied.",
    status: "candidate_requires_professional_validation",
  },
  {
    id: "MX_RFA_2026_1_15_AGAPES_MEMBER_NOTICE_RELIEF",
    sourceId: "DOF_RFA_2026",
    provision: "RFA 2026, rule 1.15",
    title: "Relief from routine RFC notice of members for qualifying AGAPES entities",
    domain: "taxpayer_registry",
    conciseEffect: "Certain exclusively primary-sector legal entities complying under LISR article 74 are relieved from the ordinary RFC notice identifying partners, shareholders, associates and other persons in their governing structure, except when the tax authority specifically requests it.",
    potentialBeneficiaries: ["qualifying_art74_primary_sector_legal_entity"],
    requiredFactsToVerify: ["legal_entity_status", "exclusive_primary_sector_activity", "article_74_status", "members_register", "authority_request_status"],
    systemControls: ["retain the current internal member register and supporting corporate documents", "monitor official SAT requests", "open a deadline-controlled task if the authority requests the information"],
    automationBoundary: "This relief does not mean the entity may omit its internal beneficial-owner/member records or ignore a specific authority request.",
    status: "candidate_requires_professional_validation",
  },
  {
    id: "MX_RFA_2026_1_16_FISHING_FORESTRY_COOPERATIVE_EXEMPTION",
    sourceId: "DOF_RFA_2026",
    provision: "RFA 2026, rule 1.16",
    title: "MXN 900,000 primary-sector exemption for qualifying fishing/forestry cooperative members",
    domain: "member_level_isr_exemption",
    conciseEffect: "Individual members of qualifying production cooperatives dedicated exclusively to fishing or forestry, holding a federal concession or permit, may opt through the cooperative for the LISR article 113-E ninth-paragraph exemption up to MXN 900,000 per member, based on that member's total income from the qualifying activities effectively collected during the fiscal year. The option requires all members to elect it, members to be individuals, and the cooperative not to apply the LISR article 74 eleventh-paragraph exemption.",
    potentialBeneficiaries: ["eligible_fishing_production_cooperative", "eligible_forestry_production_cooperative", "individual_cooperative_member"],
    requiredFactsToVerify: ["exclusive_fishing_or_forestry_activity", "valid_federal_concession_or_permit", "all_members_are_individuals", "unanimous_member_election", "no_article_74_eleventh_paragraph_exemption", "member_by_member_income_effectively_collected", "updated_member_list_filed_by_2026_07_01", "monthly_cumulative_member_income_reports", "distributions_and_advances_over_member_exemption"],
    systemControls: ["keep a member-level income ledger and individual election evidence", "record and verify the member list filed by 2026-07-01", "reconcile monthly cumulative reports due by the 17th of the following month", "segregate each member's MXN 900,000 ceiling", "route earnings/advances above the ceiling to article 94/96 payroll/tax review"],
    automationBoundary: "Do not apply the cooperative route to all AGAPES entities or non-cooperative producers. Do not calculate tax on excess distributions without the applicable payroll facts and professional approval.",
    status: "candidate_requires_professional_validation",
  }
] as const;

export const MX_CFF_CONTROL_CANDIDATES_2026: readonly FiscalRuleCandidate[] = [
  {
    id: "MX_CFF_2025_AMENDMENTS_CSD_MONITORING",
    sourceId: "DOF_CFF_REFORM_2025",
    provision: "CFF articles 17-H and 17-H Bis, as amended",
    title: "Certificate of seal digital risk monitoring",
    domain: "tax_identity_and_compliance",
    conciseEffect: "The 2025 decree amended existing temporary CSD restriction grounds and added new grounds. A rule-by-rule mapping to the consolidated CFF and each transitory provision is required before triggering a taxpayer-specific legal conclusion.",
    potentialBeneficiaries: ["all_taxpayers_issuing_cfdi"],
    requiredFactsToVerify: ["current_CFF_text", "taxpayer_regime", "notice_or_authority_event", "CFDI_and_return_reconciliation", "effective_date_for_specific_amendment"],
    systemControls: ["reconcile CFDI and returns", "monitor official notices and deadlines", "preserve source XML/payment/bank evidence", "track CSD status only from authoritative evidence"],
    automationBoundary: "NODALTRA may flag a discrepancy for review; it must not assert that the CSD is restricted or that a statutory ground is met without an official status/notice.",
    status: "candidate_requires_professional_validation",
  },
  {
    id: "MX_CFF_2025_ARTICLE_49_BIS_CASE",
    sourceId: "DOF_CFF_REFORM_2025",
    provision: "CFF article 49 Bis",
    title: "Formal procedure concerning presumed false CFDI issuance",
    domain: "authority_case_management",
    conciseEffect: "The decree added a specific procedure concerning presumed false CFDI issuance. Its procedural states, service/receipt evidence, response windows and effects must be implemented from the exact operative text and updated practice, not guessed from a generic audit workflow.",
    potentialBeneficiaries: ["CFDI_issuer_subject_to_formal_procedure"],
    requiredFactsToVerify: ["official_notice", "service_date", "procedure_state", "statutory_deadline", "evidence_submitted", "final_resolution"],
    systemControls: ["open a formal authority case only from an authenticated notice", "preserve the original notice and receipt timestamp", "calculate deadline from the applicable legal calendar", "require counsel/contador review before response"],
    automationBoundary: "No automatic admissions, submissions, appeals, public-status claims or CSD changes.",
    status: "candidate_requires_professional_validation",
  },
  {
    id: "MX_CFF_2025_ARTICLES_29A_29ABIS_30B",
    sourceId: "DOF_CFF_REFORM_2025",
    provision: "CFF articles 29-A, 29-A Bis and 30-B, as amended/added",
    title: "CFDI integrity, cancellation and information-system controls",
    domain: "cfdi_integrity",
    conciseEffect: "The decree amended CFDI requirements and cancellation provisions and added article 30-B. Exact data fields, applicability and effective dates must be sourced from the consolidated text and associated RMF/technical annexes.",
    potentialBeneficiaries: ["taxpayers_issuing_or_receiving_cfdi"],
    requiredFactsToVerify: ["consolidated_CFF_text", "CFDI_version_and_complement", "applicable_RMF_rule", "relevant_technical_annex", "transaction_evidence"],
    systemControls: ["version CFDI validators", "retain XML and cancellation/acceptance history", "reconcile CFDI to contract, delivery, payment and accounting"],
    automationBoundary: "Do not invent new CFDI fields or reject an invoice based on an unvalidated interpretation.",
    status: "candidate_requires_professional_validation",
  },
  {
    id: "MX_RMF_2026_5TH_CHANGELOG",
    sourceId: "SAT_RMF_5TH_2026",
    provision: "RMF 2026 rules 2.1.6, 2.4.10, 3.13.1 and 11.7.3",
    title: "December RMF 2026 amendments",
    domain: "tax_calendar_and_registration",
    conciseEffect: "Adds the second SAT holiday period (2026-12-18 to 2027-01-04), updates certain remote RFC-registration options including eligible individuals who may elect RESICO, revises the RESICO RFC inscription procedure, and adds weekly diesel-base entries for November/December 2026.",
    potentialBeneficiaries: ["eligible_individual_RFC_applicant", "taxpayer_with_SAT_procedure_due_in_holiday_period", "eligible_diesel_stimulus_claimant"],
    requiredFactsToVerify: ["procedure_type", "taxpayer_person_type", "RESICO_eligibility", "application_received_date", "diesel_purchase_date_and_source"],
    systemControls: ["version holiday/business-day calendar", "shift receipt date for the period only when legally applicable", "keep RFC/RESICO onboarding evidence", "store diesel values by exact effective week"],
    automationBoundary: "The calendar rule affects date handling; it does not extend every private contractual or non-SAT deadline.",
    status: "candidate_requires_professional_validation",
  },
  {
    id: "MX_RMF_2026_ANNEX29_CFDI_VALIDATION",
    sourceId: "SAT_ANEXO_29_2ND_MOD_2026",
    provision: "Second amendment to Annex 29, 2026",
    title: "CFDI certification and lookup validation updates",
    domain: "cfdi_validation",
    conciseEffect: "Contains updates concerning LCO, LRFC and L_CNE consultation/download and additional validations to Annex 20 and electronic invoice complements.",
    potentialBeneficiaries: ["CFDI_issuer", "CFDI_receiver", "PAC_or_validation_operator"],
    requiredFactsToVerify: ["exact_annex_revision", "applicable_effective_date", "CFDI_version", "complement_type", "authority_lookup_result"],
    systemControls: ["version validation rules with annex release", "store the lookup source and timestamp", "retain rejection/acceptance reason and validator version"],
    automationBoundary: "Do not claim to be a PAC or alter SAT certification; local validation is advisory unless the system is operating under the required authorization.",
    status: "candidate_requires_professional_validation",
  }
] as const;

export const MX_FISCAL_2026_RULEPACK = {
  packId: "MX-FISCAL-2026-AGAPES-BASELINE",
  version: "1.1.0",
  asOfDate: "2026-12-26",
  jurisdiction: "MX-FED",
  status: "informational_candidates_only",
  sourceSnapshots: {
    archiveRequired: true,
    sha256Verified: true,
    archiveManifestPath: "specification/source-archive/mexico/snapshots.lock.json",
    independentHumanSourceVerificationRequired: true,
    professionalApprovalRequired: true
  },
  calendar: [
    {
      id: "SAT_2026_YEAR_END_HOLIDAY",
      startsOn: "2026-12-18",
      endsOn: "2027-01-04",
      deemedReceiptDate: "2027-01-05",
      sourceId: "SAT_RMF_5TH_2026",
      scope: "SAT procedures and filings covered by CFF article 12 and RMF rule 2.1.6; do not apply to unrelated private deadlines."
    },
    {
      id: "AGAPES_RFA_4_PERCENT_2026_NOTICE",
      dueOn: "2027-02-15",
      sourceId: "DOF_RFA_2026",
      scope: "Only qualifying taxpayers that elected the 4% option for temporary field workers in fiscal year 2026; individualized notice plus corresponding payroll CFDI/complement."
    },
    {
      id: "AGAPES_RFA_1_14_FUEL_STIMULUS_NOTICE",
      deadlineRule: "Within 15 days after filing the first return in which the qualifying fuel stimulus is applied",
      sourceId: "DOF_RFA_2026",
      scope: "Only if the cooperative/taxpayer applies the exact LIF article 20 stimulus covered by RFA 1.14; calculate from the actual filing receipt."
    },
    {
      id: "AGAPES_RFA_1_16_MEMBER_LIST_2026",
      dueOn: "2026-07-01",
      sourceId: "DOF_RFA_2026",
      scope: "Only qualifying fishing/forestry production cooperatives that elect the member exemption route under RFA 1.16."
    },
    {
      id: "AGAPES_RFA_2026_END",
      endsOn: "2026-12-31",
      appliesToFiscalPeriod: { from: "2026-01-01", to: "2026-12-31" },
      sourceId: "DOF_RFA_2026",
      scope: "2026 administrative facilities; rule 1.4 creates a follow-up notice deadline in 2027 for qualifying 2026 use."
    }
  ],
  sources: MX_FISCAL_2026_SOURCES,
  rules: [...MX_AGAPES_RFA_2026_CANDIDATES, ...MX_CFF_CONTROL_CANDIDATES_2026],
  activationPolicy: "No rule in this pack is legally operative for a tenant until its source snapshot is archived and hashed, an independent reviewer verifies the source, a third person approves the interpretation, and an organization-scoped immutable rule version is created."
} as const;

function assertCents(value: unknown, field: string, allowZero = true): number {
  if (!Number.isSafeInteger(value) || (value as number) < (allowZero ? 0 : 1)) {
    throw new TypeError(field + " must be a safe integer amount in MXN cents.");
  }
  return value as number;
}

function assertMonth(value: string): void {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) {
    throw new TypeError("calendarMonth must use YYYY-MM.");
  }
}

function allocateProportionally(
  amountCents: number,
  categories: { key: string; amountCents: number }[]
): Record<string, number> {
  const total = categories.reduce((sum, item) => sum + BigInt(item.amountCents), 0n);
  const amount = BigInt(amountCents);
  if (total === 0n || amount === 0n) return Object.fromEntries(categories.map((item) => [item.key, 0]));
  const parts = categories.map((item, index) => {
    const numerator = amount * BigInt(item.amountCents);
    return {
      key: item.key,
      index,
      floor: numerator / total,
      remainder: numerator % total
    };
  });
  let remaining = amount - parts.reduce((sum, part) => sum + part.floor, 0n);
  const priority = [...parts].sort((a, b) => {
    if (a.remainder === b.remainder) return a.index - b.index;
    return a.remainder > b.remainder ? -1 : 1;
  });
  for (const part of priority) {
    if (remaining <= 0n) break;
    part.floor += 1n;
    remaining -= 1n;
  }
  return Object.fromEntries(parts.map((part) => [part.key, Number(part.floor)]));
}

export interface Rfa12PreviewInput {
  professionalEligibilityConfirmed: boolean;
  totalOwnIncomeCents: number;
  annualAccruedIncomeCents: number;
  otherAuthorizedDeductionsCents: number;
  temporaryFieldLaborCents: number;
  livestockFeedCents: number;
  minorExpenseItemsCents: number[];
  /** Amount after the prior-year minor-expense proportion test, approved by the accountant. */
  minorExpenseAdjustedCents: number;
}

export function previewRfa2026Rule12(input: Rfa12PreviewInput) {
  if (input.professionalEligibilityConfirmed !== true) {
    throw new TypeError("A qualified professional must confirm RFA 1.2 eligibility before an estimate is produced.");
  }
  const totalOwnIncome = assertCents(input.totalOwnIncomeCents, "totalOwnIncomeCents");
  const annualAccruedIncome = assertCents(input.annualAccruedIncomeCents, "annualAccruedIncomeCents");
  const otherDeductions = assertCents(input.otherAuthorizedDeductionsCents, "otherAuthorizedDeductionsCents");
  const labor = assertCents(input.temporaryFieldLaborCents, "temporaryFieldLaborCents");
  const feed = assertCents(input.livestockFeedCents, "livestockFeedCents");
  if (!Array.isArray(input.minorExpenseItemsCents) || input.minorExpenseItemsCents.length > 10000) {
    throw new TypeError("minorExpenseItemsCents must be an array of at most 10,000 items.");
  }
  const minorItems = input.minorExpenseItemsCents.map((value, index) =>
    assertCents(value, "minorExpenseItemsCents[" + index + "]", false)
  );
  if (minorItems.some((value) => value > 500000)) {
    throw new RangeError("Each minor expense must be no greater than MXN 5,000 under RFA 1.2.");
  }
  const minorTotalBig = minorItems.reduce((sum, value) => sum + BigInt(value), 0n);
  if (minorTotalBig > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError("Minor expense total exceeds the safe calculation range.");
  const minorTotal = Number(minorTotalBig);
  const minorAdjusted = assertCents(input.minorExpenseAdjustedCents, "minorExpenseAdjustedCents");
  if (minorAdjusted > minorTotal) {
    throw new RangeError("The professionally adjusted minor-expense amount cannot exceed the documented minor expenses.");
  }

  const categories = [
    { key: "temporaryFieldLaborCents", amountCents: labor },
    { key: "livestockFeedCents", amountCents: feed },
    { key: "minorExpenseAdjustedCents", amountCents: minorAdjusted }
  ];
  const eligibleExpenseTotalBig = categories.reduce((sum, item) => sum + BigInt(item.amountCents), 0n);
  if (eligibleExpenseTotalBig > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new RangeError("Eligible expense total exceeds the safe calculation range.");
  }
  const eligibleExpenseTotal = Number(eligibleExpenseTotalBig);
  const incomeCap = Number(BigInt(totalOwnIncome) / 10n);
  const annualCap = 80000000;
  const ruleCap = Math.min(incomeCap, annualCap);
  const availableBase = Math.max(0, annualAccruedIncome - otherDeductions);
  const permittedTotal = Math.min(eligibleExpenseTotal, ruleCap, availableBase);
  const allocation = allocateProportionally(permittedTotal, categories);

  return {
    currencyCode: "MXN",
    calculationMode: "arithmetical_preview_only",
    ruleReference: "RFA 2026 rule 1.2",
    totalOwnIncomeCapCents: incomeCap,
    annualMaximumCents: annualCap,
    applicableRuleCapCents: ruleCap,
    eligibleExpensesBeforeRuleCapCents: eligibleExpenseTotal,
    availableTaxBaseAfterOtherDeductionsCents: availableBase,
    estimatedFacilityAmountCents: permittedTotal,
    allocationByCategoryCents: allocation,
    minorExpenseCount: minorItems.length,
    minorExpenseAdjustedByProfessional: true,
    reviewRequired: true,
    postingOrFilingPerformed: false,
    limitations: [
      "Eligibility under LISR article 74 and exclusive activity was confirmed outside this calculator by a qualified professional.",
      "The prior-year proportion/adjustment for minor expenses was calculated and approved by a qualified professional.",
      "The result is bounded by income less other authorized deductions; fuel is excluded.",
      "This is not a determination of tax deductibility and is not posted to accounting or a tax return."
    ]
  } as const;
}

export interface Rfa14DailyPayment {
  workerReference: string;
  workDate: string;
  paymentCents: number;
}

export function previewRfa2026Rule14(input: {
  professionalEligibilityConfirmed: boolean;
  optedIntoFourPercent: boolean;
  locationZone: "ZLFN" | "REST_OF_MX";
  dailyPayments: Rfa14DailyPayment[];
}) {
  if (input.professionalEligibilityConfirmed !== true || input.optedIntoFourPercent !== true) {
    throw new TypeError("RFA 1.4 eligibility and exercise of the option must be professionally confirmed.");
  }
  if (!Array.isArray(input.dailyPayments) || input.dailyPayments.length === 0 || input.dailyPayments.length > 5000) {
    throw new TypeError("dailyPayments must contain between 1 and 5,000 worker-day records.");
  }
  if (input.locationZone !== "ZLFN" && input.locationZone !== "REST_OF_MX") {
    throw new TypeError("locationZone must be ZLFN or REST_OF_MX.");
  }
  const cap = input.locationZone === "ZLFN" ? 88200 : 63000;
  const grouped = new Map<string, { workerReference: string; workDate: string; paymentCents: bigint }>();
  for (const [index, item] of input.dailyPayments.entries()) {
    if (!item.workerReference || item.workerReference.length > 120) {
      throw new TypeError("dailyPayments[" + index + "].workerReference is required.");
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(item.workDate)) {
      throw new TypeError("dailyPayments[" + index + "].workDate must use YYYY-MM-DD.");
    }
    const [year, month, day] = item.workDate.split("-").map(Number);
    const parsed = new Date(Date.UTC(year!, month! - 1, day!));
    if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month! - 1 || parsed.getUTCDate() !== day) {
      throw new TypeError("dailyPayments[" + index + "].workDate is not a valid calendar date.");
    }
    const cents = assertCents(item.paymentCents, "dailyPayments[" + index + "].paymentCents", false);
    const key = item.workerReference + "\u0000" + item.workDate;
    const current = grouped.get(key);
    grouped.set(key, {
      workerReference: item.workerReference,
      workDate: item.workDate,
      paymentCents: (current?.paymentCents ?? 0n) + BigInt(cents)
    });
  }
  const payments = [...grouped.values()].map((item) => {
    if (item.paymentCents > BigInt(Number.MAX_SAFE_INTEGER)) {
      throw new RangeError("Worker-day payment total exceeds the safe calculation range.");
    }
    return { ...item, paymentCents: Number(item.paymentCents) };
  });
  const outOfCap = payments.filter((item) => item.paymentCents > cap);
  if (outOfCap.length) {
    return {
      currencyCode: "MXN",
      calculationMode: "eligibility_screen_only",
      eligibleForFourPercentPreview: false,
      dailyCapCents: cap,
      outOfCapPayments: outOfCap,
      totalTemporaryFieldLaborPaymentsCents: null,
      estimatedFourPercentWithholdingCents: null,
      route: "ordinary_payroll_tax_calculation_and_professional_review",
      postingOrFilingPerformed: false
    } as const;
  }
  const totalPaymentsBig = payments.reduce((sum, item) => sum + BigInt(item.paymentCents), 0n);
  if (totalPaymentsBig > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError("Payroll total exceeds the safe calculation range.");
  const totalPayments = Number(totalPaymentsBig);
  const withholding = Number(totalPaymentsBig * 4n / 100n);
  return {
    currencyCode: "MXN",
    calculationMode: "arithmetical_preview_only",
    eligibleForFourPercentPreview: true,
    dailyCapCents: cap,
    totalTemporaryFieldLaborPaymentsCents: totalPayments,
    estimatedFourPercentWithholdingCents: withholding,
    route: "review_payroll_cfdi_complements_and_2027_02_15_notice",
    postingOrFilingPerformed: false
  } as const;
}

export function checkRfa2026Rule18(input: {
  supplierQualificationProfessionallyConfirmed: boolean;
  calendarMonth: string;
  paymentsToSamePersonCents: number[];
}) {
  if (input.supplierQualificationProfessionallyConfirmed !== true) {
    throw new TypeError("Supplier primary-sector qualification must be professionally confirmed.");
  }
  assertMonth(input.calendarMonth);
  if (!Array.isArray(input.paymentsToSamePersonCents) || input.paymentsToSamePersonCents.length === 0) {
    throw new TypeError("At least one payment is required.");
  }
  const totalBig = input.paymentsToSamePersonCents.reduce(
    (sum, value, index) => sum + BigInt(assertCents(value, "paymentsToSamePersonCents[" + index + "]", false)),
    0n
  );
  if (totalBig > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError("Monthly payment total exceeds the safe calculation range.");
  const total = Number(totalBig);
  return {
    currencyCode: "MXN",
    calendarMonth: input.calendarMonth,
    monthlyPaymentsToSamePersonCents: total,
    thresholdCents: 500000,
    exceptionWithinRule18: total <= 500000,
    reviewRequired: true,
    note: "This is only the RFA 1.8 payment-method threshold; it is not an exemption from CFDI or accounting evidence."
  } as const;
}

export function checkRfa2026Rule19(input: {
  professionalEligibilityConfirmed: boolean;
  fuelPayments: { amountCents: number; paymentMethod: "authorized" | "alternative"; supplierPermitVerifiedAtInvoiceDate: boolean }[];
}) {
  if (input.professionalEligibilityConfirmed !== true) {
    throw new TypeError("RFA 1.9 eligibility must be professionally confirmed.");
  }
  if (!Array.isArray(input.fuelPayments) || input.fuelPayments.length === 0) {
    throw new TypeError("At least one fuel payment is required.");
  }
  const payments = input.fuelPayments.map((payment, index) => ({
    amountCents: assertCents(payment.amountCents, "fuelPayments[" + index + "].amountCents", false),
    paymentMethod: payment.paymentMethod,
    supplierPermitVerifiedAtInvoiceDate: payment.supplierPermitVerifiedAtInvoiceDate === true
  }));
  if (payments.some((payment) => payment.paymentMethod !== "authorized" && payment.paymentMethod !== "alternative")) {
    throw new TypeError("Fuel payment method must be authorized or alternative.");
  }
  const totalBig = payments.reduce((sum, payment) => sum + BigInt(payment.amountCents), 0n);
  const alternativeBig = payments.filter((payment) => payment.paymentMethod === "alternative")
    .reduce((sum, payment) => sum + BigInt(payment.amountCents), 0n);
  if (totalBig > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError("Fuel payment total exceeds the safe calculation range.");
  const total = Number(totalBig);
  const alternative = Number(alternativeBig);
  const alternativeShareBasisPoints = Number(alternativeBig * 10000n / totalBig);
  const paymentMixWithinLimit = alternativeBig * 10000n <= totalBig * 1500n;
  const allPermitsVerified = payments.every((payment) => payment.supplierPermitVerifiedAtInvoiceDate);
  return {
    currencyCode: "MXN",
    totalFuelPaymentsCents: total,
    alternativeMethodPaymentsCents: alternative,
    alternativeShareBasisPoints,
    maximumShareBasisPoints: 1500,
    paymentMixWithinLimit,
    allPermitsVerified,
    controlPasses: paymentMixWithinLimit && allPermitsVerified,
    reviewRequired: true,
    postingOrFilingPerformed: false
  } as const;
}
