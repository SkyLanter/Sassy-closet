import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { loadShopCatalogForAdmin } from "../lib/shop-catalog-store";

const ENV_KEYS = [
  "SHOP_BLOB_READ_WRITE_TOKEN",
  "BLOB_READ_WRITE_TOKEN",
  "VERCEL",
  "SHOP_CATALOG_FILE",
] as const;

const STORAGE_ERROR = "Shop catalog storage could not be reached.";

async function withCatalogFile(
  contents: string | null,
  run: (ctx: { dir: string; file: string }) => Promise<void>,
): Promise<void> {
  const saved = new Map<string, string | undefined>(ENV_KEYS.map((key) => [key, process.env[key]]));
  const dir = mkdtempSync(path.join(tmpdir(), "shop-catalog-admin-"));
  const file = path.join(dir, "catalog.v1.json");
  try {
    for (const key of ENV_KEYS) delete process.env[key];
    if (contents !== null) writeFileSync(file, contents);
    process.env.SHOP_CATALOG_FILE = file;
    await run({ dir, file });
  } finally {
    for (const [key, value] of saved) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    rmSync(dir, { recursive: true, force: true });
  }
}

function catalog(): Record<string, unknown> {
  return {
    schema: "catalog.v1",
    version: 1,
    siteId: "sassy-closet-shop",
    updatedAt: "2026-11-01T00:00:00.000Z",
    products: [
      {
        ma: "A03",
        titleVn: "Áo khác",
        titleEn: "Other top",
        descriptionVn: "",
        descriptionEn: "",
        priceUsd: 12,
        status: "available",
        colors: [{ id: "ca0300", name: "Đen" }],
      },
    ],
  };
}

test("the admin shop page load never rejects on an unreadable catalog", async () => {
  await withCatalogFile("{ not json", async () => {
    const result = await loadShopCatalogForAdmin();
    assert.deepEqual(result, { ok: false, error: STORAGE_ERROR });
  });
});

test("an unreadable catalog error does not leak the storage path or the raw parser text", async () => {
  await withCatalogFile("{ not json", async ({ dir }) => {
    const result = await loadShopCatalogForAdmin();
    const text = JSON.stringify(result);
    assert.ok(!text.includes(dir), "result leaks the storage path");
    assert.ok(!text.includes("catalog.v1.json"), "result leaks the file name");
    assert.ok(!/SyntaxError|Unexpected|JSON\.parse/i.test(text), "result leaks the raw error");
  });
});

test("a missing catalog is still reported as missing, not as a storage error", async () => {
  await withCatalogFile(null, async () => {
    const result = await loadShopCatalogForAdmin();
    assert.deepEqual(result, { ok: false, error: "Shop catalog is missing." });
  });
});

test("a valid catalog still lists", async () => {
  await withCatalogFile(`${JSON.stringify(catalog(), null, 2)}\n`, async () => {
    const result = await loadShopCatalogForAdmin();
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.siteId, "sassy-closet-shop");
    assert.deepEqual(
      result.products.map((product) => product.ma),
      ["A03"],
    );
  });
});

test("unconfigured storage still reports a configuration error, not a storage error", async () => {
  const saved = new Map<string, string | undefined>(ENV_KEYS.map((key) => [key, process.env[key]]));
  try {
    for (const key of ENV_KEYS) delete process.env[key];
    const result = await loadShopCatalogForAdmin();
    assert.deepEqual(result, { ok: false, error: "Shop catalog storage is not configured." });
  } finally {
    for (const [key, value] of saved) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
