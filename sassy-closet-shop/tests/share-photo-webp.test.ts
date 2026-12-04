import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import { renderShareCard } from "../lib/og-card";
import { homeShareCardFields } from "../lib/share-card";
import { loadSharePhoto, sharePhotoFromBytes } from "../lib/share-photo";

async function realWebp(): Promise<Uint8Array> {
  const buffer = await sharp({
    create: { width: 8, height: 8, channels: 3, background: "#f4c7c3" },
  })
    .webp()
    .toBuffer();
  return new Uint8Array(buffer);
}

test("a real webp cover is a share photo", async () => {
  const webp = await realWebp();
  const photo = sharePhotoFromBytes(webp);
  assert.equal(photo?.mime, "image/webp");
  assert.equal(photo?.data.byteLength, webp.byteLength);
});

test("a webp cover on blob loads for the share card", async () => {
  const webp = await realWebp();
  const photo = await loadSharePhoto(
    "https://x.public.blob.vercel-storage.com/catalog/A15/1-abc-cover.webp",
    {
      requestUrl: "https://shop.example/share/m/A15",
      fetchImpl: async () =>
        new Response(Uint8Array.from(webp), {
          status: 200,
          headers: { "content-type": "image/webp" },
        }),
    },
  );
  assert.equal(photo?.mime, "image/webp");
});

test("riff that is not webp stays null", () => {
  const wave = new Uint8Array([
    0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x41, 0x56, 0x45,
  ]);
  const bareRiff = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00]);
  assert.equal(sharePhotoFromBytes(wave), null);
  assert.equal(sharePhotoFromBytes(bareRiff), null);
});

test("a webp photo paints a jpeg card without the paint fallback", async () => {
  const webp = await realWebp();
  const messages: string[] = [];
  const original = console.error;
  console.error = (...args: unknown[]) => {
    messages.push(args.map((arg) => String(arg)).join(" "));
  };
  try {
    const response = await renderShareCard({
      ...homeShareCardFields(),
      photo: { data: webp, mime: "image/webp" },
    });
    assert.equal(response.ok, true);
    assert.match(response.headers.get("content-type") ?? "", /image\/jpeg/);
    assert.equal(
      messages.some((message) => message.includes("share card paint failed")),
      false,
    );
  } finally {
    console.error = original;
  }
});
