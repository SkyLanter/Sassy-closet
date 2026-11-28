import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const lookPath = new URL("../components/product-look.tsx", import.meta.url);

test("opening another look drops the previous color and size", async () => {
  const src = readFileSync(lookPath, "utf8");
  assert.match(src, /retainLookChoices\(product\.ma, choices\)/);
  assert.match(src, /<ProductGallery key=\{product\.ma\}/);

  const { retainLookChoices } = await import("../lib/look-choices.ts");
  const carried = { ma: "A01", colorId: "ca0101", sizeLetter: "M" as const };
  const same = retainLookChoices("A01", carried);
  assert.equal(same, carried);
  const next = retainLookChoices("B01", carried);
  assert.deepEqual(next, { ma: "B01", colorId: null, sizeLetter: null });
});
