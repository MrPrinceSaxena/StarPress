"use client";
import { Answers, Option, quantityControls } from "@/lib/product-options/model";
import { ProductConfiguration } from "@/lib/product-configuration";
export function initialAnswers(c: ProductConfiguration) {
  const a: Answers = {};
  for (const o of c.studio?.options || []) {
    if (o.type === "matrix")
      a[o.id] = o.values.map((v, i) =>
        String((o.initial ? o.initial === v.id : i === 0) ? c.quantity.minimum : 0),
      );
    else if (o.initial && !quantityControls.includes(o.type) && o.type !== "file")
      a[o.id] = o.type === "dimension" ? o.initial.split("x") : [o.initial];
  }
  return a;
}
export default function OptionInputs({
  options,
  a,
  set,
  q,
  quantity,
  setQuantity,
}: {
  options: Option[];
  a: Answers;
  set: (a: Answers) => void;
  q: ProductConfiguration["quantity"];
  quantity: number;
  setQuantity: (n: number) => void;
}) {
  const matrix = options.find((o) => o.type === "matrix");
  const style = "rounded-xl border border-border-subtle bg-bg-surface p-3 text-text-primary w-full";
  return (
    <>
      {options.map((o) => {
        const x = a[o.id] || [];
        const update = (v: string[]) => set({ ...a, [o.id]: v });
        const toggle = (id: string) => update(x.includes(id) ? x.filter((i) => i !== id) : [...x, id]);
        const attrs = {
          placeholder: o.placeholder,
          min: o.min,
          max: o.max,
          step: o.step ?? "any",
          className: style,
          "aria-label": o.label,
        };
        const choose = (n: number) => {
          if (matrix) {
            const counts = matrix.values.map((_, i) => Number(a[matrix.id]?.[i] || 0));
            const remaining = n - counts.slice(1).reduce((t, c) => t + c, 0);
            if (remaining < 0) return;
            update([String(remaining), ...counts.slice(1).map(String)]);
          }
          setQuantity(n);
        };
        const charge = (c: Option["values"][number]) =>
          c.price
            ? " · " +
              (c.price.mode === "percent"
                ? c.price.amount / 100 + "%"
                : "₹" + c.price.amount / 100 + " " + c.price.mode)
            : "";
        function render() {
          switch (o.type) {
            case "matrix":
              return (
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                  {o.values.map((v, i) => (
                    <label key={v.id} className="text-sm">
                      {v.label}
                      {charge(v)}
                      <input
                        className={style}
                        type="number"
                        min="0"
                        step="1"
                        value={x[i] ?? "0"}
                        onChange={(e) => {
                          const counts = o.values.map((_, j) => (j === i ? e.target.value : x[j] || "0"));
                          update(counts);
                          setQuantity(counts.reduce((n, v) => n + Number(v), 0));
                        }}
                      />
                    </label>
                  ))}
                  <strong>Total {quantity}</strong>
                </div>
              );
            case "presets":
            case "slider":
            case "quantity":
              return (
                <div className="flex flex-wrap gap-2">
                  {o.type === "presets" &&
                    o.values.map((v) => (
                      <button
                        key={v.id}
                        aria-pressed={quantity === Number(v.label)}
                        className="px-3 py-2 rounded-lg border aria-pressed:bg-brand-yellow aria-pressed:text-black"
                        onClick={() => choose(Number(v.label))}
                      >
                        {v.label}
                        {charge(v)}
                      </button>
                    ))}
                  {(o.type !== "presets" || o.custom) && (
                    <input
                      {...attrs}
                      type={o.type === "slider" ? "range" : "number"}
                      min={q.minimum}
                      step={q.step}
                      max={q.maximum}
                      value={quantity || ""}
                      onChange={(e) => choose(Number(e.target.value))}
                    />
                  )}
                  <span>
                    {quantity} {q.unit}(s){matrix ? " • changing total adjusts the first size" : ""}
                  </span>
                </div>
              );
            case "dropdown":
              return (
                <select
                  {...attrs}
                  value={x[0] || ""}
                  onChange={(e) => update(e.target.value ? [e.target.value] : [])}
                >
                  <option value="">{o.placeholder || "Choose…"}</option>
                  {o.values.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label}
                      {charge(v)}
                    </option>
                  ))}
                </select>
              );
            case "color":
            case "multi":
            case "radio":
            case "size":
              return (
                <div className="flex flex-wrap gap-2">
                  {o.values.map((v) => (
                    <label
                      key={v.id}
                      className={
                        "cursor-pointer rounded-xl flex gap-2 items-center border px-3 py-2 " +
                        (x.includes(v.id)
                          ? "border-brand-yellow ring-1 ring-brand-yellow"
                          : "border-border-subtle")
                      }
                    >
                      <input
                        name={o.id}
                        type={o.type === "multi" ? "checkbox" : "radio"}
                        checked={x.includes(v.id)}
                        onChange={() => (o.type === "multi" ? toggle(v.id) : update([v.id]))}
                      />
                      {o.type === "color" && (
                        <span
                          className="inline-block h-5 w-5 rounded-full border"
                          style={{ backgroundColor: v.color }}
                        />
                      )}
                      {v.label}
                      {charge(v)}
                    </label>
                  ))}
                  {!o.required && <button onClick={() => update([])}>Clear</button>}
                </div>
              );
            case "checkbox":
            case "toggle":
              return (
                <input
                  aria-label={o.label}
                  role={o.type === "toggle" ? "switch" : undefined}
                  type="checkbox"
                  checked={x.includes("yes")}
                  onChange={() => toggle("yes")}
                />
              );
            case "textarea":
              return (
                <textarea
                  className={style}
                  aria-label={o.label}
                  placeholder={o.placeholder}
                  value={x[0] || ""}
                  onChange={(e) => update([e.target.value])}
                />
              );
            case "dimension":
              return (
                <div className="flex gap-3 items-center">
                  {["Width", "Height"].map((label, i) => (
                    <label key={i}>
                      {label} ({(o.selectUnit && x[2]) || o.unit || "mm"})
                      <input
                        {...attrs}
                        aria-label={label}
                        type="number"
                        value={x[i] || ""}
                        onChange={(e) =>
                          update([
                            ...(i ? [x[0] || "", e.target.value] : [e.target.value, x[1] || ""]),
                            ...(o.selectUnit ? [x[2] || o.unit || "mm"] : []),
                          ])
                        }
                      />
                    </label>
                  ))}
                  {o.selectUnit && (
                    <select
                      aria-label="Measurement unit"
                      value={x[2] || o.unit || "mm"}
                      onChange={(e) => update([x[0] || "", x[1] || "", e.target.value])}
                    >
                      {["mm", "cm", "m", "in", "ft"].map((u) => (
                        <option key={u}>{u}</option>
                      ))}
                    </select>
                  )}
                </div>
              );
            default:
              return (
                <input
                  {...attrs}
                  type={["number", "date"].includes(o.type) ? o.type : "text"}
                  value={x[0] || ""}
                  onChange={(e) => update([e.target.value])}
                />
              );
          }
        }
        if (o.type === "file") return null;
        return (
          <fieldset key={o.id} className="min-w-0 space-y-2">
            <legend className="font-semibold">
              {o.label}
              {o.required ? " *" : ""}
            </legend>
            {o.help && <p className="text-sm">{o.help}</p>}
            {render()}
          </fieldset>
        );
      })}
    </>
  );
}
