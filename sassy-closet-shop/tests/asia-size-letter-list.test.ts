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

test("a size cell that lists several sizes keeps each one", () => {
  assert.deepEqual(parseAsiaSizes(["S / L"]), ["S", "L"]);
  assert.deepEqual(parseAsiaSizes(["S, M, L"]), ["S", "M", "L"]);
  assert.deepEqual(parseAsiaSizes(["S/M/L"]), ["S", "M", "L"]);
  assert.deepEqual(parseAsiaSizes(["L / S / L"]), ["L", "S"]);
  assert.deepEqual(parseAsiaSizes(["38,36"]), ["38", "36"]);
  assert.deepEqual(parseAsiaSizes(["36/37"]), ["36", "37"]);
});

test("catalog load keeps every listed size and the stored price", () => {
  assert.ok(a01);
  const loaded = parseProduct({ ...a01, sizes: ["S / L", "38,36"] }, 0);
  assert.deepEqual(loaded.sizes, ["S", "L", "38", "36"]);
  assert.equal(loaded.priceUsd, a01.priceUsd);
  assert.equal(loaded.ma, "A01");
});

test("US multi-size cells drop as a whole and notes do not fabricate shoe sizes", () => {
  assert.deepEqual(parseAsiaSizes(["US M/L"]), []);
  assert.deepEqual(parseAsiaSizes(["US S, M"]), []);
  assert.deepEqual(parseAsiaSizes(["S, 40kg"]), ["S"]);
  assert.deepEqual(parseAsiaSizes(["M / 38cm"]), ["M"]);
});

test("a single Taobao note and a spaced shoe range stay one cell", () => {
  assert.deepEqual(parseAsiaSizes(["S 建议80-90斤", "M 建议90-100斤"]), ["S", "M"]);
  assert.deepEqual(parseAsiaSizes(["36 -37(适合平时35-36码)"]), []);
  assert.deepEqual(parseAsiaSizes(["均码"]), []);
  assert.deepEqual(parseAsiaSizes(["XXL"]), ["2XL"]);
});
