# Product options rollout

## Storage and deployment

The existing Product ID is the parent key. Product.details stores validated brand, tax, backorder, shipping and channel settings. The online store flag controls web visibility. The POS and WhatsApp flags are saved preferences only. No external catalog is synchronized.

1. Pause product writes. Verify a backup on an isolated restore, including database relationships and media references. Compare counts and IDs for Product, ProductImage, Category, Review, CartItem, OrderItem and ProductConfigurationDraft. Capture the existing configuration and published JSON separately.
2. Confirm the prior configuration draft table exists. Apply `prisma/changes/20261215_product_options.sql` once with the privileged migration connection using `psql "$DIRECT_URL" -v ON_ERROR_STOP=1 -f prisma/changes/20261215_product_options.sql`. This project uses explicit SQL changes. The script creates seven tables with row level security, adds four Product columns and snapshots existing draft and published JSON. It does not modify orders or image records. Use a server database role that can access the new tables. Keep client access restricted.
3. Regenerate Prisma Client, then run `npm run seed:product-templates` with DATABASE_URL pointing to the intended database. This script reads the environment directly. Repeating it retains existing template definitions. Verify the 18 starters. Do not run a reset or a general development seed.
4. Compare the backup checks again. Build and deploy the matching server and client together. Check PRODUCT_CONFIGURATION_ENABLED before enabling traffic. Setting it to false disables configuration publication and reading, including previous configurations. Version 2 products are then hidden from the live catalog and rejected at checkout.
5. Validate one existing product, one new card and one mixed-size order in staging before releasing. Confirm quote, order snapshot and allocation rows. Resume writes after verification.

## Editing

Select Product Type to load or merge a template. Renaming the type and saving a reusable template creates a new type. Saving the same template name creates a new version. Only the latest template version is offered for new assignments. Product configurations are independent copies. Templates include the studio options, specifications, tiers, ordering limits and pricing method. Variant inventory, SKUs, product prices and existing legacy add-ons stay product-specific.

Save changes persists ordinary product edits immediately and keeps changed ordering options in draft. Publish applies the ordering revision and the product status together. A published pack size or unit cannot change. The editor offers the latest 20 revision events for restoration. Review the draft, variant stock and prices before republishing. Restore does not rewrite orders. Existing version 1 products can keep their current configurator.

Group specifications by their group name. The first occurrence determines group order. Move rows within groups and use the visibility checkbox on each confirmed value. Empty and hidden rows stay private. Confirm template suggestions before publication.

Mark required selectors as inventory axes and add only sellable combinations. The matrix total must match the quantity. Matrix cart quantities are fixed to the chosen distribution. A disabled or missing combination cannot be purchased. Removing a variant from the draft deactivates its record when published. SKU and barcode remain reserved. Changes to stock in the Variants tab apply on publication.

## Pricing

Base pricing supports units, a fixed order amount, batches rounded up, area in square metres and arithmetic expressions. Formula variables are base in rupees, quantity, width and height in metres, and area in square metres. Operators are +, -, *, / and parentheses. A fixed choice replaces the base rate. The highest qualifying tier discounts the base subtotal. Percentage charges apply to the discounted subtotal. Per-unit, per-line and area charges are added separately. Variant prices use unit pricing. A matrix choice surcharge applies only to its row. Amounts in the configuration are paise and percentage inputs are stored as basis points.

## Recovery

For an interrupted migration, PostgreSQL rolls the transaction back. For an application rollback, stop writes and run `psql "$DIRECT_URL" -v ON_ERROR_STOP=1 -f prisma/rollback/20261215_product_options.sql`. This read-only guard checks whether the previous application can be restored while keeping the additive schema. A passing guard permits redeploying the previous build. Keep the new tables and any saved templates. A failing guard means the prior application cannot safely handle active data. Keep the compatible server, pause impacted sales, restore the required product revisions, or roll forward with a fix. Reconcile open orders and allocations before changing inventory mode. Never overwrite subsequent orders with a pre-upgrade backup.

## Tests

- `npm run test:options` checks configuration, arithmetic, conditions and invalid values.
- `npm run test:local` runs the project regression suite using isolated service settings.
- `npm run build:local` checks the build with external services unavailable. Database fallback warnings are expected.
- `npm run test:product-workflow` requires STAR_TEST_DATABASE_URL pointing at an isolated, migrated PostgreSQL database named star_test on 127.0.0.1. It creates test records, uses a temporary working directory for file persistence and substitutes admin authentication and cache invalidation. It validates all 18 types, previous configurations, catalog materialization, cart pricing, duplicate and archived products, stock contention, order expiry and restoration. Optional STAR_TEST_CART accepts a JSON export of three test cart lines from the same isolated database. No payment gateway capture is requested.

## Modified files

- `package.json`
- `prisma/schema.prisma`
- `src/app/admin/products/[id]/page.tsx`
- `src/app/admin/products/new/page.tsx`
- `src/app/api/admin/products/[id]/configuration/route.ts`
- `src/app/api/admin/products/bulk/route.ts`
- `src/app/cart/page.tsx`
- `src/app/checkout/page.tsx`
- `src/app/shop/[slug]/page.tsx`
- `src/components/admin/ProductConfigurationEditor.tsx`
- `src/components/sections/BestSellers.tsx`
- `src/components/shop/CatalogProductCard.tsx`
- `src/components/shop/ConfiguredProduct.tsx`
- `src/components/shop/ProductConfigurator.tsx`
- `src/components/shop/ProductTabs.tsx`
- `src/components/ui/ProductCard.tsx`
- `src/context/CartContext.tsx`
- `src/lib/admin/services.ts`
- `src/lib/admin/types.ts`
- `src/lib/cart-quantity.ts`
- `src/lib/catalog.ts`
- `src/lib/product-configuration.ts`
- `src/lib/validation/admin-product.ts`
- `src/server/order-expiry.ts`
- `src/server/orders.ts`
- `src/server/payments.ts`
- `src/server/product-configuration.ts`
- `src/server/products.ts`
- `src/server/quote.ts`

## New files

- `docs/product-options.md`
- `prisma/changes/20261215_product_options.sql`
- `prisma/rollback/20261215_product_options.sql`
- `scripts/seed-product-templates.cjs`
- `scripts/test-product-options.cjs`
- `scripts/test-product-workflow.cjs`
- `src/app/api/admin/product-templates/route.ts`
- `src/components/admin/OptionStudio.tsx`
- `src/components/admin/ProductEditor.tsx`
- `src/components/shop/OptionInputs.tsx`
- `src/components/shop/SelectionSummary.tsx`
- `src/lib/plain-options.ts`
- `src/lib/product-options/formula.ts`
- `src/lib/product-options/model.ts`
- `src/lib/product-options/price.ts`
- `src/lib/product-options/templates.ts`
- `src/server/product-studio.ts`
- `src/server/variant-stock.ts`
