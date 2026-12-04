import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { catalogSourceOk } from "../lib/shop-health";

test("Blob configured: only a readable catalog.v1 read from Blob is ok", () => {
  assert.equal(catalogSourceOk("blob", { configured: true, readable: true }), true);
  assert.equal(catalogSourceOk("blob", { configured: true, readable: false }), false); // legacy catalog.json
  assert.equal(catalogSourceOk("seed", { configured: true, readable: false }), false);
  assert.equal(catalogSourceOk("kv", { configured: true, readable: true }), false);
  assert.equal(catalogSourceOk("local", { configured: true, readable: true }), false);
});

test("Blob not configured: source does not change ok", () => {
  for (const reading of ["seed", "kv", "local"] as const) {
    assert.equal(catalogSourceOk(reading, { configured: false, readable: false }), true);
  }
});

test("health route gates ok on the catalog source", () => {
  const route = readFileSync(path.join(process.cwd(), "app/api/health/route.ts"), "utf8");
  assert.match(route, /catalogSourceOk\(record\.source, blob\)/);
});
