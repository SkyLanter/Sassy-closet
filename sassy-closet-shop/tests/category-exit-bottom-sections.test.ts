import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import type { AsiaSizeLetter } from "../lib/asia-size";
import { categoryBottomSections, TRENDING_LIMIT } from "../lib/category-bottom";
import {
  categoryChipHref,
  categoryHref,
  categorySectionId,
  categorySlug,
} from "../lib/categories";
import { sortShopLooks } from "../lib/fb-rank";
import {
  CATEGORY_ALL_CLOTHES_HEADING,
  CATEGORY_TRENDING_HEADING,
  FEATURED_ALL_ARIA,
} from "../lib/look-count";
import type { MaLetter } from "../lib/ma";
import { popularScore, sortByPopular } from "../lib/popular-rank";

type FixtureLook = {
  ma: string;
  type: MaLetter;
  sizes: AsiaSizeLetter[];
};

/** Shop-visible fixture only. None of these mãs are in held.json. Z99 is unranked. */
const FIXTURE: FixtureLook[] = [
  { ma: "A05", type: "A", sizes: ["S", "M"] },
  { ma: "S05", type: "S", sizes: ["M", "L"] },
  { ma: "A01", type: "A", sizes: ["L"] },
  { ma: "O05", type: "O", sizes: ["L"] },
  { ma: "O04", type: "O", sizes: ["S"] },
  { ma: "S03", type: "S", sizes: ["L"] },
  { ma: "S07", type: "S", sizes: ["M"] },
  { ma: "S02", type: "S", sizes: ["L"] },
  { ma: "S08", type: "S", sizes: ["L"] },
  { ma: "P02", type: "P", sizes: ["L"] },
  { ma: "D02", type: "D", sizes: ["L"] },
  { ma: "J01", type: "J", sizes: ["L"] },
  { ma: "B03", type: "B", sizes: ["L"] },
  { ma: "Z99", type: "Q", sizes: ["L", "M"] },
];

const INPUT_MAS = FIXTURE.map((look) => look.ma);
const H3_CLASS =
  "mb-2 font-display text-[1.45rem] font-medium leading-[1.08] tracking-[0.02em] text-balance text-ink outline-none";

function mas(looks: readonly { ma: string }[]): string[] {
  return looks.map((look) => look.ma);
}

function assertOnlyInput(looks: readonly { ma: string }[]): void {
  for (const ma of mas(looks)) {
    assert.equal(INPUT_MAS.includes(ma), true, `${ma} was not in the fixture`);
  }
}

test("allClothes is every other look once, trending is the ranked popular head", () => {
  assert.equal(popularScore("Z99"), 0);
  const { trending, allClothes } = categoryBottomSections(FIXTURE, "A", {
    sort: "popular",
    size: null,
  });
  const others = FIXTURE.filter((look) => look.type !== "A");
  assert.deepEqual(mas(allClothes).sort(), mas(others).sort());
  assert.equal(new Set(mas(allClothes)).size, allClothes.length);
  assert.equal(allClothes.some((look) => look.type === "A"), false);
  assert.equal(trending.some((look) => look.type === "A"), false);
  assert.equal(trending.some((look) => look.ma === "Z99"), false);
  assert.equal(trending.length <= TRENDING_LIMIT, true);
  assert.deepEqual(
    mas(trending),
    mas(sortByPopular(others.filter((look) => popularScore(look.ma) > 0)).slice(0, TRENDING_LIMIT)),
  );
  assert.deepEqual(mas(trending), ["S05", "O05", "O04", "S03", "S07", "S02", "S08", "P02"]);
  assertOnlyInput(trending);
  assertOnlyInput(allClothes);
});

test("size L filters both lists and Mã sort reorders allClothes only", () => {
  const popular = categoryBottomSections(FIXTURE, "A", { sort: "popular", size: "L" });
  const byMa = categoryBottomSections(FIXTURE, "A", { sort: "ma", size: "L" });
  for (const look of [...popular.trending, ...popular.allClothes, ...byMa.trending, ...byMa.allClothes]) {
    assert.equal(look.sizes.includes("L"), true, look.ma);
    assert.equal(look.type === "A", false, look.ma);
    assert.equal(INPUT_MAS.includes(look.ma), true, look.ma);
  }
  assert.equal(popular.trending.some((look) => look.ma === "Z99"), false);
  assert.equal(byMa.trending.some((look) => look.ma === "Z99"), false);
  assert.deepEqual(mas(byMa.trending), mas(popular.trending));
  assert.deepEqual(mas(popular.trending), ["S05", "O05", "S03", "S02", "S08", "P02", "D02", "J01"]);
  const sized = FIXTURE.filter((look) => look.type !== "A" && look.sizes.includes("L"));
  assert.deepEqual(mas(byMa.allClothes), mas(sortShopLooks(sized, "ma")));
  assert.notDeepEqual(mas(byMa.allClothes), mas(popular.allClothes));
  assert.deepEqual(mas(popular.allClothes), mas(sortShopLooks(sized, "popular")));
});

test("category bottom helper does not import catalog, held, blob, or fetch", () => {
  const source = readFileSync(new URL("../lib/category-bottom.ts", import.meta.url), "utf8");
  assert.equal(source.includes("products.json"), false);
  assert.equal(source.includes("held"), false);
  assert.equal(source.includes("blob"), false);
  assert.equal(/\bfetch\b/.test(source), false);
  assert.equal(source.includes("TRENDING_LIMIT = 8"), true);
});

test("category chips leave the open category for a real route", () => {
  assert.equal(categoryChipHref("/", "A"), "#looks-ao");
  assert.equal(categoryChipHref("/c/ao", "A"), "#looks-ao");
  assert.equal(
    categoryChipHref("/c/ao", "S"),
    `${categoryHref("S")}#looks-${categorySlug("S")}`,
  );
  assert.equal(categoryChipHref("/m/A01", "A"), `${categoryHref("A")}#${categorySectionId("A")}`);
});

test("featured board source: exit, spy, and bottom sections", () => {
  const source = readFileSync(new URL("../components/featured-board.tsx", import.meta.url), "utf8");
  assert.equal(source.includes("landingType ? [landingType] : types"), true);
  assert.equal(source.includes("shownTypes.map"), true);
  assert.equal(source.includes('href="/#featured-collection"'), true);
  assert.match(source, />\s*\{FEATURED_ALL_ARIA\}\s*</);
  assert.match(source, />\s*All\s*</);
  assert.equal(source.includes("CATEGORY_TRENDING_HEADING"), true);
  assert.equal(source.includes("CATEGORY_ALL_CLOTHES_HEADING"), true);
  assert.equal(source.includes('data-testid="category-bottom-section"'), true);
  assert.equal(source.split(H3_CLASS).length - 1 >= 3, true);
  const spyStart = source.indexOf("let frame = 0");
  const spyEnd = source.indexOf('window.addEventListener("scroll"', spyStart);
  const spy = source.slice(spyStart, spyEnd);
  assert.match(spy, /let next: Filter = landingType \?\? "all"/);
  assert.equal(source.includes("scrollIntoView"), false);
  assert.equal(source.includes("← Back"), true);
  assert.equal(source.includes("Quay lại"), false);
  assert.equal(source.includes('data-testid="category-back"'), true);
  const backAt = source.indexOf("← Back");
  assert.match(source.slice(Math.max(0, backAt - 600), backAt), /landingType/);
  assert.equal(
    source.includes(
      '<span aria-hidden className="relative z-[1] ml-1.5 text-gold-ink">×</span>',
    ),
    true,
  );
  assert.equal(source.includes("Bỏ lọc · Clear filter"), true);
});

test("bottom headings stay the recorded bilingual lines", () => {
  assert.equal(CATEGORY_TRENDING_HEADING, "Thịnh hành · Trending");
  assert.equal(CATEGORY_ALL_CLOTHES_HEADING, "Tất cả quần áo · All clothes");
  assert.equal(FEATURED_ALL_ARIA, "Tất cả · All");
});
