import type { CartItem } from "@/context/CartContext";
import {
  configurationSelectionSchema,
  priceConfiguration,
  productConfigurationSchema,
} from "@/lib/product-configuration";

export default function SelectionSummary({ item }: { item: CartItem }) {
  if (!item.specs?.configurationSelection) return null;
  try {
    const config = productConfigurationSchema.parse(item.specs.configuration);
    const selection = configurationSelectionSchema.parse(item.specs.configurationSelection);
    const priced = priceConfiguration(
      config,
      item.quantity,
      selection.selections,
      selection.addOnIds,
      selection.answers,
    );
    const lines = [
      ...(priced.summary || []),
      ...config.options.flatMap((o) =>
        o.choices.filter((c) => selection.selections[o.id] === c.id).map((c) => o.label + ": " + c.label),
      ),
      ...config.fields
        .filter((f) => selection.fields[f.id])
        .map((f) => f.label + ": " + selection.fields[f.id]),
      ...config.addOns.filter((a) => selection.addOnIds.includes(a.id)).map((a) => a.label),
    ];
    if (!lines.length) return null;
    return (
      <details className="text-xs text-text-secondary">
        <summary className="cursor-pointer">Selected options ({lines.length})</summary>
        <ul>
          {lines.map((x, i) => (
            <li className="break-words" key={i}>
              {x.includes("/api/artwork?") ? "Artwork attached" : x}
            </li>
          ))}
        </ul>
      </details>
    );
  } catch {
    return <p>Reconfigure this item before checkout.</p>;
  }
}
