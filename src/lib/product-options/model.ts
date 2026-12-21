import { evaluateFormula } from "./formula";
import { z } from "zod";
export const controls = [
  "dropdown",
  "radio",
  "checkbox",
  "multi",
  "color",
  "size",
  "presets",
  "quantity",
  "slider",
  "text",
  "textarea",
  "number",
  "dimension",
  "file",
  "date",
  "toggle",
  "custom",
  "matrix",
] as const;
export const choicesFor = ["dropdown", "radio", "multi", "color", "size", "matrix", "presets"];
export const quantityControls = ["quantity", "slider", "presets"];
const key = z
  .string()
  .regex(/^[A-Za-z0-9_-]{1,80}$/)
  .refine((k) => !(k in Object.prototype));
const label = z.string().trim().min(1).max(120);
const money = z.number().int().min(0).max(100000000);
const effect = z
  .object({ mode: z.enum(["unit", "once", "percent", "fixed", "area"]), amount: money })
  .strict();
const value = z
  .object({
    id: key,
    label,
    color: z
      .string()
      .regex(/^#[a-fA-F0-9]{6}$/)
      .optional(),
    price: effect.optional(),
  })
  .strict();
export const option = z
  .object({
    id: key,
    name: label,
    label,
    type: z.enum(controls),
    values: z.array(value).max(100),
    help: z.string().max(500).optional(),
    placeholder: z.string().max(200).optional(),
    enabled: z.boolean(),
    required: z.boolean(),
    initial: z.string().max(5000).optional(),
    min: z.number().nonnegative().optional(),
    max: z.number().nonnegative().optional(),
    step: z.number().positive().optional(),
    when: z.object({ id: key, value: key }).optional(),
    price: effect.optional(),
    axis: z.boolean().optional(),
    selectUnit: z.boolean().optional(),
    unit: z.enum(["mm", "cm", "in", "ft", "m"]).optional(),
    custom: z.boolean().optional(),
  })
  .strict();
const variant = z
  .object({
    key: z.string().min(1).max(1000),
    sku: label,
    barcode: z.string().max(100).optional(),
    stock: z.number().int().min(0).max(10000000),
    previousStock: z.number().int().optional(),
    price: money.optional(),
    compare: money.optional(),
    cost: money.optional(),
    active: z.boolean(),
    track: z.boolean(),
    weight: z.number().nonnegative().optional(),
    dimensions: z.string().max(120).optional(),
    images: z.array(z.string().max(2048)).max(10),
    id: key.optional(),
  })
  .strict();
export const studioSchema = z
  .object({
    ordering: z
      .object({
        unit: z.enum(["piece", "pack"]),
        piecesPerUnit: z.number().int().positive().max(1000000),
        minimum: z.number().int().positive(),
        maximum: z.number().int().positive().max(1000000),
        step: z.number().int().positive(),
      })
      .optional(),
    type: label,
    source: key.optional(),
    options: z.array(option).max(60),
    specs: z
      .array(z.object({ group: label, label, value: z.string().max(2000), visible: z.boolean() }))
      .max(150),
    formula: z.string().max(250).optional(),
    basis: z.enum(["unit", "order", "batch", "area", "formula"]),
    batch: z.number().int().positive().max(1000000),
    tiers: z
      .array(z.object({ minimum: z.number().int().positive(), discount: z.number().min(0).max(100) }))
      .max(50),
    variants: z.array(variant).max(500),
  })
  .strict()
  .superRefine((s, ctx) => {
    const check = (ok: unknown, message: string) => {
      if (!ok) ctx.addIssue({ code: "custom", message });
    };
    const unique = (a: unknown[]) => new Set(a).size === a.length;
    check(
      unique(s.options.map((o) => o.id)) && unique(s.options.map((o) => o.name)),
      "Use unique option names and IDs",
    );
    const active = s.options.filter((o) => o.enabled);
    if (s.basis === "formula") {
      try {
        evaluateFormula(s.formula || "", { base: 100, quantity: 10, width: 1, height: 1, area: 1 });
      } catch {
        check(false, "Check price formula");
      }
    }
    if (s.basis === "area" || (s.basis === "formula" && /width|height|area/.test(s.formula || "")))
      check(
        active.some((o) => o.type === "dimension" && o.required && !o.when),
        "Add required dimensions for this price",
      );
    check(
      active.filter((o) => o.type === "dimension").length <= 1,
      "Use one dimension pair for area pricing",
    );
    check(
      active.filter((o) => o.type === "matrix").every((o) => o.required && !o.when),
      "Matrix must be required and unconditional",
    );

    check(active.filter((o) => quantityControls.includes(o.type)).length <= 1, "Choose one quantity control");
    check(active.filter((o) => o.type === "matrix").length <= 1, "Choose one matrix");
    check(active.filter((o) => o.type === "file").length <= 1, "Use one artwork upload");
    check(
      unique(s.variants.map((v) => v.key)) && unique(s.variants.map((v) => v.sku.toUpperCase())),
      "Duplicate variant or SKU",
    );
    check(unique(s.tiers.map((t) => t.minimum)), "Duplicate tier");
    for (const [i, o] of active.entries()) {
      check(
        !choicesFor.includes(o.type) || (o.values.length && unique(o.values.map((v) => v.id))),
        o.label + " needs unique choices",
      );
      if (o.type === "matrix")
        check(
          o.values.every((v) => !v.price || v.price.mode === "unit"),
          "Matrix choices support unit surcharges",
        );
      if (o.type === "multi")
        check(
          o.values.every((v) => v.price?.mode !== "fixed"),
          "Use one fixed price override",
        );
      if (o.type === "multi") check((o.min || 0) <= o.values.length, "Too few choices for " + o.label);
      check((o.min ?? 0) <= (o.max ?? Infinity), "Check range for " + o.label);
      if (o.when)
        check(
          active
            .slice(0, i)
            .some(
              (p) =>
                ["multi", "size", "dropdown", "radio", "color"].includes(p.type) &&
                p.id === o.when!.id &&
                p.values.some((v) => v.id === o.when!.value),
            ),
          "Condition must refer to an earlier active choice for " + o.label,
        );
      if (o.axis)
        check(
          ["radio", "dropdown", "size", "color", "matrix"].includes(o.type) && o.required && !o.when,
          "Variant axes must be required, unconditional selectors",
        );
      if (o.initial && choicesFor.includes(o.type))
        check(
          o.values.some((v) => v.id === o.initial),
          "Check default for " + o.label,
        );
      if (o.type === "presets")
        check(
          o.values.every((v) => /^[1-9]\d*$/.test(v.label)),
          "Use positive integer presets",
        );
    }
    if (s.variants.length) {
      const axes = active.filter((o) => o.axis);
      check(
        axes.length &&
          s.variants.every((v) => {
            const parts = v.key.split("|");
            return (
              [...parts].sort().join("|") === v.key &&
              parts.length === axes.length &&
              axes.every((o) => o.values.some((c) => parts.includes(o.id + "=" + c.id)))
            );
          }),
        "Review variants after changing options",
      );
    }
  });
export type Studio = z.infer<typeof studioSchema>;
export type Option = Studio["options"][number];
export type Variant = Studio["variants"][number];
export const responses = z
  .record(key, z.array(z.string().max(5000)).max(100))
  .refine((a) => Object.keys(a).length <= 60);
export type Answers = z.infer<typeof responses>;
export function visible(s: Studio, a: Answers) {
  const found = new Set<string>();
  return s.options.filter((o) => {
    if (!o.enabled || (o.when && (!found.has(o.when.id) || !a[o.when.id]?.includes(o.when.value))))
      return false;
    found.add(o.id);
    return true;
  });
}
export const combination = (axes: Option[], a: Answers) =>
  axes
    .map((o) => o.id + "=" + a[o.id]?.[0])
    .sort()
    .join("|");
