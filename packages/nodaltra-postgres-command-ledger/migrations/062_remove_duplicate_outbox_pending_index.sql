-- Remove the older duplicate outbox index created in migration 001.
-- Migration 004 created nodaltra_outbox_claimable with the same key columns
-- and predicate. Keep claimable; PostgreSQL automatically selects indexes,
-- so no application query depends on the legacy index name.
DROP INDEX IF EXISTS public.nodaltra_outbox_pending;
