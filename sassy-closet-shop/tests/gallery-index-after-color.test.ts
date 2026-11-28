import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import type { GalleryReelSlide } from "../lib/gallery-reel";

const galleryPath = new URL("../components/product-gallery.tsx", import.meta.url);

test("a later photo of the chosen color is not snapped back to the first", async () => {
  const src = readFileSync(galleryPath, "utf8");
  assert.match(
    src,
    /galleryIndexAfterColorChange\(reel, colorId, current, clampedReelIndexForColor\)/,
  );
  assert.match(src, /current === target \? current : target/);

  const { galleryIndexAfterColorChange } = await import("../lib/gallery-index.ts");
  const reel = [
    { colorId: "cb0100" },
    { colorId: "cb0100" },
    { colorId: "cb0100" },
    { colorId: "cb0101" },
  ];
  let clamps = 0;
  const kept = galleryIndexAfterColorChange(reel, "cb0100", 2, () => {
    clamps += 1;
    return 0;
  });
  assert.equal(kept, 2);
  assert.equal(clamps, 0);

  const fromOther = galleryIndexAfterColorChange(reel, "cb0100", 3, () => 0);
  assert.equal(fromOther, 0);

  const fromShared = galleryIndexAfterColorChange(
    [{ colorId: null }, { colorId: "cb0100" }, { colorId: "cb0100" }],
    "cb0100",
    0,
    (slides) => {
      assert.equal((slides[0] as GalleryReelSlide).colorId, null);
      return 1;
    },
  );
  assert.equal(fromShared, 1);
});
