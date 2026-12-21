"use client";
import { useState, useEffect, useCallback } from "react";
import { Option, Studio, Variant, choicesFor, controls, studioSchema } from "@/lib/product-options/model";
import { starters } from "@/lib/product-options/templates";
import OptionInputs, { initialAnswers } from "@/components/shop/OptionInputs";
import { visible, Answers } from "@/lib/product-options/model";
import { ProductConfiguration, priceConfiguration } from "@/lib/product-configuration";
import { apiFetch } from "@/lib/admin/services";
import { showToast } from "./ui/Toast";

const uid = () => crypto.randomUUID();
const grid = "grid gap-3 sm:grid-cols-2";
const card = "rounded-xl border border-slate-200 bg-white p-4 space-y-3";
function field(label: string, val: string | number | undefined, set: (x: string) => void, type = "text") {
  return (
    <label className="block min-w-0 text-xs text-slate-600">
      {label}
      <input type={type} value={val ?? ""} onChange={(e) => set(e.target.value)} />
    </label>
  );
}
function select<T extends string>(label: string, val: T, values: readonly T[], set: (x: T) => void) {
  return (
    <label className="block text-xs">
      {label}
      <select value={val} onChange={(e) => set(e.target.value as T)}>
        {values.map((x) => (
          <option key={x} value={x}>
            {x || "None"}
          </option>
        ))}
      </select>
    </label>
  );
}
function check(label: string, value: boolean | undefined, set: (v: boolean) => void) {
  return (
    <label className="inline-flex items-center gap-2 mr-4">
      <input type="checkbox" checked={!!value} onChange={(e) => set(e.target.checked)} />
      {label}
    </label>
  );
}
function effect(p: Option["price"], set: (v: Option["price"]) => void) {
  return (
    <div className={grid}>
      {select("Charge", p?.mode || "", ["", "unit", "once", "percent", "fixed", "area"] as const, (mode) =>
        set(mode ? { mode, amount: p?.amount || 0 } : undefined),
      )}
      {p &&
        field(
          p.mode === "percent" ? "Percent of discounted base" : p.mode === "area" ? "₹ per m²" : "Amount (₹)",
          p.amount / 100,
          (x) => set({ ...p, amount: Math.round(Number(x) * 100) }),
          "number",
        )}
    </div>
  );
}
function reorder<T>(arr: T[], i: number, set: (a: T[]) => void) {
  const move = (n: number) => {
    const a = [...arr];
    a.splice(i + n, 0, ...a.splice(i, 1));
    set(a);
  };
  return (
    <div className="flex flex-wrap gap-2">
      <button disabled={!i} onClick={() => move(-1)}>
        ↑ Up
      </button>
      <button disabled={i === arr.length - 1} onClick={() => move(1)}>
        ↓ Down
      </button>
      <button
        onClick={() => {
          if (confirm("Remove this entry from the draft?")) set(arr.filter((_, j) => j !== i));
        }}
      >
        Remove
      </button>
    </div>
  );
}
function Options({ s, patch }: { s: Studio; patch: (p: Partial<Studio>) => void }) {
  return (
    <>
      {s.options.map((o, i) => {
        const change = (p: Partial<Option>) =>
          patch({ options: s.options.map((x) => (x === o ? { ...o, ...p } : x)) });
        const parents = s.options
          .slice(0, i)
          .filter(
            (x) =>
              x.enabled &&
              x.values.length &&
              ["multi", "size", "dropdown", "radio", "color"].includes(x.type),
          );
        return (
          <details key={o.id} className={card}>
            <summary className="cursor-pointer font-semibold">
              {i + 1}. {o.label} · {o.type} {o.required ? "*" : ""} {!o.enabled && " (hidden)"}
            </summary>
            <div className={grid}>
              {field("Display label", o.label, (label) => change({ label }))}
              {field("Internal name", o.name, (name) => change({ name }))}
              {select("Input type", o.type, controls, (type) => change({ type, initial: undefined }))}
              {field("Placeholder", o.placeholder, (placeholder) => change({ placeholder }))}
              {field("Help text", o.help, (help) => change({ help }))}
              {choicesFor.includes(o.type) ? (
                <label>
                  Default
                  <select value={o.initial || ""} onChange={(e) => change({ initial: e.target.value })}>
                    <option value="">None</option>
                    {o.values.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                field("Default", o.initial, (initial) => change({ initial }))
              )}
              {(["min", "max", "step"] as const).map((k) => (
                <div key={k}>
                  {field(k, o[k], (v) => change({ [k]: v === "" ? undefined : Number(v) }), "number")}
                </div>
              ))}
              {o.type === "dimension" &&
                select("Unit", o.unit || "mm", ["mm", "cm", "m", "in", "ft"] as const, (unit) =>
                  change({ unit }),
                )}
            </div>
            {check("Enabled", o.enabled, (enabled) => change({ enabled }))}
            {check("Required", o.required, (required) => change({ required }))}
            {o.type === "dimension" &&
              check("Customer selects unit", o.selectUnit, (selectUnit) => change({ selectUnit }))}
            {o.type === "presets" &&
              check("Allow other quantities", o.custom, (custom) => change({ custom }))}
            {check("Defines inventory variants", o.axis, (axis) => change({ axis }))}
            <label className="block">
              Show when
              <select
                value={o.when ? o.when.id + "=" + o.when.value : ""}
                onChange={(e) => {
                  const [id, value] = e.target.value.split("=");
                  change({ when: id ? { id, value } : undefined });
                }}
              >
                <option value="">Always</option>
                {parents.flatMap((x) =>
                  x.values.map((v) => (
                    <option key={x.id + v.id} value={x.id + "=" + v.id}>
                      {x.label} • {v.label}
                    </option>
                  )),
                )}
              </select>
            </label>
            {effect(o.price, (price) => change({ price }))}
            {choicesFor.includes(o.type) && (
              <>
                {o.values.map((v, j) => {
                  const update = (p: Partial<typeof v>) =>
                    change({ values: o.values.map((a) => (a === v ? { ...a, ...p } : a)) });
                  return (
                    <div key={v.id} className="space-y-2 p-3 bg-slate-50 rounded-lg">
                      {field("Choice", v.label, (label) => update({ label }))}
                      {o.type === "color" &&
                        field("Swatch", v.color || "#ffffff", (color) => update({ color }), "color")}
                      {effect(v.price, (price) => update({ price }))}
                      {reorder(o.values, j, (values) =>
                        change({
                          values,
                          initial: values.some((v) => v.id === o.initial) ? o.initial : undefined,
                        }),
                      )}
                    </div>
                  );
                })}
                <button onClick={() => change({ values: [...o.values, { id: uid(), label: "New choice" }] })}>
                  + Choice
                </button>
              </>
            )}
            {reorder(s.options, i, (options) => patch({ options }))}
            <button
              onClick={() =>
                patch({
                  options: [
                    ...s.options,
                    {
                      ...structuredClone(o),
                      id: uid(),
                      axis: false,
                      label: o.label + " copy",
                      name: o.name + "-" + s.options.length,
                    },
                  ],
                })
              }
            >
              Duplicate option
            </button>
          </details>
        );
      })}
      <button
        onClick={() =>
          patch({
            options: [
              ...s.options,
              {
                id: uid(),
                label: "New option",
                name: "option-" + uid().slice(0, 6),
                enabled: true,
                required: false,
                type: "text",
                values: [],
              },
            ],
          })
        }
      >
        + Add option
      </button>
    </>
  );
}
function Variants({
  s,
  patch,
  images,
}: {
  s: Studio;
  patch: (p: Partial<Studio>) => void;
  images: string[];
}) {
  const axes = s.options.filter((o) => o.enabled && o.axis);
  const [pick, set] = useState<Record<string, string>>({});
  return (
    <>
      <p>
        Mark required choices as inventory axes in Customer Options. Add only combinations you sell. Other
        combinations will be unavailable. Use unit pricing.
      </p>
      {axes.map((o) => (
        <label key={o.id}>
          {o.label}
          <select value={pick[o.id] || ""} onChange={(e) => set({ ...pick, [o.id]: e.target.value })}>
            <option value="">Select…</option>
            {o.values.map((v) => (
              <option key={v.id} value={v.id}>
                {v.label}
              </option>
            ))}
          </select>
        </label>
      ))}
      <button
        disabled={!axes.length || axes.some((o) => !pick[o.id])}
        onClick={() => {
          const key = axes
            .map((o) => o.id + "=" + pick[o.id])
            .sort()
            .join("|");
          if (s.variants.some((v) => v.key === key)) return showToast("Already added", "error");
          patch({
            variants: [...s.variants, { key, sku: "", stock: 0, active: true, track: true, images: [] }],
          });
        }}
      >
        Add selected combination
      </button>
      {s.variants.map((v, i) => {
        const update = (p: Partial<Variant>) =>
          patch({ variants: s.variants.map((x) => (x === v ? { ...v, ...p } : x)) });
        return (
          <details key={v.key} className={card}>
            <summary>
              {axes
                .map((o) => o.values.find((x) => v.key.split("|").includes(o.id + "=" + x.id))?.label)
                .join(" / ")}{" "}
              · {v.sku} · {v.stock} in stock
            </summary>
            <div className={grid}>
              {field("SKU", v.sku, (sku) => update({ sku }))}
              {field("Barcode", v.barcode, (barcode) => update({ barcode }))}
              {field("Stock", v.stock, (x) => update({ stock: Number(x) }), "number")}
              {(["price", "compare", "cost"] as const).map((k) => (
                <div key={k}>
                  {field(
                    k + " (₹)",
                    v[k] === undefined ? "" : v[k]! / 100,
                    (x) => update({ [k]: x === "" ? undefined : Math.round(Number(x) * 100) }),
                    "number",
                  )}
                </div>
              ))}
              {field("Weight in grams", v.weight, (x) => update({ weight: Number(x) }), "number")}
              {field("Dimensions", v.dimensions, (dimensions) => update({ dimensions }))}
            </div>
            {check("Available", v.active, (active) => update({ active }))}
            {check("Track stock", v.track, (track) => update({ track }))}
            <div>
              {images.map((url, j) => (
                <span key={url}>
                  {check("Image " + (j + 1), v.images.includes(url), (yes) =>
                    update({ images: yes ? [...v.images, url] : v.images.filter((x) => x !== url) }),
                  )}
                </span>
              ))}
            </div>
            {reorder(s.variants, i, (variants) => patch({ variants }))}
          </details>
        );
      })}
    </>
  );
}
function Preview({ config }: { config: ProductConfiguration }) {
  const [a, set] = useState<Answers>(() => initialAnswers(config));
  const [qty, quantity] = useState(config.quantity.minimum);
  const options = visible(config.studio!, a);
  let price = "";
  try {
    const visibleAnswers = Object.fromEntries(
      Object.entries(a).filter(([k]) => options.some((o) => o.id === k)),
    );
    price = "₹" + (priceConfiguration(config, qty, {}, [], visibleAnswers).totalPaise / 100).toFixed(2);
  } catch (e) {
    price = (e as Error).message;
  }
  return (
    <div className={card}>
      <OptionInputs
        options={options}
        a={a}
        set={set}
        q={config.quantity}
        quantity={qty}
        setQuantity={quantity}
      />
      <strong>{price}</strong>
    </div>
  );
}
export default function OptionStudio({
  tab,
  s,
  set,
  images,
  config,
}: {
  tab: string;
  s?: Studio;
  set: (s: Studio) => void;
  images: string[];
  config?: ProductConfiguration;
}) {
  const [templates, update] = useState<{ name: string; studio: Studio }[]>([]);
  const load = useCallback(
    () =>
      apiFetch<typeof templates>("/api/admin/product-templates")
        .then(update)
        .catch((e) => showToast(e.message, "error")),
    [],
  );
  useEffect(() => {
    if (tab === "type") void load();
  }, [tab, load]);
  function apply(next: Studio) {
    const copy = structuredClone(next);
    if (!s && config && !confirm("Keep your existing ordering settings and add the selected template?"))
      return;
    if (s) {
      const extra = copy.options.filter((o) => !s.options.some((x) => o.id === x.id || o.name === x.name));
      if (
        !confirm(
          "Switch to " +
            copy.type +
            "? New groups: " +
            (extra.map((o) => o.label).join(", ") || "none") +
            ". Existing groups: " +
            s.options.map((o) => o.label).join(", ") +
            ". Live ordering stays unchanged until publication.",
        )
      )
        return;
      if (confirm("Merge missing groups and keep current settings? Cancel to review replacement.")) {
        return set({
          ...s,
          ordering: undefined,
          type: copy.type,
          source: copy.source,
          options: [...s.options, ...extra],
          specs: [...s.specs, ...copy.specs.filter((x) => !s.specs.some((y) => x.label === y.label))],
        });
      }
      if (s.variants.length)
        return showToast("Remove inventory links explicitly before replacing this template", "error");
      if (
        !confirm(
          "Replace " +
            s.options.length +
            " groups and " +
            s.specs.length +
            " specifications? Unsaved work will be lost.",
        )
      )
        return;
    }
    set(copy);
  }
  const patch = (p: Partial<Studio>) => s && set({ ...s, ...p });
  const list = [
    ...templates,
    ...starters
      .filter((x) => !templates.some((t) => t.name === x.type && t.studio.type === x.type))
      .map((studio) => ({ name: studio.type, studio })),
  ];
  return (
    <div className="space-y-4 text-sm text-slate-800 [&_input:not([type=checkbox])]:w-full [&_input]:border [&_input]:rounded-lg [&_input]:p-2 [&_select]:w-full [&_select]:p-2 [&_select]:border [&_select]:rounded-lg [&_button]:bg-slate-100 [&_button]:rounded-lg [&_button]:px-3 [&_button]:py-2 [&_button:disabled]:opacity-40">
      {tab === "type" && (
        <>
          <h2 className="font-bold text-lg">{s?.type || "Choose a product type"}</h2>
          <select
            aria-label="Product template"
            value=""
            onChange={(e) => apply(list[Number(e.target.value)].studio)}
          >
            <option disabled value="">
              Load a template…
            </option>
            {list.map((t, i) => (
              <option key={i} value={i}>
                {t.name === t.studio.type ? t.name : t.studio.type + " / " + t.name}
              </option>
            ))}
          </select>
          {s && (
            <>
              {field("Product type • enter a new name to create one", s.type, (type) =>
                patch({ type, source: undefined }),
              )}
              <p>
                {s.options.length} options · {s.specs.length} specifications. Reusable templates exclude
                inventory records.
              </p>
              <button
                onClick={async () => {
                  const name = prompt("Template name. Reusing a name saves a new version.", s.type);
                  if (!name) return;
                  try {
                    const studio = studioSchema.parse({ ...s, ordering: config?.quantity });
                    const v = await apiFetch<{ id: string }>("/api/admin/product-templates", {
                      method: "POST",
                      body: JSON.stringify({ name, studio }),
                    });
                    patch({ source: v.id });
                    await load();
                    showToast("Template saved");
                  } catch (e) {
                    showToast((e as Error).message, "error");
                  }
                }}
              >
                Save as reusable template
              </button>
            </>
          )}
        </>
      )}
      {!s && tab !== "type" && <p>Choose a product type to configure these settings.</p>}
      {s && config && tab === "options" && (
        <details>
          <summary className="cursor-pointer font-semibold">Preview customer options and price</summary>
          <Preview key={JSON.stringify(s)} config={config} />
        </details>
      )}
      {s && tab === "options" && <Options s={s} patch={patch} />}
      {s && tab === "variants" && <Variants s={s} patch={patch} images={images} />}
      {s && tab === "specs" && (
        <>
          {s.specs.map((v, i) => {
            const update = (p: Partial<typeof v>) =>
              patch({ specs: s.specs.map((x) => (x === v ? { ...v, ...p } : x)) });
            return (
              <div className={card} key={i}>
                <div className={grid}>
                  {field("Group", v.group, (group) => update({ group }))}
                  {field("Specification", v.label, (label) => update({ label }))}
                </div>
                {field("Confirmed value", v.value, (value) => update({ value }))}
                {check("Visible", v.visible, (visible) => update({ visible }))}
                {reorder(s.specs, i, (specs) => patch({ specs }))}
              </div>
            );
          })}
          <button
            onClick={() =>
              patch({
                specs: [
                  ...s.specs,
                  { group: "Details", label: "New specification", value: "", visible: false },
                ],
              })
            }
          >
            + Add specification
          </button>
        </>
      )}
      {s && tab === "pricing" && (
        <div className={card}>
          {select(
            "Base price applies per",
            s.basis,
            ["unit", "order", "batch", "area", "formula"] as const,
            (basis) => patch({ basis }),
          )}
          {s.basis === "formula" && (
            <>
              {field("Line amount in ₹", s.formula, (formula) => patch({ formula }))}
              <p>
                Use base (₹), quantity, width and height (m), area (m²), parentheses and + − * /. Example:
                base * area * quantity
              </p>
            </>
          )}
          {s.basis === "batch" &&
            field("Units per batch", s.batch, (x) => patch({ batch: Number(x) }), "number")}
          {s.basis === "area" && <p>Base price × square metres × quantity</p>}
          {s.tiers.map((t, i) => (
            <div key={i} className={grid}>
              {field(
                "Minimum units",
                t.minimum,
                (x) => patch({ tiers: s.tiers.map((a) => (a === t ? { ...a, minimum: Number(x) } : a)) }),
                "number",
              )}
              {field(
                "Base discount %",
                t.discount,
                (x) => patch({ tiers: s.tiers.map((a) => (a === t ? { ...a, discount: Number(x) } : a)) }),
                "number",
              )}
              {reorder(s.tiers, i, (tiers) => patch({ tiers }))}
            </div>
          ))}
          <button onClick={() => patch({ tiers: [...s.tiers, { minimum: 1, discount: 0 }] })}>
            + Quantity discount
          </button>
        </div>
      )}
    </div>
  );
}
