import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { emptyFitCm } from "../lib/asia-size";
import { HELD_INCOMPLETE_MAS, isOffLiveSell } from "../lib/held-incomplete";
import { NO_STORE_HEADERS } from "../lib/http-no-store";
import { maLetter } from "../lib/ma";
import { isSellableMa } from "../lib/sell-contract";

// Q02 is sellable and not a seed hub, so a catalog src is what the route reads.
// A01 is a seed hub: live hydrate replaces its gallery, which would hide the src.
const MA = ["Q", "02"].join("");
const HELD = HELD_INCOMPLETE_MAS[0]!;

const ESCAPED_COVER = Buffer.from("escaped-cover-outside-public");
const ESCAPED_PACKAGE = Buffer.from('{"escaped":"package-json-outside-public"}');
const LOCAL_COVER = Buffer.from("local-cover-bytes-q02");

function row(ma: string, src: string) {
  return {
    ma,
    type: maLetter(ma),
    titleVn: ma,
    titleEn: ma,
    priceUsd: 20,
    qty: 1,
    status: "available",
    colors: [],
    images: [{ src, alt: ma }],
    sizes: [],
    fitCm: emptyFitCm(),
    descriptionVn: "",
    descriptionEn: "",
    fulfillment: "dropship",
    sourceLink: null,
  };
}

// Same temp-cwd fixture as product-image-held.test.ts. The route is loaded
// after Blob/KV/Vercel env is cleared so the read stays on the local file.
async function withShop(
  files: { rel: string; body: Buffer }[],
  products: ReturnType<typeof row>[],
  run: (call: (ma: string, file: string) => Promise<Response>) => Promise<void>,
): Promise<void> {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "shop-photo-confine-"));
  const cwd = process.cwd();
  const savedEnv = { ...process.env };
  for (const key of Object.keys(process.env)) {
    if (/BLOB|KV_|VERCEL/.test(key)) {
      delete process.env[key];
    }
  }
  try {
    fs.mkdirSync(path.join(tmp, "data"), { recursive: true });
    fs.mkdirSync(path.join(tmp, "public", "uploads"), { recursive: true });
    for (const file of files) {
      const dest = path.join(tmp, file.rel);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, file.body);
    }
    fs.writeFileSync(path.join(tmp, "data", "live-catalog.json"), JSON.stringify(products));
    process.chdir(tmp);
    const { invalidateLiveCatalogMemo } = await import("../lib/catalog-store");
    invalidateLiveCatalogMemo();
    const { GET } = await import("../app/products/[ma]/[file]/route");
    const call = (ma: string, file: string) =>
      GET(new Request(`https://example.invalid/products/${ma}/${file}`), {
        params: Promise.resolve({ ma, file }),
      });
    await run(call);
  } finally {
    process.chdir(cwd);
    process.env = savedEnv;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

async function assertNotTheOutsideFile(response: Response, secret: Buffer): Promise<void> {
  assert.equal(response.status, 404);
  assert.equal(response.headers.get("cache-control"), NO_STORE_HEADERS["Cache-Control"]);
  const body = Buffer.from(await response.arrayBuffer());
  assert.equal(body.equals(secret), false);
  assert.equal(body.toString("utf8"), "Not found");
}

test("catalog src that climbs out of public/ is not served", async () => {
  assert.equal(isSellableMa(MA), true);
  assert.equal(isOffLiveSell(MA), false);
  await withShop(
    [{ rel: "cover.jpg", body: ESCAPED_COVER }],
    [row(MA, "/uploads/../../cover.jpg")],
    async (call) => {
      await assertNotTheOutsideFile(await call(MA, "cover.jpg"), ESCAPED_COVER);
    },
  );
});

test("catalog src that climbs through /products/ to package.json is not served", async () => {
  assert.equal(isSellableMa(MA), true);
  assert.equal(isOffLiveSell(MA), false);
  await withShop(
    [{ rel: "package.json", body: ESCAPED_PACKAGE }],
    [row(MA, "/products/A01/../../../package.json")],
    async (call) => {
      await assertNotTheOutsideFile(await call(MA, "cover.jpg"), ESCAPED_PACKAGE);
    },
  );
});

test("a real public cover still serves and a held mã stays 404", async () => {
  assert.equal(isOffLiveSell(HELD), true);
  await withShop(
    [
      { rel: path.join("public", "products", MA, "cover.jpg"), body: LOCAL_COVER },
      { rel: path.join("public", "uploads", `${HELD}.jpg`), body: Buffer.from(`img-${HELD}`) },
    ],
    [row(MA, `/products/${MA}/cover.jpg`), row(HELD, `/uploads/${HELD}.jpg`)],
    async (call) => {
      const ok = await call(MA, "cover.jpg");
      assert.equal(ok.status, 200);
      assert.equal(Buffer.from(await ok.arrayBuffer()).equals(LOCAL_COVER), true);
      const blocked = await call(HELD, "cover.jpg");
      assert.equal(blocked.status, 404);
      assert.equal(blocked.headers.get("cache-control"), NO_STORE_HEADERS["Cache-Control"]);
    },
  );
});
