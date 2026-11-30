import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import type { Metadata } from "next";
import { categorySeo } from "../lib/seo";

function withShopUrl<T>(url: string, run: () => T): T {
  const previous = process.env.NEXT_PUBLIC_SHOP_URL;
  process.env.NEXT_PUBLIC_SHOP_URL = url;
  try {
    return run();
  } finally {
    if (previous === undefined) {
      delete process.env.NEXT_PUBLIC_SHOP_URL;
    } else {
      process.env.NEXT_PUBLIC_SHOP_URL = previous;
    }
  }
}

function read(relative: string): string {
  return readFileSync(path.join(process.cwd(), relative), "utf8");
}

function ogUrl(meta: Metadata): string {
  const images = meta.openGraph?.images;
  const image = Array.isArray(images) ? images[0] : undefined;
  return image && typeof image === "object" && "url" in image ? String(image.url) : "";
}

test("category og image carries the catalog version", () => {
  const meta = withShopUrl("https://sassycloset.vercel.app", () => categorySeo("G", 3, "ver123"));
  const expected = "https://sassycloset.vercel.app/share/c/giay?v=ver123";
  assert.equal(ogUrl(meta), expected);
  const twitter = meta.twitter?.images;
  const twitterImage = Array.isArray(twitter) ? twitter[0] : twitter;
  const twitterUrl =
    twitterImage && typeof twitterImage === "object" && "url" in twitterImage
      ? String(twitterImage.url)
      : String(twitterImage ?? "");
  assert.equal(twitterUrl, expected);
});

test("category version is url-encoded", () => {
  const meta = categorySeo("G", 3, "2026-11-29T10:00:00.000Z");
  assert.equal(ogUrl(meta).endsWith("?v=2026-11-29T10%3A00%3A00.000Z"), true);
});

test("no version keeps the bare category url", () => {
  const meta = categorySeo("G", 3);
  assert.equal(ogUrl(meta).endsWith("/share/c/giay"), true);
  assert.equal(ogUrl(meta).includes("?"), false);
});

test("the category page passes the catalog version", () => {
  const source = read("app/(shop)/c/[slug]/page.tsx");
  assert.match(source, /catalogShaOf\(document\)/);
  assert.match(source, /categorySeo\(type,[^)]*\bversion\)/);
});
