-- Allow the INEGI official UMA authority as a controlled normative source host.
-- Arbitrary domains, ports, credentials and fragments remain forbidden.
BEGIN;

ALTER TABLE onboarding.requirement_rule_sources
  DROP CONSTRAINT IF EXISTS ck_requirement_rule_source_url;

ALTER TABLE onboarding.requirement_rule_sources
  ADD CONSTRAINT ck_requirement_rule_source_url CHECK (
    source_url ~* '^https://([a-z0-9-]+[.])*gob[.]mx(/[^[:space:]#]*)?$'
    OR source_url ~* '^https://(www[.])?inegi[.]org[.]mx(/[^[:space:]#]*)?$'
  );

COMMIT;
