import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  buildHeroCovers,
  HERO_APPAREL_TYPES,
  heroTileHref,
  heroTileName,
  shownHeroTile,
} from "../components/hero-covers";
import { HeroEditorial } from "../components/hero-mesh";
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

test("the hero CTA renders the spaced middle dot", () => {
  const html = renderToStaticMarkup(createElement(HeroEditorial, { products: [] }));
  const anchor = html.match(/<a\b[^>]*href="#home-looks"[^>]*>[\s\S]*?<\/a>/)?.[0] ?? "";
  const text = anchor.replace(/<!--.*?-->/g, "").replace(/<[^>]+>/g, "");
  assert.ok(text.includes("đồ · Shop"), text);
  assert.equal(
    anchor.replace(/^<a\b[^>]*>/, "").replace(/<\/a>$/, ""),
    '<span><span lang="vi">Xem tủ đồ</span> · <span lang="en">Shop the closet</span></span>',
  );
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

test("non-positive, non-finite, and held prices never enter the pool or a /m/ link", () => {
  const good = {
    ma: "A90",
    titleVn: "Áo thử",
    titleEn: "Trial top",
    priceUsd: 28,
    status: "available" as const,
    images: [{ src: "/products/A90/cover.jpg" }],
  };
  const fillers = ["A91", "A92"].map((ma) => ({
    ...good,
    ma,
    images: [{ src: `/products/${ma}/cover.jpg` }],
  }));
  const rejectedPrices = [0, -5, Number.NaN, Number.POSITIVE_INFINITY, null] as const;
  const rejected = rejectedPrices.map((priceUsd, index) => {
    const ma = `A8${index}`;
    return {
      ...good,
      ma,
      priceUsd,
      images: [{ src: `/products/${ma}/cover.jpg` }],
    };
  });
  const heldMa = [...heldIncomplete()][0];
  assert.ok(heldMa);
  const held = {
    ...good,
    ma: heldMa,
    images: [{ src: `/products/${heldMa}/cover.jpg` }],
  };
  const { starters, pool } = buildHeroCovers([good, ...fillers, ...rejected, held]);
  assert.ok(starters);
  const linked = new Set([...(starters ?? []), ...pool].map((tile) => heroTileHref(tile)));
  const pooled = new Set(pool.map((tile) => tile.ma));
  assert.equal(pooled.has(good.ma), true);
  assert.equal(linked.has(`/m/${good.ma}`), true);
  for (const look of [...rejected, held]) {
    assert.equal(pooled.has(look.ma), false, look.ma);
    assert.equal(linked.has(`/m/${look.ma}`), false, look.ma);
    assert.equal(starters.some((tile) => tile.ma === look.ma), false, look.ma);
  }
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

test("each tile shows its mã label, links to /m/<mã>, and names the mã first as it rotates", () => {
  const { starters, pool } = buildHeroCovers(shopVisibleLooks(seedProducts()));
  assert.ok(starters);
  const poolMas = new Set(pool.map((tile) => tile.ma));
  const held = heldIncomplete();
  for (const starter of starters) {
    const shown = shownHeroTile(starter, []);
    assert.equal(shown.ma, starter.ma);
    assert.equal(heroTileHref(shown), `/m/${starter.ma}`);
    assert.ok(heroTileName(shown).startsWith(`Xem ${starter.ma} · `));
  }
  const incoming = pool.find((tile) => !starters.some((starter) => starter.ma === tile.ma));
  assert.ok(incoming);
  const queued = shownHeroTile(starters[1], [{ ...incoming, armed: true, loaded: false }]);
  assert.equal(queued.ma, starters[1].ma);
  const swapped = shownHeroTile(starters[1], [{ ...incoming, armed: true, loaded: true }]);
  assert.equal(swapped.ma, incoming.ma);
  assert.equal(heroTileHref(swapped), `/m/${incoming.ma}`);
  assert.equal(heroTileName(swapped), `Xem ${incoming.ma} · ${incoming.titleVn} · ${incoming.titleEn}`);
  assert.equal(poolMas.has(swapped.ma), true);
  assert.equal(held.has(swapped.ma), false);

  const collage = read("components/hero-collage.tsx");
  assert.match(collage, /href=\{heroTileHref\(current\)\}/);
  assert.match(collage, /aria-label=\{heroTileName\(current\)\}/);
  assert.match(collage, /data-hero-ma=\{current\.ma\}/);
  assert.match(collage, /const current = shown\[index\];/);
  assert.match(collage, /data-hero-ma-label[\s\S]*?>\s*\{current\.ma\}\s*<\/span>/);
  assert.match(collage, /data-hero-ma-label[\s\S]*?className="pointer-events-none absolute /);
  // The label is outside the reduced-motion / rotation gate, so static tiles show it too.
  const labelAt = collage.indexOf("data-hero-ma-label");
  assert.ok(labelAt > collage.indexOf("starters.map(") && labelAt < collage.indexOf("</Link>"));
});

test("the hero renders no price text", () => {
  for (const file of ["components/hero-collage.tsx", "components/hero-mesh.tsx"]) {
    const source = read(file);
    assert.equal(/\$(?!\{)/.test(source), false, `${file} has a bare $`);
    assert.equal(source.includes("priceUsd"), false, `${file} reads priceUsd`);
    assert.equal(source.includes("Giá"), false, `${file} says Giá`);
    assert.equal(/formatPrice|toFixed|USD/.test(source), false, `${file} formats a price`);
  }
});

test("play resumes on touch: hover counts only for a mouse and the pause button's focus does not pause", () => {
  const collage = read("components/hero-collage.tsx");
  assert.equal(collage.includes("onMouseEnter"), false);
  assert.match(collage, /onPointerEnter=\{\(event\) => \{\s*if \(event\.pointerType === "mouse"\)/);
  assert.match(collage, /closest\("\[data-hero-tile\]"\)/);
  assert.match(collage, /visibilitychange/);
});
