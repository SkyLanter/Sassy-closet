import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { mergeCatalogDocuments } from "../lib/catalog-merge";
import { canonicalMaSpelling } from "../lib/ma";
import { parseCatalog, parseCatalogDocument } from "../lib/product-parse";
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

test("merge keeps one row when the same mã is spelled A02 and A2", () => {
  const baseRow = seed.products.find((product) => product.ma === "A02");
  assert.ok(baseRow);
  const price = baseRow.priceUsd;
  const incoming = withSpelling(seed, "A02", "A2", "Short spelling overlay");
  const merged = mergeCatalogDocuments(seed, incoming);
  const rows = merged.products.filter((product) => canonicalMaSpelling(product.ma) === "A02");
  assert.equal(rows.length, 1);
  assert.equal(rows[0]?.ma, "A2");
  assert.equal(rows[0]?.titleEn, "Short spelling overlay");
  assert.equal(rows[0]?.priceUsd, price);
  assert.equal(merged.products.length, seed.products.length);
  assert.doesNotThrow(() => parseCatalog(merged.products));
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
