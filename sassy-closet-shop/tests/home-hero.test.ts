import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

function read(relative: string): string {
  return readFileSync(path.join(process.cwd(), relative), "utf8");
}

test("home hero keeps the editorial export and the bilingual collage comment", () => {
  const source = read("components/hero-mesh.tsx");
  assert.match(source, /\/\*\* Home hero: bilingual brand type \+ D01\/A13\/A03 catalog collage\. \*\//);
  assert.match(source, /export function HeroEditorial\(/);
  assert.match(source, /className="hero-editorial relative isolate overflow-hidden"/);
});

test("hero tiles are the D01, A13, and A03 catalog covers, mapped from one const", () => {
  const source = read("components/hero-mesh.tsx");
  assert.match(source, /const HERO_TILES = \[/);
  assert.match(source, /\] as const;/);
  assert.match(source, /\{HERO_TILES\.map\(\(tile\) => \(/);
  const mas = [...source.matchAll(/ma: "(D01|A13|A03)"/g)].map((match) => match[1]);
  assert.deepEqual(mas, ["D01", "A13", "A03"]);
  assert.match(source, /src: "\/products\/D01\/cover\.jpg"/);
  assert.match(source, /src: "\/products\/A13\/cover\.jpg"/);
  assert.match(source, /src: "\/products\/A03\/cover\.jpg"/);
  assert.equal(source.includes("?v="), false);
  assert.equal(source.includes("/products/D02/"), false);
  assert.equal(source.includes("/editorial/"), false);
  assert.equal(source.includes("A16"), false);
  for (const ma of ["D01", "A13", "A03"]) {
    assert.equal(existsSync(path.join(process.cwd(), "public", "products", ma, "cover.jpg")), true);
  }
});

test("D01 is the only priority LCP tile", () => {
  const source = read("components/hero-mesh.tsx");
  assert.match(source, /priority: true/);
  assert.equal((source.match(/priority: true/g) ?? []).length, 1);
  assert.match(source, /fetchPriority=\{tile\.priority \? "high" : "auto"\}/);
  assert.match(source, /priority=\{tile\.priority\}/);
});

test("hero copy uses both shop faces and catalog captions", () => {
  const source = read("components/hero-mesh.tsx");
  assert.match(source, /font-display/);
  assert.match(source, /font-sans/);
  assert.match(source, /lang="vi"/);
  assert.match(source, /lang="en"/);
  assert.match(source, /Look trong tủ/);
  assert.match(source, /Looks from the closet\./);
  assert.match(source, /Đầm hồng WITHMIN/);
  assert.match(source, /Pink WITHMIN dress/);
  assert.match(source, /Áo len mèo hoa/);
  assert.match(source, /Pink floral kitten knit/);
  assert.match(source, /Áo bèo kem/);
  assert.match(source, /Ivory ruffle blouse/);
});

test("hero cta, focus ring, and hover stay on the shop motion rules", () => {
  const source = read("components/hero-mesh.tsx");
  assert.match(source, /href="#home-looks"/);
  assert.match(source, /\{SKIP_TO_LOOKS\}/);
  assert.match(source, /focus-visible:outline focus-visible:outline-\[3px\] focus-visible:outline-offset-2/);
  assert.match(
    source,
    /motion-safe:transition-opacity motion-safe:duration-150 motion-safe:hover-hover:group-hover:opacity-\[0\.97\]/,
  );
  assert.match(source, /motion-safe:transition-colors motion-safe:duration-150 motion-safe:hover-hover:hover:text-gold-ink/);
});

test("search still hides the hero and the paper rule no longer zeroes the grid gap", () => {
  const page = read("app/(shop)/(browse)/page.tsx");
  assert.match(page, /\{committedQuery \? null : <HeroEditorial \/>\}/);
  const css = read("app/globals.css");
  assert.match(css, /\.hero-editorial \{\s*background-color: var\(--paper\);\s*\}/);
  assert.equal(css.includes(".hero-editorial .grid"), false);
});
