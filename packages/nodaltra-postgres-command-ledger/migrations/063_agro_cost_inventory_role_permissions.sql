-- NODALTRA Agro V2 least-privilege role templates.
-- Append after canonical migrations 001-062. Do not rewrite any historical migration.

UPDATE public.nodaltra_roles
   SET template_version=8
 WHERE is_system=true
   AND template_version<8;

INSERT INTO public.nodaltra_role_permissions(tenant_id,role_id,permission_code)
SELECT r.tenant_id,r.role_id,p.permission_code
  FROM public.nodaltra_roles r
  CROSS JOIN (VALUES
    ('agro.cost.read'),('agro.cost.capture'),('agro.cost.allocate'),('agro.cost.reverse'),
    ('agro.cost.coverage.attest'),('agro.economics.read'),
    ('agro.inventory.read'),('agro.inventory.item.manage'),('agro.inventory.receive'),
    ('agro.inventory.issue'),('agro.inventory.adjust'),('agro.inventory.quarantine')
  ) AS p(permission_code)
 WHERE r.is_system=true
   AND r.code IN ('owner','manager')
ON CONFLICT DO NOTHING;

INSERT INTO public.nodaltra_roles(tenant_id,role_id,code,name,is_system,template_version)
SELECT t.tenant_id,gen_random_uuid(),v.code,v.name,true,8
  FROM public.nodaltra_tenants t
 CROSS JOIN (VALUES
   ('agro_cost_recorder','Capturista de costos Agro'),
   ('agro_input_storekeeper','Almacenista de insumos Agro'),
   ('agro_input_controller','Controlador de almacén Agro')
 ) AS v(code,name)
ON CONFLICT (tenant_id,code) DO NOTHING;

INSERT INTO public.nodaltra_role_permissions(tenant_id,role_id,permission_code)
SELECT r.tenant_id,r.role_id,p.permission_code
  FROM public.nodaltra_roles r
  JOIN (VALUES
    ('agro_cost_recorder','agro.cost.read'),
    ('agro_cost_recorder','agro.cost.capture'),
    ('agro_input_storekeeper','agro.inventory.read'),
    ('agro_input_storekeeper','procurement.assigned.read'),
    ('agro_input_storekeeper','agro.inventory.receive'),
    ('agro_input_storekeeper','agro.inventory.issue'),
    ('agro_input_controller','agro.inventory.read'),
    ('agro_input_controller','agro.inventory.item.manage'),
    ('agro_input_controller','agro.inventory.adjust'),
    ('agro_input_controller','agro.inventory.quarantine')
  ) AS p(role_code,permission_code) ON p.role_code=r.code
 WHERE r.is_system=true
ON CONFLICT DO NOTHING;


-- Allow the least-privilege Agro input storekeeper to be assigned purchase orders.
-- Receipt authorization still requires an active membership assignment and Agro-linked lines.
ALTER TABLE public.nodaltra_purchase_order_assignments
  DROP CONSTRAINT IF EXISTS nodaltra_purchase_order_assignments_work_role_check;
ALTER TABLE public.nodaltra_purchase_order_assignments
  ADD CONSTRAINT nodaltra_purchase_order_assignments_work_role_check
  CHECK (work_role IN ('procurement_clerk','procurement_approver','agro_input_storekeeper','observer'));
