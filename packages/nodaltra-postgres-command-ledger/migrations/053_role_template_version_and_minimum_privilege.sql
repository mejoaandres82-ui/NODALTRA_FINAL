-- NODALTRA authorization P0: version role templates and remove cross-domain grants
-- from the generic operator/viewer system roles. No memberships or tenant data are changed.

ALTER TABLE public.nodaltra_roles
  ADD COLUMN IF NOT EXISTS template_version integer NOT NULL DEFAULT 1
  CHECK (template_version BETWEEN 1 AND 2147483647);

COMMENT ON COLUMN public.nodaltra_roles.template_version IS
  'Version of the immutable system role template used to create this role; custom roles remain tenant-managed.';

UPDATE public.nodaltra_roles
SET template_version = 2
WHERE is_system = true
  AND code IN ('owner', 'manager', 'operator', 'viewer')
  AND template_version < 2;

DELETE FROM public.nodaltra_role_permissions rp
USING public.nodaltra_roles r
WHERE r.tenant_id = rp.tenant_id
  AND r.role_id = rp.role_id
  AND r.is_system = true
  AND r.code IN ('operator', 'viewer')
  AND rp.permission_code IN (
    'procurement.read', 'procurement.manage',
    'logistics.read', 'logistics.manage',
    'finance.read', 'finance.manage',
    'b2b.read', 'b2b.manage'
  );
