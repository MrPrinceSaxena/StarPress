import { Prisma } from "@prisma/client";
import { ProductConfiguration, productConfigurationSchema } from "@/lib/product-configuration";
import { Studio } from "@/lib/product-options/model";
import { db } from "@/lib/db";
type Tx = Prisma.TransactionClient;
export async function saveTemplate(tx: Tx, name: string, definition: Studio, actor: string) {
  const type = await tx.productType.upsert({
    where: { name: definition.type },
    create: { name: definition.type },
    update: {},
  });
  const template = await tx.productTemplate.upsert({
    where: { typeId_name: { typeId: type.id, name } },
    create: { typeId: type.id, name },
    update: {},
  });
  const version = await tx.productTemplateVersion.count({ where: { templateId: template.id } });
  const { source, variants, ...rest } = definition;
  return tx.productTemplateVersion.create({
    data: {
      templateId: template.id,
      createdBy: actor,
      version: version + 1,
      definition: { ...rest, variants: [] },
    },
  });
}
export async function studioForEdit(productId: string) {
  const draft = await db.productConfigurationDraft.findUnique({ where: { productId } });
  if (!draft) return null;
  const c = productConfigurationSchema.parse(draft.configuration);
  const variants = await db.productVariant.findMany({ where: { productId } });
  for (const v of c.studio?.variants || []) {
    const row = variants.find((r) => r.combinationKey === v.key);
    if (row) {
      if (
        v.previousStock === undefined ||
        v.previousStock === v.stock ||
        draft.revision === (draft.published as any)?.revision
      ) {
        v.stock = row.stockQuantity;
        v.previousStock = row.stockQuantity;
      }
    }
  }
  return { ...draft, configuration: c };
}
export async function syncStudio(tx: Tx, productId: string, c: ProductConfiguration) {
  const s = c.studio;
  const product = await tx.product.findUniqueOrThrow({ where: { id: productId }, include: { images: true } });
  if (!s) {
    if (product.inventoryMode === "variant" || product.productTypeId)
      throw Error("Keep the assigned product type when editing");
    return;
  }
  if (s.variants.length && s.basis !== "unit") throw Error("Variants require unit pricing");
  if (s.variants.length && !s.variants.some((v) => v.active)) throw Error("Enable an available variant");
  const type = await tx.productType.upsert({ where: { name: s.type }, create: { name: s.type }, update: {} });
  if (
    s.source &&
    !(await tx.productTemplateVersion.findFirst({ where: { id: s.source, template: { typeId: type.id } } }))
  )
    throw Error("Template type mismatch");
  await tx.product.update({
    where: { id: productId },
    data: {
      productTypeId: type.id,
      templateVersionId: s.source ?? null,
      inventoryMode: s.variants.length ? "variant" : "product",
      basePrice: c.unitPricePaise / 100,
    },
  });
  await tx.productVariant.updateMany({ where: { productId }, data: { isActive: false } });
  for (const v of s.variants) {
    const sku = v.sku.toUpperCase();
    if (await tx.product.findFirst({ where: { sku: { equals: sku, mode: "insensitive" } } }))
      throw Error("SKU used by product: " + sku);
    const where = { productId_combinationKey: { productId, combinationKey: v.key } };
    const current = await tx.productVariant.findUnique({ where });
    const adjust = current && v.previousStock !== undefined && v.previousStock !== v.stock;
    if (adjust && current.stockQuantity !== v.previousStock)
      throw Error("Variant stock changed. Reload before adjusting.");
    const data = {
      sku,
      barcode: v.barcode || null,
      pricePaise: v.price ?? null,
      comparePaise: v.compare ?? null,
      costPaise: v.cost ?? null,
      isActive: v.active,
      trackInventory: v.track,
      attributes: { weight: v.weight ?? null, dimensions: v.dimensions ?? null },
    };
    const variant = await tx.productVariant.upsert({
      where,
      create: { ...data, productId, combinationKey: v.key, stockQuantity: v.stock },
      update: { ...data, ...(adjust ? { stockQuantity: v.stock } : {}) },
    });
    await tx.productVariantImage.deleteMany({ where: { variantId: variant.id } });
    for (const url of v.images) {
      const image = product.images.find((i) => i.url === url);
      if (!image) throw Error("Select an existing product image");
      await tx.productVariantImage.create({ data: { variantId: variant.id, imageId: image.id } });
    }
  }
}
export async function recordRevision(
  tx: Tx,
  productId: string,
  c: ProductConfiguration,
  actor: string,
  action: string,
) {
  await tx.productConfigurationRevision.upsert({
    where: { productId_revision_action: { productId, revision: c.revision, action } },
    update: {},
    create: { productId, revision: c.revision, configuration: c, createdBy: actor, action },
  });
}
export async function commitConfiguration(
  tx: Tx,
  productId: string,
  actor: string,
  input: { configuration: ProductConfiguration; expectedRevision: number; publish: boolean },
) {
  const old = await tx.productConfigurationDraft.findUnique({ where: { productId } });
  if ((old?.revision ?? 0) !== input.expectedRevision) throw Error("Configuration changed. Reload first.");
  const configuration = productConfigurationSchema.parse({
    ...input.configuration,
    revision: input.expectedRevision + 1,
  });
  const previous = old?.published ? productConfigurationSchema.parse(old.published) : null;
  if (input.publish) {
    if (process.env.PRODUCT_CONFIGURATION_ENABLED === "false")
      throw Error("Configuration publishing disabled");
    if (
      previous &&
      (previous.quantity.unit !== configuration.quantity.unit ||
        previous.quantity.piecesPerUnit !== configuration.quantity.piecesPerUnit)
    )
      throw Error("Published ordering units cannot change");
    await syncStudio(tx, productId, configuration);
    await recordRevision(tx, productId, configuration, actor, "publish");
  }
  const data = {
    configuration,
    revision: configuration.revision,
    updatedBy: actor,
    ...(input.publish ? { published: configuration } : {}),
  };
  await tx.productConfigurationDraft.upsert({
    where: { productId },
    create: { productId, ...data },
    update: data,
  });
  await recordRevision(tx, productId, configuration, actor, "draft");
}
