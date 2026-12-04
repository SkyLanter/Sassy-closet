import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fieldsFromProduct, saveProductInCatalog } from "../lib/admin-ops";
import { assertLiveCatalogIntegrity } from "../lib/catalog-integrity";
import { getSeedDocument } from "../lib/catalog-store";
import { commitHubCatalog, hubIncomingFromSeed, prepareStoredHubCatalog } from "../scripts/apply-hub-live";
import type { Product, ProductStatus } from "../lib/types";

const S06_MESSAGE = /Import rejected S06 price\. S06 stays \$25\./;

function withS06(status: ProductStatus, priceUsd: number | null, ma = "S06"): Product[] {
  const seed = getSeedDocument();
  const base = seed.products.find((product) => product.ma === "A01");
  if (!base) {
    throw new Error("missing A01");
  }
  return [
    ...seed.products,
    {
      ...base,
      ma,
      type: "S",
      status,
      priceUsd,
      titleEn: "S06",
      titleVn: "S06",
    },
  ];
}

test("available S06 at $30 throws the existing S06 message", () => {
  assert.throws(() => assertLiveCatalogIntegrity(withS06("available", 30)), S06_MESSAGE);
});

test("available s006 at $30 throws the existing S06 message", () => {
  assert.throws(() => assertLiveCatalogIntegrity(withS06("available", 30, "s006")), S06_MESSAGE);
});

test("available S06 at $25 passes", () => {
  assert.doesNotThrow(() => assertLiveCatalogIntegrity(withS06("available", 25)));
});

test("sold S06 at $30 passes", () => {
  assert.doesNotThrow(() => assertLiveCatalogIntegrity(withS06("sold", 30)));
});

test("hold S06 with a null price passes", () => {
  assert.doesNotThrow(() => assertLiveCatalogIntegrity(withS06("hold", null)));
});

test("intake extras S06 at $26 does not block a hub sync or a catalog save", async () => {
  const extras = JSON.parse(readFileSync(path.join(process.cwd(), "data", "intake-extras.json"), "utf8")) as {
    products: { ma: string; status: string; priceUsd: number | null }[];
  };
  const intakeS06 = extras.products.find((product) => product.ma === "S06");
  assert.ok(intakeS06);
  assert.equal(intakeS06.status, "available");
  assert.equal(intakeS06.priceUsd, 26);
  const intakePrice = intakeS06.priceUsd;

  const seed = getSeedDocument();
  const stored = structuredClone(seed);
  const base = stored.products.find((product) => product.ma === "A01");
  if (!base) {
    throw new Error("missing A01");
  }
  stored.products.push({
    ...base,
    ma: "S06",
    type: "S",
    status: "available",
    priceUsd: 25,
    titleEn: "S06",
    titleVn: "S06",
  });

  const incoming = hubIncomingFromSeed(seed);
  const next = prepareStoredHubCatalog(stored, incoming);
  const synced = next.products.find((product) => product.ma === "S06");
  assert.equal(synced?.status, "available");
  assert.equal(synced?.priceUsd, 25);
  assert.notEqual(synced?.priceUsd, intakePrice);
  assert.equal(incoming.products.some((product) => product.ma === "S06"), false);

  const written = await commitHubCatalog(next, stored, async (document) => document);
  assert.doesNotThrow(() => assertLiveCatalogIntegrity(written.products));
  assert.equal(written.products.find((product) => product.ma === "S06")?.priceUsd, 25);

  const a01 = written.products.find((product) => product.ma === "A01");
  if (!a01) {
    throw new Error("missing A01");
  }
  const saved = saveProductInCatalog(written.products, "A01", {
    ...fieldsFromProduct(a01),
    titleEn: `${a01.titleEn} saved`,
  });
  assert.equal(saved.ok, true);
  if (!saved.ok) {
    return;
  }
  assert.equal(saved.products.find((product) => product.ma === "A01")?.titleEn, `${a01.titleEn} saved`);
  assert.equal(saved.products.find((product) => product.ma === "S06")?.priceUsd, 25);
  assert.notEqual(saved.products.find((product) => product.ma === "S06")?.priceUsd, intakePrice);
  assert.doesNotThrow(() => assertLiveCatalogIntegrity(saved.products));
});
