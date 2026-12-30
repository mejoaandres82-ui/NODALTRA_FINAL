-- P2: separate purchase-order preparation from approval and broaden security audit coverage.
-- This migration is additive and safe to run through the normal NODALTRA migration ledger.

UPDATE public.nodaltra_roles
SET template_version=4
WHERE is_system=true AND template_version<4;

INSERT INTO public.nodaltra_roles(tenant_id,role_id,code,name,is_system,template_version)
SELECT t.tenant_id,gen_random_uuid(),v.code,v.name,true,4
FROM public.nodaltra_tenants t
CROSS JOIN (VALUES
  ('procurement_preparer','Capturista de compras'),
  ('procurement_approver','Aprobador de compras')
) AS v(code,name)
WHERE NOT EXISTS (
  SELECT 1 FROM public.nodaltra_roles existing
  WHERE existing.tenant_id=t.tenant_id AND existing.code=v.code
);

INSERT INTO public.nodaltra_role_permissions(tenant_id,role_id,permission_code)
SELECT r.tenant_id,r.role_id,p.permission_code
FROM public.nodaltra_roles r
JOIN (VALUES
  ('procurement_preparer','procurement.read'),
  ('procurement_preparer','procurement.order.create'),
  ('procurement_preparer','procurement.order.submit'),
  ('procurement_approver','procurement.assigned.read'),
  ('procurement_approver','procurement.order.approve')
) AS p(role_code,permission_code) ON p.role_code=r.code
WHERE r.is_system=true
ON CONFLICT DO NOTHING;

-- Only explicitly assigned approvers can use the assigned-only approval permission.
ALTER TABLE public.nodaltra_purchase_order_assignments
  DROP CONSTRAINT IF EXISTS nodaltra_purchase_order_assignments_work_role_check;
ALTER TABLE public.nodaltra_purchase_order_assignments
  ADD CONSTRAINT nodaltra_purchase_order_assignments_work_role_check
  CHECK (work_role IN ('procurement_clerk','procurement_approver','observer'));

-- Extend the audit vocabulary without changing its RLS or append-only protections.
ALTER TABLE public.nodaltra_security_audit_events
  DROP CONSTRAINT IF EXISTS nodaltra_security_audit_events_resource_type_check;
ALTER TABLE public.nodaltra_security_audit_events
  ADD CONSTRAINT nodaltra_security_audit_events_resource_type_check
  CHECK (resource_type IN (
    'purchase-order','shipment','route','problem-case','membership','role',
    'assignment','supplier','payment','b2b-order','problem-intervention','audit-log'
  ));

CREATE OR REPLACE FUNCTION public.nodaltra_enforce_purchase_order_maker_checker()
RETURNS trigger
LANGUAGE plpgsql
SET search_path=pg_catalog,public
AS $maker_checker$
BEGIN
  IF TG_OP='INSERT' THEN
    IF NEW.status='approved' THEN
      RAISE EXCEPTION 'purchase-order must pass through the approval transition'
        USING ERRCODE='23514', CONSTRAINT='nodaltra_purchase_orders_maker_checker_insert';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.created_by IS DISTINCT FROM OLD.created_by THEN
    RAISE EXCEPTION 'purchase-order creator is immutable'
      USING ERRCODE='23514', CONSTRAINT='nodaltra_purchase_orders_creator_immutable';
  END IF;

  IF NEW.status='approved' AND OLD.status IS DISTINCT FROM 'approved' THEN
    IF NEW.approved_by IS NULL OR NEW.approved_by=NEW.created_by THEN
      RAISE EXCEPTION 'purchase-order maker cannot approve their own order'
        USING ERRCODE='23514', CONSTRAINT='nodaltra_purchase_orders_maker_checker';
    END IF;
    IF NEW.approved_at IS NULL THEN
      RAISE EXCEPTION 'purchase-order approval timestamp is required'
        USING ERRCODE='23514', CONSTRAINT='nodaltra_purchase_orders_approval_timestamp';
    END IF;
    IF current_setting('app.user_id',true) IS DISTINCT FROM NEW.approved_by::text THEN
      RAISE EXCEPTION 'purchase-order approver must match the authenticated request identity'
        USING ERRCODE='23514', CONSTRAINT='nodaltra_purchase_orders_approver_identity';
    END IF;
  END IF;

  IF OLD.status='approved' AND (
    NEW.approved_by IS DISTINCT FROM OLD.approved_by OR
    NEW.approved_at IS DISTINCT FROM OLD.approved_at
  ) THEN
    RAISE EXCEPTION 'purchase-order approval evidence is immutable'
      USING ERRCODE='23514', CONSTRAINT='nodaltra_purchase_orders_approval_immutable';
  END IF;

  RETURN NEW;
END;
$maker_checker$;

DROP TRIGGER IF EXISTS nodaltra_purchase_orders_maker_checker
  ON public.nodaltra_purchase_orders;
CREATE TRIGGER nodaltra_purchase_orders_maker_checker
BEFORE INSERT OR UPDATE OF status,created_by,approved_by,approved_at
ON public.nodaltra_purchase_orders
FOR EACH ROW
EXECUTE FUNCTION public.nodaltra_enforce_purchase_order_maker_checker();
