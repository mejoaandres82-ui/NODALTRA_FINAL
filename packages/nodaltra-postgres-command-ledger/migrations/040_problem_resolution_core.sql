-- NODALTRA Problem Resolution Core v1.
-- Versioned causal models, scoped observations, human-approved interventions and append-only evolution evidence.
-- This migration is additive. It does not seed producer data or activate any workflow automatically.
BEGIN;

CREATE TABLE IF NOT EXISTS public.nodaltra_problem_cases (
  tenant_id text NOT NULL,
  location_id text NOT NULL,
  problem_case_id uuid NOT NULL DEFAULT gen_random_uuid(),
  problem_code text NOT NULL CHECK (problem_code ~ '^[a-z][a-z0-9_.-]{1,63}$'),
  problem_domain text NOT NULL CHECK (problem_domain IN ('production','commercial','financial','water_climate','plant_health','animal_health','logistics','security','social','regulatory','other')),
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 180),
  description text NOT NULL CHECK (length(btrim(description)) BETWEEN 1 AND 4000),
  subject_type text NOT NULL CHECK (subject_type IN ('production_unit','plot','production_cycle','production_lot','herd','shipment','buyer','supplier','cooperative','product_chain','territory','generic')),
  subject_ref text CHECK (subject_ref IS NULL OR length(subject_ref) BETWEEN 1 AND 512),
  severity smallint NOT NULL DEFAULT 3 CHECK (severity BETWEEN 1 AND 5),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','monitoring','resolving','resolved','closed')),
  active_model_version integer NOT NULL DEFAULT 0 CHECK (active_model_version >= 0),
  created_by text NOT NULL,
  updated_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,location_id,problem_case_id),
  FOREIGN KEY (tenant_id,location_id) REFERENCES public.nodaltra_locations(tenant_id,location_id)
);
CREATE INDEX IF NOT EXISTS nodaltra_problem_cases_scope_status
  ON public.nodaltra_problem_cases(tenant_id,location_id,status,updated_at DESC);
CREATE INDEX IF NOT EXISTS nodaltra_problem_cases_scope_code
  ON public.nodaltra_problem_cases(tenant_id,location_id,problem_code,created_at DESC);

CREATE TABLE IF NOT EXISTS public.nodaltra_problem_model_versions (
  tenant_id text NOT NULL,
  location_id text NOT NULL,
  problem_case_id uuid NOT NULL,
  model_version_id uuid NOT NULL DEFAULT gen_random_uuid(),
  version_number integer NOT NULL CHECK (version_number > 0),
  model_json jsonb NOT NULL CHECK (jsonb_typeof(model_json)='object'),
  model_sha256 char(64) NOT NULL CHECK (model_sha256 ~ '^[0-9a-f]{64}$'),
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,location_id,problem_case_id,model_version_id),
  UNIQUE (tenant_id,location_id,problem_case_id,version_number),
  FOREIGN KEY (tenant_id,location_id,problem_case_id)
    REFERENCES public.nodaltra_problem_cases(tenant_id,location_id,problem_case_id)
);
ALTER TABLE public.nodaltra_problem_cases
  ADD COLUMN IF NOT EXISTS active_model_version_id uuid;
DO $problem_active_model_fk$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid='public.nodaltra_problem_cases'::regclass
      AND conname='nodaltra_problem_cases_active_model_fk'
  ) THEN
    ALTER TABLE public.nodaltra_problem_cases
      ADD CONSTRAINT nodaltra_problem_cases_active_model_fk
      FOREIGN KEY (tenant_id,location_id,problem_case_id,active_model_version_id)
      REFERENCES public.nodaltra_problem_model_versions(tenant_id,location_id,problem_case_id,model_version_id);
  END IF;
END;
$problem_active_model_fk$;

CREATE TABLE IF NOT EXISTS public.nodaltra_problem_case_events (
  tenant_id text NOT NULL,
  location_id text NOT NULL,
  problem_case_id uuid NOT NULL,
  problem_event_id uuid NOT NULL DEFAULT gen_random_uuid(),
  event_sequence bigint NOT NULL CHECK (event_sequence > 0),
  event_type text NOT NULL CHECK (event_type IN ('case_created','model_version_created','observation_recorded','intervention_proposed','intervention_approved','intervention_started','intervention_blocked','intervention_completed','intervention_cancelled','evolution_assessed','case_status_changed','task_created','task_status_changed')),
  outcome text NOT NULL CHECK (outcome IN ('succeeded','waiting','review_required','rejected','failed','blocked','skipped')),
  actor_id text NOT NULL,
  event_summary text NOT NULL CHECK (length(btrim(event_summary)) BETWEEN 1 AND 500),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata)='object'),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,location_id,problem_event_id),
  UNIQUE (tenant_id,location_id,problem_case_id,event_sequence),
  FOREIGN KEY (tenant_id,location_id,problem_case_id)
    REFERENCES public.nodaltra_problem_cases(tenant_id,location_id,problem_case_id)
);
CREATE INDEX IF NOT EXISTS nodaltra_problem_case_events_timeline
  ON public.nodaltra_problem_case_events(tenant_id,location_id,problem_case_id,event_sequence,occurred_at);

CREATE TABLE IF NOT EXISTS public.nodaltra_problem_observations (
  tenant_id text NOT NULL,
  location_id text NOT NULL,
  problem_case_id uuid NOT NULL,
  observation_id uuid NOT NULL DEFAULT gen_random_uuid(),
  model_version_id uuid NOT NULL,
  variable_code text NOT NULL CHECK (variable_code ~ '^[a-z][a-z0-9_.-]{1,63}$'),
  numeric_value numeric(24,8) NOT NULL,
  unit text NOT NULL CHECK (length(btrim(unit)) BETWEEN 1 AND 40),
  observed_at timestamptz NOT NULL,
  period_start timestamptz,
  period_end timestamptz,
  evidence_type text NOT NULL CHECK (evidence_type IN ('direct_testimony','multiple_testimonies','document','sensor','official_dataset','calculated','third_party','operator_entry')),
  evidence_ref text CHECK (evidence_ref IS NULL OR length(evidence_ref) BETWEEN 1 AND 512),
  confidence text NOT NULL CHECK (confidence IN ('high','medium','low')),
  notes text CHECK (notes IS NULL OR length(notes)<=2000),
  recorded_by text NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,location_id,problem_case_id,observation_id),
  FOREIGN KEY (tenant_id,location_id,problem_case_id,model_version_id)
    REFERENCES public.nodaltra_problem_model_versions(tenant_id,location_id,problem_case_id,model_version_id),
  CHECK (period_start IS NULL OR period_end IS NULL OR period_start<=period_end)
);
CREATE INDEX IF NOT EXISTS nodaltra_problem_observations_variable_time
  ON public.nodaltra_problem_observations(tenant_id,location_id,problem_case_id,variable_code,observed_at DESC);
CREATE INDEX IF NOT EXISTS nodaltra_problem_observations_evidence
  ON public.nodaltra_problem_observations(tenant_id,location_id,problem_case_id,evidence_type,recorded_at DESC);

CREATE TABLE IF NOT EXISTS public.nodaltra_problem_interventions (
  tenant_id text NOT NULL,
  location_id text NOT NULL,
  problem_case_id uuid NOT NULL,
  intervention_id uuid NOT NULL DEFAULT gen_random_uuid(),
  model_version_id uuid NOT NULL,
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 180),
  intervention_type text NOT NULL CHECK (intervention_type IN ('information','commercial_coordination','production_operation','technical_assistance','financial_referral','logistics_coordination','infrastructure_referral','institutional_referral','collective_organization','other')),
  proposed_mechanism text NOT NULL CHECK (length(btrim(proposed_mechanism)) BETWEEN 1 AND 2000),
  expected_effect jsonb NOT NULL CHECK (jsonb_typeof(expected_effect)='object'),
  risk_notes text CHECK (risk_notes IS NULL OR length(risk_notes)<=2000),
  status text NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed','approved','in_progress','blocked','completed','cancelled')),
  blocked_reason text CHECK (blocked_reason IS NULL OR length(blocked_reason)<=1000),
  completion_observation_id uuid,
  created_by text NOT NULL,
  approved_by text,
  approved_at timestamptz,
  updated_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,location_id,problem_case_id,intervention_id),
  FOREIGN KEY (tenant_id,location_id,problem_case_id,model_version_id)
    REFERENCES public.nodaltra_problem_model_versions(tenant_id,location_id,problem_case_id,model_version_id),
  FOREIGN KEY (tenant_id,location_id,problem_case_id,completion_observation_id)
    REFERENCES public.nodaltra_problem_observations(tenant_id,location_id,problem_case_id,observation_id),
  CHECK (status<>'approved' OR (approved_by IS NOT NULL AND approved_at IS NOT NULL AND approved_by<>created_by)),
  CHECK (status<>'blocked' OR blocked_reason IS NOT NULL),
  CHECK (status<>'completed' OR completion_observation_id IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS nodaltra_problem_interventions_status
  ON public.nodaltra_problem_interventions(tenant_id,location_id,problem_case_id,status,updated_at DESC);

CREATE TABLE IF NOT EXISTS public.nodaltra_problem_intervention_events (
  tenant_id text NOT NULL,
  location_id text NOT NULL,
  problem_case_id uuid NOT NULL,
  intervention_id uuid NOT NULL,
  intervention_event_id uuid NOT NULL DEFAULT gen_random_uuid(),
  event_sequence bigint NOT NULL CHECK (event_sequence > 0),
  event_type text NOT NULL CHECK (event_type IN ('proposed','approved','started','blocked','completed','cancelled')),
  actor_id text NOT NULL,
  summary text NOT NULL CHECK (length(btrim(summary)) BETWEEN 1 AND 500),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata)='object'),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,location_id,intervention_event_id),
  UNIQUE (tenant_id,location_id,intervention_id,event_sequence),
  FOREIGN KEY (tenant_id,location_id,problem_case_id,intervention_id)
    REFERENCES public.nodaltra_problem_interventions(tenant_id,location_id,problem_case_id,intervention_id)
);
CREATE INDEX IF NOT EXISTS nodaltra_problem_intervention_events_timeline
  ON public.nodaltra_problem_intervention_events(tenant_id,location_id,intervention_id,event_sequence);

CREATE TABLE IF NOT EXISTS public.nodaltra_problem_evolution_assessments (
  tenant_id text NOT NULL,
  location_id text NOT NULL,
  problem_case_id uuid NOT NULL,
  assessment_id uuid NOT NULL DEFAULT gen_random_uuid(),
  model_version_id uuid NOT NULL,
  baseline_observation_id uuid NOT NULL,
  current_observation_id uuid NOT NULL,
  intervention_id uuid,
  variable_code text NOT NULL CHECK (variable_code ~ '^[a-z][a-z0-9_.-]{1,63}$'),
  observed_direction text NOT NULL CHECK (observed_direction IN ('improving','deteriorating','stable','changed_unclassified','insufficient_data')),
  delta numeric(24,8),
  percent_change numeric(18,8),
  unit text NOT NULL CHECK (length(btrim(unit)) BETWEEN 1 AND 40),
  feedback_loop_code text,
  feedback_dynamics text NOT NULL DEFAULT 'unknown' CHECK (feedback_dynamics IN ('reinforcing','balancing','unknown')),
  feedback_valence text NOT NULL DEFAULT 'unknown' CHECK (feedback_valence IN ('beneficial','harmful','mixed','unknown')),
  feedback_evidence_status text NOT NULL DEFAULT 'hypothesis' CHECK (feedback_evidence_status IN ('direct_testimony','multiple_testimonies','documentary','corroborated','statistical','derived','hypothesis','contradicted')),
  intervention_effect_signal text NOT NULL DEFAULT 'not_attributed' CHECK (intervention_effect_signal IN ('favorable_signal','adverse_signal','no_material_change','inconclusive','not_attributed')),
  causal_attribution text NOT NULL DEFAULT 'not_established' CHECK (causal_attribution='not_established'),
  confidence text NOT NULL CHECK (confidence IN ('high','medium','low')),
  assessment_summary text NOT NULL CHECK (length(btrim(assessment_summary)) BETWEEN 1 AND 2000),
  assessment_json jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(assessment_json)='object'),
  assessed_by text NOT NULL,
  assessed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,location_id,problem_case_id,assessment_id),
  FOREIGN KEY (tenant_id,location_id,problem_case_id,model_version_id)
    REFERENCES public.nodaltra_problem_model_versions(tenant_id,location_id,problem_case_id,model_version_id),
  FOREIGN KEY (tenant_id,location_id,problem_case_id,baseline_observation_id)
    REFERENCES public.nodaltra_problem_observations(tenant_id,location_id,problem_case_id,observation_id),
  FOREIGN KEY (tenant_id,location_id,problem_case_id,current_observation_id)
    REFERENCES public.nodaltra_problem_observations(tenant_id,location_id,problem_case_id,observation_id),
  FOREIGN KEY (tenant_id,location_id,problem_case_id,intervention_id)
    REFERENCES public.nodaltra_problem_interventions(tenant_id,location_id,problem_case_id,intervention_id),
  CHECK (baseline_observation_id<>current_observation_id)
);
CREATE INDEX IF NOT EXISTS nodaltra_problem_evolution_recent
  ON public.nodaltra_problem_evolution_assessments(tenant_id,location_id,problem_case_id,assessed_at DESC);

CREATE TABLE IF NOT EXISTS public.nodaltra_problem_intervention_tasks (
  tenant_id text NOT NULL, location_id text NOT NULL, problem_case_id uuid NOT NULL,
  intervention_id uuid NOT NULL, task_id uuid NOT NULL DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 180),
  description text NOT NULL CHECK (length(btrim(description)) BETWEEN 1 AND 2000),
  assigned_to text, due_at timestamptz,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','in_progress','blocked','completed','cancelled')),
  blocked_reason text CHECK (blocked_reason IS NULL OR length(blocked_reason)<=1000),
  completion_note text CHECK (completion_note IS NULL OR length(completion_note)<=2000),
  created_by text NOT NULL, updated_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,location_id,problem_case_id,intervention_id,task_id),
  FOREIGN KEY (tenant_id,location_id,problem_case_id,intervention_id)
    REFERENCES public.nodaltra_problem_interventions(tenant_id,location_id,problem_case_id,intervention_id),
  CHECK (status<>'blocked' OR blocked_reason IS NOT NULL),
  CHECK (status<>'completed' OR completion_note IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS nodaltra_problem_intervention_tasks_board
  ON public.nodaltra_problem_intervention_tasks(tenant_id,location_id,problem_case_id,intervention_id,status,due_at);

CREATE TABLE IF NOT EXISTS public.nodaltra_problem_intervention_task_events (
  tenant_id text NOT NULL, location_id text NOT NULL, problem_case_id uuid NOT NULL,
  intervention_id uuid NOT NULL, task_id uuid NOT NULL,
  task_event_id uuid NOT NULL DEFAULT gen_random_uuid(),
  event_sequence bigint NOT NULL CHECK (event_sequence>0),
  event_type text NOT NULL CHECK (event_type IN ('created','started','blocked','completed','cancelled','reopened')),
  actor_id text NOT NULL, summary text NOT NULL CHECK (length(btrim(summary)) BETWEEN 1 AND 500),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata)='object'),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,location_id,task_event_id),
  UNIQUE (tenant_id,location_id,task_id,event_sequence),
  FOREIGN KEY (tenant_id,location_id,problem_case_id,intervention_id,task_id)
    REFERENCES public.nodaltra_problem_intervention_tasks(tenant_id,location_id,problem_case_id,intervention_id,task_id)
);
CREATE INDEX IF NOT EXISTS nodaltra_problem_intervention_task_events_timeline
  ON public.nodaltra_problem_intervention_task_events(tenant_id,location_id,task_id,event_sequence);

CREATE OR REPLACE FUNCTION public.nodaltra_guard_problem_task_update()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public
AS $problem_task_guard$
DECLARE actor text;
BEGIN
  actor:=NULLIF(current_setting('app.user_id',true),'');
  IF actor IS NULL OR NEW.updated_by IS DISTINCT FROM actor THEN
    RAISE EXCEPTION 'Task updates must be attributed to the authenticated actor' USING ERRCODE='42501';
  END IF;
  IF ROW(NEW.tenant_id,NEW.location_id,NEW.problem_case_id,NEW.intervention_id,NEW.task_id,NEW.title,NEW.description,NEW.assigned_to,NEW.due_at,NEW.created_by,NEW.created_at)
     IS DISTINCT FROM
     ROW(OLD.tenant_id,OLD.location_id,OLD.problem_case_id,OLD.intervention_id,OLD.task_id,OLD.title,OLD.description,OLD.assigned_to,OLD.due_at,OLD.created_by,OLD.created_at) THEN
    RAISE EXCEPTION 'Task definition is immutable; create a new task to change its terms' USING ERRCODE='55000';
  END IF;
  IF NEW.status IS NOT DISTINCT FROM OLD.status AND
     ROW(NEW.blocked_reason,NEW.completion_note) IS DISTINCT FROM ROW(OLD.blocked_reason,OLD.completion_note) THEN
    RAISE EXCEPTION 'Task outcome metadata may change only during a state transition' USING ERRCODE='55000';
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NOT (
      (OLD.status='pending' AND NEW.status IN ('in_progress','blocked','cancelled')) OR
      (OLD.status='in_progress' AND NEW.status IN ('blocked','completed','cancelled')) OR
      (OLD.status='blocked' AND NEW.status IN ('pending','cancelled'))
    ) THEN
      RAISE EXCEPTION 'Invalid task state transition' USING ERRCODE='23514';
    END IF;
    IF NEW.status='blocked' AND NEW.blocked_reason IS NULL THEN
      RAISE EXCEPTION 'A blocked task requires a reason' USING ERRCODE='23514';
    END IF;
    IF NEW.status<>'blocked' AND NEW.blocked_reason IS DISTINCT FROM OLD.blocked_reason THEN
      RAISE EXCEPTION 'Blocked reason can only be recorded when a task is blocked' USING ERRCODE='55000';
    END IF;
    IF NEW.status='completed' AND NEW.completion_note IS NULL THEN
      RAISE EXCEPTION 'A completed task requires an outcome note' USING ERRCODE='23514';
    END IF;
    IF NEW.status<>'completed' AND NEW.completion_note IS DISTINCT FROM OLD.completion_note THEN
      RAISE EXCEPTION 'Completion evidence can only be recorded when a task is completed' USING ERRCODE='55000';
    END IF;
  END IF;
  NEW.updated_at:=now();
  RETURN NEW;
END;
$problem_task_guard$;
DROP TRIGGER IF EXISTS nodaltra_problem_intervention_tasks_guard ON public.nodaltra_problem_intervention_tasks;
CREATE TRIGGER nodaltra_problem_intervention_tasks_guard BEFORE UPDATE ON public.nodaltra_problem_intervention_tasks
  FOR EACH ROW EXECUTE FUNCTION public.nodaltra_guard_problem_task_update();

CREATE OR REPLACE FUNCTION public.nodaltra_capture_problem_task_event()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public
AS $problem_task_event$
DECLARE next_sequence bigint; case_sequence bigint; case_type text; case_outcome text;
BEGIN
  SELECT COALESCE(MAX(event_sequence),0)+1 INTO next_sequence
    FROM public.nodaltra_problem_intervention_task_events
    WHERE tenant_id=NEW.tenant_id AND location_id=NEW.location_id AND task_id=NEW.task_id;
  INSERT INTO public.nodaltra_problem_intervention_task_events(
    tenant_id,location_id,problem_case_id,intervention_id,task_id,event_sequence,event_type,actor_id,summary,metadata
  ) VALUES (
    NEW.tenant_id,NEW.location_id,NEW.problem_case_id,NEW.intervention_id,NEW.task_id,next_sequence,
    CASE WHEN TG_OP='INSERT' THEN 'created' WHEN NEW.status='in_progress' THEN 'started' WHEN NEW.status='pending' THEN 'reopened' ELSE NEW.status END,
    COALESCE(NULLIF(current_setting('app.user_id',true),''),NEW.updated_by),
    CASE WHEN TG_OP='INSERT' THEN 'Tarea creada.' ELSE 'Estado de tarea: '||NEW.status||'.' END,
    jsonb_build_object('status',NEW.status,'assignedTo',NEW.assigned_to,'dueAt',NEW.due_at)
  );
  PERFORM 1 FROM public.nodaltra_problem_cases
    WHERE tenant_id=NEW.tenant_id AND location_id=NEW.location_id AND problem_case_id=NEW.problem_case_id FOR UPDATE;
  SELECT COALESCE(MAX(event_sequence),0)+1 INTO case_sequence
    FROM public.nodaltra_problem_case_events
    WHERE tenant_id=NEW.tenant_id AND location_id=NEW.location_id AND problem_case_id=NEW.problem_case_id;
  case_type:=CASE WHEN TG_OP='INSERT' THEN 'task_created' ELSE 'task_status_changed' END;
  case_outcome:=CASE NEW.status WHEN 'completed' THEN 'succeeded' WHEN 'blocked' THEN 'blocked'
                    WHEN 'cancelled' THEN 'skipped' ELSE 'waiting' END;
  INSERT INTO public.nodaltra_problem_case_events(
    tenant_id,location_id,problem_case_id,event_sequence,event_type,outcome,actor_id,event_summary,metadata
  ) VALUES(
    NEW.tenant_id,NEW.location_id,NEW.problem_case_id,case_sequence,case_type,case_outcome,
    COALESCE(NULLIF(current_setting('app.user_id',true),''),NEW.updated_by),
    CASE WHEN TG_OP='INSERT' THEN 'Se creó una tarea: '||NEW.title ELSE 'Se actualizó la tarea: '||NEW.title END,
    jsonb_build_object('taskId',NEW.task_id,'interventionId',NEW.intervention_id,'status',NEW.status)
  );
  RETURN NEW;
END;
$problem_task_event$;
DROP TRIGGER IF EXISTS nodaltra_problem_intervention_task_capture ON public.nodaltra_problem_intervention_tasks;
CREATE TRIGGER nodaltra_problem_intervention_task_capture AFTER INSERT OR UPDATE OF status ON public.nodaltra_problem_intervention_tasks
  FOR EACH ROW EXECUTE FUNCTION public.nodaltra_capture_problem_task_event();

-- All records are tenant/location scoped. FORCE RLS also applies to the runtime table owner.
DO $problem_rls$
DECLARE table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'nodaltra_problem_cases',
    'nodaltra_problem_model_versions',
    'nodaltra_problem_case_events',
    'nodaltra_problem_observations',
    'nodaltra_problem_interventions',
    'nodaltra_problem_intervention_events',
    'nodaltra_problem_evolution_assessments',
    'nodaltra_problem_intervention_tasks','nodaltra_problem_intervention_task_events'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',table_name);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY',table_name);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I',table_name||'_scope',table_name);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I USING (tenant_id=current_setting(''app.tenant_id'',true) AND location_id=current_setting(''app.location_id'',true)) WITH CHECK (tenant_id=current_setting(''app.tenant_id'',true) AND location_id=current_setting(''app.location_id'',true))',
      table_name||'_scope',table_name
    );
  END LOOP;
END;
$problem_rls$;

CREATE OR REPLACE FUNCTION public.nodaltra_reject_problem_append_only_mutation()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public
AS $problem_append_only$
BEGIN
  RAISE EXCEPTION '% is append-only',TG_TABLE_NAME USING ERRCODE='55000';
END;
$problem_append_only$;

DO $problem_append_only_triggers$
DECLARE table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'nodaltra_problem_model_versions',
    'nodaltra_problem_case_events',
    'nodaltra_problem_observations',
    'nodaltra_problem_intervention_events',
    'nodaltra_problem_evolution_assessments','nodaltra_problem_intervention_task_events'
  ] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON public.%I',table_name||'_immutable',table_name);
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.nodaltra_reject_problem_append_only_mutation()',table_name||'_immutable',table_name);
  END LOOP;
END;
$problem_append_only_triggers$;

CREATE OR REPLACE FUNCTION public.nodaltra_guard_problem_intervention_update()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public
AS $problem_intervention_guard$
DECLARE actor text;
BEGIN
  actor:=NULLIF(current_setting('app.user_id',true),'');
  IF actor IS NULL OR NEW.updated_by IS DISTINCT FROM actor THEN
    RAISE EXCEPTION 'Intervention updates must be attributed to the authenticated actor' USING ERRCODE='42501';
  END IF;
  IF ROW(NEW.tenant_id,NEW.location_id,NEW.problem_case_id,NEW.intervention_id,NEW.model_version_id,
         NEW.title,NEW.intervention_type,NEW.proposed_mechanism,NEW.expected_effect,NEW.risk_notes,NEW.created_by,NEW.created_at)
     IS DISTINCT FROM
     ROW(OLD.tenant_id,OLD.location_id,OLD.problem_case_id,OLD.intervention_id,OLD.model_version_id,
         OLD.title,OLD.intervention_type,OLD.proposed_mechanism,OLD.expected_effect,OLD.risk_notes,OLD.created_by,OLD.created_at) THEN
    RAISE EXCEPTION 'Intervention proposal is immutable; create a new proposal to change its terms' USING ERRCODE='55000';
  END IF;
  IF NEW.status IS NOT DISTINCT FROM OLD.status AND
     ROW(NEW.approved_by,NEW.approved_at,NEW.blocked_reason,NEW.completion_observation_id)
       IS DISTINCT FROM
     ROW(OLD.approved_by,OLD.approved_at,OLD.blocked_reason,OLD.completion_observation_id) THEN
    RAISE EXCEPTION 'Intervention lifecycle metadata may change only during a valid state transition' USING ERRCODE='55000';
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NOT (
      (OLD.status='proposed' AND NEW.status IN ('approved','blocked','cancelled')) OR
      (OLD.status='approved' AND NEW.status IN ('in_progress','blocked','cancelled')) OR
      (OLD.status='in_progress' AND NEW.status IN ('completed','blocked','cancelled')) OR
      (OLD.status='blocked' AND NEW.status='cancelled')
    ) THEN
      RAISE EXCEPTION 'Invalid intervention state transition' USING ERRCODE='23514';
    END IF;
    IF NEW.status='approved' AND (NEW.approved_by IS DISTINCT FROM actor OR actor=OLD.created_by OR NEW.approved_at IS NULL) THEN
      RAISE EXCEPTION 'A different authenticated actor must approve the intervention' USING ERRCODE='42501';
    END IF;
    IF NEW.status<>'approved' AND
       (NEW.approved_by IS DISTINCT FROM OLD.approved_by OR NEW.approved_at IS DISTINCT FROM OLD.approved_at) THEN
      RAISE EXCEPTION 'Approval attribution cannot be replaced' USING ERRCODE='55000';
    END IF;
    IF NEW.status='blocked' AND NEW.blocked_reason IS NULL THEN
      RAISE EXCEPTION 'A blocked intervention requires a reason' USING ERRCODE='23514';
    END IF;
    IF NEW.status<>'blocked' AND NEW.blocked_reason IS DISTINCT FROM OLD.blocked_reason THEN
      RAISE EXCEPTION 'Blocked reason can only be recorded when an intervention is blocked' USING ERRCODE='55000';
    END IF;
    IF NEW.status='completed' AND NEW.completion_observation_id IS NULL THEN
      RAISE EXCEPTION 'A completed intervention requires an outcome observation' USING ERRCODE='23514';
    END IF;
    IF NEW.status<>'completed' AND NEW.completion_observation_id IS DISTINCT FROM OLD.completion_observation_id THEN
      RAISE EXCEPTION 'Outcome evidence can only be linked when an intervention is completed' USING ERRCODE='55000';
    END IF;
  END IF;
  NEW.updated_at:=now();
  RETURN NEW;
END;
$problem_intervention_guard$;
DROP TRIGGER IF EXISTS nodaltra_problem_interventions_guard ON public.nodaltra_problem_interventions;
CREATE TRIGGER nodaltra_problem_interventions_guard
  BEFORE UPDATE ON public.nodaltra_problem_interventions
  FOR EACH ROW EXECUTE FUNCTION public.nodaltra_guard_problem_intervention_update();

-- Every real problem lifecycle event is projected into the existing, privacy-safe process explorer.
CREATE OR REPLACE FUNCTION public.nodaltra_capture_problem_resolution_flow_event()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public
AS $problem_flow$
DECLARE
  flow_outcome text;
BEGIN
  flow_outcome:=NEW.outcome;
  INSERT INTO public.nodaltra_flow_events(
    tenant_id,location_id,event_id,flow_run_id,source_system,flow_key,stage_key,
    outcome,sequence,occurred_at,actor_id,source_event_id
  ) VALUES (
    NEW.tenant_id,NEW.location_id,gen_random_uuid(),
    public.nodaltra_resolve_flow_run_ref(NEW.tenant_id,NEW.location_id,'nodaltra-core','problem_resolution',NEW.problem_case_id::text),
    'nodaltra-core','problem_resolution',NEW.event_type,flow_outcome,NEW.event_sequence,
    NEW.occurred_at,NEW.actor_id,NEW.problem_event_id
  );
  RETURN NEW;
END;
$problem_flow$;
DROP TRIGGER IF EXISTS nodaltra_problem_case_flow_projection ON public.nodaltra_problem_case_events;
CREATE TRIGGER nodaltra_problem_case_flow_projection
  AFTER INSERT ON public.nodaltra_problem_case_events
  FOR EACH ROW EXECUTE FUNCTION public.nodaltra_capture_problem_resolution_flow_event();

COMMIT;
