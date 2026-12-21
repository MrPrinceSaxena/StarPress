import type { Prisma } from "@prisma/client";
type Allocation = { id: string; quantity: number; track: boolean };
type Line = { productId: string | null; specs?: unknown };
export function allocations(item: Line): Allocation[] {
  return (item.specs as { allocations?: Allocation[] })?.allocations || [];
}
export async function moveVariants(tx: Prisma.TransactionClient, item: Line, restore = false) {
  const rows = allocations(item);
  for (const row of [...rows].sort((a, b) => a.id.localeCompare(b.id))) {
    if (!row.track) continue;
    const result = await tx.productVariant.updateMany({
      where: {
        id: row.id,
        productId: item.productId!,
        ...(!restore ? { isActive: true, stockQuantity: { gte: row.quantity } } : {}),
      },
      data: { stockQuantity: { increment: restore ? row.quantity : -row.quantity } },
    });
    if (result.count !== 1) throw Object.assign(Error("Variant stock unavailable"), { statusCode: 409 });
  }
  return rows.length > 0;
}
export async function canReallocate(tx: Prisma.TransactionClient, items: Line[]) {
  const needed = new Map<string, number>();
  for (const line of items)
    for (const v of allocations(line)) if (v.track) needed.set(v.id, (needed.get(v.id) || 0) + v.quantity);
  for (const [id, n] of needed) {
    const row = await tx.productVariant.findUnique({ where: { id } });
    if (!row?.isActive || row.stockQuantity < n) return false;
  }
  return true;
}
