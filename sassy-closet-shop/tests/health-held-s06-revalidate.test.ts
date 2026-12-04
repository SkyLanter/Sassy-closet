import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, test } from "node:test";
import { emptyFitCm } from "../lib/asia-size";
import { KNOWN_SEED_MAS } from "../lib/catalog-contract";
import { getSeedDocument } from "../lib/catalog-store";
import { isOffLiveSell } from "../lib/held-incomplete";
import { canonicalMaSpelling, maLetter } from "../lib/ma";
import { toCatalogDocumentJson } from "../lib/product-parse";
import { SHOP_REVALIDATE_HEADER } from "../lib/revalidate-secret";
import { refreshShop, refreshShopStrict } from "../lib/refresh-shop";
import { publicShopHealth } from "../lib/shop-health";
import type { Product, ProductStatus } from "../lib/types";
import { GET as healthGet } from "../app/api/health/route";
import { POST as revalidatePost } from "../app/api/admin/revalidate/route";

const require = createRequire(import.meta.url);
const cache = require("next/cache") as {
  revalidatePath: (...args: unknown[]) => void;
  revalidateTag: (...args: unknown[]) => void;
};

let failShopRevalidate = false;
cache.revalidatePath = () => {
  if (failShopRevalidate) {
    throw new Error("revalidate path failed");
  }
};
cache.revalidateTag = () => {
  if (failShopRevalidate) {
    throw new Error("revalidate tag failed");
  }
};

const REMOTE_ENV = /^(BLOB_|KV_|VERCEL|UPSTASH_)/;
const HEALTH_KEYS = Object.keys(
  publicShopHealth({
    ok: true,
    schema: "catalog.v1",
    reading: "local",
    blobConfigured: false,
    blobReadable: false,
    productCount: 1,
    shopVisible: 1,
    hubMessageReady: 1,
    missingKnown: [],
    knownMas: [...KNOWN_SEED_MAS],
  }),
).sort();

function row(ma: string, status: ProductStatus, priceUsd: number | null): Product {
  const type = maLetter(ma);
  if (type === null) {
    throw new Error(`Invalid mã ${ma}`);
  }
  return {
    ma,
    type,
    titleVn: ma,
    titleEn: ma,
    priceUsd,
    qty: 1,
    status,
    colors: [],
    images: [],
    sizes: [],
    fitCm: emptyFitCm(),
    descriptionVn: "",
    descriptionEn: "",
    fulfillment: "dropship",
    sourceLink: null,
  };
}

function catalogFile(extra: Product[]): string {
  const seed = getSeedDocument();
  const products = [
    ...seed.products.filter((product) => canonicalMaSpelling(product.ma) !== "S06"),
    ...extra,
  ];
  return toCatalogDocumentJson({ ...seed, products });
}

function stripRemoteEnv(): () => void {
  const saved: Record<string, string | undefined> = {};
  for (const key of Object.keys(process.env)) {
    if (REMOTE_ENV.test(key)) {
      saved[key] = process.env[key];
      delete process.env[key];
    }
  }
  return () => {
    for (const key of Object.keys(process.env)) {
      if (REMOTE_ENV.test(key) && !(key in saved)) {
        delete process.env[key];
      }
    }
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  };
}

async function healthFrom(extra: Product[]): Promise<{ status: number; body: Record<string, unknown> }> {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "health-s06-"));
  const cwd = process.cwd();
  const restoreEnv = stripRemoteEnv();
  try {
    fs.mkdirSync(path.join(tmp, "data"), { recursive: true });
    fs.writeFileSync(path.join(tmp, "data", "live-catalog.json"), catalogFile(extra));
    process.chdir(tmp);
    const response = await healthGet();
    const body = (await response.json()) as Record<string, unknown>;
    return { status: response.status, body };
  } finally {
    process.chdir(cwd);
    restoreEnv();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

describe("health held mã and S06, strict revalidate", { concurrency: false }, () => {
  afterEach(() => {
    failShopRevalidate = false;
  });

  test("held S14 available is 503 and a clean S06 at $25 is 200", async () => {
    assert.equal(isOffLiveSell("S14"), true);
    const held = await healthFrom([row("S06", "available", 25), row("S14", "available", 20)]);
    assert.equal(held.status, 503);
    assert.equal(held.body.ok, false);
    assert.deepEqual(Object.keys(held.body).sort(), HEALTH_KEYS);

    const clean = await healthFrom([row("S06", "available", 25)]);
    assert.equal(clean.status, 200);
    assert.equal(clean.body.ok, true);
    assert.equal(clean.body.reading, "local");
    assert.deepEqual(Object.keys(clean.body).sort(), HEALTH_KEYS);
    assert.equal(JSON.stringify(clean.body).includes("token"), false);

    // Sold and sold-out are the catalog "sold" row (Sold / Gone). Qty stays 1.
    const sold = await healthFrom([row("S06", "sold", 25)]);
    assert.equal(sold.status, 200);
    assert.equal(sold.body.ok, true);
    const soldOut = await healthFrom([row("S06", "sold", null)]);
    assert.equal(soldOut.status, 200);
    assert.equal(soldOut.body.ok, true);
    const soldOtherPrice = await healthFrom([row("S06", "sold", 30)]);
    assert.equal(soldOtherPrice.status, 200);
    assert.equal(soldOtherPrice.body.ok, true);

    for (const price of [24, 26]) {
      const drifted = await healthFrom([row("S06", "available", price)]);
      assert.equal(drifted.status, 503, `available at ${price}`);
      assert.equal(drifted.body.ok, false);
      assert.deepEqual(Object.keys(drifted.body).sort(), HEALTH_KEYS);
    }
  });

  test("refreshShopStrict rejects when revalidate throws and refreshShop still resolves", async () => {
    failShopRevalidate = true;
    const errors: unknown[] = [];
    const saved = console.error;
    console.error = (...args: unknown[]) => {
      errors.push(args);
    };
    try {
      await assert.rejects(() => refreshShopStrict("A01"));
      const paths = await refreshShop("A01");
      assert.equal(paths.includes("/"), true);
      assert.equal(paths.includes("/m/A01"), true);
    } finally {
      console.error = saved;
      failShopRevalidate = false;
    }
    assert.equal(errors.length > 0, true);
  });

  test("revalidate POST returns 500 when markShopStale throws and warms synchronously", async () => {
    const restoreEnv = stripRemoteEnv();
    const previousSecret = process.env.SHOP_REVALIDATE_SECRET;
    const previousShop = process.env.NEXT_PUBLIC_SHOP_URL;
    const previousOrigin = process.env.SHOP_ORIGIN;
    const previousWarm = process.env.SHOP_WARM_ORIGIN;
    const savedFetch = globalThis.fetch;
    const savedError = console.error;
    const origin = "http://warm.test";
    const hits: string[] = [];
    console.error = () => {};
    process.env.SHOP_REVALIDATE_SECRET = "test-revalidate-secret";
    process.env.NEXT_PUBLIC_SHOP_URL = origin;
    delete process.env.SHOP_ORIGIN;
    delete process.env.SHOP_WARM_ORIGIN;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      hits.push(String(input));
      return new Response(null, { status: 204 });
    }) as typeof fetch;
    try {
      const request = () =>
        new Request("http://127.0.0.1/api/admin/revalidate", {
          method: "POST",
          headers: { [SHOP_REVALIDATE_HEADER]: "test-revalidate-secret" },
        });

      failShopRevalidate = true;
      const failed = await revalidatePost(request());
      assert.equal(failed.status, 500);
      const failedBody = (await failed.json()) as { ok?: boolean; error?: string };
      assert.equal(failedBody.ok, false);
      assert.equal(failedBody.error, "Revalidate failed.");
      assert.match(failed.headers.get("cache-control") ?? "", /no-store/);
      assert.match(failed.headers.get("x-robots-tag") ?? "", /noindex/);

      failShopRevalidate = false;
      hits.length = 0;
      const ok = await revalidatePost(request());
      assert.equal(ok.status, 200);
      const okBody = (await ok.json()) as { ok?: boolean; revalidated?: string[] };
      assert.equal(okBody.ok, true);
      assert.equal(okBody.revalidated?.includes("/"), true);
      await waitForHomeWarms(hits, origin);
      const homeHits = hits.filter((url) => url === `${origin}/`).length;
      // Synchronous warm is two rounds, and the after() tail warms two more.
      assert.equal(homeHits, 4);
    } finally {
      globalThis.fetch = savedFetch;
      console.error = savedError;
      failShopRevalidate = false;
      restoreEnv();
      if (previousSecret === undefined) {
        delete process.env.SHOP_REVALIDATE_SECRET;
      } else {
        process.env.SHOP_REVALIDATE_SECRET = previousSecret;
      }
      if (previousShop === undefined) {
        delete process.env.NEXT_PUBLIC_SHOP_URL;
      } else {
        process.env.NEXT_PUBLIC_SHOP_URL = previousShop;
      }
      if (previousOrigin === undefined) {
        delete process.env.SHOP_ORIGIN;
      } else {
        process.env.SHOP_ORIGIN = previousOrigin;
      }
      if (previousWarm === undefined) {
        delete process.env.SHOP_WARM_ORIGIN;
      } else {
        process.env.SHOP_WARM_ORIGIN = previousWarm;
      }
    }
  });
});

async function waitForHomeWarms(hits: string[], origin: string): Promise<void> {
  let last = -1;
  let stable = 0;
  for (let i = 0; i < 40; i += 1) {
    const home = hits.filter((url) => url === `${origin}/`).length;
    if (home === last) {
      stable += 1;
      if (home >= 4 && stable >= 2) {
        return;
      }
    } else {
      last = home;
      stable = 0;
    }
    await new Promise((resolve) => {
      setImmediate(resolve);
    });
  }
}
