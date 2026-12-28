-- Generic product-catalog metadata for agricultural and B2B products.
-- No restaurant stations, QR menus, table service or kitchen order fields.
ALTER TABLE public.nodaltra_catalog_items
  ADD COLUMN IF NOT EXISTS category text NOT NULL DEFAULT 'Otros'
    CHECK (length(trim(category)) BETWEEN 1 AND 80),
  ADD COLUMN IF NOT EXISTS description text NOT NULL DEFAULT ''
    CHECK (length(description) <= 1200);

ALTER TABLE public.nodaltra_catalog_items
  DROP CONSTRAINT IF EXISTS nodaltra_catalog_items_status_check;
ALTER TABLE public.nodaltra_catalog_items
  ADD CONSTRAINT nodaltra_catalog_items_status_check
    CHECK (status IN ('draft','active','inactive'));
