-- Enforce the active NODALTRA scope at the database boundary.
-- Fail closed rather than silently converting any pre-existing business profile.
DO $nodaltra_scope_preflight$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.nodaltra_business_model_profiles p
    WHERE p.industry_code NOT IN (
      'supplier_distributor','producer_manufacturer','hybrid_food_network',
      'crop_producer','livestock_producer','mixed_agro_producer',
      'cooperative_aggregator','packing_processor','wholesale_buyer',
      'food_processor','agro_input_supplier','logistics_operator','cold_storage_operator'
    )
    OR (p.profile_json->'enabledModules') ?| ARRAY[
      'orders_basic','kitchen_kds','inventory_ingredient_ledger'
    ]::text[]
  ) THEN
    RAISE EXCEPTION 'NODALTRA scope migration blocked: existing profiles require explicit review; no tenant was changed';
  END IF;
END;
$nodaltra_scope_preflight$;

ALTER TABLE public.nodaltra_business_model_profiles
  DROP CONSTRAINT IF EXISTS nodaltra_business_model_profiles_industry_code_check;
ALTER TABLE public.nodaltra_business_model_profiles
  ADD CONSTRAINT nodaltra_business_model_profiles_industry_code_check
  CHECK (industry_code IN (
    'supplier_distributor','producer_manufacturer','hybrid_food_network',
    'crop_producer','livestock_producer','mixed_agro_producer',
    'cooperative_aggregator','packing_processor','wholesale_buyer',
    'food_processor','agro_input_supplier','logistics_operator','cold_storage_operator'
  ));

ALTER TABLE public.nodaltra_business_model_profiles
  DROP CONSTRAINT IF EXISTS nodaltra_business_model_profiles_enabled_modules_scope_check;
ALTER TABLE public.nodaltra_business_model_profiles
  ADD CONSTRAINT nodaltra_business_model_profiles_enabled_modules_scope_check
  CHECK (NOT ((profile_json->'enabledModules') ?| ARRAY[
    'orders_basic','kitchen_kds','inventory_ingredient_ledger'
  ]::text[]));
