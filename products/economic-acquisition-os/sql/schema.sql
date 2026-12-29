CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text UNIQUE NOT NULL,
  name text NOT NULL,
  city text NOT NULL DEFAULT 'Querétaro',
  state text NOT NULL DEFAULT 'Querétaro',
  country text NOT NULL DEFAULT 'MX',
  target_count integer NOT NULL DEFAULT 1000 CHECK (target_count > 0),
  segments text[] NOT NULL DEFAULT ARRAY['producers','buyers','suppliers','allies'] CONSTRAINT campaigns_active_nodaltra_segments_check CHECK (segments <@ ARRAY['producers','buyers','suppliers','allies']::text[]),
  status text NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  segment text NOT NULL CONSTRAINT organizations_active_nodaltra_segments_check CHECK (segment IN ('producers','buyers','suppliers','allies')),
  city text NOT NULL DEFAULT 'Querétaro',
  state text NOT NULL DEFAULT 'Querétaro',
  country text NOT NULL DEFAULT 'MX',
  website text,
  instagram_handle text,
  public_email text,
  public_phone text,
  place_id text UNIQUE,
  source text NOT NULL DEFAULT 'operator',
  source_url text,
  source_checked_at timestamptz,
  verification_status text NOT NULL DEFAULT 'unverified' CHECK (verification_status IN ('unverified','needs_review','verified','rejected')),
  relationship_status text NOT NULL DEFAULT 'new' CHECK (relationship_status IN ('new','researching','qualified','demo_invited','interested','affiliated','customer','partner','not_a_fit','do_not_contact')),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS screenings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  model text NOT NULL,
  score integer NOT NULL CHECK (score BETWEEN 0 AND 100),
  fit_label text NOT NULL,
  rationale text NOT NULL,
  evidence jsonb NOT NULL DEFAULT '[]'::jsonb,
  missing_information jsonb NOT NULL DEFAULT '[]'::jsonb,
  confidence numeric(4,3) NOT NULL DEFAULT 0.5,
  human_review_required boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS activities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  kind text NOT NULL,
  body text NOT NULL,
  actor text NOT NULL DEFAULT 'system',
  occurred_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS discovery_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid REFERENCES campaigns(id),
  provider text NOT NULL,
  query text NOT NULL,
  segment text NOT NULL CONSTRAINT discovery_runs_active_nodaltra_segments_check CHECK (segment IN ('producers','buyers','suppliers','allies')),
  status text NOT NULL DEFAULT 'started',
  result_count integer NOT NULL DEFAULT 0,
  error text,
  created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO campaigns (slug, name, target_count)
VALUES ('queretaro-1000', 'Querétaro Market Discovery — 1,000 organizations', 1000)
ON CONFLICT (slug) DO NOTHING;

UPDATE campaigns
SET segments = ARRAY['producers','buyers','suppliers','allies']::text[]
WHERE slug='queretaro-1000';

CREATE INDEX IF NOT EXISTS organizations_segment_idx ON organizations(segment);
CREATE INDEX IF NOT EXISTS organizations_status_idx ON organizations(relationship_status);
CREATE INDEX IF NOT EXISTS screenings_org_idx ON screenings(organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS activities_org_idx ON activities(organization_id, occurred_at DESC);

CREATE TABLE IF NOT EXISTS automation_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  task_type text NOT NULL CHECK (task_type IN ('verify_record','prepare_demo','follow_up','onboarding')),
  title text NOT NULL,
  due_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'pending_review' CHECK (status IN ('pending_review','completed','cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);
CREATE INDEX IF NOT EXISTS automation_tasks_due_idx ON automation_tasks(status,due_at);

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
