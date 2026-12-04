import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  buildHeroCovers,
  HERO_APPAREL_TYPES,
  HERO_EXCLUDED,
  HERO_STARTER_PREFS,
  heroTileHref,
  heroTileName,
  isHeroEligible,
  shownHeroTile,
} from "../components/hero-covers";
import { HeroShopCta } from "../components/hero-mesh";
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
  const first = looks.find((look) => apparel.has(look.ma.charAt(0)) && !used.has(look.ma) && isHeroEligible(look));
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

type CoverRow = Parameters<typeof isHeroEligible>[0];

function row(ma: string, extra: Partial<CoverRow> = {}): CoverRow {
  return {
    ma,
    titleVn: `Tên ${ma}`,
    titleEn: `Name ${ma}`,
    images: [{ src: `/products/${ma}/cover.jpg` }],
    priceUsd: 30,
    ...extra,
  };
}

test("covers with third-party text, cartoons, or collages never reach the hero", () => {
  for (const ma of ["A13", "D02", "A16", "D03", "B01", "Q01", "A01", "S02", "S03"]) {
    assert.ok((HERO_EXCLUDED as readonly string[]).includes(ma), ma);
    assert.equal(isHeroEligible(row(ma)), false, ma);
    for (const slot of HERO_STARTER_PREFS) {
      assert.equal((slot as readonly string[]).includes(ma), false, `${ma} is not a preferred starter`);
    }
  }
  const { pool } = buildHeroCovers(shopVisibleLooks(seedProducts()));
  for (const tile of pool) {
    assert.equal((HERO_EXCLUDED as readonly string[]).includes(tile.ma), false, tile.ma);
  }
});

test("a seed D01 set to hold drops out on the real home path (status stripped, price null)", () => {
  const doc = JSON.parse(read("data/products.json")) as { products: Array<Record<string, unknown>> };
  const d01 = doc.products.find((product) => product.ma === "D01");
  assert.ok(d01, "seed has D01");
  d01.status = "hold";
  d01.priceUsd = null;
  const looks = shopVisibleLooks(parseCatalogDocument(doc).products);
  const heldD01 = looks.find((look) => look.ma === "D01");
  assert.ok(heldD01, "hold D01 stays shop-visible (inbox price)");
  assert.equal("status" in heldD01, false, "ShopLook strips status");
  assert.equal(heldD01.priceUsd, null);

  const { starters, pool } = buildHeroCovers(looks);
  assert.ok(starters, "the collage still builds without D01");
  assert.equal(starters.some((tile) => tile.ma === "D01"), false, "hold D01 is not a starter");
  assert.equal(pool.some((tile) => tile.ma === "D01"), false, "hold D01 is not in the pool");
  assert.equal(new Set(starters.map((tile) => tile.ma)).size, 3);
  assert.deepEqual(
    starters.slice(1).map((tile) => tile.ma),
    ["A07", "A03"],
    "tiles 2 and 3 keep their preferred starters",
  );
  const apparel = new Set<string>(HERO_APPAREL_TYPES);
  const lead = looks.find(
    (look) => apparel.has(look.ma.charAt(0)) && !["A07", "A03"].includes(look.ma) && isHeroEligible(look),
  );
  assert.equal(starters[0].ma, lead?.ma, "tile 1 falls back to the first eligible apparel look");
  const priceByMa = new Map(looks.map((look) => [look.ma, look.priceUsd]));
  for (const tile of pool) {
    const price = priceByMa.get(tile.ma);
    assert.ok(typeof price === "number" && Number.isFinite(price) && price > 0, `${tile.ma} has a live price`);
  }
});

test("the pool fails closed: no usable price or a non-available status is never a cover", () => {
  for (const [label, product] of [
    ["priceUsd null, no status", row("D01", { priceUsd: null })],
    ["priceUsd undefined, no status", row("D01", { priceUsd: undefined })],
    ["priceUsd NaN", row("D01", { priceUsd: Number.NaN })],
    ["priceUsd Infinity", row("D01", { priceUsd: Number.POSITIVE_INFINITY })],
    ["priceUsd 0", row("D01", { priceUsd: 0 })],
    ["priceUsd negative", row("D01", { priceUsd: -5 })],
    ["status hold with a price", row("D01", { status: "hold", priceUsd: 30 })],
    ["status sold", row("D01", { status: "sold", priceUsd: 30 })],
    ["unknown status", row("D01", { status: "draft", priceUsd: 30 })],
  ] as const) {
    assert.equal(isHeroEligible(product), false, label);
  }
  assert.equal(isHeroEligible(row("D01", { priceUsd: 46 })), true, "numeric price, no status: live");
  assert.equal(isHeroEligible(row("D01", { status: "available", priceUsd: 46 })), true, "available + price: live");

  const filler = ["A07", "A03", "D04", "A05", "A12", "D05"].map((ma) => row(ma));
  assert.equal(
    buildHeroCovers([row("D01", { priceUsd: null }), ...filler]).pool.some((tile) => tile.ma === "D01"),
    false,
  );
  assert.equal(buildHeroCovers([row("D01", { priceUsd: 46 }), ...filler]).starters?.[0].ma, "D01");
});

test("tiles carry only mã, photo, and titles to the client (no price, no status)", () => {
  const { starters, pool } = buildHeroCovers(shopVisibleLooks(seedProducts()));
  assert.ok(starters);
  for (const tile of [...starters, ...pool]) {
    assert.deepEqual(Object.keys(tile).sort(), ["ma", "src", "titleEn", "titleVn"]);
  }
});

test("the hero CTA renders and names exactly 'Xem tủ đồ · Shop the closet'", () => {
  const html = renderToStaticMarkup(createElement(HeroShopCta));
  const text = html.replace(/<!--.*?-->/g, "").replace(/<[^>]+>/g, "");
  assert.equal(text, "Xem tủ đồ · Shop the closet");
  assert.equal(html.includes("aria-hidden"), false, "separator must not be aria-hidden");
  // The <a> is inline-flex; a bare " · " text node would become an anonymous
  // flex item and lose its spaces. The separator must sit inside ONE plain
  // (non-flex) inner span so it renders as "Xem tủ đồ · Shop the closet".
  const inner = html.match(/^<a\b[^>]*>([\s\S]*)<\/a>$/)?.[1];
  assert.equal(
    inner,
    '<span><span lang="vi">Xem tủ đồ</span> · <span lang="en">Shop the closet</span></span>',
  );
  assert.match(html, /^<a\b[^>]*\binline-flex\b/, "pill stays inline-flex");
  assert.ok(html.includes('href="#home-looks"'));
  assert.match(html, /focus-visible:ring-2/);
  assert.match(html, /\bh-11\b/, "44px tall hit area");
  assert.equal((read("components/hero-mesh.tsx").match(/<HeroShopCta \/>/g) ?? []).length, 1);
});

test("hero polish: focus rings, 44px pause target, fine-pointer zoom, gated motion, fixed height", () => {
  const collage = read("components/hero-collage.tsx");
  assert.match(collage, /data-hero-tile=\{index\}[\s\S]*?focus-visible:ring-2 focus-visible:ring-\[color:var\(--gold-deep\)\]/);
  assert.match(collage, /h-8 w-8[^"]*before:-inset-1\.5/, "32px chip + 6px pseudo hit area = 44px");
  assert.match(collage, /focus-visible:ring-offset-1/);
  assert.match(collage, /motion-safe:pointer-fine:group-hover:scale-\[1\.03\]/);
  assert.equal(/(?<!pointer-fine:)group-hover:scale/.test(collage), false, "no hover zoom on touch");
  assert.match(collage, /transition-opacity duration-\[600ms\] ease-\[var\(--sc-ease\)\]/);
  assert.match(collage, /bg-paper\/95[^"]*ring-1 ring-inset ring-ink\/10"\s*>\s*\{current\.ma\}/);
  assert.match(collage, /h-\[300px\][^"]*lg:h-\[540px\]/, "fixed collage height (no CLS)");
  assert.match(read("app/globals.css"), /--sc-ease:/);
});
