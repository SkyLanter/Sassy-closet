import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { parseAsiaSizes } from "../lib/asia-size";
import { parseProduct } from "../lib/product-parse";

const seed = JSON.parse(
  readFileSync(path.join(process.cwd(), "data", "products.json"), "utf8"),
) as { products: Array<Record<string, unknown>> };

const a01 = seed.products.find((product) => product.ma === "A01");

test("a space or hyphen inside a double size is still that size", () => {
  assert.deepEqual(parseAsiaSizes(["2 XL"]), ["2XL"]);
  assert.deepEqual(parseAsiaSizes(["2-XL"]), ["2XL"]);
  assert.deepEqual(parseAsiaSizes(["3 XL"]), ["2XL"]);
  assert.deepEqual(parseAsiaSizes(["X-L"]), ["XL"]);
  assert.deepEqual(parseAsiaSizes(["X L"]), ["XL"]);
  assert.deepEqual(parseAsiaSizes(["2 XS"]), ["2XS"]);
  assert.deepEqual(parseAsiaSizes(["X-S"]), ["XS"]);
});

test("catalog load keeps the joined size and the stored price", () => {
  assert.ok(a01);
  const loaded = parseProduct({ ...a01, sizes: ["2 XL", "X-L", "S"] }, 0);
  assert.deepEqual(loaded.sizes, ["2XL", "XL", "S"]);
  assert.equal(loaded.priceUsd, a01.priceUsd);
  assert.equal(loaded.ma, "A01");
});

test("a leading digit is not joined into a double size", () => {
  assert.deepEqual(parseAsiaSizes(["12 XL"]), ["XL"]);
  assert.deepEqual(parseAsiaSizes(["42 XL"]), ["XL"]);
});

test("a plain letter, a Taobao note, and a shoe range stay as they are", () => {
  assert.deepEqual(parseAsiaSizes(["S", "M", "XL", "2XL", "XXL"]), ["S", "M", "XL", "2XL"]);
  assert.deepEqual(parseAsiaSizes(["S 建议80-90斤"]), ["S"]);
  assert.deepEqual(parseAsiaSizes(["36 -37(适合平时35-36码)"]), []);
  assert.deepEqual(parseAsiaSizes(["US M"]), []);
});
