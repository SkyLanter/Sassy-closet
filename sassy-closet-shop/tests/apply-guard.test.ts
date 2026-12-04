import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { assertApplyAndBlob } from "../scripts/lib/apply-guard";

const SCRIPTS = [
  "prove-add-a03.ts",
  "unlock-p02-p05-28.ts",
  "fix-h01-binds.ts",
  "fix-h01-wine-name.ts",
] as const;

test("assertApplyAndBlob refuses a missing flag and a non-blob source", () => {
  assert.throws(() => assertApplyAndBlob([], "blob"), { message: "Dry run: pass --apply" });
  assert.throws(() => assertApplyAndBlob(["--dry-run"], "blob"), { message: "Dry run: pass --apply" });
  assert.throws(() => assertApplyAndBlob(["--apply"], "seed"), /not blob/);
  assert.throws(() => assertApplyAndBlob(["--apply"], "kv"), /not blob/);
  assert.throws(() => assertApplyAndBlob(["--apply"], "local"), /not blob/);
  assert.throws(() => assertApplyAndBlob(["--apply"], undefined), /not blob/);
  assert.doesNotThrow(() => assertApplyAndBlob(["node", "script.ts", "--apply"], "blob"));
});

test("live catalog scripts call assertApplyAndBlob before writeLiveCatalog", () => {
  for (const name of SCRIPTS) {
    const source = readFileSync(new URL(`../scripts/${name}`, import.meta.url), "utf8");
    const guard = source.indexOf("assertApplyAndBlob(");
    const writes = ["writeLiveCatalog(", "writeLiveCatalogDocument("]
      .map((needle) => source.indexOf(needle))
      .filter((index) => index >= 0);
    assert.ok(guard >= 0, `${name} calls assertApplyAndBlob`);
    assert.ok(writes.length > 0, `${name} writes`);
    const write = Math.min(...writes);
    assert.ok(write > guard, `${name} guards before write`);
    const dry = source.indexOf('!process.argv.includes("--apply")');
    assert.ok(dry >= 0 && dry < guard, `${name} dry-run returns before the guard`);
    assert.equal(source.includes("removeProductFromCatalog"), name === "prove-add-a03.ts");
    if (name === "prove-add-a03.ts") {
      const remove = source.indexOf("removeProductFromCatalog(");
      assert.ok(remove > guard, "prove-add-a03 does not delete A03 before the guard");
    }
  }
});
