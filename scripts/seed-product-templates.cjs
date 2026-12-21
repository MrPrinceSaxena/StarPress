require("ts-node").register({
  transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node" },
});
const { starters } = require("../src/lib/product-options/templates");
const db = new (require("@prisma/client").PrismaClient)();
async function seed() {
  for (const definition of starters) {
    const name = definition.type;
    const type = await db.productType.upsert({ where: { name }, create: { name }, update: {} });
    await db.productTemplate.upsert({
      where: { typeId_name: { typeId: type.id, name } },
      update: {},
      create: {
        typeId: type.id,
        name,
        versions: { create: { version: 1, definition, createdBy: "starter" } },
      },
    });
  }
  console.log("Verified", starters.length, "starter types");
}
seed().finally(() => db.$disconnect());
