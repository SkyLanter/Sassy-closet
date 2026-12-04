import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { KNOWN_SEED_MAS } from "../lib/catalog-contract";
import { applyCatalogHandoff, roundTripHandoffCatalog } from "../lib/catalog-handoff";
import { parseCatalogDocument } from "../lib/product-parse";
import type { CatalogDocument } from "../lib/types";

const SMOKE = readFileSync(path.join(process.cwd(), "scripts", "smoke-handoff.ts"), "utf8");
const seed = parseCatalogDocument(
  JSON.parse(readFileSync(path.join(process.cwd(), "data", "products.json"), "utf8")) as unknown,
);

function kitFromSeed(withHex: boolean) {
  return {
    schema: "catalog.v1",
    source: "Documents/Sassy Closet/sassycloset.xlsx",
    exportedAt: "2026-09-09T01:42:55Z",
    allowlist: [...KNOWN_SEED_MAS],
    products: seed.products.map((product) => ({
      ma: product.ma,
      type: product.type,
      titleEn: "",
      titleVn: "",
      descriptionEn: "",
      descriptionVn: "",
      status: product.status,
      priceUsd: product.priceUsd,
      qty: 1,
      colors: product.colors.map((color) =>
        withHex
          ? { id: color.id, name: color.name, hex: color.hex }
          : { id: color.id, name: color.name },
      ),
      images: [
        {
          src: `Documents/Sassy Closet/Photos/${product.ma}/001.jpg`,
          colorId: null,
          order: 1,
        },
      ],
    })),
  };
}

function liveWithA99(): CatalogDocument {
  return {
    ...seed,
    products: [
      ...seed.products,
      {
        ...seed.products[0]!,
        ma: "A99",
        type: "A",
        titleEn: "Top — live extra",
        titleVn: "Áo",
        status: "hold",
        priceUsd: null,
        colors: [],
        images: [],
        sourceLink: null,
      },
    ],
  };
}

test("source: smoke:handoff gives kit colors a hex and pins A01 color 0", () => {
  assert.match(SMOKE, /hex: color\.hex/);
  assert.match(SMOKE, /id !== "ca0100"/);
  assert.match(SMOKE, /hex !== "#F5D76E"/);
  assert.match(SMOKE, /catalog handoff smoke ok/);
  assert.doesNotMatch(SMOKE, /id !== "kem"/);
  assert.doesNotMatch(SMOKE, /Kit kem without hex must keep the hub slug/);
});

test("source: smoke:handoff moves the live extra to A99 with a null staff link", () => {
  assert.match(SMOKE, /ma: "A99"/);
  assert.match(SMOKE, /sourceLink: null/);
  assert.match(SMOKE, /live extra A99/);
  assert.match(SMOKE, /A99 must not get an invented staff link/);
  assert.match(SMOKE, /allowlist: \["A01", "A03"\]/);
  assert.doesNotMatch(SMOKE, /ma: "A03"/);
  assert.doesNotMatch(SMOKE, /live extra A03/);
});

test("source: smoke:handoff keeps the P02 and P05 seed price of 25", () => {
  assert.match(SMOKE, /product\.ma === "P02"\)\?\.priceUsd !== 25/);
  assert.match(SMOKE, /product\.ma === "P05"\)\?\.priceUsd !== 25/);
  assert.doesNotMatch(SMOKE, /P02 stays Hold/);
  assert.doesNotMatch(SMOKE, /P05 stays Hold/);
  assert.doesNotMatch(SMOKE, /Inbox for price/);
});

test("runtime: a kit color without hex fails, and A01 color 0 is ca0100 #F5D76E", () => {
  assert.throws(
    () => parseCatalogDocument(kitFromSeed(false)),
    /Mã A01 color 0 needs a hex value/,
  );
  const parsed = parseCatalogDocument(kitFromSeed(true));
  const color = parsed.products.find((product) => product.ma === "A01")?.colors[0];
  assert.equal(color?.id, "ca0100");
  assert.equal(color?.hex, "#F5D76E");
  assert.equal(color?.name, "Yellow");
});

test("runtime: P02 and P05 keep the seed price 25 through replace and round-trip", () => {
  for (const ma of ["P02", "P05"] as const) {
    const row = seed.products.find((product) => product.ma === ma);
    assert.equal(row?.status, "available");
    assert.equal(row?.priceUsd, 25);
  }
  const live = liveWithA99();
  const replaced = applyCatalogHandoff(live, parseCatalogDocument(kitFromSeed(true)), "replace", live.settings);
  assert.equal(replaced.products.find((product) => product.ma === "P02")?.priceUsd, 25);
  assert.equal(replaced.products.find((product) => product.ma === "P05")?.priceUsd, 25);
  const roundTripped = roundTripHandoffCatalog(live);
  assert.equal(roundTripped.products.find((product) => product.ma === "P02")?.priceUsd, 25);
  assert.equal(roundTripped.products.find((product) => product.ma === "A99")?.titleEn, "Top — live extra");
});

test("runtime: the A99 live extra keeps a null staff link after hub copy", () => {
  const live = liveWithA99();
  const hubCopy = applyCatalogHandoff(live, seed, "replace", live.settings);
  const extra = hubCopy.products.find((product) => product.ma === "A99");
  assert.equal(extra?.titleEn, "Top — live extra");
  assert.equal(extra?.sourceLink, null);
  assert.equal(hubCopy.products.find((product) => product.ma === "P05")?.priceUsd, 25);
});
