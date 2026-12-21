import { productConfigurationSchema } from './product-configuration';

export function cartQuantityControls(item: { quantity: number; stockQuantity?: number; specs?: { configurationSelection?: unknown; configuration?: unknown } }) {
  let minimum = 1, maximum = item.stockQuantity ?? 5000, step = 1;
  if (item.specs?.configurationSelection) {
    const parsed = productConfigurationSchema.safeParse(item.specs.configuration);
    if (!parsed.success || parsed.data.studio?.options.some(o=>o.enabled&&o.type==="matrix")) return { decrease: null, increase: null };
    ({ minimum, maximum, step } = parsed.data.quantity);
    if (item.stockQuantity !== undefined) maximum = Math.min(maximum, item.stockQuantity);
  }
  const valid = (quantity: number) => Number.isSafeInteger(quantity) && quantity >= minimum && quantity <= maximum && (quantity - minimum) % step === 0;
  // Align against minimum, including stale saved quantities outside the current range.
  const down = Math.min(minimum + Math.floor((maximum - minimum) / step) * step, minimum + (Math.ceil((item.quantity - minimum) / step) - 1) * step);
  const up = Math.max(minimum, minimum + (Math.floor((item.quantity - minimum) / step) + 1) * step);
  return { decrease: valid(down) ? down : null, increase: valid(up) ? up : null };
}
