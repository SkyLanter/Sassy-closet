import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { parseProduct } from "../lib/product-parse";
import { assertHoldPricePairing, s06PriceLockError } from "../lib/sell-contract";

/** Evidence repro row: available A11. Prices under test replace priceUsd. */
const base = {
  ma: "A11",
  type: "A",
  titleVn: "A11",
  titleEn: "A11",
  priceUsd: 25,
  qty: 1,
  status: "available",
  colors: [],
  images: [],
  sizes: [],
  fitCm: { bustChestCm: null, waistCm: null, lengthCm: null },
  descriptionVn: "",
  descriptionEn: "",
  fulfillment: "dropship",
  sourceLink: null,
};

test("available $0, negative, NaN, and Infinity are refused", () => {
  assert.throws(() => assertHoldPricePairing("A11", "available", 0), /above \$0/);
  assert.throws(() => assertHoldPricePairing("A11", "available", -5), /above \$0/);
  assert.throws(() => assertHoldPricePairing("A11", "available", Number.NaN), /above \$0/);
  assert.throws(() => assertHoldPricePairing("A11", "available", Number.POSITIVE_INFINITY), /above \$0/);
});

test("available null still needs a USD price", () => {
  assert.throws(() => assertHoldPricePairing("A11", "available", null), /needs a USD price/);
});

test("available finite prices above $0 pass, including S06 at $25", () => {
  assert.doesNotThrow(() => assertHoldPricePairing("A11", "available", 5));
  assert.doesNotThrow(() => assertHoldPricePairing("S06", "available", 25));
});

test("hold and sold price pairing is unchanged", () => {
  assert.doesNotThrow(() => assertHoldPricePairing("A11", "hold", null));
  assert.throws(() => assertHoldPricePairing("A11", "hold", 0), /cannot have a USD price/);
  assert.doesNotThrow(() => assertHoldPricePairing("A11", "sold", 0));
});

test("parseProduct refuses an available price of $0 or less", () => {
  assert.throws(() => parseProduct({ ...base, priceUsd: 0 }, 0), /above \$0/);
  assert.throws(() => parseProduct({ ...base, priceUsd: -5 }, 0), /above \$0/);
});

test("parseProduct keeps a positive available price and a hold with a null price", () => {
  assert.equal(parseProduct({ ...base, priceUsd: 25 }, 0).priceUsd, 25);
  assert.equal(parseProduct({ ...base, status: "hold", priceUsd: null }, 0).priceUsd, null);
});

test("S06 $25 lock is untouched", () => {
  assert.equal(s06PriceLockError("S06", 25), null);
});

test("seed catalog rows parse and every available price is above $0", () => {
  const seed = JSON.parse(readFileSync(path.join(process.cwd(), "data", "products.json"), "utf8")) as {
    products: unknown[];
  };
  for (const [index, row] of seed.products.entries()) {
    const product = parseProduct(row, index);
    if (product.status === "available") {
      assert.ok(product.priceUsd !== null && product.priceUsd > 0, product.ma);
    }
  }
});
