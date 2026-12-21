import { studioSchema, responses, Answers } from "./product-options/model";
import { calculate } from "./product-options/price";
import { z } from "zod";
const id = z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/);
const money = z.number().int().min(0).max(100000000);
const choice = z.object({ id, label: z.string().min(1).max(120), pricePaise: money });
export const productConfigurationSchema = z
  .object({
    version: z.union([z.literal(1), z.literal(2)]),
    studio: studioSchema.optional(),
    revision: z.number().int().positive(),
    quantity: z
      .object({
        unit: z.enum(["piece", "pack"]),
        piecesPerUnit: z.number().int().positive().max(1000000),
        minimum: z.number().int().positive(),
        maximum: z.number().int().positive().max(1000000),
        step: z.number().int().positive(),
      })
      .refine(
        (q) => q.maximum >= q.minimum && (q.unit !== "piece" || q.piecesPerUnit === 1),
        "Invalid quantity rules",
      ),
    unitPricePaise: money,
    options: z
      .array(
        z.object({
          id,
          label: z.string().min(1).max(120),
          required: z.boolean(),
          choices: z.array(choice).min(1).max(100),
        }),
      )
      .max(30),
    addOns: z.array(choice.extend({ charge: z.enum(["per_order", "per_unit"]) })).max(30),
    fields: z
      .array(
        z.object({
          id,
          label: z.string().min(1).max(120),
          required: z.boolean(),
          maxLength: z.number().int().min(1).max(5000),
        }),
      )
      .max(30),
    artwork: z.object({ mode: z.enum(["none", "optional", "required"]), instructions: z.string().max(2000) }),
  })
  .superRefine((config, ctx) => {
    if ((config.version === 2) !== !!config.studio)
      ctx.addIssue({ code: "custom", message: "Invalid configuration version" });
    if (config.studio) {
      const q = config.quantity;
      for (const o of config.studio.options.filter((o) => o.enabled)) {
        if (
          o.type === "presets" &&
          o.values.some((v) => {
            const n = Number(v.label);
            return n < q.minimum || n > q.maximum || (n - q.minimum) % q.step !== 0;
          })
        )
          ctx.addIssue({ code: "custom", message: "Quantity presets must match ordering limits and step" });
      }
    }
    for (const entries of [
      config.options,
      config.addOns,
      config.fields,
      ...config.options.map((o) => o.choices),
    ]) {
      if (new Set(entries.map((e) => e.id)).size !== entries.length)
        ctx.addIssue({ code: "custom", message: "Configuration identifiers must be unique" });
    }
  });
export type ProductConfiguration = z.infer<typeof productConfigurationSchema>;

export function priceConfiguration(
  config: ProductConfiguration,
  quantity: number,
  selections: Record<string, string>,
  addOnIds: string[],
  answers: Answers = {},
) {
  const q = config.quantity;
  if (
    !Number.isInteger(quantity) ||
    quantity < q.minimum ||
    quantity > q.maximum ||
    (quantity - q.minimum) % q.step
  )
    throw new Error("Invalid quantity");
  if (Object.keys(selections).some((key) => !config.options.some((o) => o.id === key)))
    throw new Error("Unknown option");
  let unit = config.unitPricePaise;
  for (const option of config.options) {
    const selected = Object.prototype.hasOwnProperty.call(selections, option.id)
      ? selections[option.id]
      : undefined;
    if (!selected && !option.required) continue;
    const value = option.choices.find((c) => c.id === selected);
    if (!value) throw new Error(`Select a valid ${option.label}`);
    unit += value.pricePaise;
  }
  if (new Set(addOnIds).size !== addOnIds.length) throw new Error("Duplicate add-on");
  const result = config.studio
    ? calculate(config.studio, config.unitPricePaise, quantity, answers)
    : undefined;
  let total = result ? result.totalPaise + (unit - config.unitPricePaise) * quantity : unit * quantity;
  for (const selected of addOnIds) {
    const addOn = config.addOns.find((a) => a.id === selected);
    if (!addOn) throw new Error("Unknown add-on");
    total += addOn.pricePaise * (addOn.charge === "per_unit" ? quantity : 1);
  }
  if (!Number.isSafeInteger(total) || total > 9999999999) throw new Error("Price exceeds supported range");
  return {
    ...result,
    totalPaise: total,
    quantity,
    pieces: quantity * q.piecesPerUnit,
    revision: config.revision,
  };
}

export const configurationSelectionSchema = z.object({
  revision: z.number().int().positive(),
  answers: responses.optional(),
  selections: z.record(z.string().max(80), z.string().max(80)).refine((v) => Object.keys(v).length <= 30),
  addOnIds: z.array(z.string().max(80)).max(30),
  fields: z.record(z.string().max(80), z.string().max(5000)).refine((v) => Object.keys(v).length <= 30),
});
export type ConfigurationSelection = z.infer<typeof configurationSelectionSchema>;
export function validateConfigurationSelection(
  config: ProductConfiguration,
  selection: ConfigurationSelection,
) {
  if (!config.studio && selection.answers) throw Error("Unexpected selections");
  if (selection.revision !== config.revision)
    throw new Error("Product options changed. Reconfigure this item.");
  if (Object.keys(selection.fields).some((id) => !config.fields.some((f) => f.id === id)))
    throw new Error("Unknown customization field");
  for (const field of config.fields) {
    const raw = Object.prototype.hasOwnProperty.call(selection.fields, field.id)
      ? selection.fields[field.id]
      : undefined;
    if (raw !== undefined && typeof raw !== "string") throw new Error(`Check ${field.label}`);
    const value = raw?.trim() || "";
    if ((field.required && !value) || value.length > field.maxLength) throw new Error(`Check ${field.label}`);
  }
}
