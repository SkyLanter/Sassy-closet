import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { categoryFromHash, categorySectionId, TYPE_SLUGS } from "../lib/categories";
import { looksBrowseTotal } from "../lib/look-count";
import { looksFilterScrollBehavior, looksFilterScrollTarget } from "../lib/looks-filter-scroll";
import type { MaLetter } from "../lib/ma";

test("categoryFromHash maps a looks section hash and ignores the All anchor", () => {
  assert.equal(categoryFromHash("#looks-dam"), "D");
  assert.equal(categoryFromHash("looks-dam"), "D");
  assert.equal(categoryFromHash("#looks-ao"), "A");
  assert.equal(categoryFromHash("  #looks-ao  "), "A");
  assert.equal(categoryFromHash(""), null);
  assert.equal(categoryFromHash("#"), null);
  assert.equal(categoryFromHash("#featured-collection"), null);
  assert.equal(categoryFromHash("#looks-heading"), null);
  assert.equal(categoryFromHash("#looks-nope"), null);
  for (const [type, slug] of Object.entries(TYPE_SLUGS) as Array<[MaLetter, string]>) {
    assert.equal(categoryFromHash(`#${categorySectionId(type)}`), type);
    assert.equal(categoryFromHash(categorySectionId(type)), type);
    assert.equal(slug.length > 0, true);
  }
});

test("home Looks browsing filters on the existing tabs without a second All or a mixed grid", () => {
  const source = readFileSync(new URL("../components/featured-board.tsx", import.meta.url), "utf8");
  const categories = readFileSync(new URL("../lib/categories.ts", import.meta.url), "utf8");

  assert.equal(source.includes('import { flushSync } from "react-dom"'), true);
  assert.equal(source.includes("CategoryLandingScroll"), true);
  assert.equal(source.includes("categoryFromHash"), true);
  assert.equal(source.includes("scrollIntoView"), false);
  assert.equal(source.includes("landingType ? [landingType] : types"), true);
  assert.match(
    source,
    /const shownTypes =\s*landingType \|\| browseType === "all" \? routeTypes : routeTypes\.filter\(\(type\) => type === browseType\)/,
  );
  assert.match(source, /looksBrowseTotal\(landingType, types, shownTypes,/);
  assert.match(source, /setActive\(browseType === "all" \? null : browseType\)/);
  assert.match(source, /flushSync\(\(\) => chooseBrowse\("all"\)\)/);
  assert.match(source, /flushSync\(\(\) => chooseBrowse\(type\)\)/);
  assert.equal(source.includes('flushSync(() => chooseBrowse(type, true))'), false);
  assert.match(
    source,
    /event\.preventDefault\(\);\s*const hash = `#\$\{categorySectionId\(type\)\}`;\s*flushSync\(\(\) => chooseBrowse\(type\)\);/,
  );
  assert.equal(source.includes("const y = window.scrollY"), false);
  assert.equal(source.includes("window.scrollTo(0, y)"), false);
  assert.match(source, /looksFilterScrollTarget\(/);
  assert.match(source, /window\.history\.pushState\(null, "", hash\)/);
  assert.match(source, /hash === "" \|\| hash === "#featured-collection"/);
  assert.match(source, /if \(browseTypeRef\.current === "all"\) \{\s*return;\s*\}/);
  assert.match(source, /if \(!type \|\| browseTypeRef\.current === type\) \{\s*return;\s*\}/);
  assert.match(source, /chooseBrowse\(type, true\)/);
  assert.match(source, /hashLanding && browseType !== "all"/);
  assert.match(source, /<CategoryLandingScroll key=\{browseType\} sectionId=\{categorySectionId\(browseType\)\} \/>/);
  assert.equal(source.includes('href="#featured-collection"'), true);
  assert.equal(source.includes("shownTypes.map"), true);
  assert.equal(source.includes('role="tablist"'), true);
  assert.equal(source.includes("setFilter(next)"), true);
  assert.equal(source.includes("product.type === filter"), true);
  assert.equal(source.includes('href="/#featured-collection"'), true);
  assert.equal(source.includes("← Back"), true);

  const homeGuard = source.indexOf('setActive(browseType === "all" ? null : browseType)');
  const frame = source.indexOf("let frame = 0");
  const spyEnd = source.indexOf('window.addEventListener("scroll"', frame);
  const spy = source.slice(frame, spyEnd);
  assert.equal(homeGuard > 0 && homeGuard < frame, true);
  assert.match(spy, /let next: Filter = landingType \?\? "all"/);

  const homeAll = source.indexOf('href="#featured-collection"');
  const homeAllClick = source.slice(homeAll, homeAll + 280);
  assert.equal(homeAllClick.includes("preventDefault"), false);
  assert.equal(homeAllClick.includes("flushSync"), true);

  const searchTabs = source.indexOf('role="tablist"');
  const searchBlock = source.slice(searchTabs, searchTabs + 900);
  assert.equal(searchBlock.includes("flushSync"), false);
  assert.equal(searchBlock.includes("chooseBrowse"), false);
  assert.match(searchBlock, /onClick=\{\(\) => choose\("all"\)\}/);

  assert.match(categories, /export function categoryFromHash\(hash: string\): MaLetter \| null/);
  assert.equal(categories.includes("featured-board"), false);
  assert.equal(/\bfetch\b/.test(categories), false);
});

test("deep All scroll then a short category targets the rail, not the old offset", () => {
  const oldOffset = 11079;
  const clamped = 926;
  const headerBottom = 133;
  const railTop = -423.8;
  const target = looksFilterScrollTarget({
    scrollY: clamped,
    railTop,
    headerBottom,
    viewportHeight: 844,
    firstCardTop: -326.8,
    firstCardBottom: 134.9,
  });
  const line = headerBottom + 8;
  assert.equal(target, clamped + (railTop - line));
  assert.notEqual(target, oldOffset);
  assert.notEqual(target, clamped);
  assert.ok(target != null && target < clamped);
  assert.equal(
    looksFilterScrollTarget({
      scrollY: 268,
      railTop: 234,
      headerBottom,
      viewportHeight: 844,
      firstCardTop: 360,
      firstCardBottom: 820,
    }),
    null,
  );
  assert.equal(looksFilterScrollBehavior(true), "instant");
  assert.equal(looksFilterScrollBehavior(false), "instant");
});

test("category route Looks count sums every type, matching main", () => {
  const types = ["A", "D", "S"];
  const lengthOf = (type: string) => (type === "A" ? 15 : type === "D" ? 3 : 22);
  assert.equal(looksBrowseTotal("D", types, ["D"], lengthOf), 40);
  assert.equal(looksBrowseTotal(null, types, types, lengthOf), 40);
  assert.equal(looksBrowseTotal(null, types, ["D"], lengthOf), 3);
});
