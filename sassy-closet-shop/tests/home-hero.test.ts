import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { buildHeroCovers, HERO_APPAREL_TYPES } from "../components/hero-covers";
import { parseCatalogDocument } from "../lib/product-parse";
import { shopVisibleLooks } from "../lib/site-settings";
import type { Product } from "../lib/types";

function read(relative: string): string {
  return readFileSync(path.join(process.cwd(), relative), "utf8");
}

function seedProducts(): Product[] {
  return parseCatalogDocument(JSON.parse(read("data/products.json")) as unknown).products;
}

function heldIncomplete(): Set<string> {
  const held = JSON.parse(readFileSync(path.resolve(process.cwd(), "../data/held.json"), "utf8")) as {
    heldIncomplete: string[];
  };
  return new Set(held.heldIncomplete);
}

test("the hero shows on / with the catalog prop and stays behind the search guard", () => {
  const page = read("app/(shop)/(browse)/page.tsx");
  assert.equal((page.match(/<HeroEditorial/g) ?? []).length, 1);
  assert.match(page, /committedQuery\s*\?\s*null\s*:\s*<HeroEditorial products=\{products\}\s*\/>/);
  assert.match(page, /getProducts\(\)/);
});

test("visible hero copy is the headline and the shop button", () => {
  const source = read("components/hero-mesh.tsx");
  for (const text of [
    "Xinh mỗi ngày.",
    "Pretty, every day.",
    "Xem tủ đồ",
    "Shop the closet",
    'id="home-hero-title"',
    'aria-labelledby="home-hero-title"',
    'lang="vi"',
  ]) {
    assert.ok(source.includes(text), text);
  }
  assert.equal(source.includes("Sassy Closet · Bay Area"), false);
  assert.equal(source.includes("Ren mềm"), false);
  assert.equal(source.includes("Soft lace"), false);
});

test("seed covers rotate from D01, A07, and A03 with no held or excluded mã", () => {
  const products = seedProducts();
  const looks = shopVisibleLooks(products);
  const { starters, pool } = buildHeroCovers(looks);
  assert.ok(starters);
  assert.deepEqual(
    starters.map((tile) => tile.ma),
    ["D01", "A07", "A03"],
  );
  const held = heldIncomplete();
  const byMa = new Map(products.map((product) => [product.ma, product]));
  assert.ok(pool.length >= 3 && pool.length <= 12);
  for (const tile of pool) {
    assert.equal(held.has(tile.ma), false);
    assert.equal(["A13", "D02", "A16"].includes(tile.ma), false);
    const product = byMa.get(tile.ma);
    assert.ok(product);
    assert.equal(product.status, "available");
    assert.ok(HERO_APPAREL_TYPES.includes(tile.ma.charAt(0) as (typeof HERO_APPAREL_TYPES)[number]));
    assert.match(tile.src, /^\/products\/[A-Z]\d{2}\/cover\.jpg$/);
    assert.equal(existsSync(path.join(process.cwd(), "public", tile.src.slice(1))), true);
    assert.ok(product.images.some((image) => image.src === tile.src));
  }
});

test("a missing D01 and A07 walks the tile 2 chain and fills tile 1 from apparel order", () => {
  const looks = shopVisibleLooks(seedProducts()).filter((look) => look.ma !== "D01" && look.ma !== "A07");
  const { starters } = buildHeroCovers(looks);
  assert.ok(starters);
  assert.equal(new Set(starters.map((tile) => tile.ma)).size, 3);
  assert.equal(starters[1].ma, "A12");
  const apparel = new Set<string>(HERO_APPAREL_TYPES);
  const used = new Set([starters[1].ma, starters[2].ma]);
  const first = looks.find((look) => apparel.has(look.ma.charAt(0)) && !used.has(look.ma));
  assert.equal(starters[0].ma, first?.ma);
});

test("stickers and tumblers alone do not build a collage", () => {
  const onlyExtras = ["P01", "P02", "O01", "O02"].map((ma) => ({
    ma,
    titleVn: ma,
    titleEn: ma,
    priceUsd: 12,
    status: "available" as const,
    images: [{ src: `/products/${ma}/cover.jpg` }],
  }));
  assert.equal(buildHeroCovers(onlyExtras).starters, null);
});

test("the client island pauses, respects reduced motion, and keeps one priority image", () => {
  const collage = read("components/hero-collage.tsx");
  const mesh = read("components/hero-mesh.tsx");
  const covers = read("components/hero-covers.ts");
  assert.match(collage, /"use client"/);
  assert.match(collage, /HERO_ROTATE_MS = 5000/);
  assert.match(collage, /prefers-reduced-motion: reduce/);
  assert.match(collage, /visibilitychange/);
  assert.match(collage, /clearTimeout/);
  assert.match(collage, /aria-pressed/);
  assert.match(collage, /Pause photos/);
  assert.equal(collage.includes("framer-motion"), false);
  assert.equal(collage.includes("aria-live"), false);
  const heroSources = `${mesh}\n${collage}`;
  const withoutFetch = heroSources.replaceAll("fetchPriority", "");
  assert.equal((withoutFetch.match(/\bpriority\b/g) ?? []).length, 1);
  assert.match(collage, /priority=\{index === 0\}/);
  for (const source of [mesh, collage, covers]) {
    assert.equal(source.includes("/products/A13/"), false);
    assert.equal(source.includes("/editorial/"), false);
    assert.equal(source.includes("http"), false);
    const images = source.split("<Image").length - 1;
    if (images > 0) {
      assert.equal((source.match(/alt=""/g) ?? []).length, images);
    }
  }
  const motion = `${mesh}\n${collage}`.replaceAll("motion-safe:transition-", "").replaceAll("transition-opacity", "");
  assert.equal(motion.includes("transition-"), false);
});

test("the hero paper rule stays and the grid override is gone", () => {
  const css = read("app/globals.css");
  assert.equal(css.includes(".hero-editorial .grid"), false);
  assert.match(css, /\.hero-editorial \{/);
});
