import { HttpError } from "./errors";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SHA256 = /^[a-f0-9]{64}$/i;
const CASE_TYPES = new Set([
  "greenfield", "existing_business_migration", "accountant_transition",
  "fiscal_year_cutover", "multi_entity_addition"
]);
const REGISTRATION_TYPES = new Set([
  "rfc", "efirma", "csd", "imss_employer", "infonavit", "state_payroll_tax",
  "municipal_license", "sector_permit", "bank_account", "payment_processor",
  "commercial_registry", "other"
]);
const FLOW_CODES = new Set([
  "revenue", "sales_invoice", "customer_receipt", "procurement", "vendor_invoice",
  "vendor_payment", "expense", "payroll", "inventory", "production", "fixed_asset",
  "financing", "refund", "tax", "bank_fee", "payment_processor"
]);
const FORBIDDEN_KEYS = /password|secret|token|private.?key|credential|client.?secret|access.?key|refresh.?token|certificate.?pem|e.?firma.?file/i;

export interface CreateOnboardingCaseInput {
  legalEntityId: string;
  caseType: string;
  businessStartDate: string;
  accountingCutoverDate: string;
  fiscalYearStartMonth: number;
  accountingFramework: string;
  sourceSystem: string | null;
  businessProfileSnapshot: Record<string, unknown>;
  taxProfileSnapshot: Record<string, unknown>;
}

export interface UpdateOnboardingCaseInput {
  businessStartDate?: string;
  accountingCutoverDate?: string;
  fiscalYearStartMonth?: number;
  accountingFramework?: string;
  sourceSystem?: string | null;
  businessProfileSnapshot?: Record<string, unknown>;
  taxProfileSnapshot?: Record<string, unknown>;
}

export interface RequirementEvidenceInput {
  requirementId: string;
  documentReferenceIds: string[];
}

export interface OpeningBatchInput {
  asOfDate: string;
  currencyCode: string;
  sourceTrialBalanceDocumentId: string | null;
  sourceTrialBalanceReferenceId: string | null;
  sourceHash: string | null;
}

export interface ExternalRegistrationInput {
  registrationType: string;
  jurisdictionCode: string;
  authorityName: string | null;
  externalReference: string | null;
  status: "not_started" | "in_progress";
  effectiveFrom: string | null;
  expiresAt: string | null;
  renewalDueAt: string | null;
  sourceDocumentId: string | null;
  publicCertificateMetadata: Record<string, unknown>;
}

export interface BusinessFlowInput {
  flowCode: string;
  sourceSystem: string;
  sourceChannel: string;
  targetModule: string;
  targetSubledger: string | null;
  idempotencyNamespace: string;
  eventMapping: Record<string, unknown>;
  dimensionMapping: Record<string, unknown>;
  requiredDocuments: string[];
  controlTotalsSchema: Record<string, unknown>;
  cadence: string;
  effectiveFrom: string;
  effectiveTo: string | null;
}

function record(value: unknown, code: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new HttpError(400, code, "A JSON object is required.");
  }
  return value as Record<string, unknown>;
}

function boundedString(value: unknown, field: string, max: number, required = true): string | null {
  if (value === undefined || value === null) {
    if (required) throw new HttpError(400, "INVALID_ONBOARDING_INPUT", field + " is required.");
    return null;
  }
  if (typeof value !== "string") throw new HttpError(400, "INVALID_ONBOARDING_INPUT", field + " must be a string.");
  const normalized = value.trim();
  if ((!normalized && required) || normalized.length > max) {
    throw new HttpError(400, "INVALID_ONBOARDING_INPUT", field + " must contain 1–" + max + " characters.");
  }
  return normalized || null;
}

export function assertDateOnly(value: unknown, field: string, required = true): string | null {
  const date = boundedString(value, field, 10, required);
  if (date === null) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new HttpError(400, "INVALID_ONBOARDING_DATE", field + " must use YYYY-MM-DD.");
  }
  const [year, month, day] = date.split("-").map(Number);
  const parsed = new Date(Date.UTC(year!, month! - 1, day!));
  if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month! - 1 || parsed.getUTCDate() !== day) {
    throw new HttpError(400, "INVALID_ONBOARDING_DATE", field + " is not a valid calendar date.");
  }
  return date;
}

function uuid(value: unknown, field: string, required = true): string | null {
  const id = boundedString(value, field, 36, required);
  if (id === null) return null;
  if (!UUID.test(id)) throw new HttpError(400, "INVALID_ONBOARDING_ID", field + " must be a UUID.");
  return id.toLowerCase();
}

function month(value: unknown, field: string): number {
  if (!Number.isInteger(value) || Number(value) < 1 || Number(value) > 12) {
    throw new HttpError(400, "INVALID_ONBOARDING_MONTH", field + " must be an integer from 1 through 12.");
  }
  return Number(value);
}

function safeObject(value: unknown, field: string, maxBytes = 8192): Record<string, unknown> {
  const input = value === undefined ? {} : record(value, "INVALID_ONBOARDING_OBJECT");
  const seen = new WeakSet<object>();
  let nodes = 0;
  const walk = (node: unknown, depth: number): void => {
    nodes += 1;
    if (nodes > 300 || depth > 6) throw new HttpError(400, "ONBOARDING_OBJECT_TOO_COMPLEX", field + " is too large or deeply nested.");
    if (node && typeof node === "object") {
      if (seen.has(node)) throw new HttpError(400, "INVALID_ONBOARDING_OBJECT", field + " contains a circular value.");
      seen.add(node);
      if (Array.isArray(node)) {
        for (const child of node) walk(child, depth + 1);
      } else {
        for (const [key, child] of Object.entries(node as Record<string, unknown>)) {
          if (FORBIDDEN_KEYS.test(key)) throw new HttpError(400, "SENSITIVE_VALUE_NOT_ALLOWED", field + " cannot contain credential or private-key fields.");
          walk(child, depth + 1);
        }
      }
      seen.delete(node);
    } else if (typeof node === "string" && node.length > 2000) {
      throw new HttpError(400, "ONBOARDING_VALUE_TOO_LONG", field + " contains an oversized string.");
    }
  };
  walk(input, 0);
  const encoded = JSON.stringify(input);
  if (new TextEncoder().encode(encoded).byteLength > maxBytes) {
    throw new HttpError(400, "ONBOARDING_OBJECT_TOO_LARGE", field + " exceeds the permitted size.");
  }
  return JSON.parse(encoded) as Record<string, unknown>;
}

export function parseCreateOnboardingCase(value: unknown): CreateOnboardingCaseInput {
  const body = record(value, "INVALID_ONBOARDING_CASE");
  const legalEntityId = uuid(body.legalEntityId, "legalEntityId")!;
  const caseType = boundedString(body.caseType, "caseType", 48)!;
  if (!CASE_TYPES.has(caseType)) throw new HttpError(400, "INVALID_ONBOARDING_CASE_TYPE", "caseType is not supported.");
  const businessStartDate = assertDateOnly(body.businessStartDate, "businessStartDate")!;
  const accountingCutoverDate = assertDateOnly(body.accountingCutoverDate, "accountingCutoverDate")!;
  if (caseType === "greenfield" && accountingCutoverDate < businessStartDate) {
    throw new HttpError(400, "INVALID_ONBOARDING_DATE_ORDER", "A greenfield cutover date cannot precede the business start date.");
  }
  const framework = boundedString(body.accountingFramework, "accountingFramework", 48)!;
  if (!/^[A-Za-z0-9._-]+$/.test(framework)) throw new HttpError(400, "INVALID_ACCOUNTING_FRAMEWORK", "accountingFramework must be a code, not free-form instructions.");
  const sourceSystem = boundedString(body.sourceSystem, "sourceSystem", 80, false);
  return {
    legalEntityId, caseType, businessStartDate, accountingCutoverDate,
    fiscalYearStartMonth: month(body.fiscalYearStartMonth, "fiscalYearStartMonth"),
    accountingFramework: framework.toUpperCase(), sourceSystem,
    businessProfileSnapshot: safeObject(body.businessProfileSnapshot, "businessProfileSnapshot"),
    taxProfileSnapshot: safeObject(body.taxProfileSnapshot, "taxProfileSnapshot")
  };
}

export function parseUpdateOnboardingCase(value: unknown): UpdateOnboardingCaseInput {
  const body = record(value, "INVALID_ONBOARDING_CASE_UPDATE");
  const allowed = new Set([
    "businessStartDate", "accountingCutoverDate", "fiscalYearStartMonth",
    "accountingFramework", "sourceSystem", "businessProfileSnapshot", "taxProfileSnapshot"
  ]);
  const unexpected = Object.keys(body).filter((key) => !allowed.has(key));
  if (unexpected.length) throw new HttpError(400, "IMMUTABLE_ONBOARDING_FIELD", "These fields cannot be changed: " + unexpected.join(", ") + ".");
  if (!Object.keys(body).length) throw new HttpError(400, "EMPTY_ONBOARDING_UPDATE", "At least one mutable field is required.");
  const out: UpdateOnboardingCaseInput = {};
  if ("businessStartDate" in body) out.businessStartDate = assertDateOnly(body.businessStartDate, "businessStartDate")!;
  if ("accountingCutoverDate" in body) out.accountingCutoverDate = assertDateOnly(body.accountingCutoverDate, "accountingCutoverDate")!;
  if ("fiscalYearStartMonth" in body) out.fiscalYearStartMonth = month(body.fiscalYearStartMonth, "fiscalYearStartMonth");
  if ("accountingFramework" in body) {
    const framework = boundedString(body.accountingFramework, "accountingFramework", 48)!;
    if (!/^[A-Za-z0-9._-]+$/.test(framework)) throw new HttpError(400, "INVALID_ACCOUNTING_FRAMEWORK", "accountingFramework must be a code.");
    out.accountingFramework = framework.toUpperCase();
  }
  if ("sourceSystem" in body) out.sourceSystem = boundedString(body.sourceSystem, "sourceSystem", 80, false);
  if ("businessProfileSnapshot" in body) out.businessProfileSnapshot = safeObject(body.businessProfileSnapshot, "businessProfileSnapshot");
  if ("taxProfileSnapshot" in body) out.taxProfileSnapshot = safeObject(body.taxProfileSnapshot, "taxProfileSnapshot");
  if (out.businessStartDate && out.accountingCutoverDate && out.accountingCutoverDate < out.businessStartDate) {
    throw new HttpError(400, "INVALID_ONBOARDING_DATE_ORDER", "Cutover cannot precede the business start date.");
  }
  return out;
}

export function parseRequirementEvidence(value: unknown): RequirementEvidenceInput {
  const body = record(value, "INVALID_REQUIREMENT_EVIDENCE");
  const requirementId = uuid(body.requirementId, "requirementId")!;
  const refs = body.documentReferenceIds;
  if (!Array.isArray(refs) || refs.length < 1 || refs.length > 20) {
    throw new HttpError(400, "DOCUMENT_REFERENCES_REQUIRED", "Supply between 1 and 20 customer-managed document reference IDs.");
  }
  const ids = refs.map((item, index) => uuid(item, "documentReferenceIds[" + index + "]")!);
  if (new Set(ids).size !== ids.length) throw new HttpError(400, "DUPLICATE_DOCUMENT_REFERENCE", "Document reference IDs must be unique.");
  return { requirementId, documentReferenceIds: ids };
}

export function parseOpeningBatch(value: unknown): OpeningBatchInput {
  const body = record(value, "INVALID_OPENING_BATCH");
  const asOfDate = assertDateOnly(body.asOfDate, "asOfDate")!;
  const currencyCode = boundedString(body.currencyCode, "currencyCode", 3)!.toUpperCase();
  if (!/^[A-Z]{3}$/.test(currencyCode)) throw new HttpError(400, "INVALID_CURRENCY", "currencyCode must be a three-letter code.");
  const sourceDocumentId = uuid(body.sourceTrialBalanceDocumentId, "sourceTrialBalanceDocumentId", false);
  const sourceReferenceId = uuid(body.sourceTrialBalanceReferenceId, "sourceTrialBalanceReferenceId", false);
  if (Boolean(sourceDocumentId) === Boolean(sourceReferenceId)) {
    throw new HttpError(400, "TRIAL_BALANCE_SOURCE_REQUIRED", "Supply exactly one accepted internal document ID or customer-managed reference ID.");
  }
  const sourceHash = boundedString(body.sourceHash, "sourceHash", 64, false);
  if (sourceHash && !SHA256.test(sourceHash)) throw new HttpError(400, "INVALID_SOURCE_HASH", "sourceHash must be a SHA-256 hex digest.");
  if (sourceReferenceId && sourceHash) throw new HttpError(400, "UNVERIFIED_SOURCE_HASH", "A customer-managed link has no verifiable file hash; do not submit the reference metadata hash as a file hash.");
  if (sourceDocumentId && !sourceHash) throw new HttpError(400, "SOURCE_HASH_REQUIRED", "An accepted internal source document must include its SHA-256 hash.");
  return {
    asOfDate, currencyCode,
    sourceTrialBalanceDocumentId: sourceDocumentId,
    sourceTrialBalanceReferenceId: sourceReferenceId,
    sourceHash: sourceHash?.toLowerCase() ?? null
  };
}

export function parseExternalRegistration(value: unknown): ExternalRegistrationInput {
  const body = record(value, "INVALID_EXTERNAL_REGISTRATION");
  const registrationType = boundedString(body.registrationType, "registrationType", 40)!;
  if (!REGISTRATION_TYPES.has(registrationType)) throw new HttpError(400, "INVALID_REGISTRATION_TYPE", "registrationType is not supported.");
  const jurisdictionCode = boundedString(body.jurisdictionCode, "jurisdictionCode", 32)!;
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{1,31}$/.test(jurisdictionCode)) throw new HttpError(400, "INVALID_JURISDICTION_CODE", "jurisdictionCode must be a stable code.");
  const status = body.status === undefined ? "in_progress" : body.status;
  if (status !== "not_started" && status !== "in_progress") {
    throw new HttpError(400, "REGISTRATION_VERIFICATION_REQUIRED", "API intake can only create not_started or in_progress registrations; verified active status requires an authorized review process.");
  }
  const effectiveFrom = assertDateOnly(body.effectiveFrom, "effectiveFrom", false);
  const expiresAt = assertDateOnly(body.expiresAt, "expiresAt", false);
  const renewalDueAt = assertDateOnly(body.renewalDueAt, "renewalDueAt", false);
  if (effectiveFrom && expiresAt && expiresAt < effectiveFrom) throw new HttpError(400, "INVALID_REGISTRATION_DATE_ORDER", "expiresAt cannot precede effectiveFrom.");
  return {
    registrationType, jurisdictionCode,
    authorityName: boundedString(body.authorityName, "authorityName", 160, false),
    externalReference: boundedString(body.externalReference, "externalReference", 120, false),
    status, effectiveFrom, expiresAt, renewalDueAt,
    sourceDocumentId: uuid(body.sourceDocumentId, "sourceDocumentId", false),
    publicCertificateMetadata: safeObject(body.publicCertificateMetadata, "publicCertificateMetadata", 4096)
  };
}

export function parseBusinessFlow(value: unknown): BusinessFlowInput {
  const body = record(value, "INVALID_BUSINESS_FLOW");
  const flowCode = boundedString(body.flowCode, "flowCode", 32)!;
  if (!FLOW_CODES.has(flowCode)) throw new HttpError(400, "INVALID_FLOW_CODE", "flowCode is not supported.");
  const identifier = (field: string, max: number) => {
    const result = boundedString(body[field], field, max)!;
    if (!/^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(result)) throw new HttpError(400, "INVALID_FLOW_IDENTIFIER", field + " must be a stable identifier.");
    return result;
  };
  const effectiveFrom = assertDateOnly(body.effectiveFrom, "effectiveFrom")!;
  const effectiveTo = assertDateOnly(body.effectiveTo, "effectiveTo", false);
  if (effectiveTo && effectiveTo < effectiveFrom) throw new HttpError(400, "INVALID_FLOW_DATE_ORDER", "effectiveTo cannot precede effectiveFrom.");
  const documents = body.requiredDocuments === undefined ? [] : body.requiredDocuments;
  if (!Array.isArray(documents) || documents.length > 30 || documents.some((item) => typeof item !== "string" || item.length > 80)) {
    throw new HttpError(400, "INVALID_REQUIRED_DOCUMENTS", "requiredDocuments must be an array of at most 30 document type codes.");
  }
  return {
    flowCode, sourceSystem: identifier("sourceSystem", 80), sourceChannel: identifier("sourceChannel", 80),
    targetModule: identifier("targetModule", 32),
    targetSubledger: boundedString(body.targetSubledger, "targetSubledger", 48, false),
    idempotencyNamespace: identifier("idempotencyNamespace", 120),
    eventMapping: safeObject(body.eventMapping, "eventMapping", 4096),
    dimensionMapping: safeObject(body.dimensionMapping, "dimensionMapping", 4096),
    requiredDocuments: documents as string[],
    controlTotalsSchema: safeObject(body.controlTotalsSchema, "controlTotalsSchema", 4096),
    cadence: identifier("cadence", 32), effectiveFrom, effectiveTo
  };
}

export function validateBusinessFlow(input: BusinessFlowInput): { key: string; passed: boolean; reason: string }[] {
  const hasEntries = (value: Record<string, unknown>) => Object.keys(value).length > 0;
  return [
    { key: "event_mapping_present", passed: hasEntries(input.eventMapping), reason: "An explicit source-to-event mapping is required." },
    { key: "idempotency_namespace_present", passed: input.idempotencyNamespace.length >= 3, reason: "A stable idempotency namespace is required." },
    { key: "control_totals_schema_present", passed: hasEntries(input.controlTotalsSchema), reason: "Control totals must be defined before an integration can be validated." },
    { key: "document_requirements_declared", passed: input.requiredDocuments.length > 0, reason: "Required evidence/document types must be declared." },
    { key: "target_account_not_assumed", passed: true, reason: "No target account is assigned automatically; accountant approval is required." },
    { key: "activation_not_performed", passed: true, reason: "Validation is read-only; this endpoint never activates the mapping or processes financial events." }
  ];
}
