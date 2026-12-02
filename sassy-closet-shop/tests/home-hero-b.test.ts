import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { HeroBCta } from "../components/hero-b-cta";
import { HERO_B_EXCLUDED, HERO_B_MAX, HERO_B_PREFERRED, heroBCovers, type HeroBSource } from "../components/hero-b-covers";
import {
  HERO_B_CTA_EN,
  HERO_B_CTA_TEXT,
  HERO_B_CTA_VN,
  HERO_B_HEADLINE_EN,
  HERO_B_HEADLINE_VN,
  HERO_B_INTERVAL_MS,
  HERO_B_LOOKS_ANCHOR,
  heroBAutoRotates,
  heroBIndexLabel,
  heroBLiveMode,
  heroBNextIndex,
  heroBNextLive,
  type HeroBMotionState,
} from "../components/hero-b-motion";
import { HELD_INCOMPLETE_MAS } from "../lib/held-incomplete";
import { parseCatalogDocument } from "../lib/product-parse";
import { shopVisibleLooks } from "../lib/site-settings";

function read(rel: string): string {
  return readFileSync(path.join(process.cwd(), rel), "utf8");
}

function look(ma: string, src = `/products/${ma}/cover.jpg`, extra: Partial<HeroBSource> = {}): HeroBSource {
  return {
    ma,
    titleVn: `Tên ${ma}`,
    titleEn: `Name ${ma}`,
    colors: [],
    images: src ? [{ src, colorId: null, order: 1 }] : [],
    priceUsd: 30,
    ...extra,
  };
}

const seedLooks = shopVisibleLooks(parseCatalogDocument(JSON.parse(read("data/products.json"))).products);

test("hero B pool drops held, A13, A16, D02, sold, photo-less, and editorial covers", () => {
  const held = HELD_INCOMPLETE_MAS[0];
  assert.ok(held, "held.json lists at least one held mã");
  const covers = heroBCovers([
    look(held),
    look("A13"),
    look("A16"),
    look("D02"),
    look("S04", "/products/S04/cover.jpg", { status: "sold" }),
    look("O02", ""),
    look("O03", "/editorial/O03.jpg"),
    look("O04"),
    look("O05"),
  ]);
  const mas = covers.map((cover) => cover.ma);
  for (const banned of [held, "A13", "A16", "D02", "S04", "O02", "O03"]) {
    assert.ok(!mas.includes(banned), `${banned} must not reach the hero`);
  }
  assert.deepEqual(mas, ["O04", "O05"], "fallback fills from eligible catalog covers in order");
});

test("hero B excluded list keeps the named never-hero mãs", () => {
  for (const ma of ["A13", "A16", "D02"]) {
    assert.ok(HERO_B_EXCLUDED.includes(ma));
    assert.ok(!HERO_B_PREFERRED.includes(ma));
  }
});

test("hero B opens on D01 from the seed catalog, preferred order, capped", () => {
  const covers = heroBCovers(seedLooks);
  assert.ok(covers.length >= 2 && covers.length <= HERO_B_MAX);
  assert.equal(covers[0]?.ma, "D01");
  assert.equal(covers[0]?.src, "/products/D01/cover.jpg");
  assert.deepEqual(
    covers.map((cover) => cover.ma),
    HERO_B_PREFERRED.filter((ma) => seedLooks.some((row) => row.ma === ma)),
  );
  for (const cover of covers) {
    assert.ok(!HERO_B_EXCLUDED.includes(cover.ma));
    assert.ok(!HELD_INCOMPLETE_MAS.includes(cover.ma));
    assert.ok(!cover.src.includes("/editorial/"));
  }
});

test("hero B works on a live-shaped catalog (blob covers, padded mãs, duplicates)", () => {
  const blob = (ma: string) => `https://example.public.blob.vercel-storage.com/uploads/${ma}/cover.jpg?v=7`;
  const covers = heroBCovers([
    look("A16", blob("A16")),
    look("S001", blob("S01")),
    look("D1", blob("D01")),
    look("D01", "/products/D01/cover.jpg"),
  ]);
  assert.deepEqual(
    covers.map((cover) => cover.ma),
    ["D01", "S01"],
  );
  assert.equal(covers[0]?.src, blob("D01"), "first catalog row for a mã wins");
});

test("hero B on a 62-look live-like catalog (seed + V/G rows) keeps D01 first and skips banned mãs", () => {
  assert.equal(seedLooks.length, 40, "seed catalog has 40 shop-visible looks");
  assert.ok(!seedLooks.some((row) => /^[VG]/.test(row.ma)), "seed has no V/G mãs");
  const extras: HeroBSource[] = [];
  for (let n = 1; extras.length < 22; n += 1) {
    extras.push(look(`V${String(n).padStart(2, "0")}`));
    if (extras.length < 22) {
      extras.push(look(`G${String(n).padStart(2, "0")}`));
    }
  }
  const live = [...extras.slice(0, 11), ...seedLooks, ...extras.slice(11)];
  assert.equal(live.length, 62);
  const covers = heroBCovers(live);
  assert.deepEqual(
    covers.map((cover) => cover.ma),
    HERO_B_PREFERRED.filter((ma) => live.some((row) => row.ma === ma)),
  );
  assert.equal(covers[0]?.ma, "D01");
  for (const cover of covers) {
    assert.ok(!HERO_B_EXCLUDED.includes(cover.ma) && !HELD_INCOMPLETE_MAS.includes(cover.ma));
  }
  // D01 sold out live: the frame still opens on the next preferred worn look.
  const withoutD01 = heroBCovers(live.filter((row) => row.ma !== "D01"));
  assert.equal(withoutD01[0]?.ma, HERO_B_PREFERRED.find((ma) => ma !== "D01" && live.some((row) => row.ma === ma)));
  assert.ok(!withoutD01.some((cover) => cover.ma === "D01"));
});

test("hero B drops a seed D01 set to hold on the real home path (status stripped, price null)", () => {
  const doc = JSON.parse(read("data/products.json")) as { products: Array<Record<string, unknown>> };
  const d01 = doc.products.find((row) => row.ma === "D01");
  assert.ok(d01, "seed has D01");
  d01.status = "hold";
  d01.priceUsd = null;
  const looks = shopVisibleLooks(parseCatalogDocument(doc).products);
  const heldD01 = looks.find((row) => row.ma === "D01");
  assert.ok(heldD01, "hold D01 stays shop-visible (inbox price)");
  assert.ok(!("status" in heldD01), "ShopLook strips status");
  assert.equal(heldD01.priceUsd, null);
  const covers = heroBCovers(looks);
  assert.ok(!covers.some((cover) => cover.ma === "D01"), "hold D01 must not reach the hero");
  const priceByMa = new Map(looks.map((row) => [row.ma, row.priceUsd]));
  const nextLive = HERO_B_PREFERRED.find((ma) => ma !== "D01" && typeof priceByMa.get(ma) === "number");
  assert.ok(nextLive);
  assert.equal(covers[0]?.ma, nextLive);
  if (looks.some((row) => row.ma === "S01" && row.priceUsd !== null)) {
    assert.equal(covers[0]?.ma, "S01");
  }
  for (const cover of covers) {
    const price = priceByMa.get(cover.ma);
    assert.ok(typeof price === "number" && price > 0, `${cover.ma} must have a live price`);
  }
});

test("hero B fails closed: no usable price or non-available status is never a cover", () => {
  const mas = (sources: HeroBSource[]) => heroBCovers(sources).map((cover) => cover.ma);
  const filler = [look("O04"), look("O05")];
  for (const [label, row] of [
    ["priceUsd null, no status", look("D01", undefined, { priceUsd: null })],
    ["priceUsd undefined, no status", look("D01", undefined, { priceUsd: undefined })],
    ["priceUsd NaN", look("D01", undefined, { priceUsd: Number.NaN })],
    ["priceUsd 0", look("D01", undefined, { priceUsd: 0 })],
    ["status hold with a price", look("D01", undefined, { status: "hold", priceUsd: 30 })],
    ["status sold", look("D01", undefined, { status: "sold", priceUsd: 30 })],
    ["unknown status", look("D01", undefined, { status: "draft", priceUsd: 30 })],
  ] as const) {
    assert.ok(!mas([row, ...filler]).includes("D01"), label);
  }
  assert.deepEqual(mas([look("D01", undefined, { priceUsd: 46 }), ...filler]), ["D01", "O04", "O05"], "numeric price, no status: live");
  assert.deepEqual(mas([look("D01", undefined, { status: "available", priceUsd: 46 }), ...filler]), ["D01", "O04", "O05"]);
});

test("hero B skips covers that failed to load and never spins on nothing", () => {
  assert.equal(heroBNextLive(0, 5, []), 1);
  assert.equal(heroBNextLive(0, 5, [1, 2]), 3);
  assert.equal(heroBNextLive(3, 5, [4]), 0);
  assert.equal(heroBNextLive(0, 3, [1, 2]), 0);
  assert.equal(heroBNextLive(0, 1, []), 0);
  assert.equal(heroBNextLive(0, 0, []), 0);
});

test("hero B rotation wraps and never leaves a single-photo pool", () => {
  assert.equal(heroBNextIndex(0, 5), 1);
  assert.equal(heroBNextIndex(4, 5), 0);
  assert.equal(heroBNextIndex(0, 1), 0);
  assert.equal(heroBNextIndex(0, 0), 0);
  const seen: number[] = [];
  let at = 0;
  for (let step = 0; step < 6; step += 1) {
    seen.push(at);
    at = heroBNextIndex(at, 3);
  }
  assert.deepEqual(seen, [0, 1, 2, 0, 1, 2]);
  assert.ok(HERO_B_INTERVAL_MS >= 4000 && HERO_B_INTERVAL_MS <= 5000);
});

test("hero B auto-rotation stops for reduced motion, pause, hover, focus, hidden tab", () => {
  const base: HeroBMotionState = {
    count: 5,
    reducedMotion: false,
    userPaused: false,
    hovering: false,
    focusWithin: false,
    tabHidden: false,
  };
  assert.equal(heroBAutoRotates(base), true);
  for (const key of ["reducedMotion", "userPaused", "hovering", "focusWithin", "tabHidden"] as const) {
    const held: HeroBMotionState = { ...base };
    held[key] = true;
    assert.equal(heroBAutoRotates(held), false, key);
  }
  assert.equal(heroBAutoRotates({ ...base, count: 1 }), false);
  assert.equal(heroBLiveMode(true), "off");
  assert.equal(heroBLiveMode(false), "polite");
  assert.equal(heroBIndexLabel(0, 5), "01 / 05");
  assert.equal(heroBIndexLabel(4, 5), "05 / 05");
});

test("hero B copy is one headline and one CTA to the looks anchor", () => {
  assert.equal(HERO_B_HEADLINE_VN, "Xinh mỗi ngày.");
  assert.equal(HERO_B_HEADLINE_EN, "Pretty, every day.");
  assert.equal(`${HERO_B_CTA_VN} · ${HERO_B_CTA_EN}`, "Xem tủ đồ · Shop the closet");
  assert.equal(HERO_B_LOOKS_ANCHOR, "#featured-collection");
  assert.ok(read("components/featured-board.tsx").includes('id="featured-collection"'));
});

test("hero B CTA renders and names exactly 'Xem tủ đồ · Shop the closet'", () => {
  const html = renderToStaticMarkup(createElement(HeroBCta));
  const text = html.replace(/<!--.*?-->/g, "").replace(/<[^>]+>/g, "");
  assert.equal(text, "Xem tủ đồ · Shop the closet");
  assert.equal(text, HERO_B_CTA_TEXT);
  assert.ok(text.includes("đồ · Shop"), "visible single spaces on both sides of the dot");
  assert.ok(!html.includes("aria-hidden"), "separator must not be aria-hidden");
  assert.ok(html.includes('<span lang="vi">Xem tủ đồ</span> · <span lang="en">Shop the closet</span>'));
  assert.ok(html.includes('href="#featured-collection"'));
  assert.ok(read("components/hero-b-showcase.tsx").includes("<HeroBCta />"));
});

test("hero B markup shows no prices, product names, or extra copy", () => {
  const markup = read("components/hero-b-showcase.tsx");
  for (const banned of ["priceUsd", "titleVn", "titleEn", "USD", "/editorial/", "eyebrow"]) {
    assert.ok(!markup.includes(banned), `hero markup must not include ${banned}`);
  }
  assert.ok(!/<p[\s>]/.test(markup), "no paragraph copy in the hero");
  assert.ok(!/\$\s?\d|\d\s?\$/.test(markup), "no dollar amounts in hero markup");
  assert.ok(markup.includes('<section aria-labelledby="hero-b-title"'));
  assert.ok(markup.includes('<h2 id="hero-b-title"'));
  assert.ok(markup.includes('lang="vi"') && markup.includes('lang="en"'));
  assert.ok(markup.includes("aria-pressed={userPaused}"));
  // Only the hero's {ma, src, alt} cross to the client; the server wrapper does the pick.
  const wrapper = read("components/hero-b.tsx");
  assert.ok(wrapper.includes("heroBCovers(products)"));
  assert.ok(!markup.includes("hero-b-covers"), "client must not import held data");
  const home = read("app/(shop)/(browse)/page.tsx");
  assert.ok(home.includes("committedQuery ? null : <HeroShowcase products={products} />"));
});
