import { describe, expect, it } from "vitest";
import {
  evaluateApplicability,
  parseRequirementRuleDraft,
  parseRuleApproval,
  parseRuleSourceReview
} from "../src/requirement-rules";

const source = {
  authorityName: "Secretaría de ejemplo",
  authorityReference: "Documento oficial de referencia",
  sourceUrl: "https://www.gob.mx/ejemplo/documento",
  sourceSnapshotSha256: "a".repeat(64)
};

const validRule = {
  ruleKey: "example_tax_obligation",
  jurisdictionCode: "MX-FED",
  requirementTitle: "Obligación de ejemplo sujeta a revisión",
  requirementDomain: "tax_registration",
  ownerRole: "accountant",
  isBlocking: true,
  applicabilityExpression: {
    all: [
      { path: "taxProfileSnapshot.taxRegimeCode", op: "eq", value: "601" },
      { path: "businessProfileSnapshot.industryCode", op: "in", value: ["AGRICULTURE", "COMMERCE"] }
    ]
  },
  requiredEvidenceTypes: ["official_receipt", "authority_opinion"],
  effectiveFrom: "2026-01-01",
  effectiveTo: null,
  sources: [source]
};

describe("Versioned Day Zero applicability rule contracts", () => {
  it("parses a versioned tenant-authored rule and official source citation", () => {
    expect(parseRequirementRuleDraft(validRule)).toMatchObject({
      ruleKey: "example_tax_obligation",
      jurisdictionCode: "MX-FED",
      requirementDomain: "tax_registration",
      sources: [{ sourceUrl: source.sourceUrl, sourceSnapshotSha256: "a".repeat(64) }]
    });
  });

  it("accepts canonical DOF-style query URLs on official government hosts", () => {
    expect(parseRequirementRuleDraft({
      ...validRule,
      sources: [{
        ...source,
        sourceUrl: "https://www.dof.gob.mx/nota_detalle.php?codigo=123456&fecha=2026-12-26"
      }]
    }).sources[0]?.sourceUrl).toContain("?codigo=123456");
  });

  it("accepts the official INEGI UMA source and rejects deceptive or nonstandard INEGI hosts", () => {
    expect(parseRequirementRuleDraft({
      ...validRule,
      sources: [{ ...source, sourceUrl: "https://www.inegi.org.mx/temas/uma/" }]
    }).sources[0]?.sourceUrl).toContain("inegi.org.mx");
    for (const sourceUrl of [
      "https://inegi.org.mx.evil.example/temas/uma/",
      "https://evil-inegi.org.mx/temas/uma/",
      "https://www.inegi.org.mx:8443/temas/uma/"
    ]) {
      expect(() => parseRequirementRuleDraft({
        ...validRule,
        sources: [{ ...source, sourceUrl }]
      })).toThrowError(expect.objectContaining({ code: "UNVERIFIABLE_RULE_SOURCE" }));
    }
  });

  it("rejects non-official URLs and source records without a SHA-256 evidence snapshot", () => {
    expect(() => parseRequirementRuleDraft({
      ...validRule,
      sources: [{ ...source, sourceUrl: "https://example.com/legal" }]
    })).toThrowError(expect.objectContaining({ code: "UNVERIFIABLE_RULE_SOURCE" }));
    expect(() => parseRequirementRuleDraft({
      ...validRule,
      sources: [{ ...source, sourceSnapshotSha256: "not-a-hash" }]
    })).toThrowError(expect.objectContaining({ code: "INVALID_SOURCE_SNAPSHOT_HASH" }));
  });

  it("rejects arbitrary paths, nested logic and unsupported operators", () => {
    expect(() => parseRequirementRuleDraft({
      ...validRule,
      applicabilityExpression: { all: [{ path: "process.env.SECRET", op: "eq", value: "x" }] }
    })).toThrowError(expect.objectContaining({ code: "UNSUPPORTED_PROFILE_PATH" }));
    expect(() => parseRequirementRuleDraft({
      ...validRule,
      applicabilityExpression: { any: [{ path: "taxProfileSnapshot.taxRegimeCode", op: "eq", value: "601" }] }
    })).toThrowError(expect.objectContaining({ code: "INVALID_APPLICABILITY_EXPRESSION" }));
    expect(() => parseRequirementRuleDraft({
      ...validRule,
      applicabilityExpression: { all: [{ path: "taxProfileSnapshot.taxRegimeCode", op: "regex", value: ".*" }] }
    })).toThrowError(expect.objectContaining({ code: "UNSUPPORTED_RULE_OPERATOR" }));
  });

  it("requires a reviewer rationale for source verification and version approval", () => {
    expect(parseRuleSourceReview({ decision: "verified", note: "Reviewed against the cited official publication." }))
      .toMatchObject({ decision: "verified" });
    expect(() => parseRuleSourceReview({ decision: "verified", note: "ok" }))
      .toThrowError(expect.objectContaining({ code: "INVALID_RULE_INPUT" }));
    expect(parseRuleApproval({ decision: "approve", rationale: "Source and applicability reviewed by an independent professional." }))
      .toMatchObject({ decision: "approve" });
    expect(() => parseRuleApproval({ decision: "approve", rationale: "yes" }))
      .toThrowError(expect.objectContaining({ code: "INVALID_RULE_INPUT" }));
  });

  it("returns required only when every declared profile predicate is known and matches", () => {
    const rule = parseRequirementRuleDraft(validRule);
    expect(evaluateApplicability(rule.applicabilityExpression, { industryCode: "AGRICULTURE" }, { taxRegimeCode: "601" }))
      .toEqual({ status: "required", missingProfileFields: [] });
  });

  it("returns unknown instead of guessing when any required profile field is missing", () => {
    const rule = parseRequirementRuleDraft(validRule);
    expect(evaluateApplicability(rule.applicabilityExpression, {}, { taxRegimeCode: "601" }))
      .toEqual({ status: "unknown", missingProfileFields: ["businessProfileSnapshot.industryCode"] });
  });

  it("returns not_applicable when a known predicate is false, even if another field is missing", () => {
    const rule = parseRequirementRuleDraft(validRule);
    expect(evaluateApplicability(rule.applicabilityExpression, { industryCode: "SERVICES" }, {}))
      .toEqual({ status: "not_applicable", missingProfileFields: [] });
  });
});
