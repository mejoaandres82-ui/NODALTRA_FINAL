import { authenticate } from "./auth";
import { assertUuid, getDb } from "./db";
import { HttpError } from "./errors";
import type { Env } from "./types";
import {
  evaluateApplicability,
  parseRequirementRuleDraft,
  parseRuleApproval,
  parseRuleSourceReview
} from "./requirement-rules";

function json(data: unknown, status = 200): Response {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

async function readJson(request: Request): Promise<unknown> {
  try { return await request.json(); }
  catch { throw new HttpError(400, "INVALID_JSON", "A valid JSON request body is required."); }
}

async function establishContext(tx: any, organizationId: string, subject: string, permission: string) {
  const rows = await tx.unsafe(
    "SELECT * FROM platform.establish_request_context($1::uuid,$2)",
    [organizationId, subject]
  );
  const context = rows[0];
  if (!context) throw new HttpError(403, "MEMBERSHIP_REQUIRED", "An active organization membership is required.");
  const permissions = await tx.unsafe("SELECT platform.has_permission($1::text) AS allowed", [permission]);
  if (permissions[0]?.allowed !== true) {
    throw new HttpError(403, "PERMISSION_DENIED", "You are not authorized to manage Day Zero requirement rules.");
  }
  return context;
}

async function recordAudit(tx: any, organizationId: string, actorId: string, action: string,
  resourceType: string, resourceId: string, traceId: string,
  metadata: Record<string, unknown>, eventType: string) {
  const encoded = JSON.stringify(metadata);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(encoded));
  const hash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  await tx.unsafe(
    "INSERT INTO audit.audit_events (organization_id,actor_type,actor_id,action,resource_type,resource_id,after_hash,trace_id,metadata) VALUES ($1::uuid,'user',$2,$3,$4,$5::uuid,$6,$7::uuid,$8::jsonb)",
    [organizationId, actorId, action, resourceType, resourceId, hash, traceId, encoded]
  );
  await tx.unsafe(
    "INSERT INTO security.events (organization_id,actor_type,actor_id,event_type,severity,outcome,object_ref,trace_id,metadata) VALUES ($1::uuid,'user',$2,$3,'INFO','SUCCESS',$4,$5::uuid,$6::jsonb)",
    [organizationId, actorId, eventType, resourceId, traceId, encoded]
  );
}

async function enqueue(tx: any, organizationId: string, aggregateId: string, eventType: string, payload: Record<string, unknown>) {
  await tx.unsafe(
    "INSERT INTO integrations.outbox_events (organization_id,aggregate_type,aggregate_id,event_type,payload,occurred_at,attempt_count) VALUES ($1::uuid,'requirement_rule',$2::uuid,$3,$4::jsonb,now(),0)",
    [organizationId, aggregateId, eventType, JSON.stringify(payload)]
  );
}

function traceUuid(value: string): string { return assertUuid(value); }

export async function listRequirementRules(request: Request, env: Env, orgId: string): Promise<Response> {
  const auth = await authenticate(request, env);
  const organizationId = assertUuid(orgId);
  const rules = await getDb(env).begin(async (tx) => {
    await establishContext(tx, organizationId, auth.subject, "onboarding.rules.read");
    return tx.unsafe(
      "SELECT rs.id AS rule_set_id,rs.rule_key,rs.jurisdiction_code,rs.created_by,rs.created_at," +
      "COALESCE((SELECT jsonb_agg(jsonb_build_object(" +
      "'id',rv.id,'versionNo',rv.version_no,'requirementTitle',rv.requirement_title," +
      "'requirementDomain',rv.requirement_domain,'ownerRole',rv.owner_role," +
      "'isBlocking',rv.is_blocking,'applicabilityExpression',rv.applicability_expression," +
      "'requiredEvidenceTypes',rv.required_evidence_types,'effectiveFrom',rv.effective_from," +
      "'effectiveTo',rv.effective_to,'status',rv.status,'createdBy',rv.created_by," +
      "'reviewedBy',rv.reviewed_by,'reviewedAt',rv.reviewed_at," +
      "'sources',COALESCE((SELECT jsonb_agg(jsonb_build_object(" +
      "'id',s.id,'authorityName',s.authority_name,'authorityReference',s.authority_reference," +
      "'sourceUrl',s.source_url,'sourceSnapshotSha256',s.source_snapshot_sha256," +
      "'sourceStatus',s.source_status,'verifiedBy',s.verified_by,'verifiedAt',s.verified_at) ORDER BY s.created_at) " +
      "FROM onboarding.requirement_rule_sources s WHERE s.organization_id=rv.organization_id AND s.rule_version_id=rv.id),'[]'::jsonb)" +
      ") ORDER BY rv.version_no DESC) FROM onboarding.requirement_rule_versions rv " +
      "WHERE rv.organization_id=rs.organization_id AND rv.rule_set_id=rs.id),'[]'::jsonb) AS versions " +
      "FROM onboarding.requirement_rule_sets rs WHERE rs.organization_id=$1::uuid " +
      "ORDER BY rs.jurisdiction_code,rs.rule_key LIMIT 250",
      [organizationId]
    );
  });
  return json({ rules });
}

export async function createRequirementRuleVersion(request: Request, env: Env, orgId: string, traceId: string): Promise<Response> {
  const auth = await authenticate(request, env);
  const organizationId = assertUuid(orgId);
  const trace = traceUuid(traceId);
  const input = parseRequirementRuleDraft(await readJson(request));

  const result = await getDb(env).begin(async (tx) => {
    const context = await establishContext(tx, organizationId, auth.subject, "onboarding.rules.draft");
    await tx.unsafe(
      "SELECT pg_advisory_xact_lock(hashtext($1::text),hashtext($2::text))",
      [organizationId, input.ruleKey + ":" + input.jurisdictionCode]
    );
    const ruleSets = await tx.unsafe(
      "SELECT id FROM onboarding.requirement_rule_sets WHERE organization_id=$1::uuid AND rule_key=$2 AND jurisdiction_code=$3 FOR UPDATE",
      [organizationId, input.ruleKey, input.jurisdictionCode]
    );
    let ruleSetId: string;
    const existingRuleSet = ruleSets[0];
    if (!existingRuleSet) {
      const inserted = await tx.unsafe(
        "INSERT INTO onboarding.requirement_rule_sets (organization_id,rule_key,jurisdiction_code,created_by) VALUES ($1::uuid,$2,$3,$4::uuid) RETURNING id",
        [organizationId, input.ruleKey, input.jurisdictionCode, context.user_id]
      );
      const insertedRuleSet = inserted[0];
      if (!insertedRuleSet) throw new HttpError(500, "RULE_SET_CREATE_FAILED", "The requirement rule set could not be created.");
      ruleSetId = String(insertedRuleSet.id);
    } else {
      ruleSetId = String(existingRuleSet.id);
    }

    const latest = await tx.unsafe(
      "SELECT version_no,status FROM onboarding.requirement_rule_versions WHERE organization_id=$1::uuid AND rule_set_id=$2::uuid ORDER BY version_no DESC LIMIT 1 FOR UPDATE",
      [organizationId, ruleSetId]
    );
    if (latest[0] && ["draft", "review_pending"].includes(String(latest[0].status))) {
      throw new HttpError(409, "RULE_VERSION_ALREADY_IN_PROGRESS", "Finish or reject the existing draft/review version before creating another version.");
    }
    const versionNo = latest[0] ? Number(latest[0].version_no) + 1 : 1;
    const versionId = crypto.randomUUID();
    const insertedVersion = await tx.unsafe(
      "INSERT INTO onboarding.requirement_rule_versions " +
      "(id,organization_id,rule_set_id,version_no,requirement_title,requirement_domain,owner_role,is_blocking," +
      "applicability_expression,required_evidence_types,effective_from,effective_to,status,created_by) " +
      "VALUES ($1::uuid,$2::uuid,$3::uuid,$4,$5,$6,$7,$8,$9::jsonb,$10::jsonb,$11::date,$12::date,'draft',$13::uuid) " +
      "RETURNING id,version_no,status,created_at",
      [
        versionId, organizationId, ruleSetId, versionNo, input.requirementTitle,
        input.requirementDomain, input.ownerRole, input.isBlocking,
        JSON.stringify(input.applicabilityExpression), JSON.stringify(input.requiredEvidenceTypes),
        input.effectiveFrom, input.effectiveTo, context.user_id
      ]
    );
    const insertedVersionRow = insertedVersion[0];
    if (!insertedVersionRow) throw new HttpError(500, "RULE_VERSION_CREATE_FAILED", "The requirement rule version could not be created.");
    const sourceIds: string[] = [];
    for (const source of input.sources) {
      const sourceRows = await tx.unsafe(
        "INSERT INTO onboarding.requirement_rule_sources " +
        "(organization_id,rule_version_id,authority_name,authority_reference,source_url,source_snapshot_sha256,source_status,created_by) " +
        "VALUES ($1::uuid,$2::uuid,$3,$4,$5,$6,'pending_review',$7::uuid) RETURNING id",
        [organizationId, versionId, source.authorityName, source.authorityReference,
          source.sourceUrl, source.sourceSnapshotSha256, context.user_id]
      );
      const insertedSource = sourceRows[0];
      if (!insertedSource) throw new HttpError(500, "RULE_SOURCE_CREATE_FAILED", "A rule source citation could not be created.");
      sourceIds.push(String(insertedSource.id));
    }
    await recordAudit(tx, organizationId, String(context.user_id), "onboarding.requirement_rule.version_created",
      "requirement_rule_version", versionId, trace, {
        ruleKey: input.ruleKey, jurisdictionCode: input.jurisdictionCode,
        versionNo, sourceCount: sourceIds.length, status: "draft"
      }, "ONBOARDING_REQUIREMENT_RULE_DRAFTED");
    await enqueue(tx, organizationId, versionId, "onboarding.requirement_rule.drafted", {
      ruleVersionId: versionId, ruleKey: input.ruleKey, versionNo, sourceCount: sourceIds.length
    });
    return { ruleSetId, ruleVersion: insertedVersionRow, sourceIds };
  });
  return json({ ...result, nextStep: "independent_source_verification", statutoryEffect: "none_until_reviewed_and_approved" }, 201);
}

export async function reviewRequirementRuleSource(request: Request, env: Env, orgId: string,
  versionIdRaw: string, sourceIdRaw: string, traceId: string): Promise<Response> {
  const auth = await authenticate(request, env);
  const organizationId = assertUuid(orgId);
  const versionId = assertUuid(versionIdRaw);
  const sourceId = assertUuid(sourceIdRaw);
  const trace = traceUuid(traceId);
  const input = parseRuleSourceReview(await readJson(request));

  const result = await getDb(env).begin(async (tx) => {
    const context = await establishContext(tx, organizationId, auth.subject, "onboarding.rules.source.verify");
    const rows = await tx.unsafe(
      "SELECT s.id,s.rule_version_id,s.source_status,s.created_by,rv.status AS version_status " +
      "FROM onboarding.requirement_rule_sources s JOIN onboarding.requirement_rule_versions rv " +
      "ON rv.organization_id=s.organization_id AND rv.id=s.rule_version_id " +
      "WHERE s.organization_id=$1::uuid AND s.rule_version_id=$2::uuid AND s.id=$3::uuid FOR UPDATE OF s,rv",
      [organizationId, versionId, sourceId]
    );
    const source = rows[0];
    if (!source) throw new HttpError(404, "RULE_SOURCE_NOT_FOUND", "The rule source was not found in this organization.");
    if (source.source_status !== "pending_review" || source.version_status !== "draft") {
      throw new HttpError(409, "RULE_SOURCE_NOT_REVIEWABLE", "Only a pending source on a draft rule version can be reviewed.");
    }
    if (String(source.created_by) === String(context.user_id)) {
      throw new HttpError(403, "RULE_SOURCE_SELF_REVIEW", "The rule author cannot verify their own source citation.");
    }
    const updated = await tx.unsafe(
      "UPDATE onboarding.requirement_rule_sources SET source_status=$4,verified_by=$5::uuid,verified_at=now(),verification_note=$6 " +
      "WHERE organization_id=$1::uuid AND rule_version_id=$2::uuid AND id=$3::uuid " +
      "RETURNING id,source_status,verified_by,verified_at",
      [organizationId, versionId, sourceId, input.decision, context.user_id, input.note]
    );
    await recordAudit(tx, organizationId, String(context.user_id), "onboarding.requirement_rule.source_reviewed",
      "requirement_rule_source", sourceId, trace, { ruleVersionId: versionId, decision: input.decision },
      "ONBOARDING_REQUIREMENT_RULE_SOURCE_REVIEWED");
    await enqueue(tx, organizationId, versionId, "onboarding.requirement_rule.source_reviewed", {
      ruleVersionId: versionId, sourceId, decision: input.decision
    });
    return updated[0];
  });
  return json({ source: result, sourceVerification: input.decision });
}

export async function submitRequirementRuleVersion(request: Request, env: Env, orgId: string,
  versionIdRaw: string, traceId: string): Promise<Response> {
  const auth = await authenticate(request, env);
  const organizationId = assertUuid(orgId);
  const versionId = assertUuid(versionIdRaw);
  const trace = traceUuid(traceId);
  const result = await getDb(env).begin(async (tx) => {
    const context = await establishContext(tx, organizationId, auth.subject, "onboarding.rules.submit");
    const rows = await tx.unsafe(
      "SELECT id,status,created_by FROM onboarding.requirement_rule_versions WHERE organization_id=$1::uuid AND id=$2::uuid FOR UPDATE",
      [organizationId, versionId]
    );
    const version = rows[0];
    if (!version) throw new HttpError(404, "RULE_VERSION_NOT_FOUND", "The requirement rule version was not found.");
    if (String(version.created_by) !== String(context.user_id)) {
      throw new HttpError(403, "RULE_DRAFT_OWNER_REQUIRED", "Only the author of a draft may submit it for independent review.");
    }
    if (version.status !== "draft") throw new HttpError(409, "RULE_VERSION_NOT_DRAFT", "Only a draft rule version can be submitted.");
    const sources = await tx.unsafe(
      "SELECT id FROM onboarding.requirement_rule_sources WHERE organization_id=$1::uuid AND rule_version_id=$2::uuid AND source_status='verified'",
      [organizationId, versionId]
    );
    if (!sources.length) throw new HttpError(409, "VERIFIED_SOURCE_REQUIRED", "At least one official source must be independently verified before submission.");
    const updated = await tx.unsafe(
      "UPDATE onboarding.requirement_rule_versions SET status='review_pending',updated_at=now() WHERE organization_id=$1::uuid AND id=$2::uuid RETURNING id,status,updated_at",
      [organizationId, versionId]
    );
    await recordAudit(tx, organizationId, String(context.user_id), "onboarding.requirement_rule.submitted",
      "requirement_rule_version", versionId, trace, { status: "review_pending", verifiedSourceCount: sources.length },
      "ONBOARDING_REQUIREMENT_RULE_SUBMITTED");
    await enqueue(tx, organizationId, versionId, "onboarding.requirement_rule.submitted", {
      ruleVersionId: versionId, status: "review_pending"
    });
    return updated[0];
  });
  return json({ ruleVersion: result, approvalRequired: true }, 202);
}

export async function decideRequirementRuleVersion(request: Request, env: Env, orgId: string,
  versionIdRaw: string, traceId: string): Promise<Response> {
  const auth = await authenticate(request, env);
  const organizationId = assertUuid(orgId);
  const versionId = assertUuid(versionIdRaw);
  const trace = traceUuid(traceId);
  const input = parseRuleApproval(await readJson(request));
  const result = await getDb(env).begin(async (tx) => {
    const context = await establishContext(tx, organizationId, auth.subject, "onboarding.rules.approve");
    const rows = await tx.unsafe(
      "SELECT id,status,created_by FROM onboarding.requirement_rule_versions WHERE organization_id=$1::uuid AND id=$2::uuid FOR UPDATE",
      [organizationId, versionId]
    );
    const version = rows[0];
    if (!version) throw new HttpError(404, "RULE_VERSION_NOT_FOUND", "The requirement rule version was not found.");
    if (version.status !== "review_pending") throw new HttpError(409, "RULE_VERSION_NOT_SUBMITTED", "Only a submitted rule version can be approved or rejected.");
    if (String(version.created_by) === String(context.user_id)) {
      throw new HttpError(403, "RULE_AUTHOR_CANNOT_APPROVE", "The rule author cannot approve or reject their own version.");
    }
    const verifiedSources = await tx.unsafe(
      "SELECT count(*)::integer AS count," +
      "bool_or(verified_by=$3::uuid) AS reviewer_verified_source " +
      "FROM onboarding.requirement_rule_sources WHERE organization_id=$1::uuid AND rule_version_id=$2::uuid AND source_status='verified'",
      [organizationId, versionId, context.user_id]
    );
    if (Number(verifiedSources[0]?.count ?? 0) < 1) {
      throw new HttpError(409, "VERIFIED_SOURCE_REQUIRED", "The rule no longer has an independently verified official source.");
    }
    if (verifiedSources[0]?.reviewer_verified_source === true) {
      throw new HttpError(403, "RULE_SOURCE_VERIFIER_CANNOT_APPROVE", "A user who verified a source for this rule cannot also approve or reject the rule version.");
    }
    await tx.unsafe(
      "INSERT INTO onboarding.requirement_rule_approvals (organization_id,rule_version_id,reviewer_user_id,decision,rationale) VALUES ($1::uuid,$2::uuid,$3::uuid,$4,$5)",
      [organizationId, versionId, context.user_id, input.decision, input.rationale]
    );
    const status = input.decision === "approve" ? "approved" : "rejected";
    const updated = await tx.unsafe(
      "UPDATE onboarding.requirement_rule_versions SET status=$3,reviewed_by=$4::uuid,reviewed_at=now(),updated_at=now() " +
      "WHERE organization_id=$1::uuid AND id=$2::uuid RETURNING id,status,reviewed_by,reviewed_at,version_no",
      [organizationId, versionId, status, context.user_id]
    );
    await recordAudit(tx, organizationId, String(context.user_id), "onboarding.requirement_rule.decided",
      "requirement_rule_version", versionId, trace, { decision: input.decision, status, rationale: input.rationale },
      "ONBOARDING_REQUIREMENT_RULE_DECIDED");
    await enqueue(tx, organizationId, versionId, "onboarding.requirement_rule.decided", {
      ruleVersionId: versionId, decision: input.decision, status
    });
    return updated[0];
  });
  return json({ ruleVersion: result, canEvaluate: input.decision === "approve" });
}

export async function evaluateCaseRequirements(request: Request, env: Env, orgId: string,
  caseIdRaw: string, traceId: string): Promise<Response> {
  const auth = await authenticate(request, env);
  const organizationId = assertUuid(orgId);
  const caseId = assertUuid(caseIdRaw);
  const trace = traceUuid(traceId);
  const result = await getDb(env).begin(async (tx) => {
    const context = await establishContext(tx, organizationId, auth.subject, "onboarding.requirements.evaluate");
    const cases = await tx.unsafe(
      "SELECT id,legal_entity_id,accounting_cutover_date,business_profile_snapshot,tax_profile_snapshot,status " +
      "FROM onboarding.onboarding_cases WHERE organization_id=$1::uuid AND id=$2::uuid FOR UPDATE",
      [organizationId, caseId]
    );
    const onboardingCase = cases[0];
    if (!onboardingCase) throw new HttpError(404, "ONBOARDING_CASE_NOT_FOUND", "The onboarding case was not found in this organization.");
    if (!["draft", "collecting"].includes(String(onboardingCase.status))) {
      throw new HttpError(409, "ONBOARDING_CASE_NOT_COLLECTING", "Requirements can only be evaluated while the case is collecting.");
    }
    const business = (onboardingCase.business_profile_snapshot ?? {}) as Record<string, unknown>;
    const tax = (onboardingCase.tax_profile_snapshot ?? {}) as Record<string, unknown>;
    const jurisdictionValue = tax.jurisdictionCode ?? business.jurisdictionCode;
    const jurisdictionCode = typeof jurisdictionValue === "string" ? jurisdictionValue.trim().toUpperCase() : "";
    if (!/^[A-Z0-9][A-Z0-9._-]{1,31}$/.test(jurisdictionCode)) {
      const blocked = {
        evaluationStatus: "blocked", reason: "CASE_JURISDICTION_MISSING",
        missingProfileFields: ["taxProfileSnapshot.jurisdictionCode"], evaluated: 0, created: 0, refreshed: 0, requirements: []
      };
      await recordAudit(tx, organizationId, String(context.user_id), "onboarding.requirements.evaluation_blocked",
        "onboarding_case", caseId, trace, blocked, "ONBOARDING_REQUIREMENTS_EVALUATION_BLOCKED");
      await enqueue(tx, organizationId, caseId, "onboarding.requirements.evaluation_blocked", {
        onboardingCaseId: caseId, reason: "CASE_JURISDICTION_MISSING"
      });
      return blocked;
    }
    const cutoverDate = String(onboardingCase.accounting_cutover_date).slice(0, 10);
    const versions = await tx.unsafe(
      "SELECT DISTINCT ON (rs.id) rs.id AS rule_set_id,rs.rule_key,rs.jurisdiction_code," +
      "rv.id AS rule_version_id,rv.version_no,rv.requirement_title,rv.requirement_domain,rv.owner_role," +
      "rv.is_blocking,rv.applicability_expression,rv.required_evidence_types," +
      "COALESCE((SELECT jsonb_agg(jsonb_build_object('authorityName',s.authority_name," +
      "'authorityReference',s.authority_reference,'sourceUrl',s.source_url," +
      "'sourceSnapshotSha256',s.source_snapshot_sha256) ORDER BY s.created_at) " +
      "FROM onboarding.requirement_rule_sources s WHERE s.organization_id=rv.organization_id " +
      "AND s.rule_version_id=rv.id AND s.source_status='verified'),'[]'::jsonb) AS verified_sources " +
      "FROM onboarding.requirement_rule_sets rs JOIN onboarding.requirement_rule_versions rv " +
      "ON rv.organization_id=rs.organization_id AND rv.rule_set_id=rs.id " +
      "WHERE rs.organization_id=$1::uuid AND rs.jurisdiction_code=$2 AND rv.status='approved' " +
      "AND rv.effective_from <= $3::date AND (rv.effective_to IS NULL OR rv.effective_to >= $3::date) " +
      "AND EXISTS (SELECT 1 FROM onboarding.requirement_rule_sources verified " +
      "WHERE verified.organization_id=rv.organization_id AND verified.rule_version_id=rv.id AND verified.source_status='verified') " +
      "ORDER BY rs.id,rv.version_no DESC",
      [organizationId, jurisdictionCode, cutoverDate]
    );
    if (!versions.length) {
      const blocked = {
        evaluationStatus: "blocked", reason: "NO_APPROVED_SOURCE_BACKED_RULES_FOR_JURISDICTION",
        jurisdictionCode, effectiveDate: cutoverDate, evaluated: 0, created: 0, refreshed: 0, requirements: []
      };
      await recordAudit(tx, organizationId, String(context.user_id), "onboarding.requirements.evaluation_blocked",
        "onboarding_case", caseId, trace, blocked, "ONBOARDING_REQUIREMENTS_EVALUATION_BLOCKED");
      await enqueue(tx, organizationId, caseId, "onboarding.requirements.evaluation_blocked", {
        onboardingCaseId: caseId, jurisdictionCode, effectiveDate: cutoverDate,
        reason: "NO_APPROVED_SOURCE_BACKED_RULES_FOR_JURISDICTION"
      });
      return blocked;
    }

    const evaluated: Record<string, unknown>[] = [];
    let created = 0;
    let refreshedCount = 0;
    for (const version of versions) {
      const sources = Array.isArray(version.verified_sources) ? version.verified_sources : [];
      if (!sources.length) {
        throw new HttpError(409, "VERIFIED_SOURCE_REQUIRED", "An approved rule has no verified official source; evaluation has failed closed.");
      }
      const applicability = evaluateApplicability(
        version.applicability_expression as Parameters<typeof evaluateApplicability>[0], business, tax
      );
      const requirementKey = String(version.rule_key) + ":v" + String(version.version_no);
      const sourceAuthorityRef = sources.map((source: any) => String(source.authorityReference)).join(" | ").slice(0, 1000);
      const notApplicableReason = applicability.status === "not_applicable"
        ? "Approved source-backed applicability conditions did not match the case profile."
        : null;
      const requirementStatus = applicability.status === "unknown" ? "blocked" : "open";
      const evaluationEvidence = JSON.stringify({
        evaluationStatus: applicability.status,
        missingProfileFields: applicability.missingProfileFields,
        ruleKey: version.rule_key,
        ruleVersionId: version.rule_version_id,
        versionNo: version.version_no,
        effectiveDate: cutoverDate,
        evaluatedAt: new Date().toISOString()
      });
      const refreshed = await tx.unsafe(
        "UPDATE onboarding.onboarding_requirements SET applicability_status=$4,status=$5," +
        "not_applicable_reason=$6,applicability_evaluation=$7::jsonb,updated_at=now() " +
        "WHERE organization_id=$1::uuid AND onboarding_case_id=$2::uuid AND requirement_key=$3 " +
        "AND source_rule_version_id=$8::uuid AND status IN ('open','blocked') AND evidence_refs='[]'::jsonb " +
        "AND verified_by IS NULL AND verified_at IS NULL RETURNING id",
        [organizationId, caseId, requirementKey, applicability.status, requirementStatus,
          notApplicableReason, evaluationEvidence, version.rule_version_id]
      );
      let requirementCreated = false;
      const requirementRefreshed = refreshed.length > 0;
      if (requirementRefreshed) refreshedCount += 1;
      if (!requirementRefreshed) {
        const inserted = await tx.unsafe(
          "INSERT INTO onboarding.onboarding_requirements " +
          "(organization_id,onboarding_case_id,requirement_key,requirement_domain,title,applicability_status," +
          "status,is_blocking,owner_role,source_authority_ref,source_rule_version_id,required_evidence_types,evidence_refs," +
          "not_applicable_reason,applicability_evaluation) " +
          "VALUES ($1::uuid,$2::uuid,$3,$4,$5,$6,$7,$8,$9,$10,$11::uuid,$12::jsonb,'[]'::jsonb,$13,$14::jsonb) " +
          "ON CONFLICT (organization_id,onboarding_case_id,requirement_key) DO NOTHING RETURNING id",
          [
            organizationId, caseId, requirementKey, version.requirement_domain, version.requirement_title,
            applicability.status, requirementStatus, version.is_blocking, version.owner_role,
            sourceAuthorityRef, version.rule_version_id, JSON.stringify(version.required_evidence_types),
            notApplicableReason, evaluationEvidence
          ]
        );
        requirementCreated = inserted.length > 0;
        if (requirementCreated) created += 1;
      }
      evaluated.push({
        ruleKey: version.rule_key, ruleVersionId: version.rule_version_id,
        versionNo: version.version_no, requirementKey,
        applicability: applicability.status, missingProfileFields: applicability.missingProfileFields,
        requirementCreated, requirementRefreshed
      });
    }

    await recordAudit(tx, organizationId, String(context.user_id), "onboarding.requirements.evaluated",
      "onboarding_case", caseId, trace, {
        jurisdictionCode, cutoverDate, evaluated: evaluated.length, created, refreshed: refreshedCount
      }, "ONBOARDING_REQUIREMENTS_EVALUATED");
    await enqueue(tx, organizationId, caseId, "onboarding.requirements.evaluated", {
      onboardingCaseId: caseId, jurisdictionCode, evaluated: evaluated.length, created, refreshed: refreshedCount
    });
    return {
      evaluationStatus: evaluated.some((item) => item.applicability === "unknown") ? "incomplete" : "completed",
      jurisdictionCode, effectiveDate: cutoverDate,
      evaluated: evaluated.length, created, refreshed: refreshedCount, requirements: evaluated, activationAllowed: false
    };
  });
  return json({ onboardingCaseId: caseId, evaluation: result });
}
