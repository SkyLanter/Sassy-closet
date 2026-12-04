import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { emptyFitCm } from "../lib/asia-size";
import { isOffLiveSell } from "../lib/held-incomplete";
import { NO_STORE_HEADERS } from "../lib/http-no-store";
import { maLetter } from "../lib/ma";
import { isSellableMa } from "../lib/sell-contract";

// Local catalog only. Sold and missing mãs must 404 before any file or remote
// bytes are read. Available and hold keep the public file bytes.
const SOLD = "A30";
const AVAILABLE = "A01";
const HOLD = "A02";
const MISSING = "A99";
const HELD = "S14";
const SOLD_LOCAL = Buffer.from("sold-a30-local-bytes");
const AVAILABLE_LOCAL = Buffer.from("available-a01-local-bytes");
const HOLD_LOCAL = Buffer.from("hold-a02-local-bytes");
const HELD_LOCAL = Buffer.from("held-s14-local-bytes");
const REMOTE_SRC = "https://x.public.blob.vercel-storage.com/sassy-closet-shop/products/A30/photo-2.jpg";
const REMOTE_BODY = Buffer.from("sold-a30-remote-bytes");

function row(
  ma: string,
  status: "available" | "hold" | "sold",
  images: { src: string; colorId: null; order: number }[],
  priceUsd: number | null,
) {
  return {
    ma,
    type: maLetter(ma),
    titleVn: ma,
    titleEn: ma,
    priceUsd,
    qty: 1,
    status,
    colors: [],
    images,
    sizes: [],
    fitCm: emptyFitCm(),
    descriptionVn: "",
    descriptionEn: "",
    fulfillment: "dropship",
    sourceLink: null,
  };
}

test("public product image route serves only shop-visible photos", async () => {
  assert.equal(isOffLiveSell(HELD), true);
  assert.equal(isOffLiveSell(SOLD), false);
  assert.equal(isOffLiveSell(AVAILABLE), false);
  assert.equal(isOffLiveSell(HOLD), false);
  assert.equal(isOffLiveSell(MISSING), false);
  for (const ma of [SOLD, AVAILABLE, HOLD, MISSING, HELD]) {
    assert.equal(isSellableMa(ma), true, ma);
  }

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "shop-photo-visible-"));
  const cwd = process.cwd();
  const savedEnv = { ...process.env };
  const savedFetch = globalThis.fetch;
  let fetches = 0;
  for (const key of Object.keys(process.env)) {
    if (/^(BLOB_|KV_|VERCEL|UPSTASH_)/.test(key)) {
      delete process.env[key];
    }
  }
  try {
    fs.mkdirSync(path.join(tmp, "data"), { recursive: true });
    for (const [ma, body] of [
      [SOLD, SOLD_LOCAL],
      [AVAILABLE, AVAILABLE_LOCAL],
      [HOLD, HOLD_LOCAL],
      [HELD, HELD_LOCAL],
    ] as const) {
      const dir = path.join(tmp, "public", "products", ma);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, "cover.jpg"), body);
    }
    const products = [
      row(
        SOLD,
        "sold",
        [
          { src: `/products/${SOLD}/cover.jpg`, colorId: null, order: 1 },
          { src: REMOTE_SRC, colorId: null, order: 2 },
        ],
        20,
      ),
      row(AVAILABLE, "available", [{ src: `/products/${AVAILABLE}/cover.jpg`, colorId: null, order: 1 }], 27),
      row(HOLD, "hold", [{ src: `/products/${HOLD}/cover.jpg`, colorId: null, order: 1 }], null),
      row(HELD, "available", [{ src: `/products/${HELD}/cover.jpg`, colorId: null, order: 1 }], 20),
    ];
    fs.writeFileSync(path.join(tmp, "data", "live-catalog.json"), JSON.stringify(products));
    process.chdir(tmp);
    const { invalidateLiveCatalogMemo } = await import("../lib/catalog-store");
    invalidateLiveCatalogMemo();
    const { GET } = await import("../app/products/[ma]/[file]/route");
    globalThis.fetch = (async () => {
      fetches += 1;
      return new Response(REMOTE_BODY, {
        status: 200,
        headers: { "content-type": "image/jpeg" },
      });
    }) as typeof fetch;

    const call = (ma: string, file: string) =>
      GET(new Request(`https://example.invalid/products/${ma}/${file}`), {
        params: Promise.resolve({ ma, file }),
      });

    const soldLocal = await call(SOLD, "cover.jpg");
    assert.equal(soldLocal.status, 404);
    assert.equal(soldLocal.headers.get("cache-control"), NO_STORE_HEADERS["Cache-Control"]);
    assert.equal(Buffer.from(await soldLocal.arrayBuffer()).equals(SOLD_LOCAL), false);

    const soldRemote = await call(SOLD, "photo-2.jpg");
    assert.equal(soldRemote.status, 404);
    assert.equal(soldRemote.headers.get("cache-control"), NO_STORE_HEADERS["Cache-Control"]);
    assert.equal(fetches, 0, "sold remote photo must not be fetched");

    const missing = await call(MISSING, "cover.jpg");
    assert.equal(missing.status, 404);
    assert.equal(missing.headers.get("cache-control"), NO_STORE_HEADERS["Cache-Control"]);

    const available = await call(AVAILABLE, "cover.jpg");
    assert.equal(available.status, 200);
    assert.equal(Buffer.from(await available.arrayBuffer()).equals(AVAILABLE_LOCAL), true);
    assert.match(available.headers.get("content-type") ?? "", /^image\/jpeg/);

    const hold = await call(HOLD, "cover.jpg");
    assert.equal(hold.status, 200);
    assert.equal(Buffer.from(await hold.arrayBuffer()).equals(HOLD_LOCAL), true);

    const held = await call(HELD, "cover.jpg");
    assert.equal(held.status, 404);
    assert.equal(held.headers.get("cache-control"), NO_STORE_HEADERS["Cache-Control"]);
    assert.equal(Buffer.from(await held.arrayBuffer()).equals(HELD_LOCAL), false);
    assert.equal(fetches, 0);
  } finally {
    globalThis.fetch = savedFetch;
    process.chdir(cwd);
    process.env = savedEnv;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("a catalog outage on the product image route is 503 no-store", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "shop-photo-catalog-down-"));
  const cwd = process.cwd();
  const savedEnv = { ...process.env };
  for (const key of Object.keys(process.env)) {
    if (/^(BLOB_|KV_|VERCEL|UPSTASH_)/.test(key)) {
      delete process.env[key];
    }
  }
  try {
    fs.mkdirSync(path.join(tmp, "data"), { recursive: true });
    fs.writeFileSync(path.join(tmp, "data", "live-catalog.json"), "{");
    process.chdir(tmp);
    const { invalidateLiveCatalogMemo } = await import("../lib/catalog-store");
    invalidateLiveCatalogMemo();
    const { GET } = await import("../app/products/[ma]/[file]/route");
    const response = await GET(new Request("https://example.invalid/products/A01/cover.jpg"), {
      params: Promise.resolve({ ma: "A01", file: "cover.jpg" }),
    });
    assert.equal(response.status, 503);
    assert.equal(response.headers.get("cache-control"), "no-store");
    const body = Buffer.from(await response.arrayBuffer());
    assert.equal(body.includes(Buffer.from("cover")), false);
    assert.match(body.toString("utf8"), /Unavailable/);
  } finally {
    process.chdir(cwd);
    process.env = savedEnv;
    const { invalidateLiveCatalogMemo } = await import("../lib/catalog-store");
    invalidateLiveCatalogMemo();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
