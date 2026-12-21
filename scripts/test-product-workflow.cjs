// Run against a disposable migrated localhost database only.
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const url = new URL(process.env.STAR_TEST_DATABASE_URL);
assert.equal(url.hostname, "127.0.0.1");
assert.equal(url.pathname, "/star_test");
assert.equal(url.search, "");
Object.assign(process.env, {
  DATABASE_URL: url.href,
  DIRECT_URL: url.href,
  NODE_ENV: "test",
  PRODUCT_CONFIGURATION_ENABLED: "true",
});
require("ts-node").register({
  transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx" },
});
const root = process.cwd();
const Module = require("node:module");
const resolve = Module._resolveFilename;
Module._resolveFilename = function (name, ...args) {
  return resolve.call(this, name.startsWith("@/") ? path.join(root, "src", name.slice(2)) : name, ...args);
};
const temp = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "star-workflow-"));
process.chdir(temp);
const { db } = require("@/lib/db");
const { productService } = require("@/lib/admin/services");
const { starters } = require("@/lib/product-options/templates");
const { initialAnswers } = require("@/components/shop/OptionInputs");
const { priceConfiguration, productConfigurationSchema } = require("@/lib/product-configuration");
const { getLiveProductBySlug } = require("@/server/products");
const { readPublishedConfiguration } = require("@/server/product-configuration");
const { createOrder, updateOrderStatus } = require("@/server/orders");
const { quoteOrder } = require("@/server/quote");
const { orderInputSchema } = require("@/lib/validation/commerce");
const { visible } = require("@/lib/product-options/model");
const { cartQuantityControls } = require("@/lib/cart-quantity");
const actor = "tester@example.test";
const run = Date.now().toString(36);
const mock = (id, exports) => (require.cache[require.resolve(id)] = { exports, loaded: true });
mock("@/lib/admin/auth-check", {
  verifyAdminAccess: async () => ({ authorized: true, user: { email: actor } }),
});
mock("next/cache", { revalidatePath() {} });
global.fetch = async (url, opts = {}) => {
  const [, , , type, id, sub] = url.split("/");
  const route = require("@/app/api/admin/" + type + (id === "bulk" ? "/bulk" : id ? "/[id]" : "") + (sub ? "/" + sub : "") + "/route");
  const request = new Request("http://localhost" + url, opts);
  return route[opts.method || "GET"](request, { params: { id } });
};
const shippingAddress = {
  fullName: "Test Buyer",
  phone: "9999999999",
  email: actor,
  addressLine1: "Fixture",
  city: "Delhi",
  state: "Delhi",
  pincode: "110001",
};
const selection = (revision, answers) => ({ revision, selections: {}, fields: {}, addOnIds: [], answers });
async function main() {
  if (process.env.STAR_TEST_CART) {
    const cart = JSON.parse(fs.readFileSync(process.env.STAR_TEST_CART, "utf8"));
    assert.equal(cart.length, 3);
    const input = orderInputSchema.parse({
      items: cart.map((it) => ({
        productId: it.productId,
        quantity: it.quantity,
        productSlug: it.productSlug,
        configuration: it.specs.configurationSelection,
        productionNotes: it.customizations.notes,
        previewUrl: it.imageSrc,
      })),
      shippingAddress,
    });
    const q = await quoteOrder(input);
    assert.equal(
      q.subtotal,
      cart.reduce((n, it) => n + it.price * it.quantity, 0),
    );
    const { order } = await createOrder(input);
    assert.equal(order.items.length, 3);
    for (const it of cart)
      assert.deepEqual(
        order.items.find((i) => i.productId === it.productId).specs.configurationSelection,
        it.specs.configurationSelection,
      );
    console.log("PASS browser cart through checkout", q.subtotal);
  }
  const category = await db.category.upsert({
    where: { slug: "test" },
    update: {},
    create: { name: "Test", slug: "test" },
  });
  const oldConfig = {
    version: 1,
    revision: 1,
    quantity: { unit: "pack", piecesPerUnit: 100, minimum: 1, maximum: 20, step: 1 },
    unitPricePaise: 29900,
    options: [
      {
        id: "film",
        label: "Film",
        required: true,
        choices: [{ id: "silk", label: "Silk", pricePaise: 150 }],
      },
    ],
    addOns: [],
    fields: [],
    artwork: { mode: "none", instructions: "" },
  };
  const old = await productService.createProduct({
    name: run + " vintage",
    categoryId: category.id,
    basePrice: 299,
    status: "published",
    setup: { configuration: oldConfig, expectedRevision: 0, publish: true },
  });
  await productService.updateProduct(old.id, { description: "New copy" });
  assert.deepEqual(await readPublishedConfiguration(old.id), oldConfig);
  const oldItem = {
    productId: old.id,
    quantity: 2,
    configuration: { revision: 1, selections: { film: "silk" }, addOnIds: [], fields: {} },
  };
  assert.equal((await quoteOrder({ items: [oldItem] })).subtotal, 601);
  const v2 = { ...oldConfig, version: 2, studio: starters.at(-1) };
  await productService.updateProduct(old.id, {
    setup: { configuration: v2, publish: false, expectedRevision: 1 },
  });
  assert.deepEqual(await readPublishedConfiguration(old.id), oldConfig);
  assert.equal(await db.productConfigurationRevision.count({ where: { productId: old.id } }), 3);
  const plain = await productService.createProduct({
    name: run + " plain",
    categoryId: category.id,
    basePrice: 99,
    status: "published",
    trackInventory: false,
  });
  const livePlain = await getLiveProductBySlug(plain.slug);
  assert.equal(
    (
      await quoteOrder({
        items: [{ productId: plain.id, quantity: 2, materialId: livePlain.materialOptions[0].id }],
      })
    ).subtotal,
    198,
  );
  const { saveTemplate } = require("@/server/product-studio");
  for (let i = 1; i <= 2; i++) {
    const t = await db.$transaction((tx) => saveTemplate(tx, run, starters[0], actor));
    assert.equal(t.version, i);
  }
  console.log("PASS existing configuration, draft isolation, plain product, reusable versions");
  const legacy = await productService.getProduct("prod-business-cards");
  assert.ok(legacy);
  const edited = await productService.updateProduct(legacy.id, { shortDescription: "Local test" });
  assert.equal(edited.id, legacy.id);
  assert.deepEqual(
    edited.images.map((v) => v.url),
    legacy.images.map((v) => v.url),
  );
  await productService.bulkUpdateStatus([edited.id], "archived");
  assert.equal(await getLiveProductBySlug(edited.slug), undefined);
  assert.equal(await productService.bulkUpdateStatus([edited.id], "published"), 1);
  assert.equal((await getLiveProductBySlug(edited.slug)).id, edited.id);
  assert.equal(starters.length, 18);
  for (const [i, starter] of starters.entries()) {
    const studio = structuredClone(starter);
    studio.specs.push({ group: "Fixture", label: "QA", value: run, visible: true });
    studio.options.push({
      id: "test",
      name: "test",
      label: "Test",
      type: "text",
      enabled: true,
      required: false,
      values: [],
    });
    const shirt = studio.type === "T-Shirts";
    if (shirt) {
      const size = studio.options[0];
      size.axis = true;
      studio.variants = size.values.map((v) => ({
        key: "size=" + v.id,
        sku: run + "-" + v.id,
        active: true,
        stock: 10,
        price: v.id === "xxl" ? 28000 : 25000,
        track: true,
        images: ["/images/test.jpg"],
      }));
      studio.tiers = [{ minimum: 20, discount: 10 }];
    }
    if (i === 0) {
      studio.basis = "order";
      studio.options.find((o) => o.id === "corner-style").values[1].price = { mode: "once", amount: 3000 };
      studio.options.find((o) => o.id === "finish").values[2].price = { mode: "unit", amount: 50 };
    }
    if (studio.type === "Banners") studio.basis = "area";
    const c = productConfigurationSchema.parse({
      version: 2,
      revision: 1,
      studio,
      quantity: { unit: "piece", piecesPerUnit: 1, minimum: 1, maximum: 1000, step: 1 },
      unitPricePaise: shirt ? 25000 : 29900,
      options: [],
      fields: [],
      addOns: [],
      artwork: { mode: "none", instructions: "" },
    });
    const product = await productService.createProduct({
      name: run + " " + starter.type,
      basePrice: c.unitPricePaise / 100,
      categoryId: category.id,
      brand: "Fixture",
      weight: 20,
      trackInventory: true,
      stockQuantity: 500,
      status: "draft",
      images: [{ url: "/images/test.jpg" }],
      setup: { configuration: c, expectedRevision: 0, publish: false },
    });
    const endpoint = "/api/admin/products/" + product.id + "/configuration";
    const read = async () => (await (await fetch(endpoint)).json()).draft.configuration;
    const saved = await read();
    if (!i) assert.equal(await productService.bulkUpdateStatus([product.id], "published"), 0);
    assert.deepEqual(saved, JSON.parse(JSON.stringify(c)));
    assert.equal(product.brand, "Fixture");
    await productService.updateProduct(product.id, { description: "Edited" });
    assert.equal((await productService.getProduct(product.id)).images[0].id, product.images[0].id);
    await productService.updateProduct(product.id, {
      status: "published",
      setup: { configuration: saved, expectedRevision: 1, publish: true },
    });
    const live = await getLiveProductBySlug(product.slug);
    assert.equal(live.id, product.id);
    const config = await readPublishedConfiguration(product.id);
    assert.equal(config.studio.specs.at(-1).value, run);
    const answers = initialAnswers(config);
    for (const o of visible(studio, answers)) {
      if (o.type === "dimension") answers[o.id] = o.selectUnit ? ["2", "3", "ft"] : ["2", "3"];
      if (o.type === "number") answers[o.id] = ["4"];
    }
    if (!i) {
      answers["corner-style"] = ["rounded"];
      answers.finish = ["velvet"];
    }
    if (shirt || studio.type === "Hoodies") answers.size = ["5", "10", "5", "0", "0"];
    const quantity =
      shirt || studio.type === "Hoodies"
        ? 20
        : !i
          ? 200
          : studio.options.find((o) => o.type === "presets")
            ? 50
            : 2;
    const selected = selection(config.revision, answers);
    const item = { productId: product.id, quantity, configuration: selected, price: 0.01 };
    const priced = priceConfiguration(config, quantity, {}, [], answers);
    if (!i) assert.equal(priced.totalPaise, 42900);
    if (shirt) assert.equal(priced.totalPaise, 450000);
    if (studio.type === "Banners")
      assert.equal(priced.totalPaise, Math.round(29900 * 2 * 3 * 0.3048 ** 2 * 2));
    const controls = cartQuantityControls({
      quantity,
      specs: { configuration: config, configurationSelection: selected },
    });
    if (shirt) assert.equal(controls.increase, null);
    const quote = await quoteOrder({ items: [item] });
    assert.equal(quote.subtotalPaise, priced.totalPaise);
    await assert.rejects(quoteOrder({ items: [{ ...item, configuration: selection(1, answers) }] }));
    const input = orderInputSchema.parse({ items: [item], shippingAddress, paymentMethod: "ONLINE" });
    const { order } = await createOrder(input);
    const stored = await db.orderItem.findFirstOrThrow({
      where: { orderId: order.id },
      include: { allocations: true },
    });
    assert.deepEqual(stored.specs.configurationSelection, selected);
    assert.equal(Number(stored.lineTotal), priced.totalPaise / 100);
    if (shirt) {
      assert.equal(stored.allocations.length, 3);
      const stock = async () =>
        (
          await db.productVariant.findFirstOrThrow({
            where: { productId: product.id, combinationKey: "size=m" },
          })
        ).stockQuantity;
      assert.equal(await stock(), 0);
      await assert.rejects(createOrder(input));
      await updateOrderStatus(order.id, "CANCELLED");
      await updateOrderStatus(order.id, "CANCELLED");
      assert.equal(await stock(), 10);
      const attempts = await Promise.allSettled([createOrder(input), createOrder(input)]);
      assert.equal(attempts.filter((a) => a.status === "fulfilled").length, 1);
      const winner = attempts.find((a) => a.status === "fulfilled").value.order;
      await db.order.update({ where: { id: winner.id }, data: { paymentExpiresAt: new Date(1) } });
      const { expireStaleOrders } = require("@/server/order-expiry");
      assert.ok((await expireStaleOrders()).orderNumbers.includes(winner.orderNumber));
      assert.equal(await stock(), 10);
      await updateOrderStatus(order.id, "CONFIRMED");
      assert.equal(await stock(), 0);
    }
    if (!i || shirt) {
      const dup = await productService.duplicateProduct(product.id);
      assert.equal(dup.status, "draft");
      assert.equal(
        (await db.productConfigurationDraft.findUnique({ where: { productId: dup.id } })).configuration.studio
          .type,
        studio.type,
      );
      await productService.deleteProduct(product.id);
      assert.ok(!(await getLiveProductBySlug(product.slug)));
      await productService.updateProduct(product.id, { status: "published" });
      assert.equal((await getLiveProductBySlug(product.slug)).id, product.id);
    }
    console.log("PASS", studio.type, product.id);
  }
}
main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
