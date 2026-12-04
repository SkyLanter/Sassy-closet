import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { KNOWN_SEED_MAS } from "../lib/catalog-contract";
import { parseCatalogDocument } from "../lib/product-parse";
import type { Product } from "../lib/types";

const root = process.cwd();

type SeedRow = Record<string, unknown>;

function seedJson(): { products: SeedRow[] } {
  return JSON.parse(readFileSync(path.join(root, "data", "products.json"), "utf8")) as { products: SeedRow[] };
}

function seed(): Product[] {
  return parseCatalogDocument(seedJson()).products;
}

function storedRow(ma: string): SeedRow {
  const row = seedJson().products.find((candidate) => candidate.ma === ma);
  assert.ok(row, ma);
  return row;
}

const SMOKE = path.join("scripts", "smoke-kit-apply.ts");

function runSmoke(cwd: string): { status: number | null; stdout: string; stderr: string } {
  const result = spawnSync(process.execPath, ["--require", "./scripts/alias.cjs", "--import", "tsx", SMOKE], {
    cwd,
    encoding: "utf8",
    env: { ...process.env, NODE_OPTIONS: "" },
  });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

// The smoke reads the seed and sibling sources relative to process.cwd(), and
// lib/held-incomplete.ts plus lib/retired-ma.ts reach the repo-root JSON, so a
// mutated run needs a throwaway tree. The real seed is never written.
function mutatedCopy(mutate: (products: SeedRow[]) => void): string {
  const repo = path.resolve(root, "..");
  const work = mkdtempSync(path.join(tmpdir(), "kit-smoke-"));
  const app = path.join(work, "app");
  for (const dir of ["scripts", "lib", "data", "components", "app"]) {
    cpSync(path.join(root, dir), path.join(app, dir), {
      recursive: true,
      filter: (src) => !src.includes(`${path.sep}.next`),
    });
  }
  cpSync(path.join(root, "package.json"), path.join(app, "package.json"));
  cpSync(path.join(repo, "data", "held.json"), path.join(work, "data", "held.json"));
  cpSync(path.join(repo, "data", "retired-ma.json"), path.join(work, "data", "retired-ma.json"));
  symlinkSync(path.join(root, "node_modules"), path.join(app, "node_modules"), "dir");

  const seedPath = path.join(app, "data", "products.json");
  const doc = JSON.parse(readFileSync(seedPath, "utf8")) as { products: SeedRow[] };
  mutate(doc.products);
  writeFileSync(seedPath, `${JSON.stringify(doc, null, 2)}\n`);
  return app;
}

test("the kit smoke checks the stored seed instead of demanding exactly the hub ten", () => {
  const products = seed();
  const mas = products.map((product) => product.ma);
  // The stored catalog grew past the hub ten, so an exact-length check is stale.
  assert.ok(mas.length > KNOWN_SEED_MAS.length);
  assert.deepEqual(mas.slice(0, KNOWN_SEED_MAS.length), [...KNOWN_SEED_MAS]);

  const smoke = readFileSync(path.join(root, SMOKE), "utf8");
  assert.equal(smoke.includes("Seed must stay the hub ten"), false);
});

test("the kit smoke checks each P02/P05 price against its stored status", () => {
  // Stored P02/P05 are available with a catalog price. The parsed product is not
  // enough: parseProduct nulls priceUsd for every hold row, so the guard has to
  // read the raw seed.
  for (const ma of ["P02", "P05"]) {
    const row = storedRow(ma);
    assert.equal(row.status, "available", ma);
    assert.equal(row.priceUsd, 25, ma);
    const parsed = seed().find((product) => product.ma === ma);
    assert.ok(parsed, ma);
    assert.equal(parsed.status, "available", ma);
  }
  const smoke = readFileSync(path.join(root, SMOKE), "utf8");
  assert.equal(smoke.includes("P02/P05 must stay Hold with no USD"), false);
});

test("the guard reads the raw stored row, not the parsed product", () => {
  // parseProduct drops USD for hold rows, so this is exactly the case that used
  // to slip through when the smoke read seed.products instead of the raw rows.
  const parsedHold = parseCatalogDocument({
    products: [{ ...seedJson().products.find((row) => row.ma === "P02"), status: "hold", priceUsd: 25 }],
  }).products[0];
  assert.equal(parsedHold.status, "hold");
  assert.equal(parsedHold.priceUsd, null);
});

test("npm run smoke:kit-apply passes against the stored seed", () => {
  const { status, stdout, stderr } = runSmoke(root);
  assert.equal(stderr.includes("Error"), false, stderr);
  assert.equal(status, 0, stderr);
  assert.match(stdout, /kit-lane #29 apply ok/);
});

test("a stored hold row that still carries USD fails the smoke", () => {
  for (const ma of ["P02", "P05"]) {
    const app = mutatedCopy((products) => {
      const row = products.find((candidate) => candidate.ma === ma);
      assert.ok(row, ma);
      row.status = "hold";
      row.priceUsd = 25;
    });
    try {
      const { status, stdout, stderr } = runSmoke(app);
      const output = `${stdout}\n${stderr}`;
      assert.notEqual(status, 0, `${ma}: smoke must exit non-zero, printed ${stdout}`);
      assert.equal(output.includes("kit-lane #29 apply ok"), false, `${ma}: smoke must not print ok`);
      assert.match(output, new RegExp(`Seed ${ma} is stored Hold but still carries USD 25`));
    } finally {
      rmSync(path.dirname(app), { recursive: true, force: true });
    }
  }
});

test("the unmutated seed still passes in the same throwaway tree", () => {
  const app = mutatedCopy(() => {});
  try {
    const { status, stdout, stderr } = runSmoke(app);
    assert.equal(status, 0, stderr);
    assert.match(stdout, /kit-lane #29 apply ok/);
  } finally {
    rmSync(path.dirname(app), { recursive: true, force: true });
  }
});
