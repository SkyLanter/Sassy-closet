import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { emptyFitCm } from "../lib/asia-size";
import { coverMigrationScope, liveSourceError } from "../lib/cover-migrate-scope";
import { isOffLiveSell } from "../lib/held-incomplete";
import { maLetter } from "../lib/ma";
import type { CatalogDocument, Product } from "../lib/types";

function product(ma: string, src: string): Product {
  const type = maLetter(ma);
  if (type === null) {
    throw new Error(`Invalid mã ${ma}`);
  }
  return {
    ma,
    type,
    titleVn: ma,
    titleEn: ma,
    priceUsd: 30,
    qty: 1,
    status: "available",
    colors: [],
    images: [{ src, colorId: null, order: 0 }],
    sizes: [],
    fitCm: emptyFitCm(),
    descriptionVn: "",
    descriptionEn: "",
    fulfillment: "dropship",
    sourceLink: null,
  };
}

function document(products: Product[]): CatalogDocument {
  return {
    schema: "catalog.v1",
    version: 1,
    siteId: "sassy-closet-shop",
    products,
    settings: { announcementLines: [], facebookPageUrl: "" },
    updatedAt: "2026-12-03T00:00:00.000Z",
  };
}

const S14_SRC = "https://files.catbox.moe/held-s14.jpg";
const A01_SRC = "https://files.catbox.moe/available-a01.jpg";

function sample() {
  return document([
    product("S14", S14_SRC),
    product("A01", A01_SRC),
  ]);
}

test("held covers are outside the migration scope", () => {
  assert.equal(isOffLiveSell("S14"), true);
  assert.equal(isOffLiveSell("A01"), false);
  const scope = coverMigrationScope(sample(), []);
  assert.deepEqual(scope.externals.map((item) => item.ma), ["A01"]);
  assert.equal(scope.externals[0]?.src, A01_SRC);
  assert.deepEqual(scope.products.map((item) => item.ma), ["A01"]);
  assert.deepEqual(scope.skippedHeld, ["S14"]);
  assert.equal(scope.externals.some((item) => item.src === S14_SRC), false);
});

test("--ma s14 selects no external cover", () => {
  const scope = coverMigrationScope(sample(), ["s14"]);
  assert.deepEqual(scope.externals, []);
  assert.deepEqual(scope.products, []);
  assert.deepEqual(scope.skippedHeld, ["S14"]);
});

test("--ma \"\" matches nothing", () => {
  const scope = coverMigrationScope(sample(), [""]);
  assert.deepEqual(scope.products, []);
  assert.deepEqual(scope.externals, []);
});

test("--ma a01 keeps the available external cover", () => {
  const scope = coverMigrationScope(sample(), ["a01"]);
  assert.deepEqual(scope.externals.map((item) => item.ma), ["A01"]);
  assert.deepEqual(scope.products.map((item) => item.ma), ["A01"]);
  assert.deepEqual(scope.skippedHeld, []);
});

test("liveSourceError allows blob and refuses every other source", () => {
  assert.equal(liveSourceError("blob"), null);
  for (const source of ["kv", "local", "seed"]) {
    const error = liveSourceError(source);
    assert.equal(typeof error, "string");
    assert.ok(error);
  }
});

test("the migrate script uses the scope helpers before any upload", () => {
  const root = process.cwd();
  const script = readFileSync(path.join(root, "scripts", "migrate-covers-to-blob.ts"), "utf8");
  const helper = readFileSync(path.join(root, "lib", "cover-migrate-scope.ts"), "utf8");
  assert.match(script, /from "\.\.\/lib\/cover-migrate-scope"/);
  assert.match(script, /coverMigrationScope\(document,\s*mas\)/);
  assert.match(script, /liveSourceError\(record\.source\)/);
  assert.match(script, /skipped held:/);
  assert.match(script, /products:\s*scope\.products/);
  const sourceGate = script.indexOf("liveSourceError(record.source)");
  const upload = script.indexOf("migrateExternalCoversToBlob(");
  assert.ok(sourceGate > 0);
  assert.ok(upload > sourceGate);
  assert.match(helper, /isOffLiveSell\(product\.ma\)/);
  assert.equal(helper.includes("@vercel/blob"), false);
  assert.equal(helper.includes("put("), false);
});
