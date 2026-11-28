import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { KNOWN_SEED_MAS } from "../lib/catalog-contract";
import { parseCatalogDocument } from "../lib/product-parse";
import type { Product } from "../lib/types";

const root = process.cwd();

function seed(): Product[] {
  return parseCatalogDocument(
    JSON.parse(readFileSync(path.join(root, "data", "products.json"), "utf8")) as unknown,
  ).products;
}

test("the kit smoke checks the stored seed instead of demanding exactly the hub ten", () => {
  const products = seed();
  const mas = products.map((product) => product.ma);
  // The stored catalog grew past the hub ten, so an exact-length check is stale.
  assert.ok(mas.length > KNOWN_SEED_MAS.length);
  assert.deepEqual(mas.slice(0, KNOWN_SEED_MAS.length), [...KNOWN_SEED_MAS]);

  const smoke = readFileSync(path.join(root, "scripts", "smoke-kit-apply.ts"), "utf8");
  assert.equal(smoke.includes("Seed must stay the hub ten"), false);
});

test("the kit smoke checks each P02/P05 price against its stored status", () => {
  const products = seed();
  for (const ma of ["P02", "P05"]) {
    const product = products.find((row) => row.ma === ma);
    assert.ok(product, ma);
    // Hold ⇔ no USD. These rows are stored available with a catalog price.
    assert.equal(product.status, "available", ma);
    assert.equal(typeof product.priceUsd, "number", ma);
  }
  const smoke = readFileSync(path.join(root, "scripts", "smoke-kit-apply.ts"), "utf8");
  assert.equal(smoke.includes("P02/P05 must stay Hold with no USD"), false);
});

test("npm run smoke:kit-apply passes against the stored seed", () => {
  const stdout = execFileSync(process.execPath, ["--import", "tsx", "scripts/smoke-kit-apply.ts"], {
    cwd: root,
    encoding: "utf8",
    env: { ...process.env, NODE_OPTIONS: "" },
    stdio: "pipe",
  }).trim();
  assert.match(stdout, /kit-lane #29 apply ok/);
});
