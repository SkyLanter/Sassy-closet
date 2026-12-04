import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

function read(rel: string): string {
  return readFileSync(path.join(process.cwd(), rel), "utf8");
}

function numberList(source: string, key: string): number[] {
  const match = source.match(new RegExp(String.raw`${key}:\s*\[([^\]]*)\]`));
  assert.ok(match, `${key} array must be present`);
  return [...match[1].matchAll(/\d+/g)].map((item) => Number(item[0]));
}

test("next.config allowlists qualities 75 and 90 and full-res device sizes", () => {
  const source = read("next.config.ts");
  const qualities = numberList(source, "qualities");
  assert.ok(qualities.includes(75), "qualities must keep 75 so older optimizer URLs still work");
  assert.ok(qualities.includes(90), "qualities must allow 90");
  const deviceSizes = numberList(source, "deviceSizes");
  for (const size of [1536, 1920, 2048, 2560, 3840]) {
    assert.ok(deviceSizes.includes(size), `deviceSizes must include ${size}`);
  }
  assert.equal(source.includes("image/avif"), false, "do not add AVIF");
});

test("look-photo passes LOOK_PHOTO_QUALITY to every next/image Image", () => {
  const look = read("components/look-photo.tsx");
  const config = read("next.config.ts");
  const declared = look.match(/export const LOOK_PHOTO_QUALITY = (\d+)/);
  assert.ok(declared, "LOOK_PHOTO_QUALITY must be an exported const");
  const quality = Number(declared[1]);
  assert.equal(quality, 90);
  assert.ok(
    numberList(config, "qualities").includes(quality),
    "config qualities must include LOOK_PHOTO_QUALITY or /_next/image returns 400",
  );
  const imageCalls = look.match(/<Image\b/g) ?? [];
  assert.ok(imageCalls.length >= 2, "both fill and fixed-size Image calls must stay");
  const qualityProps = look.match(/quality=\{LOOK_PHOTO_QUALITY\}/g) ?? [];
  assert.equal(
    qualityProps.length,
    imageCalls.length,
    "each <Image> must pass quality={LOOK_PHOTO_QUALITY}",
  );
});

test("NativeLookPhoto stays a plain img of the original file", () => {
  const look = read("components/look-photo.tsx");
  const nativeStart = look.indexOf("function NativeLookPhoto");
  assert.ok(nativeStart >= 0);
  const native = look.slice(nativeStart);
  const imgTag = native.match(/<img\b[\s\S]*?\/>/);
  assert.ok(imgTag, "NativeLookPhoto must keep a plain <img>");
  assert.equal(imgTag[0].includes("quality"), false, "NativeLookPhoto must not set next/image quality");
  assert.equal((look.match(/draggable=\{false\}/g) ?? []).length >= 3, true);
});
