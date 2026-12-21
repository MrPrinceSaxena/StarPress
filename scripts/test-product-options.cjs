const assert = require("node:assert/strict");
require("ts-node").register({
  transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node" },
});
const { evaluateFormula } = require("../src/lib/product-options/formula");
const { calculate } = require("../src/lib/product-options/price");
const { studioSchema, controls, visible } = require("../src/lib/product-options/model");
const { starters } = require("../src/lib/product-options/templates");
assert.equal(starters.length, 18);
for (const s of starters) studioSchema.parse(s);
const sample = starters.at(-1);
const field = (type, more = {}) => ({
  type,
  label: type,
  name: type,
  id: type,
  required: true,
  enabled: true,
  values: [],
  ...more,
});
const one = (o, value) =>
  calculate(studioSchema.parse({ ...sample, options: [o] }), 10000, 2, { [o.id]: value });
for (const t of ["toggle", "checkbox"]) {
  assert.equal(one(field(t, { price: { mode: "percent", amount: 1500 } }), ["yes"]).totalPaise, 23000);
  assert.throws(() => one(field(t), ["no"]));
}
for (const t of ["text", "custom", "textarea"]) {
  assert.throws(() => one(field(t, { max: 2 }), ["too long"]));
  assert.throws(() => one(field(t), [" "]));
}
for (const t of ["color", "size", "dropdown", "multi", "radio"]) {
  const o = field(t, {
    values: [{ id: "v", label: "V", price: { mode: t === "multi" ? "unit" : "fixed", amount: 500 } }],
  });
  assert.equal(one(o, ["v"]).totalPaise, t === "multi" ? 21000 : 1000);
  assert.throws(() => one(o, ["v", "v"]));
  assert.throws(() => one(o, ["missing"]));
}
assert.throws(() => one(field("date"), ["2026-02-30"]));
assert.throws(() => one(field("number", { min: 1, step: 2 }), ["4"]));
assert.throws(() => one(field("file"), ["https://example.test/file"]));
assert.throws(() => one(field("dimension"), ["-3", "1"]));
assert.throws(() => one(field("text", { enabled: false }), ["hidden"]));
const cards = starters[0];
assert.ok(!visible(cards, { size: ["standard"] }).find((o) => o.id === "dimensions"));
assert.ok(visible(cards, { size: ["custom"] }).find((o) => o.id === "dimensions"));
const sign = studioSchema.parse({
  ...sample,
  options: [field("dimension", { unit: "cm" })],
  basis: "formula",
  formula: "base * area * quantity + 2.5",
});
assert.equal(calculate(sign, 1000, 3, { dimension: ["100", "200"] }).totalPaise, 6250);
for (const invalid of ["globalThis", "process.exit()", "1/0", "1-5", "(1+2", "a.b", "constructor", "1 1"])
  assert.throws(() => evaluateFormula(invalid, {}));
assert.throws(() => calculate(starters[8], 100, 3, { size: ["1", "2", "1", "0", "0"] }));
assert.equal(calculate({ ...sample, basis: "batch", batch: 100 }, 29900, 101, {}).totalPaise, 59800);
console.log(
  "PASS template integrity, visibility, controls, matrix, charges, dimensions, formula grammar and invalid inputs",
);
