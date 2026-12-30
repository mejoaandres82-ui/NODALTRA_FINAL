import { Hono } from "hono";
import { createHash, randomUUID } from "node:crypto";
import { createPgPool, withTransaction } from "./db.mjs";
import { assertHighRiskAal2, requireOrigin, requireUser } from "./auth.mjs";
import { AuthorizationError } from "./authorization.mjs";
import { HttpInputError, readJson, scopeHeaders } from "./http.mjs";
import { authorizeScope } from "./authorization.mjs";
import { appendSecurityAudit } from "./security-audit.mjs";
import {
  evaluateInterventionSignal,
  evaluateMetricChange,
  stableStringify,
  validateCausalModel,
  validateInterventionTransition
} from "../../../packages/nodaltra-problem-resolution/src/index.mjs";

const api = new Hono();
const poolFor = env => createPgPool(env);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CODE = /^[a-z][a-z0-9_.-]{1,63}$/;
const CASE_DOMAINS = new Set(["production","commercial","financial","water_climate","plant_health","animal_health","logistics","security","social","regulatory","other"]);
const SUBJECT_TYPES = new Set(["production_unit","plot","production_cycle","production_lot","herd","shipment","buyer","supplier","cooperative","product_chain","territory","generic"]);
const EVIDENCE_TYPES = new Set(["direct_testimony","multiple_testimonies","document","sensor","official_dataset","calculated","third_party","operator_entry"]);
const CONFIDENCE = new Set(["high","medium","low"]);
const INTERVENTION_TYPES = new Set(["information","commercial_coordination","production_operation","technical_assistance","financial_referral","logistics_coordination","infrastructure_referral","institutional_referral","collective_organization","other"]);

const fail = (code, message, status=400) => { throw new HttpInputError(code,message,status); };
const object = (value, field="body") => {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail("INVALID_BODY",field+" debe ser un objeto JSON.");
  return value;
};
const string = (value, field, max=500, optional=false) => {
  if (optional && (value === undefined || value === null || value === "")) return null;
  if (typeof value !== "string" || !value.trim() || value.trim().length > max) fail("INVALID_"+field.toUpperCase(),field+" no es válido.");
  return value.trim();
};
const uuid = (value, field) => {
  if (typeof value !== "string" || !UUID.test(value)) fail("INVALID_"+field.toUpperCase(),"Identificador "+field+" no válido.");
  return value;
};
const code = (value, field) => {
  if (typeof value !== "string" || !CODE.test(value)) fail("INVALID_"+field.toUpperCase(),"Código "+field+" no válido.");
  return value;
};
const enumValue = (value, allowed, field) => {
  if (!allowed.has(value)) fail("INVALID_"+field.toUpperCase(),"Valor "+field+" no permitido.");
  return value;
};
const decimal = (value, field) => {
  const raw = typeof value === "number" && Number.isFinite(value) ? String(value) : value;
  if (typeof raw !== "string" || !/^-?(?:0|[1-9][0-9]*)(?:\.[0-9]{1,8})?$/.test(raw)) {
    fail("INVALID_"+field.toUpperCase(),"Valor numérico "+field+" no válido.");
  }
  return raw;
};
const isoDate = (value, field) => {
  if (typeof value !== "string" || !Number.isFinite(Date.parse(value))) fail("INVALID_"+field.toUpperCase(),"Fecha "+field+" no válida.");
  return new Date(value).toISOString();
};
const jsonObject = (value, field) => {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail("INVALID_"+field.toUpperCase(),field+" debe ser un objeto.");
  return value;
};
const parseModel = value => {
  try { return validateCausalModel(value); }
  catch (error) { fail("INVALID_CAUSAL_MODEL",error.message,422); }
};

async function withScope(ctx, permission, handler) {
  const env = ctx.env || {};
  const user = await requireUser(ctx,env);
  const scope = scopeHeaders(ctx);
  if (!scope.tenantId || !scope.locationId) throw new AuthorizationError("SCOPE_REQUIRED","Selecciona una organización y sucursal.",400);
  return withTransaction(poolFor(env),async client => {
    const alternatives = Array.isArray(permission) ? permission : [permission];
    const authorization = await authorizeScope(client,{
      userId:user.userId,tenantId:scope.tenantId,locationId:scope.locationId
    },null);
    const grantedPermission = alternatives.find(code => authorization.permissions.includes(code));
    const resourceType = ctx.req.path.includes("/interventions") ? "problem-intervention" : "problem-case";
    const resourceId = ctx.req.path.match(/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i)?.[0] || null;
    const endpoint = ctx.req.path.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/gi,":id");
    if (!grantedPermission) {
      await appendSecurityAudit(client,ctx,user,authorization,{
        action:"authorization.denied",resourceType,resourceId,
        decision:"deny",reasonCode:"PERMISSION_DENIED",
        metadata:{method:ctx.req.method,endpoint}
      });
      throw new AuthorizationError("PERMISSION_DENIED","No tienes permiso para consultar este expediente.",403);
    }
    const result = await handler(client,{...authorization,grantedPermission},user);
    await appendSecurityAudit(client,ctx,user,authorization,{
      action:ctx.req.method==="GET" ? (resourceId?"resource.read":"resource.list") : "resource.mutated",
      resourceType,resourceId,
      metadata:{method:ctx.req.method,endpoint,grantedPermission}
    });
    return result;
  });
}
async function requireCase(client, auth, caseId, lock=false) {
  const result = await client.query(
    "SELECT problem_case_id,problem_code,problem_domain,title,description,subject_type,subject_ref,severity,status,active_model_version,active_model_version_id,created_at,updated_at FROM public.nodaltra_problem_cases WHERE tenant_id=$1 AND location_id=$2 AND problem_case_id=$3"+(lock?" FOR UPDATE":""),
    [auth.tenantId,auth.locationId,caseId]
  );
  if (!result.rowCount) fail("PROBLEM_CASE_NOT_FOUND","No encontramos este caso dentro de tu organización y sucursal.",404);
  return result.rows[0];
}

async function appendCaseEvent(client, auth, actorId, caseId, eventType, outcome, summary, metadata={}) {
  await requireCase(client,auth,caseId,true);
  const sequence = await client.query(
    "SELECT COALESCE(MAX(event_sequence),0)+1 AS next_sequence FROM public.nodaltra_problem_case_events WHERE tenant_id=$1 AND location_id=$2 AND problem_case_id=$3",
    [auth.tenantId,auth.locationId,caseId]
  );
  const result = await client.query(
    "INSERT INTO public.nodaltra_problem_case_events(tenant_id,location_id,problem_case_id,problem_event_id,event_sequence,event_type,outcome,actor_id,event_summary,metadata) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb) RETURNING problem_event_id AS \"eventId\",event_sequence AS sequence,event_type AS \"eventType\",outcome,occurred_at AS \"occurredAt\"",
    [auth.tenantId,auth.locationId,caseId,randomUUID(),sequence.rows[0].next_sequence,eventType,outcome,actorId,summary,JSON.stringify(metadata)]
  );
  return result.rows[0];
}

async function getActiveModel(client, auth, problemCase) {
  if (!problemCase.active_model_version_id) fail("CAUSAL_MODEL_REQUIRED","Este caso necesita un modelo causal validado antes de registrar mediciones o intervenciones.",409);
  const result = await client.query(
    "SELECT model_version_id AS \"modelVersionId\",version_number AS \"versionNumber\",model_json AS model,model_sha256 AS \"modelSha256\",created_at AS \"createdAt\" FROM public.nodaltra_problem_model_versions WHERE tenant_id=$1 AND location_id=$2 AND problem_case_id=$3 AND model_version_id=$4",
    [auth.tenantId,auth.locationId,problemCase.problem_case_id,problemCase.active_model_version_id]
  );
  if (!result.rowCount) fail("CAUSAL_MODEL_MISSING","La versión causal activa no está disponible.",409);
  return result.rows[0];
}

function modelVariable(model, variableCode) {
  const variable = model.variables.find(item => item.code === variableCode);
  if (!variable) fail("UNKNOWN_MODEL_VARIABLE","La variable no pertenece a la versión activa del modelo.",422);
  return variable;
}

api.get("/cases",async ctx => {
  const limit = Number(ctx.req.query("limit") || "50");
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) fail("INVALID_LIMIT","El límite debe estar entre 1 y 100.",422);
  const status = ctx.req.query("status") || "";
  if (status && !["open","monitoring","resolving","resolved","closed"].includes(status)) fail("INVALID_STATUS","Estado de caso no válido.",422);
  const result = await withScope(ctx,["operations.read","field.assigned.read"],async(client,auth) => {
    const values=[auth.tenantId,auth.locationId];
    let where="";
    if (auth.grantedPermission === "field.assigned.read") {
      values.push(auth.membershipId);
      where += " AND public.nodaltra_problem_cases.problem_domain<>'security' AND EXISTS (SELECT 1 FROM public.nodaltra_problem_case_assignments a WHERE a.tenant_id=public.nodaltra_problem_cases.tenant_id AND a.location_id=public.nodaltra_problem_cases.location_id AND a.problem_case_id=public.nodaltra_problem_cases.problem_case_id AND a.membership_id=$"+values.length+" AND a.status='active' AND a.starts_at<=now() AND (a.expires_at IS NULL OR a.expires_at>now()))";
    }
    if(status){values.push(status);where+=" AND status=$"+values.length;}
    values.push(limit);
    const rows=await client.query(
      "SELECT problem_case_id AS \"problemCaseId\",problem_code AS \"problemCode\",problem_domain AS \"problemDomain\",title,description,subject_type AS \"subjectType\",severity,status,active_model_version AS \"activeModelVersion\",created_at AS \"createdAt\",updated_at AS \"updatedAt\" FROM public.nodaltra_problem_cases WHERE tenant_id=$1 AND location_id=$2"+where+" ORDER BY updated_at DESC LIMIT $"+values.length,
      values
    );
    return rows.rows;
  });
  return ctx.json({cases:result});
});

api.post("/cases",async ctx => {
  requireOrigin(ctx,ctx.env||{});
  const body=object(await readJson(ctx,12*1024));
  const problemCode=code(body.problemCode,"problemCode");
  const problemDomain=enumValue(body.problemDomain,CASE_DOMAINS,"problemDomain");
  const title=string(body.title,"title",180);
  const description=string(body.description,"description",4000);
  const subjectType=enumValue(body.subjectType||"generic",SUBJECT_TYPES,"subjectType");
  const subjectRef=string(body.subjectRef,"subjectRef",512,true);
  const severity=body.severity??3;
  if(!Number.isInteger(severity)||severity<1||severity>5) fail("INVALID_SEVERITY","La severidad debe estar entre 1 y 5.",422);
  const result=await withScope(ctx,"operations.manage",async(client,auth,user)=>{
    const id=randomUUID();
    await client.query(
      "INSERT INTO public.nodaltra_problem_cases(tenant_id,location_id,problem_case_id,problem_code,problem_domain,title,description,subject_type,subject_ref,severity,created_by,updated_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$11)",
      [auth.tenantId,auth.locationId,id,problemCode,problemDomain,title,description,subjectType,subjectRef,severity,user.userId]
    );
    const event=await appendCaseEvent(client,auth,user.userId,id,"case_created","succeeded","Caso de resolución creado.");
    return {problemCaseId:id,problemCode,problemDomain,title,status:"open",severity,event};
  });
  return ctx.json({ok:true,case:result},201);
});

api.get("/cases/:caseId",async ctx => {
  const caseId=uuid(ctx.req.param("caseId"),"caseId");
  const result=await withScope(ctx,["operations.read","field.assigned.read"],async(client,auth)=>{
    if (auth.grantedPermission === "field.assigned.read") {
      const assignment = await client.query(
        "SELECT 1 FROM public.nodaltra_problem_case_assignments a JOIN public.nodaltra_problem_cases pc ON pc.tenant_id=a.tenant_id AND pc.location_id=a.location_id AND pc.problem_case_id=a.problem_case_id WHERE a.tenant_id=$1 AND a.location_id=$2 AND a.problem_case_id=$3 AND a.membership_id=$4 AND a.status='active' AND a.starts_at<=now() AND (a.expires_at IS NULL OR a.expires_at>now()) AND pc.problem_domain<>'security' LIMIT 1",
        [auth.tenantId,auth.locationId,caseId,auth.membershipId]
      );
      if (!assignment.rowCount) fail("PROBLEM_CASE_NOT_FOUND","El expediente no existe o no está asignado a tu cuenta.",404);
    }
    const problemCase=await requireCase(client,auth,caseId);
    const [model,observations,interventions,tasks,assessments,events]=await Promise.all([
      problemCase.active_model_version_id?getActiveModel(client,auth,problemCase):null,
      client.query("SELECT observation_id AS \"observationId\",variable_code AS \"variableCode\",numeric_value::text AS value,unit,observed_at AS \"observedAt\",evidence_type AS \"evidenceType\",confidence,notes,recorded_at AS \"recordedAt\" FROM public.nodaltra_problem_observations WHERE tenant_id=$1 AND location_id=$2 AND problem_case_id=$3 ORDER BY observed_at DESC LIMIT 200",[auth.tenantId,auth.locationId,caseId]),
      client.query("SELECT intervention_id AS \"interventionId\",title,intervention_type AS \"interventionType\",proposed_mechanism AS \"proposedMechanism\",expected_effect AS \"expectedEffect\",status,blocked_reason AS \"blockedReason\",created_at AS \"createdAt\",updated_at AS \"updatedAt\" FROM public.nodaltra_problem_interventions WHERE tenant_id=$1 AND location_id=$2 AND problem_case_id=$3 ORDER BY created_at DESC LIMIT 100",[auth.tenantId,auth.locationId,caseId]),
      client.query("SELECT task_id AS \"taskId\",intervention_id AS \"interventionId\",title,description,assigned_to AS \"assignedTo\",due_at AS \"dueAt\",status,blocked_reason AS \"blockedReason\",completion_note AS \"completionNote\",created_at AS \"createdAt\",updated_at AS \"updatedAt\" FROM public.nodaltra_problem_intervention_tasks WHERE tenant_id=$1 AND location_id=$2 AND problem_case_id=$3 ORDER BY due_at NULLS LAST,created_at DESC LIMIT 200",[auth.tenantId,auth.locationId,caseId]),
      client.query("SELECT assessment_id AS \"assessmentId\",variable_code AS \"variableCode\",observed_direction AS \"observedDirection\",delta::text AS delta,percent_change::text AS \"percentChange\",unit,feedback_loop_code AS \"feedbackLoopCode\",feedback_dynamics AS \"feedbackDynamics\",feedback_valence AS \"feedbackValence\",intervention_effect_signal AS \"interventionEffectSignal\",causal_attribution AS \"causalAttribution\",confidence,assessment_summary AS summary,assessed_at AS \"assessedAt\" FROM public.nodaltra_problem_evolution_assessments WHERE tenant_id=$1 AND location_id=$2 AND problem_case_id=$3 ORDER BY assessed_at DESC LIMIT 100",[auth.tenantId,auth.locationId,caseId]),
      client.query("SELECT event_sequence AS sequence,event_type AS \"eventType\",outcome,event_summary AS summary,occurred_at AS \"occurredAt\" FROM public.nodaltra_problem_case_events WHERE tenant_id=$1 AND location_id=$2 AND problem_case_id=$3 ORDER BY event_sequence DESC LIMIT 100",[auth.tenantId,auth.locationId,caseId])
    ]);
    return {case:problemCase,model,observations:observations.rows,interventions:interventions.rows,tasks:tasks.rows,assessments:assessments.rows,events:events.rows};
  });
  return ctx.json(result);
});

api.put("/cases/:caseId/model",async ctx => {
  requireOrigin(ctx,ctx.env||{});
  const caseId=uuid(ctx.req.param("caseId"),"caseId");
  const body=object(await readJson(ctx,48*1024));
  const model=parseModel(body.model);
  const result=await withScope(ctx,"operations.manage",async(client,auth,user)=>{
    const problemCase=await requireCase(client,auth,caseId,true);
    const versionNumber=Number(problemCase.active_model_version||0)+1;
    const canonical=stableStringify(model);
    const digest=createHash("sha256").update(canonical).digest("hex");
    const modelVersionId=randomUUID();
    await client.query(
      "INSERT INTO public.nodaltra_problem_model_versions(tenant_id,location_id,problem_case_id,model_version_id,version_number,model_json,model_sha256,created_by) VALUES($1,$2,$3,$4,$5,$6::jsonb,$7,$8)",
      [auth.tenantId,auth.locationId,caseId,modelVersionId,versionNumber,canonical,digest,user.userId]
    );
    await client.query(
      "UPDATE public.nodaltra_problem_cases SET active_model_version=$4,active_model_version_id=$5,updated_by=$6,updated_at=now() WHERE tenant_id=$1 AND location_id=$2 AND problem_case_id=$3",
      [auth.tenantId,auth.locationId,caseId,versionNumber,modelVersionId,user.userId]
    );
    const event=await appendCaseEvent(client,auth,user.userId,caseId,"model_version_created","succeeded","Nueva versión causal activada.",{versionNumber,modelSha256:digest,variableCount:model.variables.length,causalLinkCount:model.causalLinks.length});
    return {modelVersionId,versionNumber,modelSha256:digest,variableCount:model.variables.length,causalLinkCount:model.causalLinks.length,event};
  });
  return ctx.json({ok:true,...result},201);
});

api.post("/cases/:caseId/observations",async ctx => {
  requireOrigin(ctx,ctx.env||{});
  const caseId=uuid(ctx.req.param("caseId"),"caseId");
  const body=object(await readJson(ctx,12*1024));
  const variableCode=code(body.variableCode,"variableCode");
  const value=decimal(body.value,"value");
  const unit=string(body.unit,"unit",40);
  const observedAt=isoDate(body.observedAt,"observedAt");
  const evidenceType=enumValue(body.evidenceType,EVIDENCE_TYPES,"evidenceType");
  const confidence=enumValue(body.confidence,CONFIDENCE,"confidence");
  const evidenceRef=string(body.evidenceRef,"evidenceRef",512,true);
  const notes=string(body.notes,"notes",2000,true);
  const result=await withScope(ctx,"operations.manage",async(client,auth,user)=>{
    const problemCase=await requireCase(client,auth,caseId,true);
    const active=await getActiveModel(client,auth,problemCase);
    const variable=modelVariable(active.model,variableCode);
    if(variable.unit!==unit) fail("OBSERVATION_UNIT_MISMATCH","La unidad no coincide con la definición de la variable del modelo.",422);
    const observationId=randomUUID();
    await client.query(
      "INSERT INTO public.nodaltra_problem_observations(tenant_id,location_id,problem_case_id,observation_id,model_version_id,variable_code,numeric_value,unit,observed_at,evidence_type,evidence_ref,confidence,notes,recorded_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)",
      [auth.tenantId,auth.locationId,caseId,observationId,active.modelVersionId,variableCode,value,unit,observedAt,evidenceType,evidenceRef,confidence,notes,user.userId]
    );
    const event=await appendCaseEvent(client,auth,user.userId,caseId,"observation_recorded","succeeded","Se registró una observación de "+variable.name+".",{observationId,variableCode,evidenceType,confidence});
    return {observationId,variableCode,value,unit,observedAt,evidenceType,confidence,event};
  });
  return ctx.json({ok:true,observation:result},201);
});

api.post("/cases/:caseId/interventions",async ctx => {
  requireOrigin(ctx,ctx.env||{});
  const caseId=uuid(ctx.req.param("caseId"),"caseId");
  const body=object(await readJson(ctx,12*1024));
  const title=string(body.title,"title",180);
  const interventionType=enumValue(body.interventionType,INTERVENTION_TYPES,"interventionType");
  const proposedMechanism=string(body.proposedMechanism,"proposedMechanism",2000);
  const expectedEffect=jsonObject(body.expectedEffect,"expectedEffect");
  const variableCode=code(expectedEffect.variableCode,"expectedEffect.variableCode");
  if(!["increase","decrease","maintain"].includes(expectedEffect.direction)) fail("INVALID_EXPECTED_DIRECTION","La dirección esperada debe ser increase, decrease o maintain.",422);
  const tolerance=expectedEffect.tolerance===undefined?0:Number(expectedEffect.tolerance);
  if(!Number.isFinite(tolerance)||tolerance<0) fail("INVALID_EXPECTED_TOLERANCE","La tolerancia debe ser un número positivo o cero.",422);
  const riskNotes=string(body.riskNotes,"riskNotes",2000,true);
  const result=await withScope(ctx,"operations.manage",async(client,auth,user)=>{
    const problemCase=await requireCase(client,auth,caseId,true);
    const active=await getActiveModel(client,auth,problemCase);
    modelVariable(active.model,variableCode);
    const interventionId=randomUUID();
    const effect={variableCode,direction:expectedEffect.direction,tolerance};
    await client.query(
      "INSERT INTO public.nodaltra_problem_interventions(tenant_id,location_id,problem_case_id,intervention_id,model_version_id,title,intervention_type,proposed_mechanism,expected_effect,risk_notes,created_by,updated_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$11,$11)",
      [auth.tenantId,auth.locationId,caseId,interventionId,active.modelVersionId,title,interventionType,proposedMechanism,JSON.stringify(effect),riskNotes,user.userId]
    );
    const event=await appendCaseEvent(client,auth,user.userId,caseId,"intervention_proposed","waiting","Se propuso una intervención: "+title,{interventionId,interventionType,variableCode});
    const interventionEvent=await client.query(
      "INSERT INTO public.nodaltra_problem_intervention_events(tenant_id,location_id,problem_case_id,intervention_id,event_sequence,event_type,actor_id,summary,metadata) VALUES($1,$2,$3,$4,1,'proposed',$5,$6,$7::jsonb) RETURNING intervention_event_id AS \"eventId\"",
      [auth.tenantId,auth.locationId,caseId,interventionId,user.userId,"Intervención propuesta.",JSON.stringify({variableCode})]
    );
    return {interventionId,status:"proposed",expectedEffect:effect,event,interventionEventId:interventionEvent.rows[0].eventId};
  });
  return ctx.json({ok:true,intervention:result},201);
});

api.post("/interventions/:interventionId/transitions",async ctx => {
  requireOrigin(ctx,ctx.env||{});
  const interventionId=uuid(ctx.req.param("interventionId"),"interventionId");
  const body=object(await readJson(ctx,8*1024));
  const to=string(body.to,"to",30);
  const reason=string(body.reason,"reason",1000,true);
  const completionObservationId=body.completionObservationId==null?null:uuid(body.completionObservationId,"completionObservationId");
  const result=await withScope(ctx,"operations.manage",async(client,auth,user)=>{
    if(to==="approved") assertHighRiskAal2(user,ctx.env||{});
    const locked=await client.query(
      "SELECT problem_case_id AS \"problemCaseId\",status,created_by AS \"createdBy\",expected_effect AS \"expectedEffect\" FROM public.nodaltra_problem_interventions WHERE tenant_id=$1 AND location_id=$2 AND intervention_id=$3 FOR UPDATE",
      [auth.tenantId,auth.locationId,interventionId]
    );
    if(!locked.rowCount) fail("INTERVENTION_NOT_FOUND","No encontramos esta intervención en tu organización y sucursal.",404);
    const row=locked.rows[0];
    let transition;
    try{transition=validateInterventionTransition({from:row.status,to,proposerId:row.createdBy,actorId:user.userId});}
    catch(error){fail("INVALID_INTERVENTION_TRANSITION",error.message,422);}
    if(to==="blocked"&&!reason) fail("BLOCK_REASON_REQUIRED","Explica por qué se bloqueó la intervención.",422);
    if(to==="completed"){
      if(!completionObservationId) fail("OUTCOME_OBSERVATION_REQUIRED","Una intervención sólo puede completarse con una observación de resultado.",422);
      const outcome=await client.query(
        "SELECT variable_code AS \"variableCode\",observed_at AS \"observedAt\" FROM public.nodaltra_problem_observations WHERE tenant_id=$1 AND location_id=$2 AND problem_case_id=$3 AND observation_id=$4",
        [auth.tenantId,auth.locationId,row.problemCaseId,completionObservationId]
      );
      if(!outcome.rowCount || outcome.rows[0].variableCode!==row.expectedEffect.variableCode) fail("INVALID_OUTCOME_OBSERVATION","La observación de resultado debe medir la variable esperada de esta intervención.",422);
      const started=await client.query(
        "SELECT occurred_at FROM public.nodaltra_problem_intervention_events WHERE tenant_id=$1 AND location_id=$2 AND intervention_id=$3 AND event_type='started' ORDER BY event_sequence LIMIT 1",
        [auth.tenantId,auth.locationId,interventionId]
      );
      if(!started.rowCount || Date.parse(outcome.rows[0].observedAt)<Date.parse(started.rows[0].occurred_at)) fail("OUTCOME_BEFORE_INTERVENTION","La observación de resultado debe ser posterior al inicio documentado de la intervención.",422);
    }
    const approvedBy=to==="approved"?user.userId:null;
    await client.query(
      "UPDATE public.nodaltra_problem_interventions SET status=$4,blocked_reason=CASE WHEN $4='blocked' THEN $5 ELSE blocked_reason END,completion_observation_id=CASE WHEN $4='completed' THEN $6 ELSE completion_observation_id END,approved_by=CASE WHEN $4='approved' THEN $7 ELSE approved_by END,approved_at=CASE WHEN $4='approved' THEN now() ELSE approved_at END,updated_by=$8 WHERE tenant_id=$1 AND location_id=$2 AND intervention_id=$3",
      [auth.tenantId,auth.locationId,interventionId,to,reason,completionObservationId,approvedBy,user.userId]
    );
    const sequence=await client.query(
      "SELECT COALESCE(MAX(event_sequence),0)+1 AS next_sequence FROM public.nodaltra_problem_intervention_events WHERE tenant_id=$1 AND location_id=$2 AND intervention_id=$3",
      [auth.tenantId,auth.locationId,interventionId]
    );
    const eventType=to==="in_progress"?"started":to;
    const interventionEvent=await client.query(
      "INSERT INTO public.nodaltra_problem_intervention_events(tenant_id,location_id,problem_case_id,intervention_id,event_sequence,event_type,actor_id,summary,metadata) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb) RETURNING intervention_event_id AS \"eventId\"",
      [auth.tenantId,auth.locationId,row.problemCaseId,interventionId,sequence.rows[0].next_sequence,eventType,user.userId,reason||("Estado actualizado a "+to),JSON.stringify({from:row.status,to,completionObservationId})]
    );
    const caseEventType=to==="approved"?"intervention_approved":to==="in_progress"?"intervention_started":to==="blocked"?"intervention_blocked":to==="completed"?"intervention_completed":"intervention_cancelled";
    const caseEvent=await appendCaseEvent(client,auth,user.userId,row.problemCaseId,caseEventType,to==="blocked"?"blocked":to==="cancelled"?"skipped":"succeeded","Intervención "+to+".",{interventionId,from:row.status,to});
    return {interventionId,from:row.status,to,eventId:interventionEvent.rows[0].eventId,caseEvent};
  });
  return ctx.json({ok:true,transition:result});
});

api.post("/cases/:caseId/status",async ctx => {
  requireOrigin(ctx,ctx.env||{});
  const caseId=uuid(ctx.req.param("caseId"),"caseId");
  const body=object(await readJson(ctx,6*1024));
  const status=string(body.status,"status",20);
  const reason=string(body.reason,"reason",1000);
  const transitions={
    open:["monitoring","resolving","closed"],
    monitoring:["open","resolving","closed"],
    resolving:["monitoring","resolved","closed"],
    resolved:["monitoring","closed"],
    closed:[]
  };
  if(!Object.prototype.hasOwnProperty.call(transitions,status)) fail("INVALID_CASE_STATUS","Estado de caso no válido.",422);
  const result=await withScope(ctx,"operations.manage",async(client,auth,user)=>{
    const current=await requireCase(client,auth,caseId,true);
    if(!transitions[current.status]?.includes(status)) fail("INVALID_CASE_TRANSITION","La transición del caso no está permitida.",422);
    if(status==="resolved"){
      const [assessment,openWork]=await Promise.all([
        client.query("SELECT 1 FROM public.nodaltra_problem_evolution_assessments WHERE tenant_id=$1 AND location_id=$2 AND problem_case_id=$3 AND observed_direction IN ('improving','stable') AND confidence IN ('high','medium') LIMIT 1",[auth.tenantId,auth.locationId,caseId]),
        client.query("SELECT (SELECT count(*) FROM public.nodaltra_problem_interventions WHERE tenant_id=$1 AND location_id=$2 AND problem_case_id=$3 AND status IN ('proposed','approved','in_progress','blocked')) + (SELECT count(*) FROM public.nodaltra_problem_intervention_tasks WHERE tenant_id=$1 AND location_id=$2 AND problem_case_id=$3 AND status IN ('pending','in_progress','blocked')) AS pending",[auth.tenantId,auth.locationId,caseId])
      ]);
      if(!assessment.rowCount || Number(openWork.rows[0].pending)>0) fail("CASE_NOT_READY_TO_RESOLVE","Para resolver el caso debe existir una evaluación de evolución y no debe quedar trabajo activo o bloqueado.",409);
    }
    await client.query("UPDATE public.nodaltra_problem_cases SET status=$4,updated_by=$5,updated_at=now() WHERE tenant_id=$1 AND location_id=$2 AND problem_case_id=$3",[auth.tenantId,auth.locationId,caseId,status,user.userId]);
    const event=await appendCaseEvent(client,auth,user.userId,caseId,"case_status_changed",status==="resolved"||status==="closed"?"succeeded":"waiting","Estado del caso: "+status+".",{from:current.status,to:status,reason});
    return {problemCaseId:caseId,from:current.status,to:status,event};
  });
  return ctx.json({ok:true,transition:result});
});

api.post("/interventions/:interventionId/tasks",async ctx=>{
  requireOrigin(ctx,ctx.env||{});
  const interventionId=uuid(ctx.req.param("interventionId"),"interventionId");
  const body=object(await readJson(ctx,8*1024));
  const title=string(body.title,"title",180);
  const description=string(body.description,"description",2000);
  const assignedTo=body.assignedTo==null?null:uuid(body.assignedTo,"assignedTo");
  const dueAt=body.dueAt==null?null:isoDate(body.dueAt,"dueAt");
  const result=await withScope(ctx,"operations.manage",async(client,auth,user)=>{
    const intervention=await client.query("SELECT problem_case_id AS \"problemCaseId\",status FROM public.nodaltra_problem_interventions WHERE tenant_id=$1 AND location_id=$2 AND intervention_id=$3 FOR UPDATE",[auth.tenantId,auth.locationId,interventionId]);
    if(!intervention.rowCount) fail("INTERVENTION_NOT_FOUND","No encontramos esta intervención en tu organización y sucursal.",404);
    if(!["approved","in_progress"].includes(intervention.rows[0].status)) fail("INTERVENTION_NOT_EXECUTABLE","Sólo se pueden asignar tareas a una intervención aprobada o en ejecución.",409);
    if(assignedTo){
      const member=await client.query("SELECT 1 FROM public.nodaltra_memberships WHERE tenant_id=$1 AND user_id=$2 AND status='active' LIMIT 1",[auth.tenantId,assignedTo]);
      if(!member.rowCount) fail("ASSIGNEE_NOT_ACTIVE_MEMBER","La persona asignada debe tener una membresía activa en la organización.",422);
    }
    const taskId=randomUUID();
    const task=await client.query(
      "INSERT INTO public.nodaltra_problem_intervention_tasks(tenant_id,location_id,problem_case_id,intervention_id,task_id,title,description,assigned_to,due_at,created_by,updated_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$10) RETURNING task_id AS \"taskId\",title,description,assigned_to AS \"assignedTo\",due_at AS \"dueAt\",status,created_at AS \"createdAt\"",
      [auth.tenantId,auth.locationId,intervention.rows[0].problemCaseId,interventionId,taskId,title,description,assignedTo,dueAt,user.userId]
    );
    return task.rows[0];
  });
  return ctx.json({ok:true,task:result},201);
});

api.post("/tasks/:taskId/transitions",async ctx=>{
  requireOrigin(ctx,ctx.env||{});
  const taskId=uuid(ctx.req.param("taskId"),"taskId");
  const body=object(await readJson(ctx,6*1024));
  const status=string(body.status,"status",20);
  const reason=string(body.reason,"reason",1000,true);
  const completionNote=string(body.completionNote,"completionNote",2000,true);
  const result=await withScope(ctx,"operations.manage",async(client,auth,user)=>{
    const task=await client.query("SELECT problem_case_id AS \"problemCaseId\",intervention_id AS \"interventionId\",status FROM public.nodaltra_problem_intervention_tasks WHERE tenant_id=$1 AND location_id=$2 AND task_id=$3 FOR UPDATE",[auth.tenantId,auth.locationId,taskId]);
    if(!task.rowCount) fail("TASK_NOT_FOUND","No encontramos esta tarea en tu organización y sucursal.",404);
    const transitions={pending:["in_progress","blocked","cancelled"],in_progress:["blocked","completed","cancelled"],blocked:["pending","cancelled"],completed:[],cancelled:[]};
    if(!transitions[task.rows[0].status]?.includes(status)) fail("INVALID_TASK_TRANSITION","La transición de tarea no está permitida.",422);
    if(status==="blocked"&&!reason) fail("TASK_BLOCK_REASON_REQUIRED","Explica qué impide continuar la tarea.",422);
    if(status==="completed"&&!completionNote) fail("TASK_COMPLETION_EVIDENCE_REQUIRED","Describe el resultado verificable de la tarea.",422);
    const updated=await client.query(
      "UPDATE public.nodaltra_problem_intervention_tasks SET status=$4,blocked_reason=CASE WHEN $4='blocked' THEN $5 ELSE blocked_reason END,completion_note=CASE WHEN $4='completed' THEN $6 ELSE completion_note END,updated_by=$7 WHERE tenant_id=$1 AND location_id=$2 AND task_id=$3 RETURNING task_id AS \"taskId\",status,updated_at AS \"updatedAt\"",
      [auth.tenantId,auth.locationId,taskId,status,reason,completionNote,user.userId]
    );
    return {task:updated.rows[0],problemCaseId:task.rows[0].problemCaseId,interventionId:task.rows[0].interventionId};
  });
  return ctx.json({ok:true,...result});
});

api.post("/cases/:caseId/evaluations",async ctx => {
  requireOrigin(ctx,ctx.env||{});
  const caseId=uuid(ctx.req.param("caseId"),"caseId");
  const body=object(await readJson(ctx,12*1024));
  const baselineObservationId=uuid(body.baselineObservationId,"baselineObservationId");
  const currentObservationId=uuid(body.currentObservationId,"currentObservationId");
  const interventionId=body.interventionId==null?null:uuid(body.interventionId,"interventionId");
  const feedbackLoopCode=body.feedbackLoopCode==null?null:code(body.feedbackLoopCode,"feedbackLoopCode");
  const confidence=enumValue(body.confidence,CONFIDENCE,"confidence");
  const summary=string(body.summary,"summary",2000);
  const result=await withScope(ctx,"operations.manage",async(client,auth,user)=>{
    const problemCase=await requireCase(client,auth,caseId,true);
    const obs=await client.query(
      "SELECT observation_id AS \"observationId\",model_version_id AS \"modelVersionId\",variable_code AS \"variableCode\",numeric_value::text AS value,unit,observed_at AS \"observedAt\" FROM public.nodaltra_problem_observations WHERE tenant_id=$1 AND location_id=$2 AND problem_case_id=$3 AND observation_id=ANY($4::uuid[])",
      [auth.tenantId,auth.locationId,caseId,[baselineObservationId,currentObservationId]]
    );
    if(obs.rowCount!==2) fail("OBSERVATION_NOT_FOUND","No encontramos ambas mediciones dentro de este caso.",404);
    const baseline=obs.rows.find(item=>item.observationId===baselineObservationId);
    const current=obs.rows.find(item=>item.observationId===currentObservationId);
    if(baseline.variableCode!==current.variableCode||baseline.unit!==current.unit||baseline.modelVersionId!==current.modelVersionId) fail("INCOMPATIBLE_OBSERVATIONS","Las mediciones deben ser de la misma variable, unidad y versión causal.",422);
    if(Date.parse(current.observedAt)<=Date.parse(baseline.observedAt)) fail("INVALID_OBSERVATION_ORDER","La medición actual debe ser posterior a la línea base.",422);
    const modelVersion=await client.query(
      "SELECT model_json AS model FROM public.nodaltra_problem_model_versions WHERE tenant_id=$1 AND location_id=$2 AND problem_case_id=$3 AND model_version_id=$4",
      [auth.tenantId,auth.locationId,caseId,baseline.modelVersionId]
    );
    if(!modelVersion.rowCount) fail("CAUSAL_MODEL_VERSION_NOT_FOUND","No encontramos la versión causal que originó estas mediciones.",409);
    const model=parseModel(modelVersion.rows[0].model);
    const variable=modelVariable(model,baseline.variableCode);
    const observed=evaluateMetricChange({
      baseline:{value:baseline.value,unit:baseline.unit},
      current:{value:current.value,unit:current.unit},
      desiredDirection:variable.direction
    });
    let effectSignal="not_attributed";
    if(interventionId){
      const intervention=await client.query(
        "SELECT expected_effect AS \"expectedEffect\" FROM public.nodaltra_problem_interventions WHERE tenant_id=$1 AND location_id=$2 AND problem_case_id=$3 AND intervention_id=$4",
        [auth.tenantId,auth.locationId,caseId,interventionId]
      );
      if(!intervention.rowCount) fail("INTERVENTION_NOT_FOUND","La intervención no pertenece a este caso.",404);
      const expected=intervention.rows[0].expectedEffect;
      if(expected.variableCode!==baseline.variableCode) fail("INTERVENTION_METRIC_MISMATCH","La intervención no espera modificar esta variable.",422);
      effectSignal=evaluateInterventionSignal({expectedDirection:expected.direction,observedChange:observed,tolerance:Number(expected.tolerance||0)}).signal;
    }
    let loop=null;
    if(feedbackLoopCode){
      loop=model.feedbackLoops.find(item=>item.code===feedbackLoopCode);
      if(!loop) fail("UNKNOWN_FEEDBACK_LOOP","El ciclo de retroalimentación no existe en la versión causal de estas mediciones.",422);
    }
    const assessmentId=randomUUID();
    await client.query(
      "INSERT INTO public.nodaltra_problem_evolution_assessments(tenant_id,location_id,problem_case_id,assessment_id,model_version_id,baseline_observation_id,current_observation_id,intervention_id,variable_code,observed_direction,delta,percent_change,unit,feedback_loop_code,feedback_dynamics,feedback_valence,feedback_evidence_status,intervention_effect_signal,causal_attribution,confidence,assessment_summary,assessment_json,assessed_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,'not_established',$19,$20,$21::jsonb,$22)",
      [auth.tenantId,auth.locationId,caseId,assessmentId,baseline.modelVersionId,baselineObservationId,currentObservationId,interventionId,baseline.variableCode,observed.status,observed.delta,observed.percentChange,observed.unit,loop?.code||null,loop?.dynamics||"unknown",loop?.valence||"unknown",loop?.evidenceStatus||"hypothesis",effectSignal,confidence,summary,JSON.stringify({baseline,current,observed,feedbackLoop:loop?{code:loop.code,dynamics:loop.dynamics,valence:loop.valence,evidenceStatus:loop.evidenceStatus,confidence:loop.confidence}:null}),user.userId]
    );
    const event=await appendCaseEvent(client,auth,user.userId,caseId,"evolution_assessed","succeeded","Se evaluó la evolución de "+variable.name+".",{assessmentId,variableCode:baseline.variableCode,observedDirection:observed.status,interventionEffectSignal:effectSignal,causalAttribution:"not_established"});
    return {assessmentId,variableCode:baseline.variableCode,observed,effectSignal,causalAttribution:"not_established",feedbackLoop:loop?{code:loop.code,dynamics:loop.dynamics,valence:loop.valence,evidenceStatus:loop.evidenceStatus}:null,event};
  });
  return ctx.json({ok:true,assessment:result},201);
});

export default api;
