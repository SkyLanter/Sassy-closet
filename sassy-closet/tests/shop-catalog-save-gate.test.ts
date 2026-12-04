import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { after, test } from "node:test";
import { applyShopCatalogPatch } from "../lib/shop-catalog";

const heldPath = path.join(process.cwd(), "..", "data", "held.json");
const heldBytes = readFileSync(heldPath);

after(() => {
  assert.deepEqual(readFileSync(heldPath), heldBytes);
});

function catalog(): Record<string, unknown> {
  return {
    schema: "catalog.v1",
    version: 1,
    siteId: "sassy-closet-shop",
    updatedAt: "2026-11-01T00:00:00.000Z",
    products: [
      {
        ma: "A01",
        titleVn: "Áo",
        titleEn: "Top",
        descriptionVn: "",
        descriptionEn: "",
        priceUsd: 20,
        status: "available",
        colors: [{ id: "ca0100", name: "Vàng" }],
      },
      {
        ma: "S14",
        titleVn: "Set",
        titleEn: "Set",
        descriptionVn: "",
        descriptionEn: "",
        priceUsd: null,
        status: "hold",
        colors: [{ id: "cs1400", name: "Đen" }],
      },
      {
        ma: "S06",
        titleVn: "Set",
        titleEn: "Set",
        descriptionVn: "",
        descriptionEn: "",
        priceUsd: 25,
        status: "available",
        colors: [{ id: "cs0600", name: "Trắng" }],
      },
    ],
  };
}

function row(document: Record<string, unknown>, ma: string): { priceUsd: number | null; status: string } {
  const products = document.products as { ma: string; priceUsd: number | null; status: string }[];
  const found = products.find((product) => product.ma === ma);
  assert.ok(found, ma);
  return found;
}

test("available at $0 is rejected and the stored price stays", () => {
  const document = catalog();
  const before = JSON.stringify(document);
  const patch = applyShopCatalogPatch(
    document,
    { ma: "A01", status: "available", priceUsd: 0 },
    "2026-12-02T00:00:00.000Z",
  );
  assert.equal(patch.ok, false);
  if (!patch.ok) assert.match(patch.error, /above \$0/);
  assert.equal(JSON.stringify(document), before);
  assert.equal(row(document, "A01").priceUsd, 20);
});

test("available at $12 is still accepted", () => {
  const document = catalog();
  const patch = applyShopCatalogPatch(
    document,
    { ma: "A01", status: "available", priceUsd: 12 },
    "2026-12-02T00:00:00.000Z",
  );
  assert.equal(patch.ok, true);
  if (patch.ok) {
    const written = JSON.parse(patch.json) as { products: { ma: string; priceUsd: number; status: string }[] };
    const saved = written.products.find((product) => product.ma === "A01");
    assert.equal(saved?.status, "available");
    assert.equal(saved?.priceUsd, 12);
  }
  assert.equal(row(document, "A01").priceUsd, 20);
});

test("a held mã cannot be flipped from hold to available", () => {
  const document = catalog();
  const before = JSON.stringify(document);
  const patch = applyShopCatalogPatch(
    document,
    { ma: "S14", status: "available", priceUsd: 12 },
    "2026-12-02T00:00:00.000Z",
  );
  assert.equal(patch.ok, false);
  if (!patch.ok) assert.match(patch.error, /held/i);
  assert.equal(JSON.stringify(document), before);
  assert.equal(row(document, "S14").status, "hold");
  assert.equal(row(document, "S14").priceUsd, null);
});

test("a held mã can stay on hold", () => {
  const document = catalog();
  const patch = applyShopCatalogPatch(
    document,
    { ma: "S14", status: "hold" },
    "2026-12-02T00:00:00.000Z",
  );
  assert.equal(patch.ok, true);
  if (patch.ok) {
    const written = JSON.parse(patch.json) as { products: { ma: string; priceUsd: number | null; status: string }[] };
    const saved = written.products.find((product) => product.ma === "S14");
    assert.equal(saved?.status, "hold");
    assert.equal(saved?.priceUsd, null);
  }
});

test("S06 at $24 is still rejected and S06 at $25 is still accepted", () => {
  const blocked = catalog();
  const before = JSON.stringify(blocked);
  const off = applyShopCatalogPatch(blocked, { ma: "S06", status: "available", priceUsd: 24 }, "t");
  assert.equal(off.ok, false);
  if (!off.ok) assert.match(off.error, /\$25/);
  assert.equal(JSON.stringify(blocked), before);
  assert.equal(row(blocked, "S06").priceUsd, 25);

  const kept = applyShopCatalogPatch(catalog(), { ma: "S06", status: "available", priceUsd: 25 }, "t");
  assert.equal(kept.ok, true);
  if (kept.ok) {
    const written = JSON.parse(kept.json) as { products: { ma: string; priceUsd: number; status: string }[] };
    const saved = written.products.find((product) => product.ma === "S06");
    assert.equal(saved?.status, "available");
    assert.equal(saved?.priceUsd, 25);
  }
});
