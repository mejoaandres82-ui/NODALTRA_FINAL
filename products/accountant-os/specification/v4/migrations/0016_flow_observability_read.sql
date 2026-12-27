-- Random, append-only pseudonymous references for Accountant traceability.
-- Source event IDs and trace IDs remain inside the Accountant database.
BEGIN;

CREATE TABLE IF NOT EXISTS security.flow_run_refs (
  organization_id uuid NOT NULL REFERENCES tenancy.organizations(id),
  trace_id uuid NOT NULL,
  flow_run_id uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(organization_id,trace_id),
  UNIQUE(organization_id,flow_run_id)
);

CREATE TABLE IF NOT EXISTS security.flow_event_refs (
  organization_id uuid NOT NULL REFERENCES tenancy.organizations(id),
  source_event_id uuid NOT NULL,
  trace_id uuid NOT NULL,
  event_ref uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(organization_id,source_event_id),
  UNIQUE(organization_id,event_ref),
  FOREIGN KEY(organization_id,trace_id)
    REFERENCES security.flow_run_refs(organization_id,trace_id)
);

ALTER TABLE security.flow_run_refs ENABLE ROW LEVEL SECURITY;
ALTER TABLE security.flow_run_refs FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_flow_run_refs ON security.flow_run_refs;
CREATE POLICY tenant_flow_run_refs ON security.flow_run_refs
  USING(organization_id=platform.current_organization_id())
  WITH CHECK(organization_id=platform.current_organization_id());

ALTER TABLE security.flow_event_refs ENABLE ROW LEVEL SECURITY;
ALTER TABLE security.flow_event_refs FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_flow_event_refs ON security.flow_event_refs;
CREATE POLICY tenant_flow_event_refs ON security.flow_event_refs
  USING(organization_id=platform.current_organization_id())
  WITH CHECK(organization_id=platform.current_organization_id());

CREATE OR REPLACE FUNCTION security.prevent_flow_reference_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path=pg_catalog,security
AS $$
BEGIN
  RAISE EXCEPTION 'Flow reference mappings are append-only' USING ERRCODE='55000';
END $$;

DROP TRIGGER IF EXISTS flow_run_refs_immutable ON security.flow_run_refs;
CREATE TRIGGER flow_run_refs_immutable
  BEFORE UPDATE OR DELETE ON security.flow_run_refs
  FOR EACH ROW EXECUTE FUNCTION security.prevent_flow_reference_mutation();

DROP TRIGGER IF EXISTS flow_event_refs_immutable ON security.flow_event_refs;
CREATE TRIGGER flow_event_refs_immutable
  BEFORE UPDATE OR DELETE ON security.flow_event_refs
  FOR EACH ROW EXECUTE FUNCTION security.prevent_flow_reference_mutation();

CREATE OR REPLACE FUNCTION security.capture_flow_event_reference()
RETURNS trigger
LANGUAGE plpgsql
SET search_path=pg_catalog,security
AS $$
DECLARE v_previous_org text;
BEGIN
  IF NEW.organization_id IS NULL OR NEW.trace_id IS NULL THEN RETURN NEW; END IF;
  v_previous_org := current_setting('app.organization_id',true);
  PERFORM set_config('app.organization_id',NEW.organization_id::text,true);

  INSERT INTO security.flow_run_refs(organization_id,trace_id)
    VALUES(NEW.organization_id,NEW.trace_id)
    ON CONFLICT(organization_id,trace_id) DO NOTHING;

  INSERT INTO security.flow_event_refs(organization_id,source_event_id,trace_id)
    VALUES(NEW.organization_id,NEW.id,NEW.trace_id)
    ON CONFLICT(organization_id,source_event_id) DO NOTHING;

  PERFORM set_config('app.organization_id',COALESCE(v_previous_org,''),true);
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS security_event_flow_reference ON security.events;
CREATE TRIGGER security_event_flow_reference
  AFTER INSERT ON security.events
  FOR EACH ROW EXECUTE FUNCTION security.capture_flow_event_reference();

DO $$
DECLARE org record;
BEGIN
  FOR org IN
    SELECT DISTINCT organization_id
    FROM security.events
    WHERE organization_id IS NOT NULL AND trace_id IS NOT NULL
  LOOP
    PERFORM set_config('app.organization_id',org.organization_id::text,true);
    INSERT INTO security.flow_run_refs(organization_id,trace_id)
      SELECT DISTINCT organization_id,trace_id
      FROM security.events
      WHERE organization_id=org.organization_id AND trace_id IS NOT NULL
      ON CONFLICT(organization_id,trace_id) DO NOTHING;

    INSERT INTO security.flow_event_refs(organization_id,source_event_id,trace_id)
      SELECT e.organization_id,e.id,e.trace_id
      FROM security.events e
      WHERE e.organization_id=org.organization_id AND e.trace_id IS NOT NULL
      ON CONFLICT(organization_id,source_event_id) DO NOTHING;
  END LOOP;
END $$;

GRANT SELECT ON security.events TO nodaltra_api_runtime;
GRANT SELECT,INSERT ON security.flow_run_refs,security.flow_event_refs TO nodaltra_api_runtime,nodaltra_worker_runtime,nodaltra_schema_owner;
GRANT USAGE ON SCHEMA security TO nodaltra_api_runtime,nodaltra_worker_runtime,nodaltra_schema_owner;
GRANT EXECUTE ON FUNCTION security.capture_flow_event_reference() TO nodaltra_api_runtime,nodaltra_worker_runtime,nodaltra_schema_owner;

COMMIT;
