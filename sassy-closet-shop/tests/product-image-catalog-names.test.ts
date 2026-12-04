import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { emptyFitCm } from "../lib/asia-size";
import { HELD_INCOMPLETE_MAS, isOffLiveSell } from "../lib/held-incomplete";
import { maLetter } from "../lib/ma";

const MA = "B01";
const HELD = HELD_INCOMPLETE_MAS[0]!;
const BLOB = "https://x.public.blob.vercel-storage.com/catalog";
const LOCAL_COVER = Buffer.from("local-cover-bytes");
const REMOTE = Buffer.from("remote-gallery-jpeg");

// DD-qc-13 live names (Blob 200 on the PDP, 404 through this route on dd44b27).
const EXTRA = [
  "photo-petbear.jpg",
  "photo-3-v2.jpg",
  "photo-both-hires.jpg",
  "photo-purple-back.jpg",
  "cover-v2.jpg",
  "migrated-127bd7126324.jpg",
  // Forms the old pattern already allowed must keep working.
  "photo-7.jpg",
  "cover-1a2b3c4d.webp",
];

const BAD = [
  "photo-petbear.svg", "photo-petbear.html", "photo-petbear.gif", "photo-petbear.jpg.svg",
  "photo-petbear.svg.jpg", "../cover.jpg", "..", "photo-a/b.jpg", "photo-a\\b.jpg", "photo-..jpg",
  "photo.jpg", "photo-.jpg", "photo--x.jpg", "photo-x_y.jpg", "photo-x%2Fy.jpg", "photo x.jpg",
  "evil.jpg", "migrated-xyz.jpg", "migrated-127bd7126324-x.jpg", `photo-${"a".repeat(65)}.jpg`,
  "photo-a-b-c-d-e.jpg", "", ".jpg", "cover-.jpg", "cover--a.jpg", "photo-a-.jpg",
  "photo-%2e%2e.jpg", "photo-x%5Cy.jpg", "cover.jpg.svg", "cover.svg.jpg", "photo-1.jpg\n",
];

type Ctx = { call: (ma: string, file: string) => Promise<Response>; fetches: () => number };

function product(ma: string, names: string[]) {
  return {
    ma, type: maLetter(ma), titleVn: ma, titleEn: ma, priceUsd: 27, qty: 1, status: "available",
    colors: [],
    images: [
      { src: `/products/${ma}/cover.jpg`, colorId: null, order: 1 },
      ...names.map((name, i) => ({ src: `${BLOB}/${ma}/${name}`, colorId: null, order: i + 2 })),
    ],
    sizes: [], fitCm: emptyFitCm(), descriptionVn: "", descriptionEn: "",
    fulfillment: "dropship", sourceLink: null,
  };
}

let queue: Promise<void> = Promise.resolve();
function withRoute(response: Response, run: (ctx: Ctx) => Promise<void>): Promise<void> {
  const job = queue.then(() => exercise(response, run));
  queue = job.then(() => undefined, () => undefined);
  return job;
}

async function exercise(response: Response, run: (ctx: Ctx) => Promise<void>) {
  assert.equal(isOffLiveSell(MA), false);
  assert.equal(isOffLiveSell(HELD), true);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "shop-photo-names-"));
  const cwd = process.cwd();
  const savedEnv = { ...process.env };
  const savedFetch = globalThis.fetch;
  let fetches = 0;
  for (const key of Object.keys(process.env)) if (/BLOB|KV_|VERCEL/.test(key)) delete process.env[key];
  try {
    fs.mkdirSync(path.join(tmp, "data"), { recursive: true });
    for (const ma of [MA, HELD]) {
      fs.mkdirSync(path.join(tmp, "public", "products", ma), { recursive: true });
      fs.writeFileSync(path.join(tmp, "public", "products", ma, "cover.jpg"), LOCAL_COVER);
    }
    fs.writeFileSync(
      path.join(tmp, "data", "live-catalog.json"),
      JSON.stringify([product(MA, EXTRA), product(HELD, EXTRA)]),
    );
    process.chdir(tmp);
    const { invalidateLiveCatalogMemo } = await import("../lib/catalog-store");
    invalidateLiveCatalogMemo();
    const { GET } = await import("../app/products/[ma]/[file]/route");
    globalThis.fetch = (async () => {
      fetches += 1;
      return response.clone();
    }) as typeof fetch;
    const call = (ma: string, file: string) =>
      GET(new Request(`https://example.invalid/products/${ma}/x`), {
        params: Promise.resolve({ ma, file }),
      });
    await run({ call, fetches: () => fetches });
  } finally {
    globalThis.fetch = savedFetch;
    process.chdir(cwd);
    process.env = savedEnv;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

const jpeg = () => new Response(REMOTE, { status: 200, headers: { "content-type": "image/jpeg" } });

test("extra catalog gallery names are served from the catalog src", async () => {
  await withRoute(jpeg(), async ({ call, fetches }) => {
    for (const name of EXTRA) {
      const before = fetches();
      const res = await call(MA, name);
      assert.equal(res.status, 200, name);
      assert.equal(fetches() > before, true, `${name} must come from its own catalog src`);
      assert.equal(Buffer.from(await res.arrayBuffer()).equals(REMOTE), true, name);
      assert.equal(res.headers.get("content-type"), "image/jpeg", name);
      assert.equal(res.headers.get("x-content-type-options"), "nosniff", name);
    }
  });
});

test("an extra name still gets the #428 type check (html falls back to local cover)", async () => {
  const html = new Response("<html>x</html>", { status: 200, headers: { "content-type": "text/html" } });
  await withRoute(html, async ({ call }) => {
    const res = await call(MA, "photo-petbear.jpg");
    assert.equal(res.status, 200);
    assert.equal(Buffer.from(await res.arrayBuffer()).equals(LOCAL_COVER), true);
    assert.match(res.headers.get("content-type") ?? "", /^image\//);
  });
});

test("odd, traversal, svg/html/gif names stay 404 without a fetch", async () => {
  await withRoute(jpeg(), async ({ call, fetches }) => {
    for (const name of BAD) {
      const before = fetches();
      const res = await call(MA, name);
      assert.equal(res.status, 404, name);
      assert.equal(fetches(), before, `${name} must not reach fetch`);
    }
  });
});

test("a held mã stays 404 for extra names too", async () => {
  await withRoute(jpeg(), async ({ call, fetches }) => {
    for (const name of [...EXTRA, "cover.jpg", "photo-1.jpg"]) {
      const res = await call(HELD, name);
      assert.equal(res.status, 404, `${HELD}/${name}`);
    }
    assert.equal(fetches(), 0);
  });
});

test("an extra photo name not in the catalog is 404, not the cover", async () => {
  await withRoute(jpeg(), async ({ call }) => {
    const res = await call(MA, "photo-notlisted.jpg");
    assert.equal(res.status, 404);
    assert.equal(Buffer.from(await res.arrayBuffer()).equals(LOCAL_COVER), false);
  });
});
