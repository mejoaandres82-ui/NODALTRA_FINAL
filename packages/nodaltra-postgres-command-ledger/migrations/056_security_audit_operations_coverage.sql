-- Extend the immutable access ledger to cover direct platform, catalog, field and Agro API routes.
ALTER TABLE public.nodaltra_security_audit_events
  DROP CONSTRAINT IF EXISTS nodaltra_security_audit_events_resource_type_check;

ALTER TABLE public.nodaltra_security_audit_events
  ADD CONSTRAINT nodaltra_security_audit_events_resource_type_check
  CHECK (resource_type IN (
    'purchase-order','shipment','route','problem-case','membership','role',
    'assignment','supplier','payment','b2b-order','problem-intervention','audit-log',
    'platform','catalog','field-intake','producer-signal','agro-record','mfa-factor','device'
  ));
