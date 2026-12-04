import assert from "node:assert/strict";
import test from "node:test";
import { BlobError, BlobNotFoundError, put } from "@vercel/blob";
import { saveShopCatalogProduct } from "@/lib/shop-catalog";
import { createVercelShopCatalogPort } from "@/lib/shop-catalog-store";

const TOKEN = "test-token";

function portThrowing(error: unknown) {
  return createVercelShopCatalogPort(TOKEN, {
    get: async () => {
      throw error;
    },
    put,
  });
}

test("read() treats BlobNotFoundError as a missing catalog", { timeout: 5000 }, async () => {
  const port = portThrowing(new BlobNotFoundError());
  assert.equal(await port.read(), null);
});

test("read() treats a 404 BlobError as a missing catalog", { timeout: 5000 }, async () => {
  const port = portThrowing(new BlobError("Failed to fetch blob: 404 Not Found"));
  assert.equal(await port.read(), null);
});

test("save reports 404 when the catalog blob is missing", { timeout: 5000 }, async () => {
  const port = portThrowing(new BlobNotFoundError());
  const result = await saveShopCatalogProduct(port, { ma: "A01", titleEn: "x" });
  assert.deepEqual(result, {
    ok: false,
    status: 404,
    error: "Shop catalog is missing.",
    blobWritten: false,
  });
});

test("read() still rejects on non-404 storage errors", { timeout: 5000 }, async () => {
  const forbidden = Object.assign(new Error("forbidden"), { statusCode: 403 });
  await assert.rejects(portThrowing(forbidden).read(), /forbidden/);
});

test("read() still rejects on network errors", { timeout: 5000 }, async () => {
  await assert.rejects(portThrowing(new Error("network down")).read(), /network down/);
});
