import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { ownMaImages } from "../lib/product-media";
import { parseCatalogDocument } from "../lib/product-parse";
import { shopSafeProduct } from "../lib/sell-contract";
import { shopVisibleLooks, shopVisibleProducts } from "../lib/site-settings";
import type { Product } from "../lib/types";

const SMOKE = readFileSync(path.join(process.cwd(), "scripts", "smoke-dropship.ts"), "utf8");
const seed = parseCatalogDocument(
  JSON.parse(readFileSync(path.join(process.cwd(), "data", "products.json"), "utf8")) as unknown,
);

function seedD02(): Product {
  const product = seed.products.find((item) => item.ma === "D02");
  assert.ok(product, "seed lists D02");
  return product;
}

test("smoke:dropship does not reject the live D02 shop look as editorial-only", () => {
  assert.doesNotMatch(SMOKE, /Do not invent D02 as a shop look — D02 is editorial hero only/);
  assert.doesNotMatch(
    SMOKE,
    /if \(shopVisibleLooks\(seed\.products\)\.some\(\(look\) => look\.ma === "D02"\)\)/,
  );
});

test("smoke:dropship requires seed D02 in shopVisibleProducts and shopVisibleLooks at the catalog USD", () => {
  assert.match(SMOKE, /const seedD02 = seed\.products\.find\(\(product\) => product\.ma === "D02"\)/);
  assert.match(SMOKE, /toShopLook\(seedD02\)\.images\.length === 0/);
  assert.match(SMOKE, /Seed D02 must have its own photos/);
  assert.match(SMOKE, /const d02PriceUsd = shopSafeProduct\(seedD02\)\.priceUsd/);
  assert.match(SMOKE, /shopVisibleProducts\(seed\.products\)/);
  assert.match(SMOKE, /product\.ma === "D02" && product\.priceUsd === d02PriceUsd/);
  assert.match(SMOKE, /Seed D02 must list in shopVisibleProducts at the catalog USD/);
  assert.match(SMOKE, /shopVisibleLooks\(seed\.products\)/);
  assert.match(SMOKE, /look\.ma === "D02" && look\.priceUsd === d02PriceUsd/);
  assert.match(SMOKE, /Seed D02 must list in shopVisibleLooks at the catalog USD/);
});

test("seed D02 has its own photos", () => {
  const product = seedD02();
  assert.equal(product.status, "available");
  assert.equal(ownMaImages(product).length, 5);
});

test("seed D02 is listed in shopVisibleProducts at shopSafeProduct(seedD02).priceUsd", () => {
  const product = seedD02();
  const priceUsd = shopSafeProduct(product).priceUsd;
  const listed = shopVisibleProducts(seed.products).find((item) => item.ma === "D02");
  assert.ok(listed);
  assert.equal(priceUsd, 46);
  assert.equal(listed.priceUsd, priceUsd);
});

test("seed D02 is listed in shopVisibleLooks at shopSafeProduct(seedD02).priceUsd", () => {
  const product = seedD02();
  const priceUsd = shopSafeProduct(product).priceUsd;
  const listed = shopVisibleLooks(seed.products).find((look) => look.ma === "D02");
  assert.ok(listed);
  assert.equal(listed.priceUsd, priceUsd);
  assert.equal(listed.images.length, 5);
});

test("smoke:dropship still forbids inventing a D02 look when the catalog has none", () => {
  assert.match(SMOKE, /seed\.products\.filter\(\(product\) => product\.ma !== "D02"\)/);
  assert.match(SMOKE, /Do not invent a D02 look when the catalog has none/);
  assert.equal(
    shopVisibleLooks(seed.products.filter((product) => product.ma !== "D02")).some((look) => look.ma === "D02"),
    false,
  );
  assert.equal(
    shopVisibleProducts(seed.products.filter((product) => product.ma !== "D02")).some(
      (product) => product.ma === "D02",
    ),
    false,
  );
});
