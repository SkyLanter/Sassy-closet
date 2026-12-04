import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { categoryCopy } from "../lib/categories";
import { collectionEmptyCopy } from "../lib/look-count";
import type { MaLetter } from "../lib/ma";
import { catalogTypesFrom } from "../lib/products";

// CategoryPage calls getProducts(), which calls connection() and throws
// outside a request. This file checks the pure helpers and the page source.

const pagePath = new URL("../app/(shop)/c/[slug]/page.tsx", import.meta.url);

test("catalogTypesFrom omits G and V when they have no looks", () => {
  const looks: Array<{ type: MaLetter }> = [{ type: "A" }, { type: "Q" }, { type: "S" }];
  const types = catalogTypesFrom(looks);
  assert.equal(types.includes("G"), false);
  assert.equal(types.includes("V"), false);
  assert.ok(types.includes("A"));
  assert.ok(types.includes("Q"));
  assert.ok(types.includes("S"));
});

test("empty category renders the copy-only empty well", () => {
  const page = readFileSync(pagePath, "utf8");
  const emptyBranch = page.indexOf("inCategory.length === 0 ?");
  const shopEmpty = page.indexOf("<ShopEmpty {...collectionEmptyCopy(labels.label, slug)} />");
  const scroll = page.indexOf("<CategoryLandingScroll");
  const board = page.indexOf("<FeaturedBoard");
  assert.ok(emptyBranch >= 0, "the empty branch is on inCategory");
  assert.equal((page.match(/<CategoryLandingScroll/g) ?? []).length, 1);
  assert.equal((page.match(/<FeaturedBoard/g) ?? []).length, 1);
  assert.ok(shopEmpty > emptyBranch, "ShopEmpty is the empty branch");
  assert.ok(shopEmpty < scroll, "ShopEmpty comes before the single CategoryLandingScroll");
  assert.ok(shopEmpty < board, "ShopEmpty comes before the single FeaturedBoard");
  assert.match(page, /export async function generateMetadata/);
  assert.match(page, /categorySeo\(/);
  assert.match(page, /categoryJsonLd\(/);
  assert.match(page, /notFound\(\)/);
  assert.match(page, /notFoundSeo\(/);
  const branch = page.slice(emptyBranch, board);
  assert.equal(branch.includes("notFound"), false);
});

test("collectionEmptyCopy names shoes, skirts, and pants in both languages", () => {
  assert.deepEqual(collectionEmptyCopy(categoryCopy("G").label, "giay"), {
    title: "Shoes",
    body: "Chưa có giày trên lookbook · No shoes listed.",
  });
  assert.deepEqual(collectionEmptyCopy(categoryCopy("V").label, "vay"), {
    title: "Skirts",
    body: "Chưa có váy trên lookbook · No skirts listed.",
  });
  assert.deepEqual(collectionEmptyCopy(categoryCopy("Q").label, "quan"), {
    title: "Pants",
    body: "Chưa có quần trên lookbook · No pants listed.",
  });
});
