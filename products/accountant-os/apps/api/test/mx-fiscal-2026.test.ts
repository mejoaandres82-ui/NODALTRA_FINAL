import { describe, expect, it } from "vitest";
import {
  MX_FISCAL_2026_RULEPACK,
  MX_FISCAL_2026_SOURCES,
  MX_AGAPES_RFA_2026_CANDIDATES,
  MX_CFF_CONTROL_CANDIDATES_2026,
  previewRfa2026Rule12,
  previewRfa2026Rule14,
  checkRfa2026Rule18,
  checkRfa2026Rule19
} from "../src/mx-fiscal-2026";

describe("Mexico 2026 source-backed fiscal pack", () => {
  it("keeps all candidate rules non-operative and requires source archive and professional approval", () => {
    expect(MX_FISCAL_2026_RULEPACK.status).toBe("informational_candidates_only");
    expect(MX_FISCAL_2026_RULEPACK.sourceSnapshots.sha256Verified).toBe(true);
    expect(MX_FISCAL_2026_RULEPACK.activationPolicy).toContain("third person");
    expect([...MX_AGAPES_RFA_2026_CANDIDATES, ...MX_CFF_CONTROL_CANDIDATES_2026]
      .every((rule) => rule.status === "candidate_requires_professional_validation")).toBe(true);
  });

  it("has unique provision and source identifiers with official HTTPS government URLs", () => {
    const sourceIds = MX_FISCAL_2026_SOURCES.map((item) => item.id);
    expect(new Set(sourceIds).size).toBe(sourceIds.length);
    const satIndex = MX_FISCAL_2026_SOURCES.find((source) => source.id === "SAT_RMF_2026_INDEX");
    expect(satIndex).toMatchObject({ publicationDate: null, observedAt: "2026-12-26" });
    const rules = [...MX_AGAPES_RFA_2026_CANDIDATES, ...MX_CFF_CONTROL_CANDIDATES_2026];
    expect(new Set(rules.map((item) => item.id)).size).toBe(rules.length);
    for (const source of MX_FISCAL_2026_SOURCES) {
      const url = new URL(source.url);
      expect(url.protocol).toBe("https:");
      expect(url.hostname === "gob.mx" || url.hostname.endsWith(".gob.mx")).toBe(true);
      expect(sourceIds).toContain(source.id);
      expect(source.sourceStatus).toBe("official_source_snapshot_archived_legal_review_pending");
      expect(source.snapshotSha256).toMatch(/^[a-f0-9]{64}$/);
      expect(source.snapshotPath).toContain(source.snapshotSha256);
      expect(source.snapshotRetrievedAtUtc).toMatch(/^2026-12-27T/);
    }
    for (const rule of rules) expect(sourceIds).toContain(rule.sourceId);
  });

  it("records the RFA's exercise-wide 2026 applicability separately from publication/effective dates", () => {
    const rfa = MX_FISCAL_2026_SOURCES.find((source) => source.id === "DOF_RFA_2026");
    expect(rfa).toMatchObject({
      publicationDate: "2026-02-17",
      effectiveFrom: "2026-02-18",
      effectiveTo: "2026-12-31",
      applicableFiscalPeriod: { from: "2026-01-01", to: "2026-12-31" }
    });
    expect(MX_AGAPES_RFA_2026_CANDIDATES).toHaveLength(16);
    for (const id of [
      "MX_RFA_2026_1_14_FUEL_STIMULUS_NOTICE",
      "MX_RFA_2026_1_15_AGAPES_MEMBER_NOTICE_RELIEF",
      "MX_RFA_2026_1_16_FISHING_FORESTRY_COOPERATIVE_EXEMPTION"
    ]) {
      expect(MX_AGAPES_RFA_2026_CANDIDATES.find((rule) => rule.id === id)?.status)
        .toBe("candidate_requires_professional_validation");
    }
    const cooperative = MX_AGAPES_RFA_2026_CANDIDATES.find(
      (rule) => rule.id === "MX_RFA_2026_1_16_FISHING_FORESTRY_COOPERATIVE_EXEMPTION"
    );
    expect(cooperative?.conciseEffect).toContain("MXN 900,000");
    expect(cooperative?.requiredFactsToVerify).toContain("unanimous_member_election");
    expect(cooperative?.requiredFactsToVerify).toContain("updated_member_list_filed_by_2026_07_01");
  });
});

describe("RFA 2026 rule 1.2 arithmetic preview", () => {
  const base = {
    professionalEligibilityConfirmed: true,
    totalOwnIncomeCents: 100_000_000,
    annualAccruedIncomeCents: 100_000_000,
    otherAuthorizedDeductionsCents: 20_000_000,
    temporaryFieldLaborCents: 8_000_000,
    livestockFeedCents: 4_000_000,
    minorExpenseItemsCents: [300_000, 200_000],
    minorExpenseAdjustedCents: 400_000
  };

  it("applies the lesser of 10% own income, MXN 800,000, eligible expenses and available base", () => {
    const result = previewRfa2026Rule12(base);
    expect(result.totalOwnIncomeCapCents).toBe(10_000_000);
    expect(result.annualMaximumCents).toBe(80_000_000);
    expect(result.estimatedFacilityAmountCents).toBe(10_000_000);
    expect(Object.values(result.allocationByCategoryCents).reduce((a, b) => a + b, 0)).toBe(10_000_000);
    expect(result.postingOrFilingPerformed).toBe(false);
  });

  it("preserves category proportions and rounds deterministically to exact cents", () => {
    const result = previewRfa2026Rule12({
      ...base,
      totalOwnIncomeCents: 300_000_000,
      annualAccruedIncomeCents: 500_000_000,
      otherAuthorizedDeductionsCents: 0
    });
    expect(result.estimatedFacilityAmountCents).toBe(12_400_000);
    expect(result.allocationByCategoryCents).toEqual({
      temporaryFieldLaborCents: 8_000_000,
      livestockFeedCents: 4_000_000,
      minorExpenseAdjustedCents: 400_000
    });
  });

  it("refuses to estimate without a professional eligibility decision", () => {
    expect(() => previewRfa2026Rule12({ ...base, professionalEligibilityConfirmed: false }))
      .toThrow(/qualified professional/);
  });

  it("rejects individual minor expenses above MXN 5,000 and adjustments above documented expenses", () => {
    expect(() => previewRfa2026Rule12({ ...base, minorExpenseItemsCents: [500_001] }))
      .toThrow(/MXN 5,000/);
    expect(() => previewRfa2026Rule12({ ...base, minorExpenseAdjustedCents: 600_000 }))
      .toThrow(/cannot exceed/);
  });

  it("prevents negative or fractional-cent amounts", () => {
    expect(() => previewRfa2026Rule12({ ...base, temporaryFieldLaborCents: 100.5 }))
      .toThrow(/safe integer/);
  });

  it("rejects aggregate expense totals beyond the safe integer range", () => {
    expect(() => previewRfa2026Rule12({
      ...base,
      temporaryFieldLaborCents: Number.MAX_SAFE_INTEGER,
      livestockFeedCents: Number.MAX_SAFE_INTEGER,
      annualAccruedIncomeCents: Number.MAX_SAFE_INTEGER
    })).toThrow(/safe calculation range/);
  });
});

describe("RFA 2026 rules 1.4, 1.8 and 1.9 screening helpers", () => {
  it("uses the different daily thresholds for 4% temporary-field-worker withholding", () => {
    const north = previewRfa2026Rule14({
      professionalEligibilityConfirmed: true,
      optedIntoFourPercent: true,
      locationZone: "ZLFN",
      dailyPayments: [{ workerReference: "worker-1", workDate: "2026-12-01", paymentCents: 88_200 }]
    });
    expect(north.eligibleForFourPercentPreview).toBe(true);
    expect(north.estimatedFourPercentWithholdingCents).toBe(3_528);
    const outside = previewRfa2026Rule14({
      professionalEligibilityConfirmed: true,
      optedIntoFourPercent: true,
      locationZone: "REST_OF_MX",
      dailyPayments: [{ workerReference: "worker-2", workDate: "2026-12-01", paymentCents: 63_001 }]
    });
    expect(outside.eligibleForFourPercentPreview).toBe(false);
    expect(outside.estimatedFourPercentWithholdingCents).toBe(null);
  });

  it("aggregates multiple same-worker same-day payments before applying the daily cap", () => {
    const result = previewRfa2026Rule14({
      professionalEligibilityConfirmed: true,
      optedIntoFourPercent: true,
      locationZone: "REST_OF_MX",
      dailyPayments: [
        { workerReference: "worker-3", workDate: "2026-12-02", paymentCents: 40_000 },
        { workerReference: "worker-3", workDate: "2026-12-02", paymentCents: 25_001 }
      ]
    });
    expect(result.eligibleForFourPercentPreview).toBe(false);
    expect(result.estimatedFourPercentWithholdingCents).toBe(null);
  });

  it("checks the MXN 5,000 same-person same-month payment threshold", () => {
    expect(checkRfa2026Rule18({
      supplierQualificationProfessionallyConfirmed: true,
      calendarMonth: "2026-06",
      paymentsToSamePersonCents: [200_000, 300_000]
    }).exceptionWithinRule18).toBe(true);
    expect(checkRfa2026Rule18({
      supplierQualificationProfessionallyConfirmed: true,
      calendarMonth: "2026-06",
      paymentsToSamePersonCents: [200_000, 300_001]
    }).exceptionWithinRule18).toBe(false);
  });

  it("checks the 15% alternative-payment fuel share and permit verification separately", () => {
    const result = checkRfa2026Rule19({
      professionalEligibilityConfirmed: true,
      fuelPayments: [
        { amountCents: 8_500_000, paymentMethod: "authorized", supplierPermitVerifiedAtInvoiceDate: true },
        { amountCents: 1_500_000, paymentMethod: "alternative", supplierPermitVerifiedAtInvoiceDate: true }
      ]
    });
    expect(result.alternativeShareBasisPoints).toBe(1500);
    expect(result.paymentMixWithinLimit).toBe(true);
    expect(result.controlPasses).toBe(true);
    const missingPermit = checkRfa2026Rule19({
      professionalEligibilityConfirmed: true,
      fuelPayments: [
        { amountCents: 9_000_000, paymentMethod: "authorized", supplierPermitVerifiedAtInvoiceDate: false },
        { amountCents: 1_000_000, paymentMethod: "alternative", supplierPermitVerifiedAtInvoiceDate: true }
      ]
    });
    expect(missingPermit.paymentMixWithinLimit).toBe(true);
    expect(missingPermit.controlPasses).toBe(false);

    const justOver = checkRfa2026Rule19({
      professionalEligibilityConfirmed: true,
      fuelPayments: [
        { amountCents: 849_999, paymentMethod: "authorized", supplierPermitVerifiedAtInvoiceDate: true },
        { amountCents: 150_001, paymentMethod: "alternative", supplierPermitVerifiedAtInvoiceDate: true }
      ]
    });
    expect(justOver.alternativeShareBasisPoints).toBe(1500);
    expect(justOver.paymentMixWithinLimit).toBe(false);
  });
});
