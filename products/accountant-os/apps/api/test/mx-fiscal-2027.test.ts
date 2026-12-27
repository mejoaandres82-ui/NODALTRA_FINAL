import { describe, expect, it } from "vitest";
import {
  MX_FISCAL_2027_SOURCES,
  MX_FISCAL_2027_RULE_CANDIDATES,
  MX_FISCAL_2027_TRANSITION_PACK,
  MX_UMA_2026,
  screenLISR2027AgapesIndividual,
  lif2027VatOptionNoticeDeadline,
  previewLif2027VatOption
} from "../src/mx-fiscal-2027";

describe("Mexico 2027 source-backed transition pack", () => {
  it("keeps candidates informational while source bytes are hash-verified", () => {
    expect(MX_FISCAL_2027_TRANSITION_PACK.status).toBe("informational_candidates_only");
    expect(MX_FISCAL_2027_TRANSITION_PACK.sourceSnapshots.sha256Verified).toBe(true);
    expect(MX_FISCAL_2027_RULE_CANDIDATES.every(
      (rule) => rule.status === "candidate_requires_professional_validation"
    )).toBe(true);
  });

  it("uses official hosts and exposes archived source hashes awaiting legal review", () => {
    expect(new Set(MX_FISCAL_2027_SOURCES.map((source) => source.id)).size).toBe(MX_FISCAL_2027_SOURCES.length);
    for (const source of MX_FISCAL_2027_SOURCES) {
      const url = new URL(source.url);
      expect(url.protocol).toBe("https:");
      expect(url.hostname === "gob.mx" || url.hostname.endsWith(".gob.mx")
        || url.hostname === "inegi.org.mx" || url.hostname === "www.inegi.org.mx").toBe(true);
      expect(source.sourceStatus).toBe("official_source_snapshot_archived_legal_review_pending");
      expect(source.snapshotSha256).toMatch(/^[a-f0-9]{64}$/);
      expect(source.snapshotPath).toContain(source.snapshotSha256);
      expect(source.snapshotRetrievedAtUtc).toMatch(/^2026-12-27T/);
    }
  });

  it("preserves the large-company deduction factors and explicit AGAPES/Coordinados exclusion", () => {
    const candidate = MX_FISCAL_2027_RULE_CANDIDATES.find(
      (rule) => rule.id === "MX_LISR_2027_78A_F_LARGE_ENTITY_DEDUCTION_LIMITS"
    );
    expect(candidate?.conciseEffect).toContain("0.9900");
    expect(candidate?.conciseEffect).toContain("0.9667");
    expect(candidate?.conciseEffect).toContain("50%");
    expect(candidate?.conciseEffect).toContain("AGAPES");
    expect(candidate?.requiredFactsToVerify).toContain("chapter_viii_agapes_or_other_article_78e_exclusion_status");
  });

  it("captures platform seller withholding rates as creditable amounts, not final tax", () => {
    const candidate = MX_FISCAL_2027_RULE_CANDIDATES.find(
      (rule) => rule.id === "MX_LIF_2027_PLATFORM_CORPORATE_SELLER_ISR_WITHHOLDING"
    );
    expect(candidate?.conciseEffect).toContain("2.5%");
    expect(candidate?.conciseEffect).toContain("20%");
    expect(candidate?.conciseEffect).toContain("may be credited");
  });

  it("records the 2027 laws as published in November 2026 and effective on January 1", () => {
    expect(MX_FISCAL_2027_SOURCES.find((source) => source.id === "DOF_LISR_REFORM_2027"))
      .toMatchObject({ publicationDate: "2026-11-13", effectiveFrom: "2027-01-01" });
    expect(MX_FISCAL_2027_SOURCES.find((source) => source.id === "DOF_LIF_2027"))
      .toMatchObject({ publicationDate: "2026-11-13", effectiveFrom: "2027-01-01" });
  });

  it("stores 2026 UMA and derives the published annual thresholds exactly in cents", () => {
    expect(MX_UMA_2026).toMatchObject({
      effectiveFrom: "2026-02-01",
      dailyCents: 11731,
      monthlyCents: 356622,
      annualCents: 4279464,
      thresholdsCents: {
        twentyAnnualUma: 85589280,
        twoHundredAnnualUma: 855892800,
        fourHundredTwentyThreeAnnualUma: 1810213272,
        fourThousandTwoHundredThirtyAnnualUma: 18102132720
      }
    });
  });

  it("requires professional confirmation before screening the individual AGAPES exemption", () => {
    expect(() => screenLISR2027AgapesIndividual({
      professionalEligibilityConfirmed: false,
      exclusivePrimarySectorIncomeConfirmed: true,
      annualGrossIncomeEffectivelyCollectedCents: 100_000_000
    })).toThrow(/Professional confirmation/);
  });

  it("separates the MXN 1 million AGAPES exemption from the MXN 5 million general RESICO ceiling", () => {
    const exemptRange = screenLISR2027AgapesIndividual({
      professionalEligibilityConfirmed: true,
      exclusivePrimarySectorIncomeConfirmed: true,
      annualGrossIncomeEffectivelyCollectedCents: 100_000_000
    });
    expect(exemptRange.exemptionScreen).toBe("within_exemption_threshold");
    expect(exemptRange.resicoCeilingScreen).toBe("within_general_resico_ceiling");
    expect(exemptRange.taxDetermined).toBe(false);

    const aboveExemption = screenLISR2027AgapesIndividual({
      professionalEligibilityConfirmed: true,
      exclusivePrimarySectorIncomeConfirmed: true,
      annualGrossIncomeEffectivelyCollectedCents: 150_000_000
    });
    expect(aboveExemption.exemptionScreen).toBe("exemption_threshold_exceeded");
    expect(aboveExemption.nextStep).toBe("professional_resico_calculation_from_legal_threshold_period");

    const aboveResico = screenLISR2027AgapesIndividual({
      professionalEligibilityConfirmed: true,
      exclusivePrimarySectorIncomeConfirmed: true,
      annualGrossIncomeEffectivelyCollectedCents: 500_000_001
    });
    expect(aboveResico.resicoCeilingScreen).toBe("above_general_resico_ceiling");
  });
});

describe("LIF 2027 optional 7% RESICO VAT preview", () => {
  const base = {
    professionalEligibilityConfirmed: true,
    optionElected: true,
    fullCalendarMonth: true,
    firstPaymentReceivedDate: "2027-01-10",
    optionNoticeFiledDate: "2027-01-30",
    taxRegime: "PF_RESICO_113E" as const,
    annualTangibleImportValueCents: 100_000_000,
    taxableAmountsCollectedCents: 10_000_000,
    ordinaryVatNetPayableAfterOrdinaryCreditsCents: 1_600_000,
    inputVatPaidOrTransferredCents: 900_000,
    vatWithheldDuringMonthCents: 100_000,
  };

  it("requires the first collection to belong to fiscal year 2027", () => {
    expect(() => previewLif2027VatOption({
      ...base,
      firstPaymentReceivedDate: "2026-12-31",
      optionNoticeFiledDate: "2027-01-10"
    })).toThrow(/fiscal year 2027/);
  });

  it("calculates the 30-calendar-day notice deadline from the first collection", () => {
    expect(lif2027VatOptionNoticeDeadline("2027-01-10")).toBe("2027-02-09");
    expect(lif2027VatOptionNoticeDeadline("2027-12-15")).toBe("2028-01-14");
  });

  it("does not calculate the optional 7% VAT payment when the notice is late or missing", () => {
    const late = previewLif2027VatOption({ ...base, optionNoticeFiledDate: "2027-02-10" });
    expect(late.potentiallyEligible).toBe(false);
    expect(late.estimatedDefinitiveVatAfterWithheldCents).toBe(null);
    const missing = previewLif2027VatOption({ ...base, optionNoticeFiledDate: null });
    expect(missing.potentiallyEligible).toBe(false);
  });

  it("calculates the 7% collected-basis preview and explicitly makes input VAT non-creditable", () => {
    const result = previewLif2027VatOption(base);
    expect(result.potentiallyEligible).toBe(true);
    expect(result.sevenPercentVatBeforeWithheldCents).toBe(700_000);
    expect(result.estimatedDefinitiveVatAfterWithheldCents).toBe(600_000);
    expect(result.inputVatCreditedUnderOptionCents).toBe(0);
    expect(result.inputVatNotCreditedUnderOptionCents).toBe(900_000);
    expect(result.recommendationMade).toBe(false);
    expect(result.taxElectionPerformed).toBe(false);
  });

  it("applies the separate annual tangible-import limit referenced by the confirmed RESICO chapter", () => {
    const pfResult = previewLif2027VatOption({
      ...base,
      annualTangibleImportValueCents: 500_000_001
    });
    expect(pfResult.potentiallyEligible).toBe(false);
    expect(pfResult.estimatedDefinitiveVatAfterWithheldCents).toBe(null);

    const pmResult = previewLif2027VatOption({
      ...base,
      taxRegime: "PM_RESICO_206",
      annualTangibleImportValueCents: 5_000_000_001
    });
    expect(pmResult.potentiallyEligible).toBe(false);
    expect(pmResult.estimatedDefinitiveVatAfterWithheldCents).toBe(null);
  });

  it("does not calculate unless eligibility, election, notice and full-month conditions are confirmed", () => {
    expect(() => previewLif2027VatOption({ ...base, optionElected: false }))
      .toThrow(/Professional eligibility/);
    expect(() => previewLif2027VatOption({ ...base, fullCalendarMonth: false }))
      .toThrow(/Professional eligibility/);
  });

  it("rejects unsupported regimes and does not assume every legal entity is RESICO", () => {
    expect(() => previewLif2027VatOption({
      ...base,
      taxRegime: "AGAPES" as never
    })).toThrow(/eligible RESICO tax chapters/);
  });

  it("routes withholding above the 7% amount to professional review without inventing a payable balance", () => {
    const result = previewLif2027VatOption({ ...base, vatWithheldDuringMonthCents: 700_001 });
    expect(result.calculationMode).toBe("professional_review_required");
    expect(result.estimatedDefinitiveVatAfterWithheldCents).toBe(null);
    expect(result.reviewRequired).toBe(true);
  });
});
