import { NextRequest, NextResponse } from "next/server";
import { verifyAdminAccess } from "@/lib/admin/auth-check";
import { db } from "@/lib/db";
import { invalidateCatalogCache } from "@/server/products";
import { BUCKETS, uploadFile, deleteFiles, generateFilePath, generateServerFilename, verifyImageMagicBytes } from "@/lib/supabase/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest, { params }: { params: { id: string } }) {
  const auth = await verifyAdminAccess(request);
  if (!auth.authorized) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const uploaded: Array<{ url: string; path: string }> = [];
  let committed = false;
  try {
    const form = await request.formData();
    const files = form.getAll("files");
    const altText = form.get("altText") ?? "Product Image";
    const directUrl = form.get("imageUrl");
    const isPrimary = form.get("isPrimary") === "true";
    if (typeof altText !== "string" || altText.length > 500 || files.length > 10 ||
        files.some(file => typeof file === "string" || file.size === 0 || file.size > 5 * 1024 * 1024)) {
      return NextResponse.json({ error: "Provide up to 10 non-empty images (5 MB each) and alt text up to 500 characters." }, { status: 400 });
    }
    // Existing URL attachment remains supported, but executable/inline data is not an image URL.
    if (!files.length) {
      let validUrl = false;
      try { validUrl = typeof directUrl === "string" && directUrl.length <= 2048 && new URL(directUrl).protocol === "https:"; } catch {}
      if (!validUrl) return NextResponse.json({ error: "Provide image files or a valid HTTPS image URL." }, { status: 400 });
    }
    const product = await db.product.findUnique({ where: { id: params.id }, select: { id: true } });
    if (!product) return NextResponse.json({ error: "Save the product before uploading images." }, { status: 404 });

    // Validate the entire batch before performing the first storage write.
    const prepared: Array<{ buffer: Buffer; mimeType: string; extension: string }> = [];
    for (const entry of files) {
      const file = entry as File;
      const buffer = Buffer.from(await file.arrayBuffer());
      const magic = verifyImageMagicBytes(buffer);
      if (!magic.valid || !magic.mimeType || !magic.extension) {
        return NextResponse.json({ error: magic.error || "Unsupported image." }, { status: 400 });
      }
      prepared.push({ buffer, mimeType: magic.mimeType, extension: magic.extension });
    }
    for (const file of prepared) {
      uploaded.push(await uploadFile(BUCKETS.PRODUCT_IMAGES,
        generateFilePath("products", product.id, generateServerFilename(file.extension)), file.buffer, file.mimeType));
    }
    const sources = uploaded.length ? uploaded.map((image, index) => ({ url: image.url, fileSize: prepared[index].buffer.length })) : [{ url: directUrl as string, fileSize: null }];
    const images = await db.$transaction(async tx => {
      // Serialize primary-image and position updates for this product.
      const rows = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM "Product" WHERE id = ${product.id} FOR UPDATE`;
      if (!rows.length) throw new Error("Product no longer exists.");
      const last = await tx.productImage.findFirst({ where: { productId: product.id }, orderBy: { position: "desc" }, select: { position: true } });
      if (isPrimary) await tx.productImage.updateMany({ where: { productId: product.id }, data: { isPrimary: false } });
      const saved = [];
      for (let index = 0; index < sources.length; index++) {
        saved.push(await tx.productImage.create({ data: {
          productId: product.id, ...sources[index], altText: sources.length > 1 ? `${altText} ${index + 1}` : altText,
          isPrimary: isPrimary && index === 0, position: (last?.position ?? -1) + index + 1,
        } }));
      }
      return saved;
    });
    committed = true;
    invalidateCatalogCache();
    return NextResponse.json({ success: true, images });
  } catch {
    // A failed/ambiguous transaction must not delete files that may have committed.
    // Only clean newly uploaded objects after a successful reference check.
    if (!committed && uploaded.length) {
      try {
        const references = await db.productImage.findMany({ where: { url: { in: uploaded.map(image => image.url) } }, select: { url: true } });
        const referenced = new Set(references.map(image => image.url));
        const paths = uploaded.filter(image => !referenced.has(image.url)).map(image => image.path);
        if (!await deleteFiles(BUCKETS.PRODUCT_IMAGES, paths)) console.error("[Product images] Upload cleanup requires retry.");
      } catch { console.error("[Product images] Could not verify upload cleanup; objects retained for reconciliation."); }
    }
    return NextResponse.json({ error: "Images could not be saved. Refresh the product before retrying." }, { status: 503 });
  }
}
