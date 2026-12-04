import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { searchQuoteText, SEARCH_QUOTE_MAX } from "../lib/look-search";

// The results bar and the home empty state echo the customer's query back,
// capped at 40 UTF-16 units. Cutting between the two halves of a surrogate
// pair leaves a lone surrogate, which paints as U+FFFD — a broken glyph in
// the middle of the copied text.
const SHIRT = String.fromCodePoint(0x1f457);
const FAMILY = String.fromCodePoint(0x1f468, 0x200d, 0x1f469);

function hasLoneSurrogate(text: string): boolean {
  for (let i = 0; i < text.length; i += 1) {
    const unit = text.charCodeAt(i);
    if (unit >= 0xd800 && unit <= 0xdbff) {
      const next = text.charCodeAt(i + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) {
        return true;
      }
      i += 1;
      continue;
    }
    if (unit >= 0xdc00 && unit <= 0xdfff) {
      return true;
    }
  }
  return false;
}

test("the quoted query never ends on half of an emoji", () => {
  const atCap = `${"a".repeat(SEARCH_QUOTE_MAX - 1)}${SHIRT}`;
  const shown = searchQuoteText(atCap);
  assert.equal(hasLoneSurrogate(shown), false, "no lone surrogate at the cut");
  assert.equal(shown, "a".repeat(SEARCH_QUOTE_MAX - 1));
  assert.equal(shown.length, SEARCH_QUOTE_MAX - 1);

  // Same cut for a ZWJ sequence: still a whole code point or nothing.
  const family = `${"a".repeat(SEARCH_QUOTE_MAX - 1)}${FAMILY}`;
  assert.equal(hasLoneSurrogate(searchQuoteText(family)), false, "no lone surrogate in a ZWJ cut");
});

test("the quoted query keeps the 40-unit cap and trims", () => {
  assert.equal(searchQuoteText(`  ${"b".repeat(60)}  `), "b".repeat(SEARCH_QUOTE_MAX));
  assert.equal(searchQuoteText("  puppy  "), "puppy");
  assert.equal(searchQuoteText(""), "");
  assert.equal(searchQuoteText("   "), "");
  assert.equal(searchQuoteText(SHIRT.repeat(30)), SHIRT.repeat(20), "30 emoji cap at 20 whole emoji");
  assert.equal(hasLoneSurrogate(searchQuoteText(SHIRT.repeat(30))), false);
});

test("both call sites echo the query through searchQuoteText", () => {
  for (const file of ["components/search-results-bar.tsx", "components/featured-board.tsx"]) {
    const source = readFileSync(path.join(process.cwd(), file), "utf8");
    assert.equal(source.includes("searchQuoteText"), true, `${file} uses the cap helper`);
    assert.equal(
      /\.slice\(0,\s*40\)/.test(source),
      false,
      `${file} does not cut the query with a raw slice`,
    );
  }
});
