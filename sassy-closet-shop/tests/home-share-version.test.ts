import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import type { Metadata } from "next";
import { organizationJsonLd, rootSeo } from "../lib/seo";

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

function twitterUrl(meta: Metadata): string {
  const twitter = meta.twitter?.images;
  const twitterImage = Array.isArray(twitter) ? twitter[0] : twitter;
  return twitterImage && typeof twitterImage === "object" && "url" in twitterImage
    ? String(twitterImage.url)
    : String(twitterImage ?? "");
}

test("home og image carries the catalog version", () => {
  const meta = withShopUrl("https://sassycloset.vercel.app", () => rootSeo("ver123"));
  const expected = "https://sassycloset.vercel.app/opengraph-image?v=ver123";
  assert.equal(ogUrl(meta), expected);
  assert.equal(twitterUrl(meta), expected);
});

test("home version is url-encoded", () => {
  const meta = withShopUrl("https://sassycloset.vercel.app", () => rootSeo("2026-11-29T10:00:00.000Z"));
  assert.equal(ogUrl(meta).endsWith("?v=2026-11-29T10%3A00%3A00.000Z"), true);
});

test("no version keeps the bare home share url", () => {
  const meta = withShopUrl("https://sassycloset.vercel.app", () => rootSeo());
  assert.equal(ogUrl(meta).endsWith("/opengraph-image"), true);
  assert.equal(ogUrl(meta).includes("?"), false);
});

test("whitespace version keeps the bare home share url", () => {
  const meta = withShopUrl("https://sassycloset.vercel.app", () => rootSeo("   "));
  assert.equal(ogUrl(meta).endsWith("/opengraph-image"), true);
  assert.equal(ogUrl(meta).includes("?"), false);
});

test("organization json-ld logo stays unversioned", () => {
  const logo = withShopUrl(
    "https://sassycloset.vercel.app",
    () => organizationJsonLd("https://facebook.com/x").logo,
  );
  assert.equal(String(logo).includes("?v="), false);
  assert.equal(String(logo).endsWith("/opengraph-image"), true);
});

test("the root layout passes the catalog version into rootSeo", () => {
  const source = read("app/layout.tsx");
  assert.match(source, /getCatalogDocument\(\)/);
  assert.match(source, /catalogShaOf\(document\)/);
  assert.match(source, /return rootSeo\(document\.updatedAt\?\.trim\(\) \|\| catalogShaOf\(document\)\)/);
  assert.match(source, /unstable_rethrow\(/);
  assert.equal(source.includes("getCatalogDocumentUncached"), false);
});
