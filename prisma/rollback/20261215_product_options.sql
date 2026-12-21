-- Run with writes paused. This guard permits an application rollback only
-- before new product behaviour has been used. Keep additive storage intact.
BEGIN READ ONLY;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "ProductConfigurationDraft"
             WHERE configuration->>'version' = '2' OR published->>'version' = '2')
     OR EXISTS (SELECT 1 FROM "Product" WHERE "productTypeId" IS NOT NULL
               OR "inventoryMode" <> 'product' OR details IS NOT NULL)
     OR EXISTS (SELECT 1 FROM "ProductVariant")
     OR EXISTS (SELECT 1 FROM "OrderItemVariantAllocation")
  THEN
    RAISE EXCEPTION 'Keep version 2 readers and inventory handlers. Restore configuration revisions or roll forward.';
  END IF;
END $$;
COMMIT;
