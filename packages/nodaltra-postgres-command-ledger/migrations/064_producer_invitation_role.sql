-- Add the producer invitation role with the smallest capability needed to submit field intake.
-- Existing system roles are advanced to template v9 without changing any membership bindings.
UPDATE public.nodaltra_roles
   SET template_version = 9
 WHERE is_system = true
   AND template_version < 9;

-- Owners and managers may invite users into the producer role because the
-- invitation service refuses to grant permissions the inviter does not hold.
INSERT INTO public.nodaltra_role_permissions(tenant_id, role_id, permission_code)
SELECT r.tenant_id, r.role_id, 'field.intake.submit'
  FROM public.nodaltra_roles AS r
 WHERE r.is_system = true
   AND r.code IN ('owner', 'manager')
ON CONFLICT DO NOTHING;

-- Every initialized tenant gets a system producer role, but no user is assigned
-- to it automatically. A membership is created only after a verified invite is accepted.
INSERT INTO public.nodaltra_roles(tenant_id, role_id, code, name, is_system, template_version)
SELECT t.tenant_id, gen_random_uuid(), 'producer', 'Productor Agro', true, 9
  FROM public.nodaltra_tenants AS t
 WHERE EXISTS (
   SELECT 1
     FROM public.nodaltra_roles AS owner_role
    WHERE owner_role.tenant_id = t.tenant_id
      AND owner_role.is_system = true
      AND owner_role.code = 'owner'
 )
ON CONFLICT (tenant_id, code) DO NOTHING;

INSERT INTO public.nodaltra_role_permissions(tenant_id, role_id, permission_code)
SELECT r.tenant_id, r.role_id, 'field.intake.submit'
  FROM public.nodaltra_roles AS r
 WHERE r.is_system = true
   AND r.code = 'producer'
ON CONFLICT DO NOTHING;
