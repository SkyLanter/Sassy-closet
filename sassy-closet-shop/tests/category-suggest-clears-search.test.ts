import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import type { MouseEvent } from "react";
import { onCategorySuggestClick } from "../components/shop-search";

const chipsPath = new URL("../components/category-suggest-chips.tsx", import.meta.url);
const shopPath = new URL("../components/shop-search.tsx", import.meta.url);

function click(partial: Partial<MouseEvent<HTMLAnchorElement>>): MouseEvent<HTMLAnchorElement> {
  return {
    metaKey: false,
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    button: 0,
    ...partial,
  } as MouseEvent<HTMLAnchorElement>;
}

test("a plain category chip clears the needle and a modified click does not", () => {
  let cleared = 0;
  onCategorySuggestClick(click({ metaKey: true }), () => {
    cleared += 1;
  });
  onCategorySuggestClick(click({ ctrlKey: true }), () => {
    cleared += 1;
  });
  onCategorySuggestClick(click({ shiftKey: true }), () => {
    cleared += 1;
  });
  onCategorySuggestClick(click({ altKey: true }), () => {
    cleared += 1;
  });
  onCategorySuggestClick(click({ button: 1 }), () => {
    cleared += 1;
  });
  assert.equal(cleared, 0);
  onCategorySuggestClick(click({}), () => {
    cleared += 1;
  });
  assert.equal(cleared, 1);
});

test("empty-search category chips clear the draft and stay on the category", () => {
  const chips = readFileSync(chipsPath, "utf8");
  const shop = readFileSync(shopPath, "utf8");
  assert.match(chips, /onCategorySuggestClick\(event, clearSearchDraft\)/);
  assert.equal(chips.includes("preventDefault"), false);
  assert.equal(/\bclearSearch\(/.test(chips), false);
  const start = shop.indexOf("const clearSearchDraft");
  const end = shop.indexOf("const clearSearch =");
  assert.equal(start >= 0 && end > start, true);
  const body = shop.slice(start, end);
  assert.match(body, /setDraft\(""\)/);
  assert.match(body, /clearStoredShopSearch\(\)/);
  assert.equal(body.includes('router.push("/")'), false);
  assert.match(shop, /router\.push\("\/"\)/);
});
