import assert from "node:assert/strict";
import test from "node:test";
import { KNOWN_SEED_MAS } from "../lib/catalog-contract";
import { getSeedDocument } from "../lib/catalog-store";
import { hubSeedShapeFailure } from "../scripts/prove-enrich-hub";

test("seed hub rows match the handoff seed color ids and sizes", () => {
  const seed = getSeedDocument();
  const failures: string[] = [];
  for (const ma of KNOWN_SEED_MAS) {
    const product = seed.products.find((row) => row.ma === ma);
    if (!product) {
      failures.push(`missing ${ma}`);
      continue;
    }
    const failure = hubSeedShapeFailure(ma, product, seed);
    if (failure) {
      failures.push(failure);
    }
  }
  assert.deepEqual(failures, []);
});

test("a drifted hub row names the handoff seed colors and sizes", () => {
  const seed = getSeedDocument();
  const s01 = seed.products.find((product) => product.ma === "S01");
  const a01 = seed.products.find((product) => product.ma === "A01");
  assert.ok(s01);
  assert.ok(a01);
  assert.equal(
    hubSeedShapeFailure("S01", { ...s01, sizes: [] }, seed),
    "Hub S01 must keep seed sizes (S,M,L,XL), got empty",
  );
  assert.equal(
    hubSeedShapeFailure("A01", { ...a01, colors: [] }, seed),
    "Hub A01 colors must stay the seed ids (ca0100,ca0101), got empty",
  );
});
