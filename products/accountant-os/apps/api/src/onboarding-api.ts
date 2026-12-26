import { authenticate } from "./auth";
import { assertUuid, getDb } from "./db";
import { HttpError } from "./errors";
import type { Env } from "./types";
import {
  parseBusinessFlow,
  parseCreateOnboardingCase,
  parseExternalRegistration,
  parseOpeningBatch,
  parseRequirementEvidence,
  parseUpdateOnboardingCase,
  validateBusinessFlow
} from "./onboarding-workflow";

function json(data: unknown, status = 200): Response {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new HttpError(400, "INVALID_JSON", "A valid JSON request body is required.");
  }
}

async function sha256(value: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function establishContext(tx: any, organizationId: string, subject: string, permission: string) {
  const contextRows = await tx.unsafe(
    "SELECT * FROM platform.establish_request_context($1::uuid,$2)",
    [organizationId, subject]
  );
  const context = contextRows[0];
  if (!context) throw new HttpError(403, "MEMBERSHIP_REQUIRED", "An active membership is required.");
  const permitted = await tx.unsafe("SELECT platform.has_permission($1::text) AS allowed", [permission]);
  if (permitted[0]?.allowed !== true) {
    throw new HttpError(403, "PERMISSION_DENIED", "You are not authorized to perform this Day Zero operation.");
  }
  return context;
}

async function requireCase(tx: any, organizationId: string, caseId: string, forUpdate = false) {
  const rows = await tx.unsafe(
    "SELECT id,organization_id,legal_entity_id,case_number,case_type,business_start_date,accounting_cutover_date,fiscal_year_start_month,accounting_framework,tax_profile_snapshot,business_profile_snapshot,source_system,status,owner_user_id,opened_by,approved_by,approved_at,activated_at,created_at,updated_at FROM onboarding.onboarding_cases WHERE organization_id=$1::uuid AND id=$2::uuid" + (forUpdate ? " FOR UPDATE" : ""),
    [organizationId, caseId]
  );
  if (!rows.length) throw new HttpError(404, "ONBOARDING_CASE_NOT_FOUND", "The onboarding case was not found in this organization.");
  return rows[0];
}

async function recordAudit(
  tx: any,
  organizationId: string,
  actorId: string,
  action: string,
  resourceType: string,
  resourceId: string,
  traceId: string,
  metadata: Record<string, unknown>,
  eventType: string
) {
  const digest = await sha256(metadata);
  const encoded = JSON.stringify(metadata);
  await tx.unsafe(
    "INSERT INTO audit.audit_events (organization_id,actor_type,actor_id,action,resource_type,resource_id,after_hash,trace_id,metadata) VALUES ($1::uuid,'user',$2,$3,$4,$5::uuid,$6,$7::uuid,$8::jsonb)",
    [organizationId, actorId, action, resourceType, resourceId, digest, traceId, encoded]
  );
  await tx.unsafe(
    "INSERT INTO security.events (organization_id,actor_type,actor_id,event_type,severity,outcome,object_ref,trace_id,metadata) VALUES ($1::uuid,'user',$2,$3,'INFO','SUCCESS',$4,$5::uuid,$6::jsonb)",
    [organizationId, actorId, eventType, resourceId, traceId, encoded]
  );
}

async function enqueue(
  tx: any,
  organizationId: string,
  aggregateType: string,
  aggregateId: string,
  eventType: string,
  payload: Record<string, unknown>
) {
  await tx.unsafe(
    "INSERT INTO integrations.outbox_events (organization_id,aggregate_type,aggregate_id,event_type,payload,occurred_at,attempt_count) VALUES ($1::uuid,$2,$3::uuid,$4,$5::jsonb,now(),0)",
    [organizationId, aggregateType, aggregateId, eventType, JSON.stringify(payload)]
  );
}

function ensureTraceId(traceId: string): string {
  return assertUuid(traceId);
}

export async function createOnboardingCase(request: Request, env: Env, orgId: string, traceId: string): Promise<Response> {
  const auth = await authenticate(request, env);
  const organizationId = assertUuid(orgId);
  const trace = ensureTraceId(traceId);
  const input = parseCreateOnboardingCase(await readJson(request));
  const caseId = crypto.randomUUID();
  const caseNumber = "D0-" + new Date().toISOString().slice(0, 10).replace(/-/g, "") + "-" + caseId.slice(0, 8).toUpperCase();

  const created = await getDb(env).begin(async (tx) => {
    const context = await establishContext(tx, organizationId, auth.subject, "onboarding.case.create");
    const entities = await tx.unsafe(
      "SELECT id,accounting_framework,functional_currency FROM tenancy.legal_entities WHERE organization_id=$1::uuid AND id=$2::uuid AND status='active'",
      [organizationId, input.legalEntityId]
    );
    const entity = entities[0];
    if (!entity) throw new HttpError(404, "LEGAL_ENTITY_NOT_FOUND", "An active legal entity in this organization is required.");
    if (String(entity.accounting_framework).trim().toUpperCase() !== input.accountingFramework) {
      throw new HttpError(409, "ACCOUNTING_FRAMEWORK_MISMATCH", "The selected accounting framework must match the active legal-entity configuration. Update and approve that configuration first.");
    }
    const rows = await tx.unsafe(
      "INSERT INTO onboarding.onboarding_cases (id,organization_id,legal_entity_id,case_number,case_type,business_start_date,accounting_cutover_date,fiscal_year_start_month,accounting_framework,tax_profile_snapshot,business_profile_snapshot,source_system,status,owner_user_id,opened_by) VALUES ($1::uuid,$2::uuid,$3::uuid,$4,$5,$6::date,$7::date,$8,$9,$10::jsonb,$11::jsonb,$12,'collecting',$13::uuid,$13::uuid) RETURNING id,case_number,case_type,business_start_date,accounting_cutover_date,fiscal_year_start_month,accounting_framework,status,created_at",
      [
        caseId, organizationId, input.legalEntityId, caseNumber, input.caseType,
        input.businessStartDate, input.accountingCutoverDate, input.fiscalYearStartMonth,
        input.accountingFramework, JSON.stringify(input.taxProfileSnapshot),
        JSON.stringify(input.businessProfileSnapshot), input.sourceSystem, context.user_id
      ]
    );
    const result = rows[0];
    await recordAudit(tx, organizationId, String(context.user_id), "onboarding.case.created", "onboarding_case", caseId, trace, {
      caseNumber, legalEntityId: input.legalEntityId, caseType: input.caseType, status: "collecting"
    }, "ONBOARDING_CASE_CREATED");
    await enqueue(tx, organizationId, "onboarding_case", caseId, "onboarding.case.created", {
      onboardingCaseId: caseId, legalEntityId: input.legalEntityId, caseType: input.caseType, status: "collecting"
    });
    return { ...result, legalEntityId: input.legalEntityId };
  });
  return json({ onboardingCase: created, readiness: "blocked", message: "Case created. Profile-specific legal requirements and Day Zero readiness rules must be configured and professionally reviewed before activation." }, 201);
}

export async function getOnboardingCase(request: Request, env: Env, orgId: string, caseIdRaw: string): Promise<Response> {
  const auth = await authenticate(request, env);
  const organizationId = assertUuid(orgId);
  const caseId = assertUuid(caseIdRaw);
  const result = await getDb(env).begin(async (tx) => {
    await establishContext(tx, organizationId, auth.subject, "onboarding.read");
    const item = await requireCase(tx, organizationId, caseId);
    return item;
  });
  return json({ onboardingCase: result });
}

export async function updateOnboardingCase(request: Request, env: Env, orgId: string, caseIdRaw: string, traceId: string): Promise<Response> {
  const auth = await authenticate(request, env);
  const organizationId = assertUuid(orgId);
  const caseId = assertUuid(caseIdRaw);
  const trace = ensureTraceId(traceId);
  const input = parseUpdateOnboardingCase(await readJson(request));
  const updated = await getDb(env).begin(async (tx) => {
    const context = await establishContext(tx, organizationId, auth.subject, "onboarding.case.update");
    const existing = await requireCase(tx, organizationId, caseId, true);
    if (!["draft", "collecting"].includes(String(existing.status))) {
      throw new HttpError(409, "ONBOARDING_CASE_NOT_EDITABLE", "Only draft or collecting onboarding cases can be edited.");
    }
    const nextStart = input.businessStartDate ?? String(existing.business_start_date).slice(0, 10);
    const nextCutover = input.accountingCutoverDate ?? String(existing.accounting_cutover_date).slice(0, 10);
    if (existing.case_type === "greenfield" && nextCutover < nextStart) {
      throw new HttpError(400, "INVALID_ONBOARDING_DATE_ORDER", "A greenfield cutover date cannot precede the business start date.");
    }
    const values: Array<string | number | null> = [organizationId, caseId];
    const sets: string[] = [];
    const add = (column: string, value: string | number | null | Record<string, unknown>, json = false) => {
      if (json) values.push(JSON.stringify(value));
      else if (typeof value === "string" || typeof value === "number" || value === null) values.push(value);
      else throw new HttpError(400, "INVALID_ONBOARDING_UPDATE", "The supplied field has an invalid type.");
      sets.push(column + "=$" + values.length + (json ? "::jsonb" : ""));
    };
    if (input.businessStartDate !== undefined) add("business_start_date", input.businessStartDate);
    if (input.accountingCutoverDate !== undefined) add("accounting_cutover_date", input.accountingCutoverDate);
    if (input.fiscalYearStartMonth !== undefined) add("fiscal_year_start_month", input.fiscalYearStartMonth);
    if (input.sourceSystem !== undefined) add("source_system", input.sourceSystem);
    if (input.businessProfileSnapshot !== undefined) add("business_profile_snapshot", input.businessProfileSnapshot, true);
    if (input.taxProfileSnapshot !== undefined) add("tax_profile_snapshot", input.taxProfileSnapshot, true);
    if (!sets.length) throw new HttpError(400, "EMPTY_ONBOARDING_UPDATE", "No mutable fields were supplied.");
    sets.push("updated_at=now()");
    const rows = await tx.unsafe(
      "UPDATE onboarding.onboarding_cases SET " + sets.join(",") + " WHERE organization_id=$1::uuid AND id=$2::uuid RETURNING id,case_number,business_start_date,accounting_cutover_date,fiscal_year_start_month,accounting_framework,source_system,status,updated_at",
      values
    );
    await recordAudit(tx, organizationId, String(context.user_id), "onboarding.case.updated", "onboarding_case", caseId, trace, {
      changedFields: sets.map((part) => part.split("=")[0])
    }, "ONBOARDING_CASE_UPDATED");
    await enqueue(tx, organizationId, "onboarding_case", caseId, "onboarding.case.updated", {
      onboardingCaseId: caseId, changedFields: sets.map((part) => part.split("=")[0])
    });
    return rows[0];
  });
  return json({ onboardingCase: updated });
}

export async function listOnboardingRequirements(request: Request, env: Env, orgId: string, caseIdRaw: string): Promise<Response> {
  const auth = await authenticate(request, env);
  const organizationId = assertUuid(orgId);
  const caseId = assertUuid(caseIdRaw);
  const result = await getDb(env).begin(async (tx) => {
    await establishContext(tx, organizationId, auth.subject, "onboarding.read");
    await requireCase(tx, organizationId, caseId);
    const rows = await tx.unsafe(
      "SELECT id,requirement_key,requirement_domain,title,applicability_status,status,is_blocking,owner_role,due_at,required_evidence_types,evidence_refs,not_applicable_reason,applicability_evaluation,source_rule_version_id,source_authority_ref,verified_at,created_at,updated_at FROM onboarding.onboarding_requirements WHERE organization_id=$1::uuid AND onboarding_case_id=$2::uuid ORDER BY is_blocking DESC,requirement_domain,requirement_key",
      [organizationId, caseId]
    );
    return rows;
  });
  return json({
    onboardingCaseId: caseId,
    requirementsConfigured: result.length > 0,
    requirements: result,
    message: result.length ? undefined : "No profile-specific requirements have been generated. The applicability engine is not yet enabled; readiness remains blocked."
  });
}

export async function submitOnboardingRequirementEvidence(
  request: Request, env: Env, orgId: string, caseIdRaw: string, traceId: string
): Promise<Response> {
  const auth = await authenticate(request, env);
  const organizationId = assertUuid(orgId);
  const caseId = assertUuid(caseIdRaw);
  const trace = ensureTraceId(traceId);
  const input = parseRequirementEvidence(await readJson(request));
  const requirementId = input.requirementId;
  const result = await getDb(env).begin(async (tx) => {
    const context = await establishContext(tx, organizationId, auth.subject, "onboarding.evidence.submit");
    const onboardingCase = await requireCase(tx, organizationId, caseId, true);
    if (!["draft", "collecting"].includes(String(onboardingCase.status))) {
      throw new HttpError(409, "ONBOARDING_CASE_NOT_COLLECTING", "Evidence can only be submitted while the case is collecting.");
    }
    const requirementRows = await tx.unsafe(
      "SELECT id,requirement_key,applicability_status,status,required_evidence_types FROM onboarding.onboarding_requirements WHERE organization_id=$1::uuid AND onboarding_case_id=$2::uuid AND id=$3::uuid FOR UPDATE",
      [organizationId, caseId, requirementId]
    );
    const requirement = requirementRows[0];
    if (!requirement) throw new HttpError(404, "ONBOARDING_REQUIREMENT_NOT_FOUND", "The requirement does not exist in this onboarding case.");
    if (requirement.applicability_status === "not_applicable" || requirement.applicability_status === "unknown") {
      throw new HttpError(409, "ONBOARDING_REQUIREMENT_NOT_SUBMITTABLE", "A requirement with unknown or not-applicable status must be resolved by the applicability/review process first.");
    }
    if (!["open", "requested", "blocked"].includes(String(requirement.status))) {
      throw new HttpError(409, "ONBOARDING_REQUIREMENT_ALREADY_SUBMITTED", "This requirement is not currently waiting for evidence.");
    }
    const refs = await tx.unsafe(
      "SELECT id,legal_entity_id,document_type,status FROM documents.external_references WHERE organization_id=$1::uuid AND id=ANY($2::uuid[])",
      [organizationId, input.documentReferenceIds]
    );
    if (refs.length !== input.documentReferenceIds.length) {
      throw new HttpError(404, "DOCUMENT_REFERENCE_NOT_FOUND", "One or more customer-managed references were not found in this organization.");
    }
    const invalidEntity = refs.find((ref: any) => String(ref.legal_entity_id) !== String(onboardingCase.legal_entity_id));
    if (invalidEntity) throw new HttpError(403, "DOCUMENT_REFERENCE_ENTITY_MISMATCH", "Every evidence reference must belong to the onboarding case legal entity.");
    const notPending = refs.find((ref: any) => String(ref.status) !== "pending_review");
    if (notPending) throw new HttpError(409, "DOCUMENT_REFERENCE_NOT_SUBMITTABLE", "An archived document reference cannot be used as new evidence.");
    const requiredTypes = Array.isArray(requirement.required_evidence_types) ? requirement.required_evidence_types : [];
    if (requiredTypes.length && refs.some((ref: any) => !requiredTypes.includes(String(ref.document_type)))) {
      throw new HttpError(422, "DOCUMENT_TYPE_REQUIREMENT_MISMATCH", "At least one reference does not match the evidence types required for this requirement.");
    }
    const evidenceRefs = input.documentReferenceIds.map((id) => ({ externalReferenceId: id, submittedAt: new Date().toISOString() }));
    const updatedRows = await tx.unsafe(
      "UPDATE onboarding.onboarding_requirements SET status='submitted',evidence_refs=$4::jsonb,updated_at=now() WHERE organization_id=$1::uuid AND onboarding_case_id=$2::uuid AND id=$3::uuid RETURNING id,requirement_key,status,evidence_refs,updated_at",
      [organizationId, caseId, requirementId, JSON.stringify(evidenceRefs)]
    );
    await recordAudit(tx, organizationId, String(context.user_id), "onboarding.requirement.evidence_submitted", "onboarding_requirement", requirementId, trace, {
      onboardingCaseId: caseId, requirementKey: requirement.requirement_key, documentReferenceIds: input.documentReferenceIds
    }, "ONBOARDING_REQUIREMENT_EVIDENCE_SUBMITTED");
    await enqueue(tx, organizationId, "onboarding_requirement", requirementId, "onboarding.requirement.evidence_submitted", {
      onboardingCaseId: caseId, requirementId: requirementId, documentReferenceIds: input.documentReferenceIds
    });
    return updatedRows[0];
  });
  return json({ requirement: result, status: "submitted", verification: "pending_human_review" }, 202);
}

export async function createOpeningBalanceBatch(
  request: Request, env: Env, orgId: string, caseIdRaw: string, traceId: string
): Promise<Response> {
  const auth = await authenticate(request, env);
  const organizationId = assertUuid(orgId);
  const caseId = assertUuid(caseIdRaw);
  const trace = ensureTraceId(traceId);
  const input = parseOpeningBatch(await readJson(request));
  if (!input.sourceTrialBalanceDocumentId && !input.sourceTrialBalanceReferenceId) {
    throw new HttpError(400, "TRIAL_BALANCE_SOURCE_REQUIRED", "Supply an accepted internal document ID or a customer-managed document reference ID.");
  }
  if (input.sourceTrialBalanceDocumentId && input.sourceTrialBalanceReferenceId) {
    throw new HttpError(400, "AMBIGUOUS_TRIAL_BALANCE_SOURCE", "Only one source document representation may be supplied.");
  }
  const result = await getDb(env).begin(async (tx) => {
    const context = await establishContext(tx, organizationId, auth.subject, "onboarding.opening_batch.create");
    const onboardingCase = await requireCase(tx, organizationId, caseId, true);
    if (!["draft", "collecting"].includes(String(onboardingCase.status))) {
      throw new HttpError(409, "ONBOARDING_CASE_NOT_COLLECTING", "Opening-balance sources can only be added while the case is collecting.");
    }
    const entityRows = await tx.unsafe(
      "SELECT functional_currency FROM tenancy.legal_entities WHERE organization_id=$1::uuid AND id=$2::uuid",
      [organizationId, onboardingCase.legal_entity_id]
    );
    const entityRow = entityRows[0];
    if (!entityRow || String(entityRow.functional_currency).trim().toUpperCase() !== input.currencyCode) {
      throw new HttpError(409, "OPENING_BATCH_CURRENCY_MISMATCH", "The opening batch currency must match the legal entity functional currency.");
    }
    let documentId: string | null = null;
    let sourceReferenceId: string | null = null;
    let sourceHash: string | null = null;
    if (input.sourceTrialBalanceDocumentId) {
      const documents = await tx.unsafe(
        "SELECT id,sha256 FROM documents.documents WHERE organization_id=$1::uuid AND id=$2::uuid AND legal_entity_id=$3::uuid AND status='accepted'",
        [organizationId, input.sourceTrialBalanceDocumentId, onboardingCase.legal_entity_id]
      );
      const document = documents[0];
      if (!document) throw new HttpError(404, "ACCEPTED_TRIAL_BALANCE_DOCUMENT_NOT_FOUND", "An accepted source document for this legal entity was not found.");
      const actualHash = String(document.sha256).trim().toLowerCase();
      if (input.sourceHash && input.sourceHash !== actualHash) throw new HttpError(409, "TRIAL_BALANCE_HASH_MISMATCH", "sourceHash does not match the accepted document SHA-256.");
      documentId = input.sourceTrialBalanceDocumentId;
      sourceHash = actualHash;
    } else if (input.sourceTrialBalanceReferenceId) {
      const references = await tx.unsafe(
        "SELECT id,legal_entity_id,status,document_type FROM documents.external_references WHERE organization_id=$1::uuid AND id=$2::uuid",
        [organizationId, input.sourceTrialBalanceReferenceId]
      );
      const ref = references[0];
      if (!ref) throw new HttpError(404, "TRIAL_BALANCE_REFERENCE_NOT_FOUND", "The customer-managed source reference was not found in this organization.");
      if (String(ref.legal_entity_id) !== String(onboardingCase.legal_entity_id)) {
        throw new HttpError(403, "TRIAL_BALANCE_REFERENCE_ENTITY_MISMATCH", "The source reference must belong to this legal entity.");
      }
      if (ref.status !== "pending_review") throw new HttpError(409, "TRIAL_BALANCE_REFERENCE_NOT_SUBMITTABLE", "Only a pending-review customer-managed reference may be registered as a source.");
      sourceReferenceId = input.sourceTrialBalanceReferenceId;
    }
    const batchId = crypto.randomUUID();
    const rows = await tx.unsafe(
      "INSERT INTO onboarding.opening_balance_batches (id,organization_id,legal_entity_id,onboarding_case_id,as_of_date,currency_code,source_trial_balance_document_id,source_trial_balance_reference_id,source_hash,status,created_by) VALUES ($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::date,$6,$7::uuid,$8::uuid,$9,'draft',$10::uuid) RETURNING id,as_of_date,currency_code,status,line_count,debit_total,credit_total,created_at",
      [batchId, organizationId, onboardingCase.legal_entity_id, caseId, input.asOfDate, input.currencyCode, documentId, sourceReferenceId, sourceHash, context.user_id]
    );
    await recordAudit(tx, organizationId, String(context.user_id), "onboarding.opening_batch.created", "opening_balance_batch", batchId, trace, {
      onboardingCaseId: caseId, sourceType: documentId ? "accepted_internal_document" : "customer_managed_reference",
      sourceDocumentId: documentId, sourceReferenceId, asOfDate: input.asOfDate, currencyCode: input.currencyCode
    }, "ONBOARDING_OPENING_BATCH_CREATED");
    await enqueue(tx, organizationId, "opening_balance_batch", batchId, "onboarding.opening_batch.created", {
      onboardingCaseId: caseId, openingBalanceBatchId: batchId, sourceType: documentId ? "accepted_internal_document" : "customer_managed_reference"
    });
    return rows[0];
  });
  return json({ openingBalanceBatch: result, postingEnabled: false, lineImport: "not_implemented", sourceContentVerified: Boolean(input.sourceTrialBalanceDocumentId) }, 201);
}

export async function getOpeningReconciliations(request: Request, env: Env, orgId: string, caseIdRaw: string): Promise<Response> {
  const auth = await authenticate(request, env);
  const organizationId = assertUuid(orgId);
  const caseId = assertUuid(caseIdRaw);
  const result = await getDb(env).begin(async (tx) => {
    await establishContext(tx, organizationId, auth.subject, "onboarding.read");
    await requireCase(tx, organizationId, caseId);
    const rows = await tx.unsafe(
      "SELECT id,migration_batch_id,reconciliation_key,source_total,target_total,difference,result,evidence_snapshot,reviewed_at,created_at FROM onboarding.migration_reconciliations WHERE organization_id=$1::uuid AND migration_batch_id IN (SELECT id FROM onboarding.migration_batches WHERE organization_id=$1::uuid AND onboarding_case_id=$2::uuid) ORDER BY created_at DESC",
      [organizationId, caseId]
    );
    return rows;
  });
  return json({ onboardingCaseId: caseId, reconciliations: result });
}

async function evaluateReadiness(tx: any, organizationId: string, caseId: string) {
  const requirementRows = await tx.unsafe(
    "SELECT r.id,r.requirement_key,r.title,r.applicability_status,r.status,r.is_blocking,r.source_rule_version_id," +
    "rv.status AS source_rule_status," +
    "EXISTS (SELECT 1 FROM onboarding.requirement_rule_sources s WHERE s.organization_id=r.organization_id " +
    "AND s.rule_version_id=r.source_rule_version_id AND s.source_status='verified') AS source_rule_has_verified_source," +
    "(rv.effective_from <= (SELECT c.accounting_cutover_date FROM onboarding.onboarding_cases c WHERE c.organization_id=r.organization_id AND c.id=r.onboarding_case_id) " +
    "AND (rv.effective_to IS NULL OR rv.effective_to >= (SELECT c.accounting_cutover_date FROM onboarding.onboarding_cases c WHERE c.organization_id=r.organization_id AND c.id=r.onboarding_case_id))) AS source_rule_is_effective," +
    "EXISTS (SELECT 1 FROM onboarding.requirement_rule_versions newer " +
    "WHERE rv.id IS NOT NULL AND newer.organization_id=rv.organization_id AND newer.rule_set_id=rv.rule_set_id " +
    "AND newer.status='approved' AND newer.version_no>rv.version_no " +
    "AND newer.effective_from <= (SELECT c.accounting_cutover_date FROM onboarding.onboarding_cases c WHERE c.organization_id=r.organization_id AND c.id=r.onboarding_case_id) " +
    "AND (newer.effective_to IS NULL OR newer.effective_to >= (SELECT c.accounting_cutover_date FROM onboarding.onboarding_cases c WHERE c.organization_id=r.organization_id AND c.id=r.onboarding_case_id))) AS source_rule_is_superseded " +
    "FROM onboarding.onboarding_requirements r LEFT JOIN onboarding.requirement_rule_versions rv " +
    "ON rv.organization_id=r.organization_id AND rv.id=r.source_rule_version_id " +
    "WHERE r.organization_id=$1::uuid AND r.onboarding_case_id=$2::uuid ORDER BY r.requirement_key",
    [organizationId, caseId]
  );
  const checks = await tx.unsafe(
    "SELECT id,check_key,check_domain,status,is_blocking,details,checked_at FROM onboarding.readiness_checks WHERE organization_id=$1::uuid AND onboarding_case_id=$2::uuid ORDER BY check_domain,check_key",
    [organizationId, caseId]
  );
  const batches = await tx.unsafe(
    "SELECT id,status,line_count,debit_total,credit_total,as_of_date,currency_code FROM onboarding.opening_balance_batches WHERE organization_id=$1::uuid AND onboarding_case_id=$2::uuid ORDER BY created_at DESC",
    [organizationId, caseId]
  );
  const flows = await tx.unsafe(
    "SELECT id,flow_code,status FROM onboarding.business_flow_mappings WHERE organization_id=$1::uuid AND onboarding_case_id=$2::uuid ORDER BY flow_code",
    [organizationId, caseId]
  );
  const blockers: { key: string; reason: string; resourceId?: string }[] = [];
  if (!requirementRows.length) blockers.push({ key: "REQUIREMENT_PROFILE_NOT_GENERATED", reason: "No profile-specific requirements have been generated; automatic legal applicability is not enabled." });
  for (const req of requirementRows) {
    const sourceBackedDecision = Boolean(req.source_rule_version_id)
      && req.source_rule_status === "approved"
      && req.source_rule_has_verified_source === true;
    // A later approved, effective version supersedes historical requirement rows;
    // retain those rows for traceability rather than silently deleting them.
    if (sourceBackedDecision && req.source_rule_is_superseded === true) continue;
    if (sourceBackedDecision && req.source_rule_is_effective === false) {
      blockers.push({ key: "REQUIREMENT_RULE_NOT_EFFECTIVE", reason: "The source rule version is not effective for this case cutover date and no replacement version applies: " + req.title, resourceId: String(req.id) });
    } else if (req.applicability_status === "unknown") {
      // Missing profile data must never be interpreted as not applicable, even for a
      // rule that an author marked non-blocking.
      blockers.push({ key: "REQUIREMENT_APPLICABILITY_UNKNOWN", reason: "Applicability cannot be determined because required profile data is missing: " + req.title, resourceId: String(req.id) });
    } else if (req.applicability_status === "not_applicable") {
      if (!sourceBackedDecision && req.status !== "waived_with_approval") {
        blockers.push({ key: "REQUIREMENT_WAIVER_NOT_APPROVED", reason: "Not-applicable status requires a currently approved source-backed rule or an independent waiver: " + req.title, resourceId: String(req.id) });
      }
    } else if (req.is_blocking === true && req.status !== "verified" && req.status !== "waived_with_approval") {
      blockers.push({ key: "REQUIREMENT_NOT_VERIFIED", reason: "Required evidence is not verified: " + req.title, resourceId: String(req.id) });
    }
  }
  if (!checks.length) blockers.push({ key: "READINESS_RULES_NOT_CONFIGURED", reason: "No Day Zero readiness checks have been generated for this entity profile." });
  for (const check of checks) {
    if (check.is_blocking === true && check.status !== "pass" && check.status !== "not_applicable") {
      blockers.push({ key: "READINESS_CHECK_NOT_PASSED", reason: "A blocking readiness check is not passed: " + check.check_key, resourceId: String(check.id) });
    }
  }
  if (!batches.length) blockers.push({ key: "OPENING_BALANCE_BATCH_MISSING", reason: "An opening source and reconciliation batch have not been registered." });
  for (const batch of batches) {
    if (!["reconciled", "approved"].includes(String(batch.status)) || Number(batch.line_count) === 0 || String(batch.debit_total) !== String(batch.credit_total)) {
      blockers.push({ key: "OPENING_BALANCE_NOT_RECONCILED", reason: "An opening batch is still a draft or has no balanced line set.", resourceId: String(batch.id) });
    }
  }
  for (const flow of flows) {
    if (!["approved", "active"].includes(String(flow.status))) {
      blockers.push({ key: "BUSINESS_FLOW_NOT_APPROVED", reason: "A business-flow mapping remains a draft and needs review.", resourceId: String(flow.id) });
    }
  }
  return {
    status: blockers.length ? "blocked" : "ready_for_review",
    activationAllowed: false,
    blockers,
    counts: { requirements: requirementRows.length, readinessChecks: checks.length, openingBalanceBatches: batches.length, businessFlowMappings: flows.length },
    limitations: [
      "Requirement generation uses only tenant-authored versions with independently verified official sources and independent reviewer approval; no legal requirements are preloaded or inferred by AI.",
      "Evidence verification and waivers still require a separate professional review workflow.",
      "Opening-balance line import, balancing and accounting posting are not available in this runtime release.",
      "Activation remains disabled until all release gates and professional approvals are implemented."
    ]
  };
}

export async function getDayZeroReadiness(request: Request, env: Env, orgId: string, caseIdRaw: string): Promise<Response> {
  const auth = await authenticate(request, env);
  const organizationId = assertUuid(orgId);
  const caseId = assertUuid(caseIdRaw);
  const result = await getDb(env).begin(async (tx) => {
    await establishContext(tx, organizationId, auth.subject, "onboarding.read");
    await requireCase(tx, organizationId, caseId);
    return evaluateReadiness(tx, organizationId, caseId);
  });
  return json({ onboardingCaseId: caseId, readiness: result });
}

export async function activateOnboardedEntity(request: Request, env: Env, orgId: string, caseIdRaw: string, traceId: string): Promise<Response> {
  const auth = await authenticate(request, env);
  const organizationId = assertUuid(orgId);
  const caseId = assertUuid(caseIdRaw);
  await getDb(env).begin(async (tx) => {
    await establishContext(tx, organizationId, auth.subject, "onboarding.read");
    await requireCase(tx, organizationId, caseId, true);
    const readiness = await evaluateReadiness(tx, organizationId, caseId);
    throw new HttpError(409, "DAY_ZERO_ACTIVATION_DISABLED", "Activation is disabled in this runtime release. No entity or accounting book was activated.", {
      onboardingCaseId: caseId, readiness, releaseGate: "M28_HUMAN_APPROVAL_AND_ACCOUNTING_POSTING_NOT_IMPLEMENTED"
    });
  });
  return json({ onboardingCaseId: caseId, status: "blocked", traceId });
}

export async function listExternalRegistrations(request: Request, env: Env, orgId: string, caseIdRaw: string): Promise<Response> {
  const auth = await authenticate(request, env);
  const organizationId = assertUuid(orgId);
  const caseId = assertUuid(caseIdRaw);
  const result = await getDb(env).begin(async (tx) => {
    await establishContext(tx, organizationId, auth.subject, "onboarding.read");
    await requireCase(tx, organizationId, caseId);
    return tx.unsafe(
      "SELECT id,legal_entity_id,registration_type,jurisdiction_code,authority_name,external_reference,status,effective_from,expires_at,renewal_due_at,public_certificate_metadata,source_document_id,verified_at,responsible_user_id,created_at,updated_at FROM onboarding.external_registrations WHERE organization_id=$1::uuid AND onboarding_case_id=$2::uuid ORDER BY registration_type,jurisdiction_code",
      [organizationId, caseId]
    );
  });
  return json({ onboardingCaseId: caseId, registrations: result });
}

export async function registerExternalRegistration(request: Request, env: Env, orgId: string, caseIdRaw: string, traceId: string): Promise<Response> {
  const auth = await authenticate(request, env);
  const organizationId = assertUuid(orgId);
  const caseId = assertUuid(caseIdRaw);
  const trace = ensureTraceId(traceId);
  const input = parseExternalRegistration(await readJson(request));
  const result = await getDb(env).begin(async (tx) => {
    const context = await establishContext(tx, organizationId, auth.subject, "onboarding.registration.write");
    const onboardingCase = await requireCase(tx, organizationId, caseId, true);
    if (!["draft", "collecting"].includes(String(onboardingCase.status))) {
      throw new HttpError(409, "ONBOARDING_CASE_NOT_COLLECTING", "Registrations can only be added while the case is collecting.");
    }
    if (input.sourceDocumentId) {
      const source = await tx.unsafe(
        "SELECT id FROM documents.documents WHERE organization_id=$1::uuid AND id=$2::uuid AND legal_entity_id=$3::uuid AND status='accepted'",
        [organizationId, input.sourceDocumentId, onboardingCase.legal_entity_id]
      );
      if (!source.length) throw new HttpError(404, "ACCEPTED_REGISTRATION_DOCUMENT_NOT_FOUND", "An accepted registration document for this legal entity was not found.");
    }
    const registrationId = crypto.randomUUID();
    const rows = await tx.unsafe(
      "INSERT INTO onboarding.external_registrations (id,organization_id,legal_entity_id,onboarding_case_id,registration_type,jurisdiction_code,authority_name,external_reference,status,effective_from,expires_at,renewal_due_at,public_certificate_metadata,source_document_id,responsible_user_id,metadata_snapshot) VALUES ($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5,$6,$7,$8,$9,$10::date,$11::date,$12::date,$13::jsonb,$14::uuid,$15::uuid,$16::jsonb) RETURNING id,registration_type,jurisdiction_code,status,effective_from,expires_at,renewal_due_at,created_at",
      [
        registrationId, organizationId, onboardingCase.legal_entity_id, caseId,
        input.registrationType, input.jurisdictionCode, input.authorityName, input.externalReference,
        input.status, input.effectiveFrom, input.expiresAt, input.renewalDueAt,
        JSON.stringify(input.publicCertificateMetadata), input.sourceDocumentId, context.user_id,
        JSON.stringify({ intakeMode: "manual_metadata_only", secretMaterialAccepted: false })
      ]
    );
    await recordAudit(tx, organizationId, String(context.user_id), "onboarding.registration.created", "external_registration", registrationId, trace, {
      onboardingCaseId: caseId, registrationType: input.registrationType, jurisdictionCode: input.jurisdictionCode, status: input.status
    }, "ONBOARDING_REGISTRATION_CREATED");
    await enqueue(tx, organizationId, "external_registration", registrationId, "onboarding.registration.created", {
      onboardingCaseId: caseId, registrationId, registrationType: input.registrationType, status: input.status
    });
    return rows[0];
  });
  return json({ registration: result, verification: "not_performed", secretStorage: "not_supported" }, 201);
}

export async function listBusinessFlowMappings(request: Request, env: Env, orgId: string, caseIdRaw: string): Promise<Response> {
  const auth = await authenticate(request, env);
  const organizationId = assertUuid(orgId);
  const caseId = assertUuid(caseIdRaw);
  const result = await getDb(env).begin(async (tx) => {
    await establishContext(tx, organizationId, auth.subject, "onboarding.read");
    await requireCase(tx, organizationId, caseId);
    return tx.unsafe(
      "SELECT id,flow_code,source_system,source_channel,target_module,target_subledger,idempotency_namespace,event_mapping,dimension_mapping,required_documents,control_totals_schema,cadence,status,effective_from,effective_to,approved_by,created_at,updated_at FROM onboarding.business_flow_mappings WHERE organization_id=$1::uuid AND onboarding_case_id=$2::uuid ORDER BY flow_code,source_system,source_channel",
      [organizationId, caseId]
    );
  });
  return json({ onboardingCaseId: caseId, businessFlows: result, executionEnabled: false });
}

export async function createBusinessFlowMapping(request: Request, env: Env, orgId: string, caseIdRaw: string, traceId: string): Promise<Response> {
  const auth = await authenticate(request, env);
  const organizationId = assertUuid(orgId);
  const caseId = assertUuid(caseIdRaw);
  const trace = ensureTraceId(traceId);
  const input = parseBusinessFlow(await readJson(request));
  const result = await getDb(env).begin(async (tx) => {
    const context = await establishContext(tx, organizationId, auth.subject, "onboarding.flow.write");
    const onboardingCase = await requireCase(tx, organizationId, caseId, true);
    if (!["draft", "collecting"].includes(String(onboardingCase.status))) {
      throw new HttpError(409, "ONBOARDING_CASE_NOT_COLLECTING", "Business-flow mappings can only be created while the case is collecting.");
    }
    const flowId = crypto.randomUUID();
    const rows = await tx.unsafe(
      "INSERT INTO onboarding.business_flow_mappings (id,organization_id,legal_entity_id,onboarding_case_id,flow_code,source_system,source_channel,target_module,target_subledger,idempotency_namespace,event_mapping,dimension_mapping,required_documents,control_totals_schema,cadence,status,effective_from,effective_to,created_by) VALUES ($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5,$6,$7,$8,$9,$10,$11::jsonb,$12::jsonb,$13::jsonb,$14::jsonb,$15,'draft',$16::date,$17::date,$18::uuid) RETURNING id,flow_code,source_system,source_channel,target_module,status,effective_from,effective_to,created_at",
      [
        flowId, organizationId, onboardingCase.legal_entity_id, caseId, input.flowCode,
        input.sourceSystem, input.sourceChannel, input.targetModule, input.targetSubledger,
        input.idempotencyNamespace, JSON.stringify(input.eventMapping), JSON.stringify(input.dimensionMapping),
        JSON.stringify(input.requiredDocuments), JSON.stringify(input.controlTotalsSchema), input.cadence,
        input.effectiveFrom, input.effectiveTo, context.user_id
      ]
    );
    await recordAudit(tx, organizationId, String(context.user_id), "onboarding.business_flow.created", "business_flow_mapping", flowId, trace, {
      onboardingCaseId: caseId, flowCode: input.flowCode, sourceSystem: input.sourceSystem, sourceChannel: input.sourceChannel, status: "draft"
    }, "ONBOARDING_BUSINESS_FLOW_CREATED");
    await enqueue(tx, organizationId, "business_flow_mapping", flowId, "onboarding.business_flow.created", {
      onboardingCaseId: caseId, businessFlowId: flowId, flowCode: input.flowCode, status: "draft"
    });
    return rows[0];
  });
  return json({ businessFlow: result, executionEnabled: false, approvalRequired: true }, 201);
}

export async function validateBusinessFlowMapping(request: Request, env: Env, orgId: string, caseIdRaw: string, flowIdRaw: string): Promise<Response> {
  const auth = await authenticate(request, env);
  const organizationId = assertUuid(orgId);
  const caseId = assertUuid(caseIdRaw);
  const flowId = assertUuid(flowIdRaw);
  const result = await getDb(env).begin(async (tx) => {
    await establishContext(tx, organizationId, auth.subject, "onboarding.read");
    await requireCase(tx, organizationId, caseId);
    const rows = await tx.unsafe(
      "SELECT flow_code,source_system,source_channel,target_module,target_subledger,idempotency_namespace,event_mapping,dimension_mapping,required_documents,control_totals_schema,cadence,effective_from,effective_to,status,target_account_id FROM onboarding.business_flow_mappings WHERE organization_id=$1::uuid AND onboarding_case_id=$2::uuid AND id=$3::uuid",
      [organizationId, caseId, flowId]
    );
    const row = rows[0];
    if (!row) throw new HttpError(404, "BUSINESS_FLOW_NOT_FOUND", "The business-flow mapping was not found in this onboarding case.");
    const checks = validateBusinessFlow({
      flowCode: String(row.flow_code), sourceSystem: String(row.source_system), sourceChannel: String(row.source_channel),
      targetModule: String(row.target_module), targetSubledger: row.target_subledger ? String(row.target_subledger) : null,
      idempotencyNamespace: String(row.idempotency_namespace), eventMapping: row.event_mapping ?? {},
      dimensionMapping: row.dimension_mapping ?? {}, requiredDocuments: Array.isArray(row.required_documents) ? row.required_documents : [],
      controlTotalsSchema: row.control_totals_schema ?? {}, cadence: String(row.cadence),
      effectiveFrom: String(row.effective_from).slice(0, 10), effectiveTo: row.effective_to ? String(row.effective_to).slice(0, 10) : null
    });
    const checksWithTarget = [...checks, {
      key: "target_account_mapping",
      passed: Boolean(row.target_account_id),
      reason: "A target account must be proposed and approved by an authorized accountant; it is never inferred automatically."
    }];
    const passed = checksWithTarget.every((item) => item.passed);
    return {
      businessFlowId: flowId,
      structuralValidation: passed ? "passed" : "blocked",
      checks: checksWithTarget,
      workflowStatus: row.status,
      approvalRequired: true,
      activationAllowed: false,
      financialExecutionAllowed: false
    };
  });
  return json({ validation: result });
}
