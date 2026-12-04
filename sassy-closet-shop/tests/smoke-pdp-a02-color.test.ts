import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

function read(rel: string): string {
  return readFileSync(path.join(process.cwd(), rel), "utf8");
}

function a02Block(source: string): string {
  const start = source.indexOf('const a02 = seed.products.find((product) => product.ma === "A02")');
  const end = source.indexOf("const chips =", start);
  assert.ok(start !== -1 && end > start, "A02 block is present");
  return source.slice(start, end);
}

test("smoke:pdp still loads the A02 seed row", () => {
  const source = read("scripts/smoke-pdp.ts");
  assert.match(source, /const a02 = seed\.products\.find\(\(product\) => product\.ma === "A02"\)/);
});

test("smoke:pdp keeps the A02 Kem absence check", () => {
  const block = a02Block(read("scripts/smoke-pdp.ts"));
  assert.match(block, /imagesForColor\(a02, "kem"\)\.length !== 0/);
  assert.match(block, /coverSrcForColor\(a02, "kem"\) !== undefined/);
  assert.match(block, /A02 Kem is not stored on that row/);
});

test("smoke:pdp requires A02 Off-white ca0200 #F4F0E8 and drops the old slug", () => {
  const block = a02Block(read("scripts/smoke-pdp.ts"));
  assert.match(block, /!== "ca0200 Off-white #F4F0E8"/);
  assert.doesNotMatch(block, /cham-bi/);
  assert.doesNotMatch(block, /#1C2A4A/);
  assert.doesNotMatch(block, /must not carry A01 hexes/);
  assert.doesNotMatch(block, /ca0100|ca0101/);
});

test("A02 Vietnamese copy still says chấm bi", () => {
  const doc = JSON.parse(read("data/products.json")) as {
    products: { ma: string; titleVn: string; descriptionVn: string }[];
  };
  const row = doc.products.find((product) => product.ma === "A02");
  assert.ok(row);
  assert.match(row.titleVn, /chấm bi/);
  assert.match(row.descriptionVn, /chấm bi/);
});

test("smoke:pdp draft US check says Never invent US", () => {
  const source = read("scripts/smoke-pdp.ts");
  assert.match(source, /usDraft\.includes\("Never invent US"\)/);
  assert.equal(source.includes('usDraft.includes("Never US")'), false);
});

test("smoke:pdp keeps the Asia-size gate from this branch", () => {
  const source = read("scripts/smoke-pdp.ts");
  assert.match(source, /!== "S 2XS 2XL"/);
  assert.match(source, /error\.message\.includes\("Never invent US"\)/);
});
