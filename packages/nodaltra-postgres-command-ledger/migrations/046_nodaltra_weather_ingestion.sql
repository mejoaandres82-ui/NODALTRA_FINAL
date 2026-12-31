-- NODALTRA owner-authorized public weather ingestion v1.
-- This migration adds a narrowly-scoped system capability; it does not grant the
-- runtime general cross-tenant table access or an actor impersonation facility.
BEGIN;

-- Serialize baseline revision appends, source-slot claims and weather appends
-- over the same tenant/location/baseline advisory key.
CREATE OR REPLACE FUNCTION public.nodaltra_validate_operating_baseline_append()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,public
SET row_security=off
AS $
DECLARE
  previous_version integer;
  previous_status text;
  previous_owner uuid;
  current_actor text;
  consent_status text;
BEGIN
  current_actor := current_setting('app.user_id',true);
  IF current_actor IS NULL
    OR NEW.tenant_id IS DISTINCT FROM current_setting('app.tenant_id',true)
    OR NEW.location_id IS DISTINCT FROM current_setting('app.location_id',true)
    OR NEW.owner_actor_id::text IS DISTINCT FROM current_actor
    OR NEW.created_by::text IS DISTINCT FROM current_actor THEN
    RAISE EXCEPTION 'Operating baseline scope or owner does not match the authorized actor'
      USING ERRCODE='42501';
  END IF;

  PERFORM pg_advisory_xact_lock(
    hashtextextended(NEW.tenant_id || ':' || NEW.location_id || ':' || NEW.baseline_id,0)
  );

  SELECT version,status,owner_actor_id
    INTO previous_version,previous_status,previous_owner
  FROM public.nodaltra_operating_system_baselines
  WHERE tenant_id=NEW.tenant_id
    AND location_id=NEW.location_id
    AND baseline_id=NEW.baseline_id
  ORDER BY version DESC
  LIMIT 1;

  IF NEW.version IS DISTINCT FROM COALESCE(previous_version,0)+1 THEN
    RAISE EXCEPTION 'Operating baseline version must append exactly the next version'
      USING ERRCODE='23514';
  END IF;

  consent_status := NEW.baseline_json #>> '{monitoringConsent,status}';

  IF previous_version IS NULL THEN
    IF NEW.status <> 'owner_review_pending'
      OR consent_status <> 'not_granted'
      OR NEW.baseline_json->>'approvedAt' IS NOT NULL
      OR NEW.baseline_json->>'approvedByActorId' IS NOT NULL THEN
      RAISE EXCEPTION 'A new operating baseline must begin pending owner review without monitoring consent'
        USING ERRCODE='23514';
    END IF;
  ELSE
    IF previous_status IN ('suspended','retired')
      OR previous_owner IS DISTINCT FROM NEW.owner_actor_id THEN
      RAISE EXCEPTION 'A suspended, retired, or reassigned operating baseline cannot be reopened'
        USING ERRCODE='23514';
    END IF;

    IF NEW.status='owner_review_pending' THEN
      IF consent_status <> 'not_granted'
        OR NEW.baseline_json->>'approvedAt' IS NOT NULL
        OR NEW.baseline_json->>'approvedByActorId' IS NOT NULL THEN
        RAISE EXCEPTION 'A pending baseline version cannot carry monitoring consent or approval'
          USING ERRCODE='23514';
      END IF;
    ELSIF NEW.status='approved' THEN
      IF previous_status <> 'owner_review_pending'
        OR consent_status <> 'granted'
        OR NEW.baseline_json->>'approvedByActorId' IS DISTINCT FROM current_actor
        OR NEW.baseline_json #>> '{monitoringConsent,grantedByActorId}' IS DISTINCT FROM current_actor
        OR NEW.baseline_json->>'approvedAt' IS NULL
        OR NEW.baseline_json #>> '{monitoringConsent,grantedAt}' IS NULL
        OR jsonb_array_length(COALESCE(NEW.baseline_json #> '{monitoringConsent,purposeCodes}','[]'::jsonb))=0 THEN
        RAISE EXCEPTION 'Only the owner can approve a pending baseline and grant a non-empty monitoring purpose'
          USING ERRCODE='23514';
      END IF;
    ELSIF NEW.status='suspended' THEN
      IF previous_status NOT IN ('approved','monitoring')
        OR consent_status <> 'revoked'
        OR NEW.baseline_json #>> '{monitoringConsent,revokedAt}' IS NULL
        OR COALESCE(NEW.baseline_json #>> '{monitoringConsent,revocationReason}','')='' THEN
        RAISE EXCEPTION 'Only an active baseline can be suspended with an explicit revocation reason'
          USING ERRCODE='23514';
      END IF;
    ELSE
      RAISE EXCEPTION 'Unsupported operating baseline state transition'
        USING ERRCODE='23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$;

CREATE OR REPLACE FUNCTION public.nodaltra_weather_ingestion_targets()
RETURNS TABLE (
  tenant_id text,
  location_id text,
  baseline_id text,
  baseline_version integer,
  owner_actor_id uuid,
  weather_site jsonb,
  validation_baseline jsonb,
  last_nasa_ingested_at timestamptz,
  last_met_ingested_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path=pg_catalog,public
SET row_security=off
AS $$
  WITH current_baselines AS (
    SELECT DISTINCT ON (b.tenant_id,b.location_id,b.baseline_id)
      b.tenant_id,b.location_id,b.baseline_id,b.version,b.owner_actor_id,b.status,b.baseline_json
    FROM public.nodaltra_operating_system_baselines b
    ORDER BY b.tenant_id,b.location_id,b.baseline_id,b.version DESC
  )
  SELECT
    b.tenant_id,
    b.location_id,
    b.baseline_id,
    b.version,
    b.owner_actor_id,
    site.value AS weather_site,
    jsonb_build_object(
      'schemaVersion', b.baseline_json->'schemaVersion',
      'baselineId', b.baseline_json->'baselineId',
      'version', b.baseline_json->'version',
      'tenantId', b.baseline_json->'tenantId',
      'locationId', b.baseline_json->'locationId',
      'ownerActorId', b.baseline_json->'ownerActorId',
      'status', b.baseline_json->'status',
      'jurisdiction', b.baseline_json->'jurisdiction',
      'businessProfile', b.baseline_json->'businessProfile',
      'systems', (
        SELECT jsonb_agg(jsonb_build_object(
          'systemId', configured.value->>'systemId',
          'systemType', configured.value->>'systemType',
          'displayName', configured.value->>'displayName',
          'ownerRole', configured.value->>'ownerRole',
          'integrationMode', configured.value->>'integrationMode',
          'accessMode', configured.value->>'accessMode',
          'credentialReference', NULL,
          'sourceRefs', configured.value->'sourceRefs',
          'dataClasses', configured.value->'dataClasses',
          'criticality', configured.value->'criticality',
          'expectedIntervalMinutes', configured.value->'expectedIntervalMinutes',
          'connectionStatus', configured.value->>'connectionStatus'
        ) ORDER BY configured.value->>'systemId')
        FROM jsonb_array_elements(b.baseline_json->'systems') AS configured(value)
        WHERE configured.value->>'systemId' IN ('nodaltra_agro_production','nodaltra_public_meteorology')
      ),
      'pathways', (
        SELECT jsonb_agg(pathway.value ORDER BY pathway.value->>'pathwayId')
        FROM jsonb_array_elements(b.baseline_json->'pathways') AS pathway(value)
        WHERE pathway.value->>'pathwayId' IN ('crop_water_demand','meteorological_forecast_monitoring')
      ),
      'weatherSites', jsonb_build_array(site.value),
      'monitoringPolicy', b.baseline_json->'monitoringPolicy',
      'monitoringConsent', b.baseline_json->'monitoringConsent',
      'dataPolicy', b.baseline_json->'dataPolicy',
      'createdAt', b.baseline_json->'createdAt',
      'approvedAt', b.baseline_json->'approvedAt',
      'approvedByActorId', b.baseline_json->'approvedByActorId'
    ) AS validation_baseline,
    (
      SELECT max(o.recorded_at)
      FROM public.nodaltra_operational_monitoring_observations o
      WHERE o.tenant_id=b.tenant_id
        AND o.location_id=b.location_id
        AND o.baseline_id=b.baseline_id
        AND o.baseline_version=b.version
        AND o.system_id='nodaltra_public_meteorology'
        AND o.observation_json->>'sourceRef'='nasa_power_daily'
        AND o.observation_json->'evidenceRefs' @> jsonb_build_array('weather_site:' || (site.value->>'siteId'))
    ) AS last_nasa_ingested_at,
    (
      SELECT max(o.recorded_at)
      FROM public.nodaltra_operational_monitoring_observations o
      WHERE o.tenant_id=b.tenant_id
        AND o.location_id=b.location_id
        AND o.baseline_id=b.baseline_id
        AND o.baseline_version=b.version
        AND o.system_id='nodaltra_public_meteorology'
        AND o.observation_json->>'sourceRef'='met_norway_locationforecast'
        AND o.observation_json->'evidenceRefs' @> jsonb_build_array('weather_site:' || site.value->>'siteId')
    ) AS last_met_ingested_at
  FROM current_baselines b
  CROSS JOIN LATERAL jsonb_array_elements(COALESCE(b.baseline_json->'weatherSites','[]'::jsonb)) AS site(value)
  WHERE b.status IN ('approved','monitoring')
    AND b.baseline_json #>> '{monitoringConsent,status}'='granted'
    AND b.baseline_json #>> '{dataPolicy,modelTrainingAllowed}'='false'
    AND b.baseline_json #>> '{dataPolicy,crossTenantSharingAllowed}'='false'
    AND COALESCE(b.baseline_json #> '{dataPolicy,permittedPurposes}','[]'::jsonb) @> '["operational_monitoring"]'::jsonb
    AND COALESCE(b.baseline_json #> '{dataPolicy,permittedDataClasses}','[]'::jsonb) @> '["geospatial_location"]'::jsonb
    AND site.value->>'externalDisclosureAcknowledged'='true'
    AND site.value->>'confirmedByActorId'=b.owner_actor_id::text
    AND EXISTS (
      SELECT 1
      FROM jsonb_array_elements(b.baseline_json->'systems') AS configured(value)
      WHERE configured.value->>'systemId'='nodaltra_public_meteorology'
        AND configured.value->>'integrationMode'='public_api_read'
        AND configured.value->>'accessMode'='read_only'
        AND configured.value->>'connectionStatus' IN ('owner_confirmed','connected')
        AND configured.value->'dataClasses' @> '["geospatial_location"]'::jsonb
        AND configured.value->'sourceRefs' @> site.value->'providerIds'
    )
    AND EXISTS (
      SELECT 1 FROM jsonb_array_elements(b.baseline_json->'pathways') AS pathway(value)
      WHERE pathway.value->>'pathwayId'='crop_water_demand'
        AND pathway.value->'systemRefs' @> '["nodaltra_public_meteorology"]'::jsonb
    )
  ORDER BY b.tenant_id,b.location_id,b.baseline_id,site.value->>'siteId'
  LIMIT 500;
$$;

DROP FUNCTION IF EXISTS public.nodaltra_append_weather_observation(text,text,text,integer,text,jsonb);

CREATE OR REPLACE FUNCTION public.nodaltra_append_weather_observation(
  p_tenant_id text,
  p_location_id text,
  p_baseline_id text,
  p_baseline_version integer,
  p_source_ref text,
  p_observation jsonb
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,public
SET row_security=off
AS $
DECLARE
  current_baseline public.nodaltra_operating_system_baselines%ROWTYPE;
  site jsonb;
  system_config jsonb;
  pathway_id text;
  system_id text;
  observation_id text;
  observed_at timestamptz;
  recorded_at timestamptz;
  metric_item jsonb;
  metric_id text;
  metric_classification text;
  expected_source_metric text[];
  inserted_count integer;
  system_actor constant uuid := '00000000-0000-4000-8000-000000000046';
  expected_unit text;
BEGIN
  IF p_tenant_id IS NULL OR p_location_id IS NULL OR p_baseline_id IS NULL
    OR p_baseline_version IS NULL OR p_source_ref IS NULL
    OR p_source_ref NOT IN ('nasa_power_daily','met_norway_locationforecast')
    OR jsonb_typeof(p_observation) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Invalid weather observation envelope' USING ERRCODE='22023';
  END IF;

  -- Serialize against the exact same advisory key used by baseline version creation.
  PERFORM pg_advisory_xact_lock(
    hashtextextended(p_tenant_id || ':' || p_location_id || ':' || p_baseline_id,0)
  );

  SELECT * INTO current_baseline
  FROM public.nodaltra_operating_system_baselines b
  WHERE b.tenant_id=p_tenant_id
    AND b.location_id=p_location_id
    AND b.baseline_id=p_baseline_id
    AND b.version=p_baseline_version
    AND b.version=(
      SELECT max(latest.version)
      FROM public.nodaltra_operating_system_baselines latest
      WHERE latest.tenant_id=b.tenant_id
        AND latest.location_id=b.location_id
        AND latest.baseline_id=b.baseline_id
    )
    AND b.status IN ('approved','monitoring')
    AND b.baseline_json #>> '{monitoringConsent,status}'='granted'
    AND COALESCE(b.baseline_json #> '{monitoringConsent,purposeCodes}','[]'::jsonb) @> '["operational_monitoring"]'::jsonb
    AND COALESCE(b.baseline_json #> '{dataPolicy,permittedPurposes}','[]'::jsonb) @> '["operational_monitoring"]'::jsonb
    AND COALESCE(b.baseline_json #> '{dataPolicy,permittedDataClasses}','[]'::jsonb) @> '["geospatial_location"]'::jsonb;
  IF NOT FOUND THEN
    RETURN 'stale_target';
  END IF;

  system_id := p_observation->>'systemId';
  observation_id := p_observation->>'observationId';
  pathway_id := p_observation->>'pathwayId';
  IF system_id <> 'nodaltra_public_meteorology'
    OR p_observation->>'tenantId' IS DISTINCT FROM p_tenant_id
    OR p_observation->>'baselineId' IS DISTINCT FROM p_baseline_id
    OR (p_observation->>'baselineVersion')::integer IS DISTINCT FROM p_baseline_version
    OR p_observation->>'sourceRef' IS DISTINCT FROM p_source_ref
    OR observation_id !~ '^[a-z][a-z0-9_.-]{1,63}$'
    OR pathway_id NOT IN ('crop_water_demand','meteorological_forecast_monitoring')
    OR jsonb_typeof(p_observation->'metrics') IS DISTINCT FROM 'array'
    OR jsonb_array_length(p_observation->'metrics') NOT BETWEEN 1 AND 50 THEN
    RAISE EXCEPTION 'Weather observation is outside the strict identity, pathway or size contract'
      USING ERRCODE='22023';
  END IF;

  IF (p_source_ref='nasa_power_daily' AND (
        pathway_id <> 'crop_water_demand'
        OR p_observation->>'temporalKind' IS DISTINCT FROM 'modelled'
        OR p_observation->>'validAt' IS NULL
      ))
    OR (p_source_ref='met_norway_locationforecast' AND (
        pathway_id <> 'meteorological_forecast_monitoring'
        OR p_observation->>'temporalKind' IS DISTINCT FROM 'forecast'
        OR p_observation->>'validAt' IS NULL
      )) THEN
    RAISE EXCEPTION 'Weather temporal kind does not match the registered provider'
      USING ERRCODE='22023';
  END IF;

  observed_at := (p_observation->>'observedAt')::timestamptz;
  recorded_at := (p_observation->>'recordedAt')::timestamptz;
  IF observed_at IS NULL OR recorded_at IS NULL OR recorded_at < observed_at
    OR recorded_at > now() + interval '2 minutes' THEN
    RAISE EXCEPTION 'Weather source timestamps are invalid'
      USING ERRCODE='22023';
  END IF;

  SELECT configured.value INTO system_config
  FROM jsonb_array_elements(current_baseline.baseline_json->'systems') AS configured(value)
  WHERE configured.value->>'systemId'=system_id
    AND configured.value->>'integrationMode'='public_api_read'
    AND configured.value->>'accessMode'='read_only'
    AND configured.value->>'connectionStatus' IN ('owner_confirmed','connected')
    AND configured.value->'sourceRefs' @> jsonb_build_array(p_source_ref)
    AND configured.value->'dataClasses' @> '["geospatial_location"]'::jsonb;
  IF NOT FOUND THEN RETURN 'provider_not_authorized'; END IF;

  SELECT configured.value INTO site
  FROM jsonb_array_elements(current_baseline.baseline_json->'weatherSites') AS configured(value)
  WHERE configured.value->>'externalDisclosureAcknowledged'='true'
    AND configured.value->>'confirmedByActorId'=current_baseline.owner_actor_id::text
    AND configured.value->'providerIds' @> jsonb_build_array(p_source_ref)
    AND p_observation->'evidenceRefs' @> jsonb_build_array('weather_site:' || (configured.value->>'siteId'))
    AND p_observation->'evidenceRefs' @> jsonb_build_array('source:' || p_source_ref);
  IF NOT FOUND THEN RETURN 'provider_not_authorized'; END IF;

  IF NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(current_baseline.baseline_json->'pathways') AS pathway(value)
    WHERE pathway.value->>'pathwayId'=pathway_id
      AND pathway.value->'systemRefs' @> jsonb_build_array(system_id)
  ) THEN RETURN 'provider_not_authorized'; END IF;

  IF pathway_id='crop_water_demand' THEN
    expected_source_metric := ARRAY[
      'maize_weather_tmax_c','maize_weather_tmin_c','maize_weather_dewpoint_c',
      'maize_weather_wind_10m_mps','maize_weather_solar_radiation_kwh_m2_day',
      'maize_reference_et0_mm_day'
    ];
  ELSE
    expected_source_metric := ARRAY[
      'weather_forecast_air_temperature_c','weather_forecast_relative_humidity_pct',
      'weather_forecast_wind_speed_mps','weather_forecast_precipitation_next_1h_mm',
      'weather_forecast_precipitation_probability_next_1h_pct'
    ];
  END IF;

  FOR metric_item IN SELECT value FROM jsonb_array_elements(p_observation->'metrics') AS metric(value)
  LOOP
    metric_id := metric_item->>'metricId';
    metric_classification := metric_item->>'classification';
    expected_unit := CASE metric_id
      WHEN 'maize_weather_tmax_c' THEN 'degC'
      WHEN 'maize_weather_tmin_c' THEN 'degC'
      WHEN 'maize_weather_dewpoint_c' THEN 'degC'
      WHEN 'maize_weather_wind_10m_mps' THEN 'm/s'
      WHEN 'maize_weather_solar_radiation_kwh_m2_day' THEN 'kWh/m2/day'
      WHEN 'maize_reference_et0_mm_day' THEN 'mm/day'
      WHEN 'weather_forecast_air_temperature_c' THEN 'degC'
      WHEN 'weather_forecast_relative_humidity_pct' THEN '%'
      WHEN 'weather_forecast_wind_speed_mps' THEN 'm/s'
      WHEN 'weather_forecast_precipitation_next_1h_mm' THEN 'mm'
      WHEN 'weather_forecast_precipitation_probability_next_1h_pct' THEN '%'
      ELSE NULL
    END;
    IF NOT (metric_id=ANY(expected_source_metric))
      OR expected_unit IS NULL
      OR metric_item->>'unit' IS DISTINCT FROM expected_unit
      OR jsonb_typeof(metric_item->'value') IS DISTINCT FROM 'number'
      OR metric_item->>'observedAt' IS DISTINCT FROM p_observation->>'observedAt'
      OR jsonb_typeof(metric_item->'evidenceRefs') IS DISTINCT FROM 'array'
      OR jsonb_array_length(metric_item->'evidenceRefs')=0
      OR NOT (metric_item->'evidenceRefs' @> jsonb_build_array('source:' || p_source_ref))
      OR NOT (metric_item->'evidenceRefs' @> jsonb_build_array('weather_site:' || (site->>'siteId')))
      OR (p_source_ref='nasa_power_daily' AND (
        metric_classification NOT IN ('modelled','derived')
        OR metric_id='maize_reference_et0_mm_day' AND metric_classification IS DISTINCT FROM 'derived'
        OR metric_id<>'maize_reference_et0_mm_day' AND metric_classification IS DISTINCT FROM 'modelled'
      ))
      OR (p_source_ref='met_norway_locationforecast' AND metric_classification IS DISTINCT FROM 'forecast') THEN
      RAISE EXCEPTION 'Weather metric is outside the provider value, unit, source or temporal allowlist'
        USING ERRCODE='22023';
    END IF;
  END LOOP;

  IF (SELECT count(*) FROM jsonb_array_elements(p_observation->'metrics'))
    <> (SELECT count(DISTINCT value->>'metricId') FROM jsonb_array_elements(p_observation->'metrics')) THEN
    RAISE EXCEPTION 'Duplicate weather metric IDs are not permitted'
      USING ERRCODE='22023';
  END IF;

  INSERT INTO public.nodaltra_operational_monitoring_observations (
    tenant_id,location_id,observation_id,baseline_id,baseline_version,
    system_id,pathway_id,observed_at,recorded_at,observation_json,created_by
  ) VALUES (
    p_tenant_id,p_location_id,observation_id,p_baseline_id,p_baseline_version,
    system_id,pathway_id,observed_at,recorded_at,p_observation,system_actor
  )
  ON CONFLICT (tenant_id,location_id,observation_id) DO NOTHING;

  GET DIAGNOSTICS inserted_count = ROW_COUNT;
  RETURN CASE WHEN inserted_count=1 THEN 'inserted' ELSE 'duplicate' END;
END;
$$;

CREATE TABLE IF NOT EXISTS public.nodaltra_weather_ingestion_checkpoints (
  tenant_id text NOT NULL,
  location_id text NOT NULL,
  baseline_id text NOT NULL,
  baseline_version integer NOT NULL CHECK (baseline_version > 0),
  site_id text NOT NULL CHECK (site_id ~ '^[a-z][a-z0-9_.-]{1,63}
  FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.nodaltra_append_weather_observation(text,text,text,integer,text,jsonb)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.nodaltra_weather_ingestion_targets() TO nodaltra_app;
GRANT EXECUTE ON FUNCTION public.nodaltra_append_weather_observation(text,text,text,integer,text,jsonb) TO nodaltra_app;
REVOKE ALL ON FUNCTION public.nodaltra_claim_weather_source_slot(text,text,text,integer,text,text)
  FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.nodaltra_finish_weather_source_slot(text,text,text,text,text,boolean)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.nodaltra_claim_weather_source_slot(text,text,text,integer,text,text)
  TO nodaltra_app;
GRANT EXECUTE ON FUNCTION public.nodaltra_finish_weather_source_slot(text,text,text,text,text,boolean)
  TO nodaltra_app;

COMMENT ON FUNCTION public.nodaltra_weather_ingestion_targets() IS
  'Returns a minimized validation snapshot only for current owner-consented weather sites; scheduled NODALTRA weather ingestion uses this instead of bypassing tenant RLS.';
COMMENT ON TABLE public.nodaltra_weather_ingestion_checkpoints IS
  'Private per-tenant/site/provider retry and cadence checkpoint. Runtime access is mediated only by scoped SQL functions.';
COMMENT ON FUNCTION public.nodaltra_claim_weather_source_slot(text,text,text,integer,text,text) IS
  'Atomically reserves a provider/site polling slot for the exact current owner-consented baseline; enforces daily NASA and five-hour MET Norway cooldowns even after failed attempts.';
COMMENT ON FUNCTION public.nodaltra_finish_weather_source_slot(text,text,text,text,text,boolean) IS
  'Records the outcome of the most recent claimed provider/site collection without changing observation evidence.';
COMMENT ON FUNCTION public.nodaltra_append_weather_observation(text,text,text,integer,text,jsonb) IS
  'Appends only allowlisted NASA POWER modelled daily weather or MET Norway forecasts for the exact current owner-consented site; returns inserted, duplicate, stale_target or provider_not_authorized.';

COMMIT;
),
  provider_id text NOT NULL CHECK (provider_id IN ('nasa_power_daily','met_norway_locationforecast')),
  last_attempt_at timestamptz NOT NULL,
  next_allowed_at timestamptz NOT NULL,
  last_success_at timestamptz,
  last_outcome text NOT NULL CHECK (last_outcome IN ('started','succeeded','failed')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,location_id,baseline_id,site_id,provider_id),
  FOREIGN KEY (tenant_id,location_id,baseline_id,baseline_version)
    REFERENCES public.nodaltra_operating_system_baselines(tenant_id,location_id,baseline_id,version)
    ON DELETE RESTRICT,
  CHECK (next_allowed_at >= last_attempt_at),
  FOREIGN KEY (tenant_id,location_id)
    REFERENCES public.nodaltra_locations(tenant_id,location_id) ON DELETE RESTRICT
);

REVOKE ALL ON TABLE public.nodaltra_weather_ingestion_checkpoints
  FROM PUBLIC,anon,authenticated,service_role,nodaltra_app;

CREATE OR REPLACE FUNCTION public.nodaltra_claim_weather_source_slot(
  p_tenant_id text,
  p_location_id text,
  p_baseline_id text,
  p_baseline_version integer,
  p_site_id text,
  p_provider_id text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,public
SET row_security=off
AS $
DECLARE
  current_baseline public.nodaltra_operating_system_baselines%ROWTYPE;
  source_interval interval;
  reserved integer;
BEGIN
  IF p_tenant_id IS NULL OR p_location_id IS NULL OR p_baseline_id IS NULL
    OR p_baseline_version IS NULL OR p_site_id IS NULL
    OR p_provider_id IS NULL OR p_provider_id NOT IN ('nasa_power_daily','met_norway_locationforecast') THEN
    RAISE EXCEPTION 'Invalid weather source claim scope' USING ERRCODE='22023';
  END IF;

  PERFORM pg_advisory_xact_lock(
    hashtextextended(p_tenant_id || ':' || p_location_id || ':' || p_baseline_id,0)
  );

  SELECT * INTO current_baseline
  FROM public.nodaltra_operating_system_baselines b
  WHERE b.tenant_id=p_tenant_id
    AND b.location_id=p_location_id
    AND b.baseline_id=p_baseline_id
    AND b.version=p_baseline_version
    AND b.version=(
      SELECT max(latest.version)
      FROM public.nodaltra_operating_system_baselines latest
      WHERE latest.tenant_id=b.tenant_id
        AND latest.location_id=b.location_id
        AND latest.baseline_id=b.baseline_id
    )
    AND b.status IN ('approved','monitoring')
    AND b.baseline_json #>> '{monitoringConsent,status}'='granted'
    AND COALESCE(b.baseline_json #> '{monitoringConsent,purposeCodes}','[]'::jsonb) @> '["operational_monitoring"]'::jsonb
    AND COALESCE(b.baseline_json #> '{dataPolicy,permittedPurposes}','[]'::jsonb) @> '["operational_monitoring"]'::jsonb
    AND COALESCE(b.baseline_json #> '{dataPolicy,permittedDataClasses}','[]'::jsonb) @> '["geospatial_location"]'::jsonb;
  IF NOT FOUND THEN RETURN false; END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(current_baseline.baseline_json->'weatherSites','[]'::jsonb)) AS configured(site)
    WHERE configured.site->>'siteId'=p_site_id
      AND configured.site->>'externalDisclosureAcknowledged'='true'
      AND configured.site->>'confirmedByActorId'=current_baseline.owner_actor_id::text
      AND configured.site->'providerIds' @> jsonb_build_array(p_provider_id)
  ) OR NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(current_baseline.baseline_json->'systems') AS configured(system)
    WHERE configured.system->>'systemId'='nodaltra_public_meteorology'
      AND configured.system->>'integrationMode'='public_api_read'
      AND configured.system->>'accessMode'='read_only'
      AND configured.system->>'connectionStatus' IN ('owner_confirmed','connected')
      AND configured.system->'sourceRefs' @> jsonb_build_array(p_provider_id)
      AND configured.system->'dataClasses' @> '["geospatial_location"]'::jsonb
  ) OR (p_provider_id='nasa_power_daily' AND NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(current_baseline.baseline_json->'pathways') AS configured(pathway)
    WHERE configured.pathway->>'pathwayId'='crop_water_demand'
      AND configured.pathway->'systemRefs' @> '["nodaltra_public_meteorology"]'::jsonb
  )) OR (p_provider_id='met_norway_locationforecast' AND NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(current_baseline.baseline_json->'pathways') AS configured(pathway)
    WHERE configured.pathway->>'pathwayId'='meteorological_forecast_monitoring'
      AND configured.pathway->'systemRefs' @> '["nodaltra_public_meteorology"]'::jsonb
  )) THEN
    RETURN false;
  END IF;

  source_interval := CASE p_provider_id
    WHEN 'nasa_power_daily' THEN interval '24 hours'
    ELSE interval '5 hours'
  END;

  INSERT INTO public.nodaltra_weather_ingestion_checkpoints AS checkpoint (
    tenant_id,location_id,baseline_id,baseline_version,site_id,provider_id,
    last_attempt_at,next_allowed_at,last_outcome
  ) VALUES (
    p_tenant_id,p_location_id,p_baseline_id,p_baseline_version,p_site_id,p_provider_id,
    clock_timestamp(),clock_timestamp()+source_interval,'started'
  )
  ON CONFLICT (tenant_id,location_id,baseline_id,site_id,provider_id)
  DO UPDATE SET
    baseline_version=EXCLUDED.baseline_version,
    last_attempt_at=clock_timestamp(),
    next_allowed_at=clock_timestamp()+source_interval,
    last_outcome='started',
    updated_at=clock_timestamp()
  WHERE checkpoint.baseline_version IS DISTINCT FROM EXCLUDED.baseline_version
    OR checkpoint.next_allowed_at <= clock_timestamp()
  RETURNING 1 INTO reserved;

  RETURN FOUND;
END;
$;

CREATE OR REPLACE FUNCTION public.nodaltra_finish_weather_source_slot(
  p_tenant_id text,
  p_location_id text,
  p_baseline_id text,
  p_site_id text,
  p_provider_id text,
  p_success boolean
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,public
SET row_security=off
AS $
BEGIN
  IF p_provider_id NOT IN ('nasa_power_daily','met_norway_locationforecast')
    OR p_success IS NULL THEN
    RAISE EXCEPTION 'Invalid weather source completion scope' USING ERRCODE='22023';
  END IF;

  UPDATE public.nodaltra_weather_ingestion_checkpoints
  SET last_outcome=CASE WHEN p_success THEN 'succeeded' ELSE 'failed' END,
      last_success_at=CASE WHEN p_success THEN clock_timestamp() ELSE last_success_at END,
      updated_at=clock_timestamp()
  WHERE tenant_id=p_tenant_id
    AND location_id=p_location_id
    AND baseline_id=p_baseline_id
    AND site_id=p_site_id
    AND provider_id=p_provider_id;
  RETURN FOUND;
END;
$;

REVOKE ALL ON FUNCTION public.nodaltra_weather_ingestion_targets()
  FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.nodaltra_append_weather_observation(text,text,text,integer,text,jsonb)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.nodaltra_weather_ingestion_targets() TO nodaltra_app;
GRANT EXECUTE ON FUNCTION public.nodaltra_append_weather_observation(text,text,text,integer,text,jsonb) TO nodaltra_app;

COMMENT ON FUNCTION public.nodaltra_weather_ingestion_targets() IS
  'Returns a minimized validation snapshot only for current owner-consented weather sites; scheduled NODALTRA weather ingestion uses this instead of bypassing tenant RLS.';
COMMENT ON FUNCTION public.nodaltra_append_weather_observation(text,text,text,integer,text,jsonb) IS
  'Appends only allowlisted NASA POWER modelled daily weather or MET Norway forecasts for the exact current owner-consented site; returns inserted, duplicate, stale_target or provider_not_authorized.';

COMMIT;
