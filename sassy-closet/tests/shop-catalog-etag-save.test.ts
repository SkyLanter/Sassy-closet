import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { BlobPreconditionFailedError, get as blobGet } from "@vercel/blob";
import { saveShopCatalogProduct, SHOP_CATALOG_CONFLICT_ERROR } from "../lib/shop-catalog";
import { createVercelShopCatalogPort } from "../lib/shop-catalog-store";

const originalFetch = globalThis.fetch;

before(() => {
  globalThis.fetch = (() => {
    throw new Error("network disabled in test");
  }) as typeof fetch;
});

after(() => {
  globalThis.fetch = originalFetch;
});

type ProductSnap = {
  ma: string;
  titleVn?: string;
  status?: string;
  priceUsd?: number | null;
};

function productsByMa(snapshot: string): Record<string, ProductSnap> {
  const parsed = JSON.parse(snapshot) as { products: ProductSnap[] };
  return Object.fromEntries(parsed.products.map((product) => [product.ma, product]));
}

function catalogWithS06(): Record<string, unknown> {
  return {
    schema: "catalog.v1",
    version: 1,
    siteId: "sassy-closet-shop",
    updatedAt: "2026-11-01T00:00:00.000Z",
    products: [
      {
        ma: "A01",
        titleVn: "Áo cũ",
        titleEn: "Old top",
        descriptionVn: "",
        descriptionEn: "",
        priceUsd: 20,
        status: "available",
        colors: [{ id: "ca0100", name: "Vàng" }],
      },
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

function fakeSdk(blob: { body: string; etag: string }, cdn: { body: string; etag: string }) {
  const puts: Record<string, unknown>[] = [];
  const sdk = {
    async get() {
      return {
        statusCode: 200,
        stream: new Response(cdn.body).body,
        headers: new Headers(),
        blob: { etag: cdn.etag },
      } as unknown as Awaited<ReturnType<typeof blobGet>>;
    },
    async put(_path: string, body: string, options: Record<string, unknown>) {
      puts.push(options);
      if (options.ifMatch !== undefined && options.ifMatch !== blob.etag) {
        throw new BlobPreconditionFailedError();
      }
      blob.body = body;
      blob.etag = `"e${puts.length + 10}"`;
      return { url: "https://x.public.blob.vercel-storage.com/sassy-closet-shop/catalog.v1.json" } as never;
    },
  };
  return { sdk: sdk as never, puts };
}

const allow = async () => ({ ok: true as const });

test("a stale CDN read refuses the save with 409 and keeps the earlier edit", async () => {
  const kept = catalogWithS06();
  const products = kept.products as Array<Record<string, unknown>>;
  products[0] = { ...products[0], titleVn: "Áo một — giữ" };
  const blob = { body: JSON.stringify(kept), etag: '"e2"' };
  const cdn = { body: JSON.stringify(catalogWithS06()), etag: '"e1"' };
  const { sdk } = fakeSdk(blob, cdn);
  let revalidated = 0;
  const result = await saveShopCatalogProduct(
    createVercelShopCatalogPort("test-token", sdk),
    { ma: "A03", titleVn: "Áo hai" },
    {
      now: "2026-11-27T00:00:01.000Z",
      revalidate: async () => {
        revalidated += 1;
        return allow();
      },
    },
  );
  assert.equal(result.ok, false);
  assert.equal(result.status, 409);
  assert.equal(result.blobWritten, false);
  assert.equal(result.error, SHOP_CATALOG_CONFLICT_ERROR);
  assert.equal(revalidated, 0);
  const stored = productsByMa(blob.body);
  assert.equal(stored.A01?.titleVn, "Áo một — giữ");
  assert.equal(stored.A03?.titleVn, "Áo khác");
  assert.equal(stored.S06?.priceUsd, 25);
  assert.equal(stored.S06?.status, "available");
});

test("a fresh read writes with ifMatch of the etag it read", async () => {
  const body = JSON.stringify(catalogWithS06());
  const blob = { body, etag: '"e1"' };
  const cdn = { body, etag: '"e1"' };
  const { sdk, puts } = fakeSdk(blob, cdn);
  const result = await saveShopCatalogProduct(
    createVercelShopCatalogPort("test-token", sdk),
    { ma: "A03", titleVn: "Áo hai" },
    { now: "2026-11-27T00:00:01.000Z", revalidate: allow },
  );
  assert.equal(result.ok, true);
  assert.partialDeepStrictEqual(puts[0], {
    ifMatch: '"e1"',
    allowOverwrite: true,
    addRandomSuffix: false,
    cacheControlMaxAge: 0,
    access: "public",
  });
  assert.equal(productsByMa(blob.body).A03?.titleVn, "Áo hai");
});

test("a read with no ETag refuses the save and never puts", async () => {
  const body = JSON.stringify(catalogWithS06());
  const blob = { body, etag: '"e1"' };
  const cdn = { body, etag: "" };
  const { sdk, puts } = fakeSdk(blob, cdn);
  const result = await saveShopCatalogProduct(
    createVercelShopCatalogPort("test-token", sdk),
    { ma: "A03", titleVn: "Áo hai" },
    { now: "2026-11-27T00:00:01.000Z", revalidate: allow },
  );
  assert.equal(result.ok, false);
  assert.equal(result.status, 409);
  assert.equal(result.blobWritten, false);
  assert.equal(puts.length, 0);
});

test("other put errors still throw", async () => {
  const body = JSON.stringify(catalogWithS06());
  const blob = { body, etag: '"e1"' };
  const cdn = { body, etag: '"e1"' };
  const { sdk } = fakeSdk(blob, cdn);
  const throwing = sdk as { put: () => Promise<never> };
  throwing.put = async () => {
    throw new Error("boom");
  };
  await assert.rejects(
    () =>
      saveShopCatalogProduct(
        createVercelShopCatalogPort("test-token", sdk),
        { ma: "A03", titleVn: "Áo hai" },
        { now: "2026-11-27T00:00:01.000Z", revalidate: allow },
      ),
    /boom/,
  );
});
