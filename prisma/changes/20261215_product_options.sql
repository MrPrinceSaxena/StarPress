BEGIN;
-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "details" JSONB,
ADD COLUMN     "inventoryMode" TEXT NOT NULL DEFAULT 'product',
ADD COLUMN     "productTypeId" TEXT,
ADD COLUMN     "templateVersionId" TEXT;

-- CreateTable
CREATE TABLE "ProductType" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "ProductType_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductTemplate" (
    "id" TEXT NOT NULL,
    "typeId" TEXT NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "ProductTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductTemplateVersion" (
    "id" TEXT NOT NULL,
    "templateId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "definition" JSONB NOT NULL,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProductTemplateVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductConfigurationRevision" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "configuration" JSONB NOT NULL,
    "action" TEXT NOT NULL,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProductConfigurationRevision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductVariant" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "combinationKey" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "barcode" TEXT,
    "pricePaise" INTEGER,
    "comparePaise" INTEGER,
    "costPaise" INTEGER,
    "stockQuantity" INTEGER NOT NULL,
    "trackInventory" BOOLEAN NOT NULL DEFAULT true,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "attributes" JSONB NOT NULL,

    CONSTRAINT "ProductVariant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductVariantImage" (
    "variantId" TEXT NOT NULL,
    "imageId" TEXT NOT NULL,

    CONSTRAINT "ProductVariantImage_pkey" PRIMARY KEY ("variantId","imageId")
);

-- CreateTable
CREATE TABLE "OrderItemVariantAllocation" (
    "orderItemId" TEXT NOT NULL,
    "variantId" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unitPrice" DECIMAL(12,4) NOT NULL,

    CONSTRAINT "OrderItemVariantAllocation_pkey" PRIMARY KEY ("orderItemId","variantId")
);

-- CreateIndex
CREATE UNIQUE INDEX "ProductType_name_key" ON "ProductType"("name");

-- CreateIndex
CREATE UNIQUE INDEX "ProductTemplate_typeId_name_key" ON "ProductTemplate"("typeId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "ProductTemplateVersion_templateId_version_key" ON "ProductTemplateVersion"("templateId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "ProductConfigurationRevision_productId_revision_action_key" ON "ProductConfigurationRevision"("productId", "revision", "action");

-- CreateIndex
CREATE UNIQUE INDEX "ProductVariant_sku_key" ON "ProductVariant"("sku");

-- CreateIndex
CREATE UNIQUE INDEX "ProductVariant_barcode_key" ON "ProductVariant"("barcode");

-- CreateIndex
CREATE UNIQUE INDEX "ProductVariant_productId_combinationKey_key" ON "ProductVariant"("productId", "combinationKey");

-- AddForeignKey
ALTER TABLE "Product" ADD CONSTRAINT "Product_productTypeId_fkey" FOREIGN KEY ("productTypeId") REFERENCES "ProductType"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Product" ADD CONSTRAINT "Product_templateVersionId_fkey" FOREIGN KEY ("templateVersionId") REFERENCES "ProductTemplateVersion"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductTemplate" ADD CONSTRAINT "ProductTemplate_typeId_fkey" FOREIGN KEY ("typeId") REFERENCES "ProductType"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductTemplateVersion" ADD CONSTRAINT "ProductTemplateVersion_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "ProductTemplate"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductConfigurationRevision" ADD CONSTRAINT "ProductConfigurationRevision_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductVariant" ADD CONSTRAINT "ProductVariant_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductVariantImage" ADD CONSTRAINT "ProductVariantImage_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "ProductVariant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductVariantImage" ADD CONSTRAINT "ProductVariantImage_imageId_fkey" FOREIGN KEY ("imageId") REFERENCES "ProductImage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderItemVariantAllocation" ADD CONSTRAINT "OrderItemVariantAllocation_orderItemId_fkey" FOREIGN KEY ("orderItemId") REFERENCES "OrderItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderItemVariantAllocation" ADD CONSTRAINT "OrderItemVariantAllocation_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "ProductVariant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE "ProductType" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ProductTemplate" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ProductTemplateVersion" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ProductConfigurationRevision" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ProductVariant" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ProductVariantImage" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "OrderItemVariantAllocation" ENABLE ROW LEVEL SECURITY;
INSERT INTO "ProductConfigurationRevision" ("id","productId",revision,configuration,action,"createdBy")
SELECT 'original-' || "productId","productId",revision,configuration,'draft',"updatedBy" FROM "ProductConfigurationDraft";
INSERT INTO "ProductConfigurationRevision" ("id","productId",revision,configuration,action,"createdBy")
SELECT 'live-' || "productId","productId",(published->>'revision')::int,published,'publish',"updatedBy" FROM "ProductConfigurationDraft" WHERE published IS NOT NULL AND published->>'revision' ~ '^[0-9]+$';
COMMIT;
