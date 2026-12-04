import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { addProductToCatalog, renameProductInCatalog } from "../lib/admin-ops";
import { KNOWN_SEED_MAS } from "../lib/catalog-contract";
import { applyCatalogHandoff } from "../lib/catalog-handoff";
import { parseCatalogDocument } from "../lib/product-parse";
import { shopVisibleProducts } from "../lib/site-settings";
import type { Product } from "../lib/types";

const SMOKE = readFileSync(path.join(process.cwd(), "scripts", "smoke-matrix.ts"), "utf8");
const seed = parseCatalogDocument(
  JSON.parse(readFileSync(path.join(process.cwd(), "data", "products.json"), "utf8")) as unknown,
);

/** Main's merged handoff ids. P01 `hoa` and P04 `kem` are hub-table leftovers, not the seed. */
const HUB_RUNTIME_COLOR_IDS: Readonly<Record<string, readonly string[]>> = {
  A01: ["ca0100", "ca0101"],
  S01: [],
  P01: ["hoa"],
  P02: ["cp0200", "cp0201", "cp0202"],
  P03: ["cp0300", "cp0301", "cp0302", "cp0303", "cp0304"],
  P04: ["kem"],
  P05: ["cp0500", "cp0501", "cp0502", "cp0503", "cp0504"],
  K01: ["ck0100"],
  H01: ["ch0100", "ch0101", "ch0102"],
  A02: ["ca0200"],
};

function holdFields() {
  return {
    titleEn: "Top",
    titleVn: "Áo",
    descriptionEn: "One unique top. Message A03 to order — sourced after you inbox.",
    descriptionVn: "Áo độc bản. Nhắn tin A03 để đặt.",
    status: "hold" as const,
    priceUsd: null,
    colors: [] as Product["colors"],
    images: [] as Product["images"],
  };
}

test("source: smoke:matrix Add, Save, the live extra, and the no-link check use A16", () => {
  assert.match(SMOKE, /added\.ma !== "A16"/);
  assert.match(SMOKE, /saveProductInCatalog\(added\.products, "A16"/);
  assert.match(SMOKE, /product\.ma === "A16"/);
  assert.match(SMOKE, /A16 must not get an invented staff link/);
  assert.match(SMOKE, /matrix #32 apply ok \(Boss override: Add A03 \+ rename extras; enrich 10\)/);
  assert.doesNotMatch(SMOKE, /added\.ma !== "A03"/);
  assert.doesNotMatch(SMOKE, /Save A03 after Add/);
  assert.doesNotMatch(SMOKE, /live extra A03/);
});

test("source: smoke:matrix leftover extra is A99 renamed to A16, and A01 → A03 stays refused", () => {
  assert.match(SMOKE, /ma: "A99"/);
  assert.match(SMOKE, /sourceLink: null/);
  assert.match(SMOKE, /renameProductInCatalog\(leftover, "A99", "A16"/);
  assert.match(SMOKE, /renameProductInCatalog\(seed\.products, "A01", "A03"/);
  assert.doesNotMatch(SMOKE, /ma: "A04"/);
  assert.doesNotMatch(SMOKE, /rename extra A04/);
});

test("source: smoke:matrix pins HUB_RUNTIME_COLOR_IDS, including P01 hoa and P04 kem, and P02/P05 at 25", () => {
  assert.match(SMOKE, /const HUB_RUNTIME_COLOR_IDS/);
  assert.match(SMOKE, /P01: \["hoa"\]/);
  assert.match(SMOKE, /P04: \["kem"\]/);
  assert.match(SMOKE, /status !== "available" \|\| product\.priceUsd !== 25/);
  assert.doesNotMatch(SMOKE, /HUB_COLORS_BY_MA/);
  assert.doesNotMatch(SMOKE, /must stay Hold \/ Inbox for price/);
});

test("runtime: Add mints A16 with a null link and the new row is shop-visible", () => {
  const added = addProductToCatalog(seed.products, "A", holdFields());
  assert.equal(added.ok, true);
  if (!added.ok) {
    return;
  }
  assert.equal(added.ma, "A16");
  const created = added.products.find((product) => product.ma === "A16");
  assert.equal(created?.sourceLink, null);
  assert.equal(shopVisibleProducts(added.products).some((product) => product.ma === "A16"), true);
});

test("runtime: A04 is already a seed look, A99 renames to A16, and A01 → A03 is refused", () => {
  assert.ok(seed.products.some((product) => product.ma === "A04"));
  assert.equal(seed.products.some((product) => product.ma === "A99"), false);
  assert.equal(seed.products.some((product) => product.ma === "A16"), false);
  const leftover: Product[] = [
    ...seed.products,
    {
      ...seed.products[0]!,
      ma: "A99",
      type: "A",
      titleEn: "Extra",
      titleVn: "Áo",
      status: "hold",
      priceUsd: null,
      colors: [],
      images: [{ src: "/products/A99/cover.jpg", colorId: null, order: 1 }],
      sourceLink: null,
    },
  ];
  const renamed = renameProductInCatalog(leftover, "A99", "A16", {
    ...holdFields(),
    images: leftover[leftover.length - 1]!.images,
  });
  assert.equal(renamed.ok, true);
  if (renamed.ok) {
    assert.equal(renamed.ma, "A16");
  }
  const hubOff = renameProductInCatalog(seed.products, "A01", "A03", {
    ...holdFields(),
    status: "available",
    priceUsd: 24,
    colors: seed.products[0]!.colors,
    images: seed.products[0]!.images,
  });
  assert.equal(hubOff.ok, false);
});

test("runtime: merged hub colors match main, with P01 hoa and P04 kem leftover, and P02/P05 at 25", () => {
  const added = addProductToCatalog(seed.products, "A", holdFields());
  assert.equal(added.ok, true);
  if (!added.ok) {
    return;
  }
  const merged = applyCatalogHandoff(
    { ...seed, products: added.products },
    {
      ...seed,
      products: seed.products.map((product) => ({ ...product, titleEn: "", titleVn: "" })),
    },
    "replace",
    seed.settings,
  );
  for (const ma of KNOWN_SEED_MAS) {
    const ids = merged.products.find((product) => product.ma === ma)?.colors.map((color) => color.id) ?? [];
    assert.deepEqual(ids, [...(HUB_RUNTIME_COLOR_IDS[ma] ?? [])], ma);
  }
  for (const ma of ["P02", "P05"] as const) {
    const product = merged.products.find((row) => row.ma === ma);
    assert.equal(product?.status, "available");
    assert.equal(product?.priceUsd, 25);
  }
  assert.equal(merged.products.find((product) => product.ma === "A16")?.sourceLink, null);
});
