import assert from "node:assert/strict";
import { test } from "node:test";
import held from "../../data/held.json";
import {
  NEVER_LIST_MAS,
  canonicalHeldKey,
  isHeldIncompleteMa,
  isNeverListMa,
  isOffLiveSell,
  isOffLiveSellIn,
} from "../lib/held-incomplete";
import {
  applyShopCatalogPatch,
  memoryShopCatalogPort,
  saveShopCatalogProduct,
} from "../lib/shop-catalog";

function sampleCatalog(
  rows: { ma: string; status: "available" | "hold" | "sold"; priceUsd: number | null }[],
): Record<string, unknown> {
  return {
    schema: "catalog.v1",
    version: 1,
    siteId: "sassy-closet-shop",
    allowlist: [],
    settings: {},
    products: rows.map((row) => ({
      ma: row.ma,
      type: row.ma.trim().slice(0, 1).toUpperCase(),
      titleVn: `Sản phẩm ${row.ma}`,
      titleEn: `Item ${row.ma}`,
      priceUsd: row.priceUsd,
      qty: 1,
      status: row.status,
      colors: [{ id: `c-${row.ma.toLowerCase()}`, hex: "#111111", name: "Black", note: "" }],
      images: [],
      sizes: ["S"],
    })),
  };
}

test("k006 canonicalizes to K06 and matches in both held and never lists", () => {
  assert.equal(canonicalHeldKey("k006"), "K06");
  assert.equal(canonicalHeldKey(" k006 "), "K06");
  assert.equal(canonicalHeldKey("k6"), "K06");

  assert.equal(isHeldIncompleteMa("k006"), true);
  assert.equal(isOffLiveSell("k006"), true);
  assert.equal(isOffLiveSell("A01"), false);
  assert.deepEqual([...NEVER_LIST_MAS], [...held.neverList]);
  assert.equal(isNeverListMa("k006"), NEVER_LIST_MAS.map(canonicalHeldKey).includes("K06"));

  assert.equal(isOffLiveSellIn("k006", ["K06"], []), true);
  assert.equal(isOffLiveSellIn("k006", [], ["K06"]), true);
  assert.equal(isOffLiveSellIn("K06", [" k006 "], []), true);
  assert.equal(isOffLiveSellIn("K06", [], [" k006 "]), true);
  assert.equal(isOffLiveSellIn("k006", ["k6"], []), true);
  assert.equal(isOffLiveSellIn("k006", [], ["k6"]), true);
  assert.equal(isOffLiveSellIn("A01", ["k006"], ["a003"]), false);
});

test("setting available is refused for held mãs and for injected never-list mãs", async () => {
  const doc = sampleCatalog([
    { ma: "K06", status: "hold", priceUsd: null },
    { ma: "A03", status: "hold", priceUsd: null },
    { ma: "A01", status: "available", priceUsd: 20 },
  ]);
  const before = JSON.stringify(doc);

  const heldRefused = applyShopCatalogPatch(
    doc,
    { ma: "k006", status: "available", priceUsd: 25 },
    "2026-12-04T00:00:00.000Z",
  );
  assert.equal(heldRefused.ok, false);
  if (!heldRefused.ok) {
    assert.equal(heldRefused.error, "Held K06 cannot be available.");
  }
  assert.equal(JSON.stringify(doc), before);

  const injectedHeld = applyShopCatalogPatch(
    doc,
    { ma: "a001", status: "available", priceUsd: 25 },
    "2026-12-04T00:00:00.000Z",
    { isHeld: (ma) => canonicalHeldKey(ma) === "A01" },
  );
  assert.equal(injectedHeld.ok, false);
  if (!injectedHeld.ok) {
    assert.equal(injectedHeld.error, "Held A01 cannot be available.");
  }

  const neverChecker = { isNeverList: (ma: string) => canonicalHeldKey(ma) === "A03" };
  const neverRefused = applyShopCatalogPatch(
    doc,
    { ma: "a003", status: "available", priceUsd: 22 },
    "2026-12-04T00:00:00.000Z",
    neverChecker,
  );
  assert.equal(neverRefused.ok, false);
  if (!neverRefused.ok) {
    assert.equal(neverRefused.error, "Never-list A03 cannot be available.");
  }
  assert.equal(JSON.stringify(doc), before);

  const alreadyAvailableDoc = sampleCatalog([{ ma: "A03", status: "available", priceUsd: 22 }]);
  const keepAvailableRefused = applyShopCatalogPatch(
    alreadyAvailableDoc,
    { ma: "A03", titleEn: "Should not save as available" },
    "2026-12-04T00:00:00.000Z",
    neverChecker,
  );
  assert.equal(keepAvailableRefused.ok, false);
  if (!keepAvailableRefused.ok) {
    assert.equal(keepAvailableRefused.error, "Never-list A03 cannot be available.");
  }

  const port = memoryShopCatalogPort(doc);
  const snapshot = port.snapshot();
  const saved = await saveShopCatalogProduct(
    port,
    { ma: "a003", status: "available", priceUsd: 22 },
    {
      now: "2026-12-04T00:00:00.000Z",
      checker: neverChecker,
      revalidate: async () => {
        throw new Error("revalidate must not run when never-list mã is refused");
      },
    },
  );
  assert.equal(saved.ok, false);
  if (!saved.ok) {
    assert.equal(saved.status, 400);
    assert.equal(saved.blobWritten, false);
    assert.equal(saved.error, "Never-list A03 cannot be available.");
  }
  assert.equal(port.snapshot(), snapshot);
});

test("hold, sold, and normal available saves are still allowed", () => {
  const neverChecker = { isNeverList: (ma: string) => canonicalHeldKey(ma) === "A03" };
  const doc = sampleCatalog([
    { ma: "K06", status: "hold", priceUsd: null },
    { ma: "A03", status: "hold", priceUsd: null },
    { ma: "A01", status: "hold", priceUsd: null },
  ]);

  const heldHold = applyShopCatalogPatch(
    doc,
    { ma: "k006", status: "hold", titleEn: "Held still on hold" },
    "2026-12-04T00:00:00.000Z",
    neverChecker,
  );
  assert.equal(heldHold.ok, true);
  if (heldHold.ok) {
    const parsed = JSON.parse(heldHold.json) as { products: { ma: string; status: string; priceUsd: number | null }[] };
    const k06 = parsed.products.find((row) => row.ma === "K06");
    assert.equal(k06?.status, "hold");
    assert.equal(k06?.priceUsd, null);
  }

  const heldSold = applyShopCatalogPatch(
    doc,
    { ma: "K06", status: "sold", priceUsd: 25 },
    "2026-12-04T00:00:00.000Z",
    neverChecker,
  );
  assert.equal(heldSold.ok, true);

  const neverHold = applyShopCatalogPatch(
    doc,
    { ma: "a003", status: "hold", titleEn: "Never-list still on hold" },
    "2026-12-04T00:00:00.000Z",
    neverChecker,
  );
  assert.equal(neverHold.ok, true);
  if (neverHold.ok) {
    const parsed = JSON.parse(neverHold.json) as { products: { ma: string; status: string; priceUsd: number | null }[] };
    const a03 = parsed.products.find((row) => row.ma === "A03");
    assert.equal(a03?.status, "hold");
    assert.equal(a03?.priceUsd, null);
  }

  const neverSold = applyShopCatalogPatch(
    doc,
    { ma: "a003", status: "sold", priceUsd: 22 },
    "2026-12-04T00:00:00.000Z",
    neverChecker,
  );
  assert.equal(neverSold.ok, true);

  const normalAvailable = applyShopCatalogPatch(
    doc,
    { ma: "A01", status: "available", priceUsd: 24 },
    "2026-12-04T00:00:00.000Z",
    neverChecker,
  );
  assert.equal(normalAvailable.ok, true);
  if (normalAvailable.ok) {
    const parsed = JSON.parse(normalAvailable.json) as { products: { ma: string; status: string; priceUsd: number | null }[] };
    const a01 = parsed.products.find((row) => row.ma === "A01");
    assert.equal(a01?.status, "available");
    assert.equal(a01?.priceUsd, 24);
  }
});
