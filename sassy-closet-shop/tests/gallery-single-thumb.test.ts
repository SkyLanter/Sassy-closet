import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

function read(rel: string): string {
  return readFileSync(path.join(process.cwd(), rel), "utf8");
}

test("PDP thumb rail stays hidden when the reel has only one photo", () => {
  const source = read("components/product-gallery.tsx");
  assert.equal(
    source.includes("reel.length > 0 ? ("),
    false,
    "a one-photo reel must not open the thumb rail",
  );
  assert.match(
    source,
    /\{reel\.length > 1 \? \(\s*<div className="mt-0 flex min-w-0 items-center gap-2">\s*<div ref=\{thumbRailRef\} className="ky-thumb-rail sc-thumb-rail/,
    "the thumb rail wrapper must be guarded by reel.length > 1",
  );
  assert.equal(source.includes("ky-thumb-rail sc-thumb-rail"), true);
  assert.equal(
    source.includes(
      "ky-thumb-shot relative aspect-[3/4] min-h-11 min-w-11 max-w-[4.25rem] flex-1 touch-manipulation select-none",
    ),
    true,
  );
  assert.equal(source.includes("border-gold/35"), true);
  assert.equal(source.includes('sizes="(min-width: 640px) 72px, 64px"'), true);
});
