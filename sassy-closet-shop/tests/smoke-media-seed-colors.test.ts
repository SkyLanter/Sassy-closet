import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { saveProductInCatalog } from "../lib/admin-ops";
import { applyRecordedHubColors, bindColorId, hubColorLocked, recordedHubSlugs } from "../lib/hub-colors";
import { firstReelIndexForColor, productGalleryReel } from "../lib/gallery-reel";
import { imagesForColor } from "../lib/product-media";
import { parseCatalogDocument } from "../lib/product-parse";
import type { Product } from "../lib/types";

const SMOKE = readFileSync(path.join(process.cwd(), "scripts", "smoke-media.ts"), "utf8");
const seed = parseCatalogDocument(
  JSON.parse(readFileSync(path.join(process.cwd(), "data", "products.json"), "utf8")) as unknown,
);

function product(ma: string): Product {
  const found = seed.products.find((item) => item.ma === ma);
  assert.ok(found, ma);
  return found;
}

test("source: smoke:media pins A01 to ca0100/ca0101 and keeps the success line", () => {
  assert.match(SMOKE, /!== "ca0100,ca0101"/);
  assert.match(SMOKE, /colorId !== "ca0101"/);
  assert.match(SMOKE, /colorId !== "ca0100"/);
  assert.match(SMOKE, /a01Reel\[0\]\?\.colorId !== "ca0100"/);
  assert.match(SMOKE, /a01Reel\[1\]\?\.colorId !== "ca0101"/);
  assert.match(SMOKE, /media bind smoke ok/);
  assert.doesNotMatch(SMOKE, /!== "kem,xanh"/);
  assert.doesNotMatch(SMOKE, /a01\.images\[0\]\?\.colorId !== "kem"/);
  assert.doesNotMatch(SMOKE, /a01\.images\[1\]\?\.colorId !== "xanh"/);
  assert.doesNotMatch(SMOKE, /a01Reel\[0\]\?\.colorId !== "kem"/);
  assert.doesNotMatch(SMOKE, /a01Reel\[1\]\?\.colorId !== "xanh"/);
});

test("source: smoke:media drops the A01-hex clause and pins A02 ca0200 plus K01 ck0100", () => {
  assert.match(SMOKE, /ca0200/);
  assert.match(SMOKE, /Off-white/);
  assert.match(SMOKE, /#F4F0E8/);
  assert.match(SMOKE, /chấm bi/);
  assert.match(SMOKE, /ck0100/);
  assert.match(SMOKE, /K01 stays locked with empty recorded slugs/);
  assert.doesNotMatch(SMOKE, /A02 must not show A01 Kem hexes/);
  assert.doesNotMatch(SMOKE, /id !== "cham-bi"/);
  assert.doesNotMatch(SMOKE, /K01 must have no recorded colors/);
});

test("source: smoke:media extra-pack binds, P02/P05 $25, and P05 seller ids", () => {
  assert.match(SMOKE, /colorIds: "cp0201,cp0200"/);
  assert.match(SMOKE, /colorIds: "cp0304,cp0303,cp0300"/);
  assert.match(SMOKE, /colorIds: "cp0400,cp0400"/);
  assert.match(SMOKE, /colorIds: "cp0502,cp0500,cp0504"/);
  assert.match(SMOKE, /colorIds: "ca0200,ca0200"/);
  assert.match(SMOKE, /colorIds: "ch0102,ch0101,ch0100"/);
  assert.match(SMOKE, /colorIds: "ck0100"/);
  assert.match(SMOKE, /cp0500,cp0501,cp0502,cp0503,cp0504/);
  assert.match(SMOKE, /p02\.status !== "available" \|\| p02\.priceUsd !== 25/);
  assert.match(SMOKE, /p05\.status !== "available" \|\| p05\.priceUsd !== 25/);
  assert.match(SMOKE, /Do not invent a đỏ bind on P05/);
  assert.doesNotMatch(SMOKE, /colorIds: "do,"/);
  assert.doesNotMatch(SMOKE, /colorIds: "kem,"/);
  assert.doesNotMatch(SMOKE, /colorIds: "hong,hong,xanh"/);
  assert.doesNotMatch(SMOKE, /colorIds: "cham-bi,"/);
  assert.doesNotMatch(SMOKE, /hong,do,xanh/);
  assert.doesNotMatch(SMOKE, /P02 stays Hold/);
  assert.doesNotMatch(SMOKE, /P05 stays Hold/);
});

test("source: smoke:media leftover ids are empty, kem saves null, ca0100 view is 2", () => {
  assert.match(SMOKE, /remapped\.colors\.length !== 0/);
  assert.match(SMOKE, /remapped\.images\[0\]\?\.colorId !== null/);
  assert.match(SMOKE, /imagesForColor\(savedA01!, "kem"\)/);
  assert.match(SMOKE, /kemView\.length !== 0/);
  assert.match(SMOKE, /colorId: "ca0100"/);
  assert.match(SMOKE, /ca0100View\.length !== 2/);
  assert.match(SMOKE, /bindColorId\(a01\.colors, "ca0101"\) !== "ca0101"/);
  assert.match(SMOKE, /bindColorId\(a01\.colors, "xanh"\) !== null/);
  assert.match(SMOKE, /yellow\.jpg", colorId: "ca0100"/);
  assert.match(SMOKE, /purple\.jpg", colorId: "ca0101"/);
  assert.match(SMOKE, /"ca0100,ca0101,"/);
  assert.doesNotMatch(SMOKE, /remap onto recorded hub slugs/);
  assert.doesNotMatch(SMOKE, /remap onto kem/);
  assert.doesNotMatch(SMOKE, /A01 must store kem or null/);
  assert.doesNotMatch(SMOKE, /kemView\.length !== 2/);
  assert.doesNotMatch(SMOKE, /bindColorId\(a01\.colors, "xanh"\) !== "xanh"/);
  assert.doesNotMatch(SMOKE, /kem\.jpg/);
  assert.doesNotMatch(SMOKE, /xanh\.jpg/);
});

test("runtime: seed A01 is ca0100/ca0101 with cover ca0101, photo-2 ca0100, reel ca0100 then ca0101", () => {
  const a01 = product("A01");
  assert.deepEqual(
    a01.colors.map((color) => color.id),
    ["ca0100", "ca0101"],
  );
  assert.equal(a01.images[0]?.src, "/products/A01/cover.jpg");
  assert.equal(a01.images[0]?.colorId, "ca0101");
  assert.equal(a01.images[1]?.src, "/products/A01/photo-2.jpg");
  assert.equal(a01.images[1]?.colorId, "ca0100");
  const reel = productGalleryReel(a01);
  assert.deepEqual(
    reel.map((slide) => slide.colorId),
    ["ca0100", "ca0101"],
  );
  assert.equal(firstReelIndexForColor(reel, "ca0101"), 1);
});

test("runtime: seed A02 is ca0200 Off-white #F4F0E8 and the Vietnamese title still says chấm bi", () => {
  const a02 = product("A02");
  assert.equal(a02.colors[0]?.id, "ca0200");
  assert.equal(a02.colors[0]?.name, "Off-white");
  assert.equal(a02.colors[0]?.hex, "#F4F0E8");
  assert.match(a02.titleVn, /chấm bi/);
  assert.deepEqual(
    a02.images.map((image) => image.colorId),
    ["ca0200", "ca0200"],
  );
});

test("runtime: seed K01 is ck0100 while the hub table stays empty and locked", () => {
  const k01 = product("K01");
  assert.deepEqual(
    k01.colors.map((color) => color.id),
    ["ck0100"],
  );
  assert.equal(k01.images[0]?.colorId, "ck0100");
  assert.deepEqual(recordedHubSlugs("K01"), []);
  assert.equal(hubColorLocked("K01"), true);
});

test("runtime: extra-pack galleries and P02/P05 match the seed", () => {
  const binds: Record<string, string> = {
    P02: "cp0201,cp0200",
    P03: "cp0304,cp0303,cp0300",
    P04: "cp0400,cp0400",
    P05: "cp0502,cp0500,cp0504",
    A02: "ca0200,ca0200",
    H01: "ch0102,ch0101,ch0100",
    K01: "ck0100",
  };
  for (const [ma, colorIds] of Object.entries(binds)) {
    assert.equal(
      product(ma).images.map((image) => image.colorId).join(","),
      colorIds,
      ma,
    );
  }
  const p05 = product("P05");
  assert.equal(p05.status, "available");
  assert.equal(p05.priceUsd, 25);
  assert.deepEqual(
    p05.colors.map((color) => color.id),
    ["cp0500", "cp0501", "cp0502", "cp0503", "cp0504"],
  );
  assert.equal(
    p05.images.some((image) => image.colorId === "do"),
    false,
  );
  const p02 = product("P02");
  assert.equal(p02.status, "available");
  assert.equal(p02.priceUsd, 25);
});

test("runtime: leftover generated ids clear, kem saves null, and a ca0100 save views 2", () => {
  const a01 = product("A01");
  const remapped = applyRecordedHubColors({
    ...a01,
    colors: [
      { id: "ckemivory01", hex: "#F4F0E8", name: "Kem", note: "" },
      { id: "cxanhnavy01", hex: "#1C2A4A", name: "Xanh", note: "" },
    ],
    images: [{ src: "/products/A01/cover.jpg", colorId: "ckemivory01", order: 1 }],
  });
  assert.deepEqual(remapped.colors, []);
  assert.equal(remapped.images[0]?.colorId, null);

  const fields = {
    titleEn: a01.titleEn,
    titleVn: a01.titleVn,
    descriptionEn: a01.descriptionEn,
    descriptionVn: a01.descriptionVn,
    status: a01.status,
    priceUsd: a01.priceUsd,
    colors: a01.colors,
  };
  const kemSave = saveProductInCatalog(seed.products, "A01", {
    ...fields,
    images: [
      { src: "/products/A01/cover.jpg", colorId: "kem", order: 1 },
      { src: "/products/A01/cover.jpg", colorId: null, order: 2 },
    ],
  });
  assert.equal(kemSave.ok, true);
  if (!kemSave.ok) {
    return;
  }
  const savedKem = kemSave.products.find((item) => item.ma === "A01");
  assert.ok(savedKem);
  assert.equal(savedKem.images[0]?.colorId, null);
  assert.equal(savedKem.images[1]?.colorId, null);
  assert.equal(imagesForColor(savedKem, "kem").length, 0);

  const sellerSave = saveProductInCatalog(seed.products, "A01", {
    ...fields,
    images: [
      { src: "/products/A01/cover.jpg", colorId: "ca0100", order: 1 },
      { src: "/products/A01/cover.jpg", colorId: null, order: 2 },
    ],
  });
  assert.equal(sellerSave.ok, true);
  if (!sellerSave.ok) {
    return;
  }
  const savedSeller = sellerSave.products.find((item) => item.ma === "A01");
  assert.ok(savedSeller);
  assert.equal(savedSeller.images[0]?.colorId, "ca0100");
  assert.equal(savedSeller.images[1]?.colorId, null);
  assert.equal(imagesForColor(savedSeller, "ca0100").length, 2);
  assert.equal(bindColorId(a01.colors, "ca0101"), "ca0101");
  assert.equal(bindColorId(a01.colors, "xanh"), null);
});
