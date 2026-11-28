import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { assertBossPrices } from "../lib/boss-catalog";
import { applyCatalogHandoff } from "../lib/catalog-handoff";
import { assertLiveCatalogIntegrity } from "../lib/catalog-integrity";
import { KNOWN_SEED_MAS } from "../lib/catalog-contract";
import { mergeCatalogDocuments } from "../lib/catalog-merge";
import { canonicalMaSpelling } from "../lib/ma";
import { parseCatalog, parseCatalogDocument } from "../lib/product-parse";
import { allowlistProductsInOrder } from "../lib/sell-contract";
import type { Product } from "../lib/types";

const seed = parseCatalogDocument(
  JSON.parse(readFileSync(path.join(process.cwd(), "data", "products.json"), "utf8")),
);

function withSpelling(document: typeof seed, from: string, spelled: string, titleEn: string): typeof seed {
  return {
    ...document,
    products: document.products.map((product) =>
      product.ma === from ? { ...product, ma: spelled, titleEn } : product,
    ),
  };
}

test("merge keeps canonical A02, the seed price, and the hub ten", () => {
  const baseRow = seed.products.find((product) => product.ma === "A02");
  assert.ok(baseRow);
  const price = baseRow.priceUsd;
  const incoming = withSpelling(seed, "A02", "A2", "Short spelling overlay");
  const merged = mergeCatalogDocuments(seed, incoming);
  const rows = merged.products.filter((product) => canonicalMaSpelling(product.ma) === "A02");
  assert.equal(rows.length, 1);
  assert.equal(rows[0]?.ma, "A02");
  assert.equal(canonicalMaSpelling(rows[0]?.ma ?? ""), "A02");
  assert.equal(rows[0]?.titleEn, "Short spelling overlay");
  assert.equal(rows[0]?.priceUsd, price);
  assert.equal(merged.products.length, seed.products.length);
  for (const product of merged.products) {
    const stored = seed.products.find((row) => row.ma === product.ma);
    assert.ok(stored);
    assert.equal(product.priceUsd, stored.priceUsd, product.ma);
  }
  assert.doesNotThrow(() => parseCatalog(merged.products));
  assert.doesNotThrow(() => assertLiveCatalogIntegrity(merged.products));
  assert.doesNotThrow(() => assertBossPrices(merged.products));
  assert.deepEqual(
    allowlistProductsInOrder(merged.products).map((product) => product.ma),
    [...KNOWN_SEED_MAS],
  );
});

test("applyCatalogHandoff collapses A2 and A02 into one canonical A02 row", () => {
  const baseRow = seed.products.find((product) => product.ma === "A02");
  assert.ok(baseRow);
  const price = baseRow.priceUsd;
  const incoming = withSpelling(seed, "A02", "A2", "Short spelling overlay");
  for (const mode of ["replace", "merge"] as const) {
    const next = applyCatalogHandoff(seed, incoming, mode, seed.settings);
    assert.doesNotThrow(() => parseCatalog(next.products));
    const rows = next.products.filter((product) => canonicalMaSpelling(product.ma) === "A02");
    assert.equal(rows.length, 1, mode);
    assert.equal(rows[0]?.ma, "A02", mode);
    assert.equal(rows[0]?.priceUsd, price, mode);
    for (const product of next.products) {
      const stored = seed.products.find((row) => row.ma === product.ma);
      assert.ok(stored, mode);
      assert.equal(product.priceUsd, stored.priceUsd, `${mode} ${product.ma}`);
    }
    assert.doesNotThrow(() => assertLiveCatalogIntegrity(next.products));
    assert.doesNotThrow(() => assertBossPrices(next.products));
    assert.deepEqual(
      allowlistProductsInOrder(next.products).map((product) => product.ma),
      [...KNOWN_SEED_MAS],
      mode,
    );
  }
});

test("an exact mã overlay still replaces that row and keeps its price", () => {
  const baseRow = seed.products.find((product) => product.ma === "A01");
  assert.ok(baseRow);
  const incoming = withSpelling(seed, "A01", "A01", "Exact overlay");
  const merged = mergeCatalogDocuments(seed, incoming);
  const row = merged.products.find((product) => product.ma === "A01");
  assert.ok(row);
  assert.equal(row.titleEn, "Exact overlay");
  assert.equal(row.priceUsd, baseRow.priceUsd);
  assert.equal(
    merged.products.map((product: Product) => product.ma).join(","),
    seed.products.map((product) => product.ma).join(","),
  );
});
