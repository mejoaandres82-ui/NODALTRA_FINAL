import { describe, expect, it } from "vitest";
import {
  MX_FISCAL_2027_SOURCES,
  MX_FISCAL_2027_RULE_CANDIDATES,
  MX_FISCAL_2027_TRANSITION_PACK,
  MX_UMA_2026,
  screenLISR2027AgapesIndividual,
  previewLif2027VatOption
} from "../src/mx-fiscal-2027";

describe("Mexico 2027 source-backed transition pack", () => {
  it("keeps candidates informational and source snapshots unverified", () => {
    expect(MX_FISCAL_2027_TRANSITION_PACK.status).toBe("informational_candidates_only");
    expect(MX_FISCAL_2027_TRANSITION_PACK.sourceSnapshots.sha256Verified).toBe(false);
    expect(MX_FISCAL_2027_RULE_CANDIDATES.every(
      (rule) => rule.status === "candidate_requires_professional_validation"
    )).toBe(true);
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
    optionElectedAndNoticeFiled: true,
    fullCalendarMonth: true,
    taxRegime: "PF_RESICO_113E" as const,
    annualIncomeEffectivelyReceivedCents: 400_000_000,
    annualTangibleImportValueCents: 100_000_000,
    taxableAmountsCollectedCents: 10_000_000,
    ordinaryVatNetPayableAfterOrdinaryCreditsCents: 1_600_000,
    inputVatPaidOrTransferredCents: 900_000,
    vatWithheldDuringMonthCents: 100_000,
    vatNoticeDeadlineMet: true
  };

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

  it("does not produce a 7% result if the taxpayer exceeds its income or import threshold", () => {
    const result = previewLif2027VatOption({
      ...base,
      annualIncomeEffectivelyReceivedCents: 500_000_001
    });
    expect(result.potentiallyEligible).toBe(false);
    expect(result.estimatedDefinitiveVatAfterWithheldCents).toBe(null);
    expect(result.route).toBe("ordinary_vat_calculation_and_professional_review");
  });

  it("does not calculate unless eligibility, election, notice and full-month conditions are confirmed", () => {
    expect(() => previewLif2027VatOption({ ...base, optionElectedAndNoticeFiled: false }))
      .toThrow(/Professional eligibility/);
    expect(() => previewLif2027VatOption({ ...base, fullCalendarMonth: false }))
      .toThrow(/Professional eligibility/);
  });

  it("routes withholding above the 7% amount to professional review without inventing a payable balance", () => {
    const result = previewLif2027VatOption({ ...base, vatWithheldDuringMonthCents: 700_001 });
    expect(result.calculationMode).toBe("professional_review_required");
    expect(result.estimatedDefinitiveVatAfterWithheldCents).toBe(null);
    expect(result.reviewRequired).toBe(true);
  });
});
