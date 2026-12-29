import { describe, expect, it } from "vitest";
import {
  parseBusinessFlow,
  parseCreateOnboardingCase,
  parseExternalRegistration,
  parseOpeningBatch,
  parseRequirementEvidence,
  parseUpdateOnboardingCase,
  validateBusinessFlow
} from "../src/onboarding-workflow";

const entityId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const requirementId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const externalReferenceId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

const validCase = {
  legalEntityId: entityId,
  caseType: "greenfield",
  businessStartDate: "2026-01-01",
  accountingCutoverDate: "2026-01-01",
  fiscalYearStartMonth: 1,
  accountingFramework: "NIF_MX",
  sourceSystem: null,
  businessProfileSnapshot: { industryCode: "AGRICULTURE" },
  taxProfileSnapshot: { profileStatus: "pending_verification" }
};

describe("Accountant Day Zero onboarding input contracts", () => {
  it("parses a bounded greenfield case without accepting client-controlled status", () => {
    expect(parseCreateOnboardingCase({ ...validCase, status: "active", ownerUserId: entityId })).toMatchObject({
      legalEntityId: entityId,
      caseType: "greenfield",
      accountingFramework: "NIF_MX",
      fiscalYearStartMonth: 1
    });
    expect(parseCreateOnboardingCase({ ...validCase, status: "active" })).not.toHaveProperty("status");
  });

  it("rejects invalid calendar dates, date order, month and identifiers", () => {
    expect(() => parseCreateOnboardingCase({ ...validCase, businessStartDate: "2026-02-31" }))
      .toThrowError(expect.objectContaining({ code: "INVALID_ONBOARDING_DATE" }));
    expect(() => parseCreateOnboardingCase({ ...validCase, accountingCutoverDate: "2025-12-31" }))
      .toThrowError(expect.objectContaining({ code: "INVALID_ONBOARDING_DATE_ORDER" }));
    expect(() => parseCreateOnboardingCase({ ...validCase, fiscalYearStartMonth: 13 }))
      .toThrowError(expect.objectContaining({ code: "INVALID_ONBOARDING_MONTH" }));
    expect(() => parseCreateOnboardingCase({ ...validCase, legalEntityId: "not-a-uuid" }))
      .toThrowError(expect.objectContaining({ code: "INVALID_ONBOARDING_ID" }));
  });

  it("rejects credential/private-key material in snapshots", () => {
    expect(() => parseCreateOnboardingCase({
      ...validCase,
      taxProfileSnapshot: { privateKeyPem: "invalid-private-key-fixture" }
    })).toThrowError(expect.objectContaining({ code: "SENSITIVE_VALUE_NOT_ALLOWED" }));
    expect(() => parseCreateOnboardingCase({
      ...validCase,
      businessProfileSnapshot: { signingMaterial: ["-----BEGIN ", "PRIVATE KEY", "-----"].join("") }
    })).toThrowError(expect.objectContaining({ code: "PRIVATE_KEY_NOT_ALLOWED" }));
  });

  it("keeps legal entity and accounting framework immutable in case patches", () => {
    expect(parseUpdateOnboardingCase({ businessStartDate: "2026-02-01" }))
      .toEqual({ businessStartDate: "2026-02-01" });
    expect(() => parseUpdateOnboardingCase({ legalEntityId: entityId }))
      .toThrowError(expect.objectContaining({ code: "IMMUTABLE_ONBOARDING_FIELD" }));
    expect(() => parseUpdateOnboardingCase({ accountingFramework: "IFRS" }))
      .toThrowError(expect.objectContaining({ code: "IMMUTABLE_ONBOARDING_FIELD" }));
    expect(() => parseUpdateOnboardingCase({}))
      .toThrowError(expect.objectContaining({ code: "EMPTY_ONBOARDING_UPDATE" }));
  });

  it("requires a real requirement ID and unique, bounded evidence references", () => {
    expect(parseRequirementEvidence({ requirementId, documentReferenceIds: [externalReferenceId] }))
      .toEqual({ requirementId, documentReferenceIds: [externalReferenceId] });
    expect(() => parseRequirementEvidence({ requirementId, documentReferenceIds: [externalReferenceId, externalReferenceId] }))
      .toThrowError(expect.objectContaining({ code: "DUPLICATE_DOCUMENT_REFERENCE" }));
    expect(() => parseRequirementEvidence({ requirementId, documentReferenceIds: [] }))
      .toThrowError(expect.objectContaining({ code: "DOCUMENT_REFERENCES_REQUIRED" }));
  });

  it("requires exactly one trial-balance source and does not treat a link hash as a file hash", () => {
    expect(parseOpeningBatch({
      asOfDate: "2026-12-31", currencyCode: "MXN",
      sourceTrialBalanceReferenceId: externalReferenceId
    })).toMatchObject({ sourceTrialBalanceReferenceId: externalReferenceId, sourceHash: null });
    expect(() => parseOpeningBatch({
      asOfDate: "2026-12-31", currencyCode: "MXN",
      sourceTrialBalanceReferenceId: externalReferenceId,
      sourceHash: "a".repeat(64)
    })).toThrowError(expect.objectContaining({ code: "UNVERIFIED_SOURCE_HASH" }));
    expect(() => parseOpeningBatch({
      asOfDate: "2026-12-31", currencyCode: "MXN",
      sourceTrialBalanceDocumentId: externalReferenceId
    })).toThrowError(expect.objectContaining({ code: "SOURCE_HASH_REQUIRED" }));
    expect(() => parseOpeningBatch({ asOfDate: "2026-12-31", currencyCode: "MXN" }))
      .toThrowError(expect.objectContaining({ code: "TRIAL_BALANCE_SOURCE_REQUIRED" }));
  });

  it("does not allow intake to mark an external registration verified or active", () => {
    expect(parseExternalRegistration({
      registrationType: "rfc", jurisdictionCode: "MX-FED",
      status: "in_progress"
    })).toMatchObject({ registrationType: "rfc", status: "in_progress" });
    expect(() => parseExternalRegistration({
      registrationType: "rfc", jurisdictionCode: "MX-FED",
      status: "active"
    })).toThrowError(expect.objectContaining({ code: "REGISTRATION_VERIFICATION_REQUIRED" }));
    expect(() => parseExternalRegistration({
      registrationType: "csd", jurisdictionCode: "MX-FED",
      publicCertificateMetadata: { privateKey: "not-allowed" }
    })).toThrowError(expect.objectContaining({ code: "SENSITIVE_VALUE_NOT_ALLOWED" }));
  });

  it("creates business-flow drafts and reports missing controls without enabling execution", () => {
    const flow = parseBusinessFlow({
      flowCode: "sales_invoice",
      sourceSystem: "erp",
      sourceChannel: "webhook",
      targetModule: "M08",
      idempotencyNamespace: "erp.sales_invoice",
      eventMapping: {},
      dimensionMapping: {},
      requiredDocuments: [],
      controlTotalsSchema: {},
      cadence: "daily",
      effectiveFrom: "2026-01-01"
    });
    const checks = validateBusinessFlow(flow);
    expect(checks.filter((item) => !item.passed).map((item) => item.key)).toEqual([
      "event_mapping_present",
      "control_totals_schema_present",
      "document_requirements_declared"
    ]);
    expect(checks.find((item) => item.key === "activation_not_performed")?.passed).toBe(true);
  });
});
