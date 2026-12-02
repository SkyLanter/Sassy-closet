import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

function read(relative: string): string {
  return readFileSync(path.join(process.cwd(), relative), "utf8");
}

type CatalogProduct = {
  ma: string;
  titleVn: string;
  titleEn: string;
  images: Array<{ src: string }>;
};

function catalogProducts(): CatalogProduct[] {
  const catalog = JSON.parse(read("data/products.json")) as { products: CatalogProduct[] };
  return catalog.products;
}

test("the hero shows on / and is hidden with ?q=", () => {
  const page = read("app/(shop)/(browse)/page.tsx");
  assert.match(page, /import \{ HeroEditorial \} from "@\/components\/hero-mesh"/);
  assert.equal((page.match(/<HeroEditorial/g) ?? []).length, 1);
  const heroAt = page.indexOf("<HeroEditorial");
  const qAt = page.lastIndexOf("q", heroAt);
  assert.ok(qAt >= 0);
  const between = page.slice(qAt, heroAt);
  assert.match(between, /\? null :\s*$/);
  execFileSync(
    "git",
    ["diff", "--exit-code", "origin/main", "--", "sassy-closet-shop/app/(shop)/(browse)/page.tsx"],
    { cwd: path.resolve(process.cwd(), ".."), encoding: "utf8" },
  );
});

test("only the listed catalog covers are used", () => {
  const source = read("components/hero-mesh.tsx");
  const srcs = source.match(/\/products\/[A-Z]\d{2}\/[\w-]+\.jpg/g) ?? [];
  assert.deepEqual(
    [...new Set(srcs)].sort(),
    ["/products/A03/cover.jpg", "/products/A13/cover.jpg", "/products/D01/cover.jpg"],
  );
  assert.equal(source.includes("http"), false);
  assert.equal(source.includes("/editorial/"), false);
  assert.equal(source.includes("D02"), false);
  assert.equal(source.includes("A16"), false);
  const products = catalogProducts();
  for (const src of [...new Set(srcs)]) {
    assert.equal(existsSync(path.join(process.cwd(), "public", src.slice(1))), true);
    const ma = src.split("/")[2];
    const product = products.find((item) => item.ma === ma);
    assert.ok(product, ma);
    assert.ok(product.images.some((image) => image.src === src));
  }
});

test("accessible names, priority, and motion stay on the brand hero", () => {
  const source = read("components/hero-mesh.tsx");
  const products = catalogProducts();
  for (const ma of ["D01", "A13", "A03"]) {
    const product = products.find((item) => item.ma === ma);
    assert.ok(product, ma);
    assert.ok(source.includes(`Sassy Closet · ${product.titleVn} · ${product.titleEn}`));
  }
  assert.match(source, /aria-labelledby="home-hero-title"/);
  assert.match(source, /id="home-hero-title"/);
  assert.ok((source.match(/lang="vi"/g) ?? []).length >= 1);
  assert.ok(source.includes("Shop the closet"));
  assert.ok(source.includes("Xem tủ đồ"));
  const imageCount = source.split("<Image").length - 1;
  assert.equal(imageCount, (source.match(/alt=""/g) ?? []).length);
  assert.ok(imageCount >= 1);
  assert.equal((source.match(/\bpriority\b/g) ?? []).length, 1);
  assert.match(source, /motion-safe:/);
  assert.equal(source.replaceAll("motion-safe:transition-", "").includes("transition-"), false);
});

test("the hero paper rule stays and the grid override is gone", () => {
  const css = read("app/globals.css");
  assert.equal(css.includes(".hero-editorial .grid"), false);
  assert.match(css, /\.hero-editorial \{/);
});
