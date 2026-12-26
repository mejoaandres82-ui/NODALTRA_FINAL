-- NODALTRA Accounting OS — Day Zero source evidence may remain in customer-managed storage.
-- The reference ID is metadata only. Accountant OS never fetches or copies file bytes.
BEGIN;

ALTER TABLE onboarding.opening_balance_batches
  ADD COLUMN IF NOT EXISTS source_trial_balance_reference_id uuid;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname='fk_opening_balance_batches_external_reference'
      AND conrelid='onboarding.opening_balance_batches'::regclass
  ) THEN
    ALTER TABLE onboarding.opening_balance_batches
      ADD CONSTRAINT fk_opening_balance_batches_external_reference
      FOREIGN KEY (organization_id,source_trial_balance_reference_id)
      REFERENCES documents.external_references(organization_id,id);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS ix_opening_batch_external_reference
  ON onboarding.opening_balance_batches(organization_id,source_trial_balance_reference_id)
  WHERE source_trial_balance_reference_id IS NOT NULL;

GRANT INSERT (source_trial_balance_reference_id)
  ON onboarding.opening_balance_batches TO nodaltra_api_runtime;

COMMENT ON COLUMN onboarding.opening_balance_batches.source_trial_balance_reference_id IS
  'Reference to a customer-managed statement or trial-balance document. No file bytes or content hash are implied; staff must verify the reference and reconcile imported lines.';

COMMIT;
