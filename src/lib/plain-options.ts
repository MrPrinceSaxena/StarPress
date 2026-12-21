// Database-only products without a published configuration use the same unit in both paths.
export const plainOptions = {
  sizeOptions: [{ id: "std", label: "Standard", multiplier: 1, default: true }],
  materialOptions: [{ id: "std", label: "Standard", extraPricePerUnit: 0, default: true }],
  quantityTiers: [{ quantity: 1, discountPercent: 0, default: true }],
  specifications: {},
  features: [] as string[],
  pricingModel: "unit" as const,
  baseQuantity: 1,
};
