import { NextRequest, NextResponse } from "next/server";
import { verifyAdminAccess } from "@/lib/admin/auth-check";
import { db } from "@/lib/db";
import { z } from "zod";
import { studioSchema } from "@/lib/product-options/model";
import { saveTemplate } from "@/server/product-studio";
export const dynamic = "force-dynamic";
export async function GET(req: NextRequest) {
  const auth = await verifyAdminAccess(req);
  if (!auth.authorized) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const templates = await db.productTemplate.findMany({
    include: { versions: { orderBy: { version: "desc" }, take: 1 } },
  });
  return NextResponse.json(
    templates.flatMap((t) =>
      t.versions.map((v) => ({ name: t.name, studio: { ...(v.definition as object), source: v.id } })),
    ),
  );
}
export async function POST(req: NextRequest) {
  const auth = await verifyAdminAccess(req);
  if (!auth.authorized) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const parsed = z
    .object({ name: z.string().trim().min(1).max(120), studio: studioSchema })
    .safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  return NextResponse.json(
    await db.$transaction((tx) => saveTemplate(tx, parsed.data.name, parsed.data.studio, auth.user!.email)),
  );
}
