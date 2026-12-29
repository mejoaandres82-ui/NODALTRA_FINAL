-- Active NODALTRA acquisition segments. Legacy restaurant rows remain preserved.
-- NOT VALID skips existing rows, but the check applies to all new/updated records.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'organizations'::regclass
      AND conname = 'organizations_active_nodaltra_segments_check'
  ) THEN
    ALTER TABLE organizations
      ADD CONSTRAINT organizations_active_nodaltra_segments_check
      CHECK (segment IN ('producers','buyers','suppliers','allies')) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'discovery_runs'::regclass
      AND conname = 'discovery_runs_active_nodaltra_segments_check'
  ) THEN
    ALTER TABLE discovery_runs
      ADD CONSTRAINT discovery_runs_active_nodaltra_segments_check
      CHECK (segment IN ('producers','buyers','suppliers','allies')) NOT VALID;
  END IF;
END;
$$;

ALTER TABLE campaigns
  ALTER COLUMN segments SET DEFAULT ARRAY['producers','buyers','suppliers','allies']::text[];

UPDATE campaigns
SET segments = ARRAY['producers','buyers','suppliers','allies']::text[]
WHERE slug='queretaro-1000';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'campaigns'::regclass
      AND conname = 'campaigns_active_nodaltra_segments_check'
  ) THEN
    ALTER TABLE campaigns
      ADD CONSTRAINT campaigns_active_nodaltra_segments_check
      CHECK (segments <@ ARRAY['producers','buyers','suppliers','allies']::text[]) NOT VALID;
  END IF;
END;
$$;
