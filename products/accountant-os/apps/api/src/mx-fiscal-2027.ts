/**
 * Mexico 2027 transition pack.
 *
 * Read-only fiscal candidates and conservative arithmetic screening only.
 * The pack is not a legal opinion and never creates/approves tenant rules,
 * tax entries, payroll, VAT returns, notices or SAT submissions.
 */

export interface Mexico2027OfficialSource {
  id: string;
  authority: string;
  instrument: string;
  officialReference: string;
  publicationDate: string;
  effectiveFrom: string;
  url: string;
  snapshotSha256: string;
  snapshotPath: string;
  snapshotRetrievedAtUtc: string;
  sourceStatus: "official_source_snapshot_archived_legal_review_pending";
  notes: string[];
}

export interface Mexico2027RuleCandidate {
  id: string;
  sourceId: string;
  provision: string;
  title: string;
  domain: string;
  conciseEffect: string;
  requiredFactsToVerify: string[];
  systemControls: string[];
  automationBoundary: string;
  status: "candidate_requires_professional_validation";
}

export const MX_FISCAL_2027_SOURCES: readonly Mexico2027OfficialSource[] = [
  {
    id: "DOF_LISR_REFORM_2027",
    authority: "Secretaría de Hacienda y Crédito Público",
    instrument: "Decree amending the Income Tax Law",
    officialReference: "Decreto por el que se reforman, adicionan y derogan diversas disposiciones de la LISR, DOF 2026-11-13",
    publicationDate: "2026-11-13",
    effectiveFrom: "2027-01-01",
    url: "https://dof.gob.mx/nota_detalle.php?codigo=5803758&fecha=13/11/2026",
    snapshotSha256: "eb4d7ab124f9f77e4f32dc8516b781ead5d5566d44ad4bb4bd1312059226f6cc",
    snapshotPath: "snapshots/DOF_LISR_REFORM_2027/eb4d7ab124f9f77e4f32dc8516b781ead5d5566d44ad4bb4bd1312059226f6cc.html",
    snapshotRetrievedAtUtc: "2026-12-27T00:49:15Z",
    sourceStatus: "official_source_snapshot_archived_legal_review_pending",
    notes: [
      "The decree takes effect on 2027-01-01 under its first transitory article.",
      "Article 113-E raises the general annual RESICO individual income ceiling to MXN 5,000,000 and updates monthly/annual rates and tables.",
      "Article 113-E also changes the ISR exemption for qualifying individuals exclusively engaged in primary-sector activities to MXN 1,000,000 of gross income effectively collected in the fiscal year.",
      "New LISR articles 78-A to 78-F introduce factor/limit mechanisms for specified deductions and losses of certain Title II entities with accumulated income above MXN 50,000,000; article 78-E excludes entities under Title II Chapter VIII (AGAPES) from the referenced mechanism.",
      "The decree also includes a Plan Mexico investment and training incentive with separate eligibility, project and committee-certification conditions; implementing guidelines are required before automation."
    ]
  },
  {
    id: "DOF_LIF_2027",
    authority: "Secretaría de Hacienda y Crédito Público",
    instrument: "Federal Revenue Law for fiscal year 2027",
    officialReference: "Ley de Ingresos de la Federación para el Ejercicio Fiscal de 2027, DOF 2026-11-13",
    publicationDate: "2026-11-13",
    effectiveFrom: "2027-01-01",
    url: "https://dof.gob.mx/nota_detalle.php?codigo=5803757&fecha=13/11/2026",
    snapshotSha256: "f076a312b706a5f8efee1c70a2b8944e5e5ce1f8b32b49fac8e3a1d0bf44bc35",
    snapshotPath: "snapshots/DOF_LIF_2027/f076a312b706a5f8efee1c70a2b8944e5e5ce1f8b32b49fac8e3a1d0bf44bc35.html",
    snapshotRetrievedAtUtc: "2026-12-27T00:49:16Z",
    sourceStatus: "official_source_snapshot_archived_legal_review_pending",
    notes: [
      "Article 25, section XVIII introduces an optional 7% VAT payment method for persons under the specified RESICO individual or legal-entity chapters, subject to conditions.",
      "The option is based on taxable amounts actually collected, requires monthly definitive payments, does not allow crediting VAT transferred/paid on purchases or imports, and allows credit only for VAT withheld during the month.",
      "The option is irrevocable during the fiscal year, applies to full calendar months and requires notice within 30 days after the first collection in the year. The IVA transferred to the customer remains at the LIVA rate for the underlying activity; only the monthly payment uses 7%. Exact eligibility and import thresholds must be professionally verified.",
      "For specified corporate sellers through platforms, the withholding is 2.5% when the seller provides its RFC and 20% in substitution if it does not; the withheld amount may be credited against provisional or annual ISR."
    ]
  },
  {
    id: "INEGI_UMA_2026",
    authority: "Instituto Nacional de Estadística y Geografía",
    instrument: "UMA 2026 official value",
    officialReference: "Unidad de Medida y Actualización 2026",
    publicationDate: "2026-01-08",
    effectiveFrom: "2026-02-01",
    url: "https://www.inegi.org.mx/temas/uma/",
    snapshotSha256: "abd4902070624ffae9813fddeb06749c1e79db73956489583adca44298e0ef07",
    snapshotPath: "snapshots/INEGI_UMA_2026/abd4902070624ffae9813fddeb06749c1e79db73956489583adca44298e0ef07.html",
    snapshotRetrievedAtUtc: "2026-12-27T00:49:16Z",
    sourceStatus: "official_source_snapshot_archived_legal_review_pending",
    notes: [
      "INEGI reported daily UMA MXN 117.31, monthly MXN 3,566.22 and annual MXN 42,794.64 for 2026, applicable from 2026-02-01.",
      "UMA amounts must be stored by effective date and fiscal year; do not apply the 2026 value to another year."
    ]
  }
] as const;

export const MX_FISCAL_2027_RULE_CANDIDATES: readonly Mexico2027RuleCandidate[] = [
  {
    id: "MX_LISR_2027_113E_RESICO_INDIVIDUAL_LIMIT",
    sourceId: "DOF_LISR_REFORM_2027",
    provision: "LISR article 113-E, effective 2027-01-01",
    title: "RESICO individual annual income limit increases to MXN 5 million",
    domain: "tax_regime_eligibility",
    conciseEffect: "The annual gross-income ceiling for an eligible individual to remain in RESICO increases to MXN 5,000,000 and the monthly/annual rate tables are updated.",
    requiredFactsToVerify: ["individual_person_status", "actual_tax_regime", "annual_income_effectively_received", "excluded_income_types", "late_or_missing_filing_history", "other_article_113e_conditions"],
    systemControls: ["aggregate annual income received by taxpayer and legal entity", "version rates and thresholds from the effective tax year", "alert before and at the regime threshold", "retain supporting income and SAT notices"],
    automationBoundary: "Do not place a person in RESICO or reclassify a person automatically. A revenue screen is not a complete eligibility opinion.",
    status: "candidate_requires_professional_validation",
  },
  {
    id: "MX_LISR_2027_113E_AGAPES_INDIVIDUAL_EXEMPTION",
    sourceId: "DOF_LISR_REFORM_2027",
    provision: "LISR article 113-E, primary-sector paragraph, effective 2027-01-01",
    title: "ISR exemption up to MXN 1 million for eligible individual primary-sector taxpayers",
    domain: "agapes_isr_exemption",
    conciseEffect: "An eligible individual exclusively engaged in agriculture, livestock, forestry or fishing may have ISR exemption on qualifying income up to MXN 1,000,000 of gross income effectively collected in the fiscal year; when the limit is exceeded, the statutory RESICO treatment applies from the legally relevant period.",
    requiredFactsToVerify: ["individual_person_status", "100_percent_primary_sector_income_test", "actual_primary_sector_activity", "gross_income_effectively_collected", "income_type_exclusions", "rfc_and_regime_status", "month_threshold_was_exceeded"],
    systemControls: ["separate cash-collected income from invoiced/accrued income", "test exclusive primary-sector activity from complete income ledger", "maintain year-to-date counter and threshold-crossing month", "keep a professional review decision and supporting proof"],
    automationBoundary: "Do not infer exclusive activity from a business label or product code. Do not suppress ISR obligations until all statutory conditions and the correct period are confirmed.",
    status: "candidate_requires_professional_validation",
  },
  {
    id: "MX_LISR_2027_78A_F_LARGE_ENTITY_DEDUCTION_LIMITS",
    sourceId: "DOF_LISR_REFORM_2027",
    provision: "LISR articles 78-A to 78-F, especially 78-E, effective 2027-01-01",
    title: "Specified deduction and loss factor regime for certain large legal entities",
    domain: "large_entity_tax_controls",
    conciseEffect: "A Mexican-resident Title II legal entity that has accumulated income above MXN 50,000,000 and determines annual taxable profit under article 9 applies deduction and tax-loss limits: deduction ceiling uses factors 0.9900 or 0.9667 depending on the deduction-to-income ratio, and carried losses are generally limited to 50% of taxable profit after the deduction cap. For 2027 provisional payments, transitional coefficient multipliers 1.0658 or 2.6162 depend on the prior annual return's deduction ratio. Article 78-E excludes entities taxed under Title II Chapter VIII (AGAPES), Coordinados and other specified taxpayers from this chapter.",
    requiredFactsToVerify: ["mexican_resident_legal_entity_status", "tax_title_and_chapter", "accumulated_income_above_50m", "taxable_profit_determined_under_article_9", "accounting_and_tax_deduction_categories", "deductions_to_income_ratio", "prior_year_loss_balances", "last_annual_return_for_2027_provisional_coefficients", "chapter_viii_agapes_or_other_article_78e_exclusion_status"],
    systemControls: ["identify Mexican residence, exact LISR title/chapter and article 9 taxable-profit condition before applying a large-company rule", "separate accumulated income from cash collections", "calculate the authorized-deduction to income ratio under article 78-B", "version annual factors 0.9900/0.9667 and loss limit 0.5000", "for 2027 provisional ISR, preserve the prior annual return and apply the corresponding transitional coefficient only after review", "create explicit AGAPES/Coordinados/article 78-E exclusion checks with evidence"],
    automationBoundary: "Do not apply a blanket 0.9900/0.9667 factor or loss limitation to every company above MXN 50 million. The statutory entity and deduction definitions, exclusions and transition rules require professional mapping.",
    status: "candidate_requires_professional_validation",
  },
  {
    id: "MX_LIF_2027_ART25_XVIII_RESICO_VAT_7_OPTION",
    sourceId: "DOF_LIF_2027",
    provision: "LIF 2027 article 25, section XVIII",
    title: "Optional 7% VAT payment method for qualifying RESICO taxpayers",
    domain: "vat_option_comparison",
    conciseEffect: "Persons taxed under LISR Title IV Chapter II Section IV (RESICO individuals) or Title VII Chapter XII (eligible RESICO legal entities) may elect monthly definitive VAT at 7% of taxable consideration effectively collected, excluding tangible imports. The election requires notice within 30 days of the first collection, applies only to full calendar months and is irrevocable during the year. Only VAT withheld during the month may be reduced; input/import VAT cannot be credited. Customer-facing VAT must still use the rate applicable to the underlying activity; the difference from the 7% payment is not ISR income.",
    requiredFactsToVerify: ["qualifying_resico_chapter", "legal_person_type", "LISR_article_206_exclusions_including_art74_chapter_VIII", "first_payment_received_date", "timely_option_notice", "full_calendar_month", "taxable_amounts_collected_excluding_tangible_imports", "113E_or_206_regime_status", "annual_tangible_import_value", "vat_withheld", "customer_facing_liva_rate", "standard_vat_and_input_credit_comparison"],
    systemControls: ["require an explicit professional eligibility decision and filed-option evidence", "compare 7% preview with ordinary VAT worksheet without recommending the election", "make non-creditable input VAT visible", "track import and income thresholds", "lock option for the fiscal year after valid election", "preserve monthly received-basis details"],
    automationBoundary: "This is an elective alternative, not a universal 7% rate and not an automatic tax saving. AGAPES legal entities under Title II Chapter VIII must not be presumed eligible for the corporate RESICO route.",
    status: "candidate_requires_professional_validation",
  },
  {
    id: "MX_LIF_2027_PLATFORM_CORPORATE_SELLER_ISR_WITHHOLDING",
    sourceId: "DOF_LIF_2027",
    provision: "LIF 2027 article 25 platform-related withholding provision",
    title: "ISR withholding reconciliation for corporate sellers using digital platforms",
    domain: "marketplace_tax_reconciliation",
    conciseEffect: "Specified legal entities receiving income from goods sales or services through digital platforms are subject to 2.5% ISR withholding without deductions; if they do not provide their RFC to the platform, 20% applies instead. The withholding may be credited against provisional payments or the annual ISR return.",
    requiredFactsToVerify: ["seller_is_legal_entity", "platform_is_withholding_agent", "transaction_is_within_scope", "seller_rfc_delivery_status", "withholding_certificate", "gross_settlement_and_platform_fee"],
    systemControls: ["separate gross customer amount, platform fees, withheld ISR and net settlement", "apply 2.5% only after confirming legal-entity seller, in-scope platform and RFC delivery", "flag the 20% substitution rate if RFC was not supplied", "reconcile withholding certificate to monthly ledger", "track withholding as a credit against provisional/annual ISR, not a final tax"],
    automationBoundary: "Do not apply platform withholding to off-platform sales or all Agro transactions. Verify current operative article and seller category.",
    status: "candidate_requires_professional_validation",
  },
  {
    id: "MX_LISR_2027_PLAN_MEXICO_INVESTMENT_INCENTIVE",
    sourceId: "DOF_LISR_REFORM_2027",
    provision: "LISR transitory Third and related provisions, effective 2027–2030",
    title: "Plan Mexico investment and training incentive for qualifying projects",
    domain: "business_investment_incentive",
    conciseEffect: "The decree creates an incentive for qualifying investment, training and innovation projects during the 2027–2030 period, with project, taxpayer-standing and committee-certification conditions; implementation guidelines are required.",
    requiredFactsToVerify: ["published_implementation_guidelines", "positive_tax_compliance_opinion", "valid_tax_mailbox", "eligible_new_fixed_asset", "qualifying_project", "evaluation_committee_certificate", "asset_use_and_retention_period"],
    systemControls: ["monitor official guidelines and eligible-asset lists", "capture project budget and invoices", "record committee certificate and compliance opinion", "compare incentive option to ordinary depreciation only after approval"],
    automationBoundary: "Keep the incentive in watchlist status until the required guidelines and asset-specific eligibility are published and professionally reviewed.",
    status: "candidate_requires_professional_validation",
  }
] as const;

export const MX_UMA_2026 = {
  effectiveFrom: "2026-02-01",
  effectiveTo: "2027-01-31",
  currencyCode: "MXN",
  dailyCents: 11731,
  monthlyCents: 356622,
  annualCents: 4279464,
  thresholdsCents: {
    twentyAnnualUma: 85589280,
    twoHundredAnnualUma: 855892800,
    fourHundredTwentyThreeAnnualUma: 1810213272,
    fourThousandTwoHundredThirtyAnnualUma: 18102132720
  },
  sourceId: "INEGI_UMA_2026",
  sourceStatus: "official_reference_located_snapshot_pending"
} as const;

export const MX_FISCAL_2027_TRANSITION_PACK = {
  packId: "MX-FISCAL-2027-TRANSITION",
  version: "1.0.0",
  asOfDate: "2026-12-26",
  effectiveFrom: "2027-01-01",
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
      id: "LISR_2027_EFFECTIVE",
      date: "2027-01-01",
      sourceId: "DOF_LISR_REFORM_2027",
      scope: "Effective date under the decree's first transitory article."
    },
    {
      id: "LIF_2027_EFFECTIVE",
      date: "2027-01-01",
      sourceId: "DOF_LIF_2027",
      scope: "Effective date of the 2027 Federal Revenue Law; verify specific article/option conditions."
    },
    {
      id: "LIF_2027_VAT_OPTION_NOTICE",
      deadlineRule: "Within 30 calendar days after the date of the first collection during the year",
      sourceId: "DOF_LIF_2027",
      scope: "Only taxpayers who meet the RESICO and transaction conditions and elect the 7% monthly definitive VAT option; not a fixed universal date."
    },
    {
      id: "UMA_2026_EFFECTIVE",
      date: "2026-02-01",
      sourceId: "INEGI_UMA_2026",
      scope: "2026 UMA value applies from 2026-02-01 through 2027-01-31; do not carry it into the next UMA year."
    },
    {
      id: "PLAN_MEXICO_GUIDELINES_WATCH",
      dueOn: "2027-01-31",
      sourceId: "DOF_LISR_REFORM_2027",
      scope: "Monitor publication of the implementation guidelines required by the decree; this is not a taxpayer filing deadline."
    }
  ],
  sources: MX_FISCAL_2027_SOURCES,
  rules: MX_FISCAL_2027_RULE_CANDIDATES,
  uma: MX_UMA_2026,
  activationPolicy: "No candidate is operative for a tenant until official source bytes are archived and SHA-256 hashed, a separate professional verifies the source and effective date, and a third person approves an immutable tenant-scoped rule. The VAT calculator is a comparison preview only and never elects the option."
} as const;

function safeCents(value: unknown, field: string, allowZero = true): number {
  if (!Number.isSafeInteger(value) || (value as number) < (allowZero ? 0 : 1)) {
    throw new TypeError(field + " must be a safe integer amount in MXN cents.");
  }
  return value as number;
}

export function screenLISR2027AgapesIndividual(input: {
  professionalEligibilityConfirmed: boolean;
  exclusivePrimarySectorIncomeConfirmed: boolean;
  annualGrossIncomeEffectivelyCollectedCents: number;
}) {
  if (input.professionalEligibilityConfirmed !== true || input.exclusivePrimarySectorIncomeConfirmed !== true) {
    throw new TypeError("Professional confirmation of individual status and exclusive primary-sector activity is required.");
  }
  const income = safeCents(input.annualGrossIncomeEffectivelyCollectedCents, "annualGrossIncomeEffectivelyCollectedCents");
  const exemptionCap = 100_000_000;
  const resicoCeiling = 500_000_000;
  return {
    currencyCode: "MXN",
    fiscalYear: 2027,
    annualGrossIncomeEffectivelyCollectedCents: income,
    primarySectorIsrExemptionCapCents: exemptionCap,
    resicoIndividualAnnualCeilingCents: resicoCeiling,
    exemptionScreen: income <= exemptionCap ? "within_exemption_threshold" : "exemption_threshold_exceeded",
    resicoCeilingScreen: income <= resicoCeiling ? "within_general_resico_ceiling" : "above_general_resico_ceiling",
    nextStep: income <= exemptionCap
      ? "verify_all_article_113e_conditions_and_keep_evidence"
      : income <= resicoCeiling
        ? "professional_resico_calculation_from_legal_threshold_period"
        : "review_regime_exit_or_other_applicable_tax_regime",
    taxDetermined: false,
    regimeChanged: false,
    filingPerformed: false
  } as const;
}

export interface Lif2027VatOptionInput {
  professionalEligibilityConfirmed: boolean;
  optionElected: boolean;
  fullCalendarMonth: boolean;
  firstPaymentReceivedDate: string;
  optionNoticeFiledDate: string | null;
  taxRegime: "PF_RESICO_113E" | "PM_RESICO_206";
  annualTangibleImportValueCents: number;
  taxableAmountsCollectedCents: number;
  ordinaryVatNetPayableAfterOrdinaryCreditsCents: number;
  inputVatPaidOrTransferredCents: number;
  vatWithheldDuringMonthCents: number;
}

function parseIsoDate(value: string, field: string): Date {
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(value)) {
    throw new TypeError(field + " must use YYYY-MM-DD.");
  }
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year!, month! - 1, day!));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month! - 1 || date.getUTCDate() !== day) {
    throw new TypeError(field + " must be a valid calendar date.");
  }
  return date;
}

function formatIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function lif2027VatOptionNoticeDeadline(firstPaymentReceivedDate: string): string {
  const firstPayment = parseIsoDate(firstPaymentReceivedDate, "firstPaymentReceivedDate");
  const deadline = new Date(firstPayment.getTime());
  deadline.setUTCDate(deadline.getUTCDate() + 30);
  return formatIsoDate(deadline);
}

export function previewLif2027VatOption(input: Lif2027VatOptionInput) {
  if (input.taxRegime !== "PF_RESICO_113E" && input.taxRegime !== "PM_RESICO_206") {
    throw new TypeError("taxRegime must be one of the eligible RESICO tax chapters.");
  }
  if (input.professionalEligibilityConfirmed !== true || input.optionElected !== true ||
      input.fullCalendarMonth !== true) {
    throw new TypeError("Professional eligibility, valid election and full-calendar-month conditions must be confirmed.");
  }
  const firstPayment = parseIsoDate(input.firstPaymentReceivedDate, "firstPaymentReceivedDate");
  if (firstPayment.getUTCFullYear() !== 2027) {
    throw new TypeError("firstPaymentReceivedDate must fall within fiscal year 2027.");
  }
  const noticeDeadline = lif2027VatOptionNoticeDeadline(input.firstPaymentReceivedDate);
  const noticeFiled = input.optionNoticeFiledDate === null
    ? null
    : parseIsoDate(input.optionNoticeFiledDate, "optionNoticeFiledDate");
  const noticeOnTime = noticeFiled !== null
    && noticeFiled.getTime() >= firstPayment.getTime()
    && formatIsoDate(noticeFiled) <= noticeDeadline;
  if (!noticeOnTime) {
    return {
      currencyCode: "MXN",
      fiscalYear: 2027,
      calculationMode: "eligibility_screen_only",
      potentiallyEligible: false,
      reason: "The option notice is missing or was filed outside the 30-calendar-day period following the first collection.",
      firstPaymentReceivedDate: input.firstPaymentReceivedDate,
      optionNoticeFiledDate: input.optionNoticeFiledDate,
      optionNoticeDeadlineDate: noticeDeadline,
      estimatedDefinitiveVatAfterWithheldCents: null,
      recommendationMade: false,
      taxElectionPerformed: false,
      filingPerformed: false
    } as const;
  }
  const imports = safeCents(input.annualTangibleImportValueCents, "annualTangibleImportValueCents");
  const collected = safeCents(input.taxableAmountsCollectedCents, "taxableAmountsCollectedCents");
  const ordinaryVat = safeCents(input.ordinaryVatNetPayableAfterOrdinaryCreditsCents, "ordinaryVatNetPayableAfterOrdinaryCreditsCents");
  const inputVat = safeCents(input.inputVatPaidOrTransferredCents, "inputVatPaidOrTransferredCents");
  const withheld = safeCents(input.vatWithheldDuringMonthCents, "vatWithheldDuringMonthCents");
  const regimeCap = input.taxRegime === "PF_RESICO_113E" ? 500_000_000 : 5_000_000_000;
  const regimeCapLabel = input.taxRegime === "PF_RESICO_113E" ? "MXN 5,000,000 import limit by reference to LISR article 113-E" : "MXN 50,000,000 import limit by reference to LISR article 206";
  if (imports > regimeCap) {
    return {
      currencyCode: "MXN",
      fiscalYear: 2027,
      calculationMode: "eligibility_screen_only",
      potentiallyEligible: false,
      annualTangibleImportLimitCents: regimeCap,
      annualTangibleImportLimitLabel: regimeCapLabel,
      annualTangibleImportValueCents: imports,
      firstPaymentReceivedDate: input.firstPaymentReceivedDate,
      optionNoticeFiledDate: input.optionNoticeFiledDate,
      optionNoticeDeadlineDate: noticeDeadline,
      sevenPercentVatBeforeWithheldCents: null,
      estimatedDefinitiveVatAfterWithheldCents: null,
      ordinaryVatNetPayableAfterOrdinaryCreditsCents: ordinaryVat,
      inputVatNotCreditedUnderOptionCents: inputVat,
      route: "ordinary_vat_calculation_and_professional_review",
      recommendationMade: false,
      filingPerformed: false
    } as const;
  }
  const sevenPercentBeforeWithheld = BigInt(collected) * 7n / 100n;
  if (sevenPercentBeforeWithheld > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new RangeError("7% VAT preview exceeds the safe calculation range.");
  }
  const withheldTotal = Number(sevenPercentBeforeWithheld);
  if (BigInt(withheld) > sevenPercentBeforeWithheld) {
    return {
      currencyCode: "MXN",
      fiscalYear: 2027,
      calculationMode: "professional_review_required",
      potentiallyEligible: true,
      annualTangibleImportLimitCents: regimeCap,
      annualTangibleImportLimitLabel: regimeCapLabel,
      annualTangibleImportValueCents: imports,
      firstPaymentReceivedDate: input.firstPaymentReceivedDate,
      optionNoticeFiledDate: input.optionNoticeFiledDate,
      optionNoticeDeadlineDate: noticeDeadline,
      taxableAmountsCollectedCents: collected,
      sevenPercentVatBeforeWithheldCents: withheldTotal,
      vatWithheldDuringMonthCents: withheld,
      estimatedDefinitiveVatAfterWithheldCents: null,
      ordinaryVatNetPayableAfterOrdinaryCreditsCents: ordinaryVat,
      inputVatPaidOrTransferredCents: inputVat,
      inputVatCreditedUnderOptionCents: 0,
      inputVatNotCreditedUnderOptionCents: inputVat,
      reviewRequired: true,
      reviewReason: "VAT withheld exceeds the 7% arithmetic base; determine the statutory treatment of the excess before any amount is displayed as payable.",
      recommendationMade: false,
      taxElectionPerformed: false,
      filingPerformed: false
    } as const;
  }
  const optionVat = Number(sevenPercentBeforeWithheld - BigInt(withheld));
  return {
    currencyCode: "MXN",
    fiscalYear: 2027,
    calculationMode: "comparison_preview_only",
    potentiallyEligible: true,
    annualTangibleImportLimitCents: regimeCap,
    annualTangibleImportLimitLabel: regimeCapLabel,
    annualTangibleImportValueCents: imports,
    firstPaymentReceivedDate: input.firstPaymentReceivedDate,
    optionNoticeFiledDate: input.optionNoticeFiledDate,
    optionNoticeDeadlineDate: noticeDeadline,
    taxableAmountsCollectedCents: collected,
    sevenPercentVatBeforeWithheldCents: withheldTotal,
    vatWithheldDuringMonthCents: withheld,
    estimatedDefinitiveVatAfterWithheldCents: optionVat,
    ordinaryVatNetPayableAfterOrdinaryCreditsCents: ordinaryVat,
    inputVatPaidOrTransferredCents: inputVat,
    inputVatCreditedUnderOptionCents: 0,
    inputVatNotCreditedUnderOptionCents: inputVat,
    comparisonDifferenceVsOrdinaryCents: optionVat - ordinaryVat,
    recommendationMade: false,
    taxElectionPerformed: false,
    filingPerformed: false,
    limitations: [
      "Eligibility for the specified RESICO chapter, platform/transaction scope, article-specific exclusions and thresholds was confirmed outside this arithmetic helper by a qualified professional.",
      "Ordinary VAT amount is supplied from a separately reviewed worksheet because VAT rates, zero-rated/exported activities, exemptions and input credits vary by transaction.",
      "Under the option, VAT paid/transferred on purchases and imports is not credited; only VAT withheld during the month is credited.",
      "The option is irrevocable for the fiscal year after a valid election; no election or tax return is made by this helper.",
      "A corporate taxpayer under LISR Title II Chapter VIII (AGAPES) is not assumed eligible for the Chapter XII RESICO corporate path."
    ]
  } as const;
}
