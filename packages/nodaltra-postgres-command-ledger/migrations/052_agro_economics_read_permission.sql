-- Narrow read-only permission for private lot-cost intelligence.
-- Cost entry capture, review, allocation and reversal remain separate permissions.
INSERT INTO public.nodaltra_role_permissions (tenant_id,role_id,permission_code)
SELECT r.tenant_id,r.role_id,'agro.economics.read'
FROM public.nodaltra_roles r
WHERE r.is_system=true
  AND r.code IN ('owner','manager')
ON CONFLICT (tenant_id,role_id,permission_code) DO NOTHING;
