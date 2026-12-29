-- Read-only process observability for the single authenticated admin workspace.
-- Restaurant-segment records are intentionally excluded from the NODALTRA process map.
CREATE SEQUENCE IF NOT EXISTS economic_acquisition_flow_sequence;
CREATE TABLE IF NOT EXISTS flow_events (
  event_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  flow_run_id uuid NOT NULL,
  source_system text NOT NULL DEFAULT 'economic-acquisition' CHECK(source_system='economic-acquisition'),
  flow_key text NOT NULL CHECK(flow_key ~ '^[a-z][a-z0-9_.-]{1,79}$'),
  stage_key text NOT NULL CHECK(stage_key ~ '^[a-z][a-z0-9_.-]{1,119}$'),
  outcome text NOT NULL CHECK(outcome IN ('succeeded','waiting','review_required','rejected','failed','blocked','skipped')),
  sequence bigint NOT NULL DEFAULT nextval('economic_acquisition_flow_sequence'),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS flow_events_recent_idx ON flow_events(occurred_at DESC,sequence DESC);
CREATE INDEX IF NOT EXISTS flow_events_run_order_idx ON flow_events(flow_run_id,sequence,occurred_at);

CREATE TABLE IF NOT EXISTS flow_run_refs (
  source_kind text NOT NULL CHECK(source_kind IN ('lead','discovery')),
  source_ref uuid NOT NULL,
  flow_run_id uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(source_kind,source_ref),
  UNIQUE(flow_run_id)
);
CREATE OR REPLACE FUNCTION resolve_acquisition_flow_run(p_kind text,p_source_ref uuid)
RETURNS uuid
LANGUAGE plpgsql
AS $$
DECLARE resolved uuid;
BEGIN
  INSERT INTO flow_run_refs(source_kind,source_ref)
    VALUES(p_kind,p_source_ref)
    ON CONFLICT(source_kind,source_ref) DO NOTHING;
  SELECT flow_run_id INTO resolved FROM flow_run_refs
    WHERE source_kind=p_kind AND source_ref=p_source_ref;
  RETURN resolved;
END;
$$;

CREATE OR REPLACE FUNCTION record_economic_acquisition_flow_event()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_run uuid;
  v_key text;
  v_stage text;
  v_outcome text;
  v_segment text;
BEGIN
  IF TG_TABLE_NAME='organizations' THEN
    IF NEW.segment='restaurants' THEN RETURN NEW; END IF;
    v_run := resolve_acquisition_flow_run('lead',NEW.id);
    v_key := 'lead_qualification';
    IF TG_OP='INSERT' THEN
      v_stage := 'organization_created';
      v_outcome := 'review_required';
    ELSIF NEW.verification_status IS DISTINCT FROM OLD.verification_status THEN
      v_stage := 'verification_'||NEW.verification_status;
      v_outcome := CASE NEW.verification_status WHEN 'verified' THEN 'succeeded' WHEN 'rejected' THEN 'rejected' ELSE 'review_required' END;
    ELSIF NEW.relationship_status IS DISTINCT FROM OLD.relationship_status THEN
      v_stage := 'relationship_'||NEW.relationship_status;
      v_outcome := CASE WHEN NEW.relationship_status IN ('not_a_fit','do_not_contact') THEN 'blocked'
                        WHEN NEW.relationship_status IN ('affiliated','customer','partner') THEN 'succeeded'
                        ELSE 'waiting' END;
    ELSE
      RETURN NEW;
    END IF;
  ELSIF TG_TABLE_NAME='screenings' THEN
    SELECT segment INTO v_segment FROM organizations WHERE id=NEW.organization_id;
    IF v_segment IS NULL OR v_segment='restaurants' THEN RETURN NEW; END IF;
    v_run := resolve_acquisition_flow_run('lead',NEW.organization_id);
    v_key := 'lead_qualification';
    v_stage := 'ai_screening_completed';
    v_outcome := 'review_required';
  ELSIF TG_TABLE_NAME='automation_tasks' THEN
    IF TG_OP='UPDATE' AND NEW.status IS NOT DISTINCT FROM OLD.status THEN RETURN NEW; END IF;
    SELECT segment INTO v_segment FROM organizations WHERE id=NEW.organization_id;
    IF v_segment IS NULL OR v_segment='restaurants' THEN RETURN NEW; END IF;
    v_run := resolve_acquisition_flow_run('lead',NEW.organization_id);
    v_key := 'lead_qualification';
    v_stage := CASE WHEN NEW.status='completed' THEN 'task_completed'
                    WHEN NEW.status='cancelled' THEN 'task_cancelled'
                    ELSE 'task_requested' END;
    v_outcome := CASE NEW.status WHEN 'completed' THEN 'succeeded' WHEN 'cancelled' THEN 'skipped' ELSE 'waiting' END;
  ELSIF TG_TABLE_NAME='discovery_runs' THEN
    IF TG_OP='UPDATE' AND NEW.status IS NOT DISTINCT FROM OLD.status THEN RETURN NEW; END IF;
    IF NEW.segment='restaurants' THEN RETURN NEW; END IF;
    v_run := resolve_acquisition_flow_run('discovery',NEW.id);
    v_key := 'market_discovery';
    v_stage := 'discovery_'||NEW.status;
    v_outcome := CASE NEW.status WHEN 'completed' THEN 'succeeded' WHEN 'failed' THEN 'failed' ELSE 'waiting' END;
  ELSE
    RETURN NEW;
  END IF;

  INSERT INTO flow_events(flow_run_id,flow_key,stage_key,outcome,occurred_at)
  VALUES(v_run,v_key,v_stage,v_outcome,now());
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS economic_acquisition_flow_organization ON organizations;
CREATE TRIGGER economic_acquisition_flow_organization
AFTER INSERT OR UPDATE ON organizations
FOR EACH ROW EXECUTE FUNCTION record_economic_acquisition_flow_event();

DROP TRIGGER IF EXISTS economic_acquisition_flow_screening ON screenings;
CREATE TRIGGER economic_acquisition_flow_screening
AFTER INSERT ON screenings
FOR EACH ROW EXECUTE FUNCTION record_economic_acquisition_flow_event();

DROP TRIGGER IF EXISTS economic_acquisition_flow_task ON automation_tasks;
CREATE TRIGGER economic_acquisition_flow_task
AFTER INSERT OR UPDATE ON automation_tasks
FOR EACH ROW EXECUTE FUNCTION record_economic_acquisition_flow_event();

DROP TRIGGER IF EXISTS economic_acquisition_flow_discovery ON discovery_runs;
CREATE TRIGGER economic_acquisition_flow_discovery
AFTER INSERT OR UPDATE ON discovery_runs
FOR EACH ROW EXECUTE FUNCTION record_economic_acquisition_flow_event();
