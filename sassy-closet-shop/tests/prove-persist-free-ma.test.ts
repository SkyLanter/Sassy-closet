import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { KNOWN_SEED_MAS } from "../lib/catalog-contract";
import { nextMaForLetter } from "../lib/ma";
import { parseCatalogDocument } from "../lib/product-parse";

const root = process.cwd();

function seedMas(): string[] {
  return parseCatalogDocument(
    JSON.parse(readFileSync(path.join(root, "data", "products.json"), "utf8")) as unknown,
  ).products.map((product) => product.ma);
}

test("the persist smoke adds a free probe mã instead of a second A03", () => {
  const mas = seedMas();
  assert.equal(mas.includes("A03"), true, "the seed already stores A03");
  const extraMa = nextMaForLetter("A", mas);
  assert.equal(mas.includes(extraMa), false, `${extraMa} must be free`);

  const smoke = readFileSync(path.join(root, "scripts", "prove-persist.ts"), "utf8");
  assert.equal(smoke.includes(`ma: "A03"`), false, "the probe row must not reuse A03");
  assert.equal(smoke.includes("Seed must have 10 mãs"), false);
});

test("the persist smoke opens with the hub ten without pinning the length", () => {
  const mas = seedMas();
  assert.ok(mas.length > KNOWN_SEED_MAS.length);
  assert.deepEqual(mas.slice(0, KNOWN_SEED_MAS.length), [...KNOWN_SEED_MAS]);
  const smoke = readFileSync(path.join(root, "scripts", "prove-persist.ts"), "utf8");
  assert.equal(smoke.includes("seed.products.length !== 10"), false);
});

test("npm run smoke:persist passes against the stored seed", () => {
  const stdout = execFileSync(process.execPath, ["--import", "tsx", "scripts/prove-persist.ts"], {
    cwd: root,
    encoding: "utf8",
    env: { ...process.env, NODE_OPTIONS: "" },
    stdio: "pipe",
  }).trim();
  assert.match(stdout, /persist smoke ok/);
});
