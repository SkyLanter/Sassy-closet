import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest } from "next/server";
import { ProductPrice } from "../components/product-price";
import { categoryCopy, categoryHref } from "../lib/categories";
import held from "../../data/held.json";
import { addProductToCatalog, renameProductInCatalog } from "../lib/admin-ops";
import { overlayCleanedExtraCovers } from "../lib/catalog-store";
import { canonicalMaPath, decideMaRoute, isRetiredMa, retiredMaTarget } from "../lib/ma-url";
import { nextMaForLetter } from "../lib/ma";
import { parseProduct } from "../lib/product-parse";
import { productJsonLd } from "../lib/seo";
import { toShopLook } from "../lib/shop-look";
import type { CatalogDocument, Product } from "../lib/types";
import { proxy } from "../proxy";

const root = process.cwd();
const repoRoot = path.join(root, "..");
const A16_BLOB =
  "https://efsi0jejsfy7j058.public.blob.vercel-storage.com/sassy-closet-shop/products/A16";
const V06_IMAGES = [`${A16_BLOB}/photo-both-hires.jpg`, `${A16_BLOB}/cover.jpg`];

function committed(rel: string): Buffer {
  return execFileSync("git", ["show", `HEAD:${rel}`], { cwd: repoRoot });
}

function holdFields() {
  return {
    titleEn: "Top",
    titleVn: "Áo",
    descriptionEn: "One unique top. Message A03 to order — sourced after you inbox.",
    descriptionVn: "Áo độc bản. Nhắn tin A03 để đặt.",
    status: "hold" as const,
    priceUsd: null,
    colors: [] as Product["colors"],
    images: [] as Product["images"],
  };
}

test("retired map sends A16 to V06 and does not list A16 as held", () => {
  const retired = JSON.parse(readFileSync(path.join(repoRoot, "data", "retired-ma.json"), "utf8")) as {
    A16: string;
  };
  assert.deepEqual(retired, { A16: "V06" });
  assert.equal(retiredMaTarget("A16"), "V06");
  assert.equal(retiredMaTarget("a16"), "V06");
  assert.equal(retiredMaTarget("A016"), "V06");
  assert.equal(isRetiredMa("A16"), true);
  assert.equal(isRetiredMa("V06"), false);
  const heldMas: readonly string[] = held.heldIncomplete;
  assert.equal(heldMas.includes("A16"), false);
  assert.equal(heldMas.includes("V04"), true);
  assert.equal(heldMas.includes("V05"), true);
  assert.deepEqual(readFileSync(path.join(repoRoot, "data", "held.json")), committed("data/held.json"));
  assert.deepEqual(
    readFileSync(path.join(root, "public", "products", "A16", "cover.jpg")),
    committed("sassy-closet-shop/public/products/A16/cover.jpg"),
  );
});

test("/m/A16 redirects to /m/V06 only when the catalog has no A16", () => {
  const post = ["V06"];
  const pre = ["A16"];
  assert.deepEqual(decideMaRoute("/m/A16", post), {
    kind: "redirect",
    status: 308,
    location: "/m/V06",
  });
  assert.deepEqual(decideMaRoute("/share/m/A16", post), {
    kind: "redirect",
    status: 308,
    location: "/share/m/V06",
  });
  assert.deepEqual(decideMaRoute("/m/a16", post), {
    kind: "redirect",
    status: 308,
    location: "/m/V06",
  });
  assert.deepEqual(decideMaRoute("/m/A16/opengraph-image", post), {
    kind: "redirect",
    status: 308,
    location: "/m/V06/opengraph-image",
  });
  assert.deepEqual(decideMaRoute("/m/A16", pre), { kind: "serve", status: 200 });
  assert.deepEqual(decideMaRoute("/m/a16", pre), {
    kind: "redirect",
    status: 308,
    location: "/m/A16",
  });
  assert.equal(canonicalMaPath("/m/a16"), null);
  assert.equal(canonicalMaPath("/m/A16"), null);
  assert.equal(canonicalMaPath("/m/a01"), "/m/A01");

  const proxySource = readFileSync(path.join(root, "proxy.ts"), "utf8");
  assert.equal(proxySource.includes("V06"), false);
  assert.equal(proxySource.includes("A16"), false);
  const lower = proxy(new NextRequest("http://127.0.0.1/m/a16"));
  assert.notEqual(lower.status, 308);
  assert.notEqual(lower.status, 301);
  assert.equal(lower.headers.get("location"), null);
  const upper = proxy(new NextRequest("http://127.0.0.1/m/A16"));
  assert.notEqual(upper.status, 308);
  assert.equal(upper.headers.get("location"), null);
  const stillCanonical = proxy(new NextRequest("http://127.0.0.1/m/a01"));
  assert.equal(stillCanonical.status, 308);
  assert.match(stillCanonical.headers.get("location") ?? "", /\/m\/A01$/);

  const page = readFileSync(path.join(root, "app", "(shop)", "m", "[ma]", "page.tsx"), "utf8");
  const share = readFileSync(path.join(root, "app", "share", "m", "[ma]", "route.ts"), "utf8");
  assert.match(page, /permanentRedirect\(decision\.location\)/);
  assert.match(page, /decideMaRoute\(\s*`\/m\/\$\{ma\}`/);
  assert.match(share, /permanentRedirect\(redirectTo\)/);
  assert.match(share, /decideMaRoute\(\s*`\/share\/m\/\$\{ma\}`/);
});

test("V06 stays $31 on the skirt breadcrumb and keeps the two A16 blob images", () => {
  const extras = JSON.parse(readFileSync(path.join(root, "data", "intake-extras.json"), "utf8")) as {
    products: Array<{ ma: string; type: string; priceUsd: number; images: { src: string }[] }>;
  };
  const row = extras.products.find((product) => product.ma === "V06");
  assert.ok(row);
  assert.equal(row.type, "V");
  assert.equal(row.priceUsd, 31);
  assert.equal(row.images[0]?.src, "/products/A16/cover.jpg");
  assert.equal(extras.products.some((product) => product.ma === "A16"), false);
  assert.equal(extras.products.find((product) => product.ma === "V01")?.priceUsd, 25);
  assert.equal(extras.products.find((product) => product.ma === "V02")?.priceUsd, 31);
  assert.equal(extras.products.find((product) => product.ma === "S06")?.priceUsd, 26);

  const look = toShopLook(parseProduct(row, 0));
  assert.equal(look.priceUsd, 31);
  assert.equal(look.type, "V");
  const html = renderToStaticMarkup(createElement(ProductPrice, { product: look }));
  assert.match(html, /\$31/);
  const jsonLd = productJsonLd(look);
  const offers = jsonLd.offers as { price?: string };
  assert.equal(offers.price, "31.00");
  assert.equal(categoryCopy(look.type).label, "Skirts");
  assert.equal(categoryHref(look.type), "/c/vay");

  const live = overlayCleanedExtraCovers({
    products: [
      {
        ma: "V06",
        images: V06_IMAGES.map((src, order) => ({ src, colorId: null, order: order + 1 })),
      },
    ],
  } as CatalogDocument);
  const stored = live.products[0]?.images.map((image) => image.src) ?? [];
  assert.deepEqual(V06_IMAGES, [
    `${A16_BLOB}/photo-both-hires.jpg`,
    `${A16_BLOB}/cover.jpg`,
  ]);
  assert.deepEqual(stored, [`${A16_BLOB}/photo-both-hires.jpg`, "/products/A16/cover.jpg"]);
  assert.equal(stored.some((src) => src.includes("/products/V06/")), false);

  const snapshot = JSON.parse(readFileSync(path.join(repoRoot, "shared", "live-price-snapshot.json"), "utf8")) as {
    rows?: Array<{ ma: string; liveUsd: number }>;
    products?: Array<{ ma: string; liveUsd: number }>;
  };
  const rows = snapshot.rows ?? snapshot.products ?? [];
  assert.equal(rows.find((item) => item.ma === "S06")?.liveUsd, 25);
  const ops = readFileSync(path.join(root, "lib", "admin-ops.ts"), "utf8");
  assert.match(ops, /S06 stays \$25/);
});

test("A16 cannot be minted or renamed to, and the next A stays A30", () => {
  assert.equal(nextMaForLetter("A", ["A15"]), "A17");
  const heldMas: readonly string[] = held.heldIncomplete;
  assert.equal(nextMaForLetter("A", ["A23"], heldMas), "A30");
  assert.equal(nextMaForLetter("V", ["V03"], heldMas), "V06");
  assert.equal(nextMaForLetter("V", ["V03", "V06"], heldMas), "V07");

  const seed = JSON.parse(readFileSync(path.join(root, "data", "products.json"), "utf8")) as {
    products: Product[];
  };
  const minted = addProductToCatalog(seed.products, "A", holdFields());
  assert.equal(minted.ok, true);
  if (minted.ok) {
    assert.equal(minted.ma, "A17");
    assert.notEqual(minted.ma, "A16");
  }
  const high = [
    ...seed.products,
    { ...seed.products[0]!, ma: "A29", type: "A" as const },
  ];
  const next = addProductToCatalog(high, "A", holdFields());
  assert.equal(next.ok, true);
  if (next.ok) {
    assert.equal(next.ma, "A30");
  }
  const leftover: Product[] = [
    ...seed.products,
    {
      ...seed.products[0]!,
      ma: "A99",
      type: "A",
      images: [{ src: "/products/A99/cover.jpg", colorId: null, order: 1 }],
      sourceLink: null,
    },
  ];
  const refused = renameProductInCatalog(leftover, "A99", "A16", {
    ...holdFields(),
    images: leftover[leftover.length - 1]!.images,
  });
  assert.equal(refused.ok, false);
  if (!refused.ok) {
    assert.match(refused.error, /retired/);
  }
});
