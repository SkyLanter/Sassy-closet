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

test("the bugcheck smoke reads the next free A mã from the real seed instead of a hardcoded A03", () => {
  const mas = seedMas();
  // The seed has grown well past the hub ten; A03 is a stored row now.
  assert.equal(mas.includes("A03"), true);
  const nextA = nextMaForLetter("A", mas);
  assert.equal(mas.includes(nextA), false, `${nextA} must be free`);
  assert.notEqual(nextA, "A03");

  const smoke = readFileSync(path.join(root, "scripts", "smoke-bugcheck.ts"), "utf8");
  assert.equal(
    smoke.includes(`added.ma !== "A03"`),
    false,
    "the smoke must not pin the Add counter to A03",
  );
});

test("npm run smoke:bugcheck passes against the stored seed", () => {
  const stdout = execFileSync(process.execPath, ["--import", "tsx", "scripts/smoke-bugcheck.ts"], {
    cwd: root,
    encoding: "utf8",
    env: { ...process.env, NODE_OPTIONS: "" },
    stdio: "pipe",
  }).trim();
  assert.match(stdout, /bugcheck checklist apply ok/);
});
