import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { ProductDescription } from "../components/product-description";
import { displayDescription, flavorVn } from "../lib/copy";
import type { ShopLook } from "../lib/shop-look";

// The PDP prints an English paragraph and, when it differs, a Vietnamese
// flavor paragraph under it. On a row with no English description
// `displayDescription` falls back to the Vietnamese copy, so the old
// `flavorVn` repeated the same sentence twice on the page.
function look(descriptionEn: string, descriptionVn: string): ShopLook {
  return {
    ma: "A05",
    type: "A",
    titleVn: "Áo",
    titleEn: "Top",
    priceUsd: 20,
    colors: [],
    sizes: [],
    images: [],
    descriptionVn,
    descriptionEn,
    measurements: null,
  };
}

const VN = "Áo len mềm, form rộng, mặc với quần capri.";
const EN = "Soft knit with a relaxed fit.";

test("a Vietnamese-only description prints once, not twice", () => {
  const product = look("", VN);
  assert.equal(displayDescription(product), VN, "the primary paragraph is the Vietnamese copy");
  assert.equal(flavorVn(product), null, "no second paragraph repeats it");

  const html = renderToStaticMarkup(ProductDescription({ product }));
  const occurrences = html.split(VN).length - 1;
  assert.equal(occurrences, 1, `the description rendered ${occurrences} times`);
});

test("a real Vietnamese flavor line still prints under the English copy", () => {
  const product = look(EN, VN);
  assert.equal(displayDescription(product), EN);
  assert.equal(flavorVn(product), VN);
  const html = renderToStaticMarkup(ProductDescription({ product }));
  assert.equal(html.split(EN).length - 1, 1);
  assert.equal(html.split(VN).length - 1, 1);
});

test("identical English and Vietnamese copy prints once", () => {
  const product = look(EN, EN);
  assert.equal(flavorVn(product), null);
  const html = renderToStaticMarkup(ProductDescription({ product }));
  assert.equal(html.split(EN).length - 1, 1);
});

test("a row with no copy renders nothing", () => {
  assert.equal(ProductDescription({ product: look("", "   ") }), null);
});
