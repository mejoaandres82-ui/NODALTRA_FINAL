-- NODALTRA security hardening: pin internal trigger functions to an empty search path.
-- These functions remain SECURITY INVOKER. Their ownership, trigger bindings,
-- execution grants, RLS policies and business behavior are unchanged.
--
-- Supabase recommends search_path = '' so all application objects must be
-- schema-qualified and session-controlled schemas cannot shadow identifiers.
ALTER FUNCTION public.nodaltra_reject_business_model_revision_mutation()
  SET search_path = '';

ALTER FUNCTION public.nodaltra_agro_cost_entry_identity_guard()
  SET search_path = '';

ALTER FUNCTION public.nodaltra_agro_cost_review_identity_guard()
  SET search_path = '';

ALTER FUNCTION public.nodaltra_agro_cost_reject_mutation()
  SET search_path = '';
