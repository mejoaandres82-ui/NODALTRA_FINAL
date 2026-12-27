import { HttpError } from "./errors";

const SHA256 = /^[a-f0-9]{64}$/i;
const RULE_KEY = /^[a-z][a-z0-9_]{2,63}$/;
const CODE = /^[a-z][a-z0-9_]{1,47}$/;
const JURISDICTION = /^[A-Z0-9][A-Z0-9._-]{1,31}$/;
const PROFILE_PATHS = new Set([
  "businessProfileSnapshot.industryCode",
  "businessProfileSnapshot.activityCode",
  "businessProfileSnapshot.legalFormCode",
  "businessProfileSnapshot.entityType",
  "businessProfileSnapshot.stateCode",
  "businessProfileSnapshot.jurisdictionCode",
  "taxProfileSnapshot.taxRegimeCode",
  "taxProfileSnapshot.regimeCode",
  "taxProfileSnapshot.vatStatus",
  "taxProfileSnapshot.rfcStatus",
  "taxProfileSnapshot.imssEmployerStatus",
  "taxProfileSnapshot.jurisdictionCode"
]);

type Scalar = string | number | boolean;

export interface ApplicabilityCondition {
  path: string;
  op: "eq" | "in";
  value: Scalar | Scalar[];
}

export interface ApplicabilityExpression {
  all: ApplicabilityCondition[];
}

export interface RuleSourceInput {
  authorityName: string;
  authorityReference: string;
  sourceUrl: string;
  sourceSnapshotSha256: string;
}

export interface RequirementRuleDraftInput {
  ruleKey: string;
  jurisdictionCode: string;
  requirementTitle: string;
  requirementDomain: string;
  ownerRole: string | null;
  isBlocking: boolean;
  applicabilityExpression: ApplicabilityExpression;
  requiredEvidenceTypes: string[];
  effectiveFrom: string;
  effectiveTo: string | null;
  sources: RuleSourceInput[];
}

export interface RuleSourceReviewInput {
  decision: "verified" | "rejected";
  note: string;
}

export interface RuleApprovalInput {
  decision: "approve" | "reject";
  rationale: string;
}

function object(value: unknown, name: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new HttpError(400, "INVALID_RULE_INPUT", name + " must be a JSON object.");
  }
  return value as Record<string, unknown>;
}

function stringValue(value: unknown, field: string, max: number, min = 1): string {
  if (typeof value !== "string") throw new HttpError(400, "INVALID_RULE_INPUT", field + " must be a string.");
  const normalized = value.trim();
  if (normalized.length < min || normalized.length > max) {
    throw new HttpError(400, "INVALID_RULE_INPUT", field + " must contain " + min + "–" + max + " characters.");
  }
  return normalized;
}

function scalar(value: unknown, field: string): Scalar {
  if (typeof value === "string") return stringValue(value, field, 160);
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "boolean") return value;
  throw new HttpError(400, "INVALID_RULE_VALUE", field + " must be a string, finite number, or boolean.");
}

function dateOnly(value: unknown, field: string, required = true): string | null {
  if (value === undefined || value === null) {
    if (required) throw new HttpError(400, "INVALID_RULE_DATE", field + " is required.");
    return null;
  }
  const date = stringValue(value, field, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new HttpError(400, "INVALID_RULE_DATE", field + " must use YYYY-MM-DD.");
  const [year, month, day] = date.split("-").map(Number);
  const parsed = new Date(Date.UTC(year!, month! - 1, day!));
  if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month! - 1 || parsed.getUTCDate() !== day) {
    throw new HttpError(400, "INVALID_RULE_DATE", field + " is not a valid calendar date.");
  }
  return date;
}

function parseOfficialUrl(value: unknown): string {
  const raw = stringValue(value, "sourceUrl", 1000);
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new HttpError(400, "UNVERIFIABLE_RULE_SOURCE", "sourceUrl must be a valid official HTTPS URL.");
  }
  const host = url.hostname.toLowerCase();
  const officialHost = host === "gob.mx" || host.endsWith(".gob.mx")
    || host === "inegi.org.mx" || host === "www.inegi.org.mx";
  if (url.protocol !== "https:" || !officialHost || url.port || url.username || url.password || url.hash) {
    throw new HttpError(400, "UNVERIFIABLE_RULE_SOURCE", "Only HTTPS URLs on official *.gob.mx or INEGI inegi.org.mx authorities are accepted as rule sources.");
  }
  return url.toString();
}

export function parseApplicabilityExpression(value: unknown): ApplicabilityExpression {
  const body = object(value, "applicabilityExpression");
  if (Object.keys(body).length !== 1 || !Array.isArray(body.all)) {
    throw new HttpError(400, "INVALID_APPLICABILITY_EXPRESSION", "The only supported expression is { all: [...] }.");
  }
  if (body.all.length < 1 || body.all.length > 20) {
    throw new HttpError(400, "INVALID_APPLICABILITY_EXPRESSION", "Supply between 1 and 20 applicability conditions.");
  }
  const all = body.all.map((item, index): ApplicabilityCondition => {
    const condition = object(item, "applicabilityExpression.all[" + index + "]");
    if (Object.keys(condition).some((key) => !["path", "op", "value"].includes(key))) {
      throw new HttpError(400, "INVALID_APPLICABILITY_CONDITION", "A condition may contain only path, op and value.");
    }
    const path = stringValue(condition.path, "condition.path", 100);
    if (!PROFILE_PATHS.has(path)) {
      throw new HttpError(400, "UNSUPPORTED_PROFILE_PATH", "The rule references a profile field that is not in the approved allowlist: " + path);
    }
    if (condition.op === "eq") {
      return { path, op: "eq", value: scalar(condition.value, "condition.value") };
    }
    if (condition.op === "in") {
      if (!Array.isArray(condition.value) || condition.value.length < 1 || condition.value.length > 30) {
        throw new HttpError(400, "INVALID_RULE_VALUE", "The in operator requires between 1 and 30 scalar values.");
      }
      return { path, op: "in", value: condition.value.map((item, itemIndex) => scalar(item, "condition.value[" + itemIndex + "]")) };
    }
    throw new HttpError(400, "UNSUPPORTED_RULE_OPERATOR", "Only eq and in operators are supported.");
  });
  return { all };
}

function parseSources(value: unknown): RuleSourceInput[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > 5) {
    throw new HttpError(400, "RULE_SOURCE_REQUIRED", "Supply between 1 and 5 official source citations.");
  }
  return value.map((item, index) => {
    const source = object(item, "sources[" + index + "]");
    const sourceSnapshotSha256 = stringValue(source.sourceSnapshotSha256, "sourceSnapshotSha256", 64);
    if (!SHA256.test(sourceSnapshotSha256)) {
      throw new HttpError(400, "INVALID_SOURCE_SNAPSHOT_HASH", "sourceSnapshotSha256 must be a 64-character SHA-256 hex digest.");
    }
    return {
      authorityName: stringValue(source.authorityName, "authorityName", 160, 2),
      authorityReference: stringValue(source.authorityReference, "authorityReference", 240, 2),
      sourceUrl: parseOfficialUrl(source.sourceUrl),
      sourceSnapshotSha256: sourceSnapshotSha256.toLowerCase()
    };
  });
}

export function parseRequirementRuleDraft(value: unknown): RequirementRuleDraftInput {
  const body = object(value, "requirementRule");
  const ruleKey = stringValue(body.ruleKey, "ruleKey", 64);
  if (!RULE_KEY.test(ruleKey)) throw new HttpError(400, "INVALID_RULE_KEY", "ruleKey must be a lowercase stable identifier.");
  const jurisdictionCode = stringValue(body.jurisdictionCode, "jurisdictionCode", 32).toUpperCase();
  if (!JURISDICTION.test(jurisdictionCode)) throw new HttpError(400, "INVALID_JURISDICTION_CODE", "jurisdictionCode must be a stable uppercase code.");
  const requirementDomain = stringValue(body.requirementDomain, "requirementDomain", 48);
  if (!CODE.test(requirementDomain)) throw new HttpError(400, "INVALID_REQUIREMENT_DOMAIN", "requirementDomain must be a stable code.");
  const evidence = body.requiredEvidenceTypes;
  if (!Array.isArray(evidence) || evidence.length < 1 || evidence.length > 20) {
    throw new HttpError(400, "REQUIRED_EVIDENCE_TYPES", "Supply between 1 and 20 evidence type codes.");
  }
  const requiredEvidenceTypes = evidence.map((item, index) => {
    const code = stringValue(item, "requiredEvidenceTypes[" + index + "]", 48);
    if (!CODE.test(code)) throw new HttpError(400, "INVALID_EVIDENCE_TYPE", "Evidence type codes must be lowercase stable identifiers.");
    return code;
  });
  if (new Set(requiredEvidenceTypes).size !== requiredEvidenceTypes.length) {
    throw new HttpError(400, "DUPLICATE_EVIDENCE_TYPE", "Evidence type codes must be unique.");
  }
  const effectiveFrom = dateOnly(body.effectiveFrom, "effectiveFrom")!;
  const effectiveTo = dateOnly(body.effectiveTo, "effectiveTo", false);
  if (effectiveTo && effectiveTo < effectiveFrom) throw new HttpError(400, "INVALID_RULE_DATE_ORDER", "effectiveTo cannot precede effectiveFrom.");
  if (typeof body.isBlocking !== "boolean") throw new HttpError(400, "INVALID_RULE_INPUT", "isBlocking must be explicitly true or false.");
  const ownerRole = body.ownerRole === null || body.ownerRole === undefined
    ? null
    : stringValue(body.ownerRole, "ownerRole", 48);
  return {
    ruleKey,
    jurisdictionCode,
    requirementTitle: stringValue(body.requirementTitle, "requirementTitle", 240, 3),
    requirementDomain,
    ownerRole,
    isBlocking: body.isBlocking,
    applicabilityExpression: parseApplicabilityExpression(body.applicabilityExpression),
    requiredEvidenceTypes,
    effectiveFrom,
    effectiveTo,
    sources: parseSources(body.sources)
  };
}

export function parseRuleSourceReview(value: unknown): RuleSourceReviewInput {
  const body = object(value, "sourceReview");
  if (body.decision !== "verified" && body.decision !== "rejected") {
    throw new HttpError(400, "INVALID_SOURCE_DECISION", "decision must be verified or rejected.");
  }
  return { decision: body.decision, note: stringValue(body.note, "note", 1000, 15) };
}

export function parseRuleApproval(value: unknown): RuleApprovalInput {
  const body = object(value, "ruleApproval");
  if (body.decision !== "approve" && body.decision !== "reject") {
    throw new HttpError(400, "INVALID_RULE_DECISION", "decision must be approve or reject.");
  }
  return { decision: body.decision, rationale: stringValue(body.rationale, "rationale", 1000, 15) };
}

function readProfilePath(path: string, business: Record<string, unknown>, tax: Record<string, unknown>): unknown {
  const [root, key] = path.split(".");
  const record = root === "businessProfileSnapshot" ? business : tax;
  return record[key!];
}

export type ApplicabilityResult =
  | { status: "required"; missingProfileFields: [] }
  | { status: "not_applicable"; missingProfileFields: [] }
  | { status: "unknown"; missingProfileFields: string[] };

export function evaluateApplicability(
  expression: ApplicabilityExpression,
  businessProfileSnapshot: Record<string, unknown>,
  taxProfileSnapshot: Record<string, unknown>
): ApplicabilityResult {
  const missing = new Set<string>();
  let knownFalse = false;
  for (const condition of expression.all) {
    const actual = readProfilePath(condition.path, businessProfileSnapshot, taxProfileSnapshot);
    if (actual === undefined || actual === null || actual === "") {
      missing.add(condition.path);
      continue;
    }
    const expected = condition.value;
    const passed = condition.op === "eq"
      ? actual === expected
      : Array.isArray(expected) && expected.some((item) => item === actual);
    if (!passed) knownFalse = true;
  }
  // A known false conjunct dominates unknown conjuncts (false AND unknown = false).
  if (knownFalse) return { status: "not_applicable", missingProfileFields: [] };
  if (missing.size) return { status: "unknown", missingProfileFields: [...missing].sort() };
  return { status: "required", missingProfileFields: [] };
}
