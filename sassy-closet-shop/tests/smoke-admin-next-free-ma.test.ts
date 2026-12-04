import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { nextMaForLetter } from "../lib/ma";
import { parseCatalogDocument } from "../lib/product-parse";

const root = process.cwd();

function seedMas(): string[] {
  const seed = parseCatalogDocument(
    JSON.parse(readFileSync(path.join(root, "data", "products.json"), "utf8")) as unknown,
  );
  return seed.products.map((product) => product.ma);
}

test("the admin smoke reads the next free A mã from the real seed instead of a hardcoded A03", () => {
  const mas = seedMas();
  // The seed has grown well past the hub ten; A03 is a stored row now.
  assert.equal(mas.includes("A03"), true);
  const nextA = nextMaForLetter("A", mas);
  assert.equal(mas.includes(nextA), false, `${nextA} must be free`);
  assert.notEqual(nextA, "A03");

  const smoke = readFileSync(path.join(root, "scripts", "smoke-admin.ts"), "utf8");
  assert.equal(
    smoke.includes(`nextMaForLetter("A", mas) !== "A03"`),
    false,
    "the smoke must not pin the counter to A03",
  );
  assert.equal(smoke.includes("Add A03 must Save"), false);
  assert.equal(smoke.includes("Add letter A must assign A03"), false);
  assert.equal(smoke.includes(`saveProductInCatalog(added.products, "A03"`), false);
});

test("npm run smoke:admin passes against the stored seed", () => {
  const run = () =>
    execFileSync(process.execPath, ["--import", "tsx", "scripts/smoke-admin.ts"], {
      cwd: root,
      encoding: "utf8",
      env: { ...process.env, NODE_OPTIONS: "" },
      stdio: "pipe",
    });
  const stdout = run().trim();
  assert.match(stdout, /admin-ops smoke ok/);
  assert.doesNotMatch(stdout, /A03/);
});
