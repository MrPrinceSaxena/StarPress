import { Option, Studio, studioSchema } from "./model";
const slug = (v: string) => v.toLowerCase().replace(/[^a-z0-9]+/g, "-");
function opt(
  label: string,
  list = "",
  type: Option["type"] = list ? "dropdown" : "text",
  required = !!list,
): Option {
  const id = slug(label);
  const values = list ? list.split("|").map((label) => ({ label, id: slug(label) })) : [];
  return {
    id,
    name: id,
    label,
    type,
    enabled: true,
    required,
    values,
    ...(values.length && required && type !== "matrix" ? { initial: values[0].id } : {}),
  };
}
const qty = (list = ""): Option => ({
  ...opt("Quantity", list, list ? "presets" : "quantity", true),
  custom: true,
});
const upload = opt("Artwork", "", "file");
const dims = { ...opt("Dimensions", "", "dimension", true), unit: "mm" as const };
const paper = opt("Paper GSM", "250|300|350|400");
const finish = opt("Finish", "Matte|Gloss|Velvet|Uncoated", "radio");
const sides = opt("Printing sides", "Single-sided|Double-sided", "radio");
const size = opt("Size", "A5|A4|A3|Custom", "size");
const custom = (o: Option) => ({ ...dims, when: { id: o.id, value: "custom" } });
const cards = [
  opt("Size", "89 × 51 mm|90 × 54 mm|85 × 55 mm|Custom", "size"),
  custom(size),
  qty("50|100|200|500|1000"),
  opt("Corner style", "Sharp|Rounded", "radio"),
  paper,
  finish,
  sides,
  opt("Print color", "Full color|Black and white", "radio"),
  ...["Customer name", "Company", "Phone", "Email"].map((x) => opt(x)),
  opt("Address", "", "textarea"),
  opt("Design proof", "Customer artwork|Design assistance", "radio"),
  upload,
];
const color = opt("Color", "White|Black|Red|Blue|Navy|Grey|Custom", "color");
color.values.forEach(
  (v, i) => (v.color = ["#ffffff", "#121212", "#dc2626", "#2563eb", "#172554", "#888888", "#d4a03c"][i]),
);
const apparel = [
  opt("Size", "S|M|L|XL|XXL", "matrix"),
  qty("1|2|5|10|20|50|100"),
  color,
  { ...opt("Custom color", "", "text", true), when: { id: "color", value: "custom" } },
  opt("Fabric", "Cotton|Polyester|Cotton blend"),
  opt("Printing", "Screen printing|DTF|DTG|Heat transfer"),
  opt("Position", "Front|Back|Left chest|Sleeve", "multi"),
  opt("Fit", "Regular|Slim|Oversized"),
  opt("Custom text"),
  upload,
];
const mounting = opt("Mounting", "Wall|Hanging|Stand");
const location = opt("Suitability", "Indoor|Outdoor", "radio");
const print = [size, custom(size), opt("Paper GSM", "90|120|150|200"), sides, qty(), upload];
const text = opt("Custom text");
const definitions: Record<string, Option[]> = {
  "Visiting Cards": cards,
  "Business Cards": cards,
  Letterheads: print,
  Flyers: [...print, finish],
  Brochures: [...print, opt("Fold", "Bi-fold|Tri-fold|Z-fold"), finish],
  Posters: [dims, paper, finish, qty(), upload],
  Banners: [
    { ...dims, unit: "ft", selectUnit: true },
    opt("Material", "Flex|Fabric|Vinyl|Mesh"),
    sides,
    opt("Finishing", "Eyelets|Pole pockets|Cut edge", "multi"),
    qty(),
    upload,
  ],
  "Stickers and Labels": [
    opt("Shape", "Circle|Square|Rectangle|Die-cut|Custom"),
    dims,
    opt("Material", "Paper|Vinyl|Transparent vinyl|Holographic"),
    opt("Finish", "Matte|Gloss|Laminated"),
    opt("Adhesive", "Permanent|Removable"),
    qty(),
    upload,
  ],
  "T-Shirts": apparel,
  Hoodies: apparel,
  Mugs: [
    opt("Capacity (ml)", "250|325|350"),
    color,
    finish,
    opt("Print area", "One side|Both sides|Wrap"),
    text,
    qty(),
    upload,
  ],
  "Photo Prints": [dims, opt("Paper", "Photo paper|Fine art"), finish, qty(), upload],
  "Wedding Invitations": [
    size,
    custom(size),
    paper,
    finish,
    opt("Inserts", "", "number"),
    opt("Language"),
    opt("Message", "", "textarea"),
    qty(),
    upload,
  ],
  Packaging: [
    dims,
    opt("Depth (mm)", "", "number", true),
    opt("Material", "Kraft|Cardboard|Corrugated"),
    opt("Structure", "Box|Sleeve|Pouch"),
    sides,
    finish,
    qty(),
    upload,
  ],
  "Neon Signs": [
    opt("Size", "Small|Medium|Large|Custom", "size"),
    custom(size),
    { ...color, label: "LED color" },
    text,
    opt("Font", "Script|Serif|Sans serif"),
    opt("Material", "LED flex|LED strip"),
    opt("Backboard", "Acrylic|Wood"),
    mounting,
    location,
    opt("Power source", "Adapter|USB"),
    upload,
  ],
  "Acrylic Signs": [
    dims,
    opt("Acrylic type", "Clear|Frosted|Opaque"),
    color,
    opt("Lighting", "None|LED"),
    { ...opt("Backlighting", "", "toggle"), when: { id: "lighting", value: "led" } },
    opt("Logo or text"),
    mounting,
    location,
    upload,
  ],
  "Wooden Wall Art": [dims, color, opt("Material", "Plywood|MDF|Solid wood"), finish, mounting, text, upload],
  "Custom Products": [],
};
export const starters: Studio[] = Object.entries(definitions).map(([type, options]) =>
  studioSchema.parse({
    type,
    options,
    basis: "unit",
    batch: 1,
    variants: [],
    tiers: [],
    specs: [
      ...(/Shirts|Hoodies/.test(type)
        ? ["Fabric composition", "Weight", "Care instructions"]
        : /Signs|Wall Art/.test(type)
          ? ["Thickness", "Installation requirements", "Warranty"]
          : ["Printing technology", "Resolution", "Color profile"]),
      "Material",
      "Dimensions",
      "Surface finish",
      "Production time",
      "Packaging",
    ].map((label) => ({
      group: ["Production time", "Packaging"].includes(label) ? "Delivery" : "Details",
      label,
      value: "",
      visible: false,
    })),
  }),
);
