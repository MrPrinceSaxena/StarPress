import { evaluateFormula } from "./formula";
import { Answers, Studio, Option, visible, combination, choicesFor, quantityControls } from "./model";

const metres = { mm: 0.001, cm: 0.01, m: 1, in: 0.0254, ft: 0.3048 };
export function calculate(s: Studio, base: number, q: number, a: Answers) {
  const options = visible(s, a),
    axes = options.filter((o) => o.axis);
  const summary: string[] = [],
    fees: { price: NonNullable<Option["price"]>; count: number }[] = [];
  let width = 0,
    height = 0,
    area = 0,
    matrix: Option | undefined,
    fixed: number | undefined;
  const allocations: { id: string; sku: string; quantity: number; unitPrice: number; track: boolean }[] = [];
  if (Object.keys(a).some((k) => !options.some((o) => o.id === k)))
    throw Error("Remove hidden or unknown selections");
  for (const o of options) {
    const values = a[o.id] || [];
    const fail = (): never => {
      throw Error("Check " + o.label);
    };
    const number = (x: string) => {
      const n = Number(x);
      if (
        !x?.trim() ||
        !Number.isFinite(n) ||
        n < (o.min ?? 0) ||
        n > (o.max ?? 1000000) ||
        (o.step && Math.abs((n - (o.min ?? 0)) / o.step - Math.round((n - (o.min ?? 0)) / o.step)) > 1e-7)
      )
        fail();
      return n;
    };
    let display: string[] = [];
    if (quantityControls.includes(o.type)) {
      if (values.length) fail();
      number(String(q));
      const preset = o.values.find((v) => Number(v.label) === q);
      if (o.type === "presets" && !o.custom && !preset) fail();
      if (preset?.price) fees.push({ price: preset.price, count: q });
      display = [String(q)];
    } else if (o.type === "matrix") {
      matrix = o;
      if (values.length !== o.values.length || values.reduce((t, x) => t + Number(x), 0) !== q) fail();
      o.values.forEach((v, i) => {
        const n = Number(values[i]);
        if (!Number.isSafeInteger(n) || n < 0) fail();
        if (n) {
          display.push(v.label + " × " + n);
          if (v.price) fees.push({ price: v.price, count: n });
        }
      });
    } else if (!values.length || values.every((x) => !x.trim())) {
      if (o.required) fail();
      continue;
    } else if (o.type === "dimension") {
      if (values.length !== (o.selectUnit ? 3 : 2)) fail();
      const unit = o.selectUnit ? (values[2] as keyof typeof metres) : o.unit || "mm";
      if (!Object.prototype.hasOwnProperty.call(metres, unit)) fail();
      width = number(values[0]) * metres[unit];
      height = number(values[1]) * metres[unit];
      area = width * height;
      if (!area) fail();
      display = [values.slice(0, 2).join(" × ") + " " + unit];
    } else if (choicesFor.includes(o.type)) {
      if (o.type === "multi") number(String(values.length));
      if ((o.type !== "multi" && values.length !== 1) || new Set(values).size !== values.length) fail();
      for (const id of values) {
        const v = o.values.find((c) => c.id === id) ?? fail();
        display.push(v.label);
        if (v.price) fees.push({ price: v.price, count: q });
      }
    } else {
      if (values.length !== 1) fail();
      const x = values[0];
      if (o.type === "number") number(x);
      else if (["checkbox", "toggle"].includes(o.type)) {
        if (x !== "yes") fail();
      } else if (o.type === "date") {
        if (
          !/^\d{4}-\d\d-\d\d$/.test(x) ||
          isNaN(Date.parse(x)) ||
          new Date(x).toISOString().slice(0, 10) !== x
        )
          fail();
      } else if (o.type === "file") {
        if (!/^\/api\/artwork\?path=[\w-]+%2F[a-f0-9-]{36}$/.test(x)) fail();
      } else if (x.length < (o.min ?? 0) || x.length > (o.max ?? 5000)) fail();
      display = [x];
    }
    if (o.price) fees.push({ price: o.price, count: q });
    summary.push(o.label + ": " + display.join(", "));
  }
  for (const f of fees)
    if (f.price.mode === "fixed") {
      if (fixed !== undefined) throw Error("Multiple fixed price overrides");
      fixed = f.price.amount;
    }
  const rate = fixed ?? base;
  if (s.basis === "area" && !area) throw Error("Enter dimensions");
  let subtotal =
    s.basis === "order"
      ? rate
      : s.basis === "batch"
        ? Math.ceil(q / s.batch) * rate
        : s.basis === "area"
          ? Math.round(area * q * rate)
          : rate * q;
  if (s.basis === "formula")
    subtotal = Math.round(
      100 * evaluateFormula(s.formula || "", { base: rate / 100, quantity: q, width, height, area }),
    );
  if (s.variants.length) {
    if (s.basis !== "unit" || fixed !== undefined) throw Error("Use unit pricing with variants");
    subtotal = 0;
    const rows = matrix?.axis
      ? matrix.values.map((c, i) => ({
          n: Number(a[matrix!.id][i]),
          answers: { ...a, [matrix!.id]: [c.id] },
        }))
      : [{ n: q, answers: a }];
    for (const { n, answers } of rows) {
      if (!n) continue;
      const v = s.variants.find((v) => v.key === combination(axes, answers));
      if (!v?.active || (v.track && v.stock < n))
        throw Error("Selected variant unavailable or insufficient stock");
      subtotal += (v.price ?? rate) * n;
      allocations.push({
        id: v.id || v.key,
        sku: v.sku,
        quantity: n,
        unitPrice: (v.price ?? rate) / 100,
        track: v.track,
      });
    }
  }
  const discount =
    s.tiers.filter((t) => t.minimum <= q).sort((a, b) => b.minimum - a.minimum)[0]?.discount ?? 0;
  const discounted = Math.round((subtotal * (100 - discount)) / 100);
  let totalPaise = discounted;
  for (const { price: p, count } of fees) {
    if (p.mode === "area" && !area) throw Error("Enter dimensions");
    totalPaise += Math.round(
      p.amount *
        (p.mode === "unit"
          ? count
          : p.mode === "once"
            ? 1
            : p.mode === "percent"
              ? discounted / 10000
              : p.mode === "area"
                ? area * count
                : 0),
    );
  }
  if (!Number.isSafeInteger(totalPaise) || totalPaise > 9999999999)
    throw Error("Price exceeds supported range");
  return { totalPaise, summary, allocations, subtotal, discount, area };
}
