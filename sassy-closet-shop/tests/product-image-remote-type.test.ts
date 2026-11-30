import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { emptyFitCm } from "../lib/asia-size";
import { isOffLiveSell } from "../lib/held-incomplete";
import { maLetter } from "../lib/ma";

// B01 is sellable, not held, and not a hub mã, so catalog hydrate keeps the
// remote photo-2.jpg slide. That file is absent on disk, so the route fetches it.
const MA = "B01";
const LOCAL_COVER = Buffer.from("local-cover-bytes");
const REMOTE_SRC = "https://x.public.blob.vercel-storage.com/catalog/B01/photo-2.jpg";

type RemoteCtx = {
  call: (file: string) => Promise<Response>;
  lastInit: () => RequestInit | undefined;
};

let queue: Promise<void> = Promise.resolve();

function withRemotePhoto(response: Response, run: (ctx: RemoteCtx) => Promise<void>): Promise<void> {
  const job = queue.then(() => exerciseRemotePhoto(response, run));
  queue = job.then(
    () => undefined,
    () => undefined,
  );
  return job;
}

async function exerciseRemotePhoto(
  response: Response,
  run: (ctx: RemoteCtx) => Promise<void>,
): Promise<void> {
  assert.equal(isOffLiveSell(MA), false);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "shop-photo-remote-"));
  const cwd = process.cwd();
  const savedEnv = { ...process.env };
  const savedFetch = globalThis.fetch;
  let fetches = 0;
  let recorded: RequestInit | undefined;
  for (const key of Object.keys(process.env)) {
    if (/BLOB|KV_|VERCEL/.test(key)) {
      delete process.env[key];
    }
  }
  try {
    fs.mkdirSync(path.join(tmp, "data"), { recursive: true });
    fs.mkdirSync(path.join(tmp, "public", "products", MA), { recursive: true });
    fs.writeFileSync(path.join(tmp, "public", "products", MA, "cover.jpg"), LOCAL_COVER);
    const product = {
      ma: MA,
      type: maLetter(MA),
      titleVn: MA,
      titleEn: MA,
      priceUsd: 27,
      qty: 1,
      status: "available",
      colors: [],
      images: [
        { src: `/products/${MA}/cover.jpg`, colorId: null, order: 1 },
        { src: REMOTE_SRC, colorId: null, order: 2 },
      ],
      sizes: [],
      fitCm: emptyFitCm(),
      descriptionVn: "",
      descriptionEn: "",
      fulfillment: "dropship",
      sourceLink: null,
    };
    fs.writeFileSync(path.join(tmp, "data", "live-catalog.json"), JSON.stringify([product]));
    process.chdir(tmp);
    // Load after chdir so this temp catalog is the one the route reads.
    const { invalidateLiveCatalogMemo } = await import("../lib/catalog-store");
    invalidateLiveCatalogMemo();
    const { GET } = await import("../app/products/[ma]/[file]/route");
    globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      fetches += 1;
      recorded = init;
      return response.clone();
    }) as typeof fetch;
    const call = async (file: string) => {
      const before = fetches;
      const result = await GET(new Request(`https://example.invalid/products/${MA}/${file}`), {
        params: Promise.resolve({ ma: MA, file }),
      });
      if (file === "photo-2.jpg" && fetches === before) {
        throw new Error(
          "remote image dropped by catalog hydrate on this mã; fetch stub was never called",
        );
      }
      return result;
    };
    await run({ call, lastInit: () => recorded });
  } finally {
    globalThis.fetch = savedFetch;
    process.chdir(cwd);
    process.env = savedEnv;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

test("a remote text/html photo is not served as html", async () => {
  await withRemotePhoto(
    new Response("<html>x</html>", {
      status: 200,
      headers: { "content-type": "text/html; charset=utf-8" },
    }),
    async ({ call }) => {
      const res = await call("photo-2.jpg");
      assert.equal(res.status, 200);
      assert.equal(Buffer.from(await res.arrayBuffer()).equals(LOCAL_COVER), true);
      assert.match(res.headers.get("content-type") ?? "", /^image\//);
    },
  );
});

test("a remote svg photo falls back", async () => {
  await withRemotePhoto(
    new Response("<svg xmlns='http://www.w3.org/2000/svg'/>", {
      status: 200,
      headers: { "content-type": "image/svg+xml" },
    }),
    async ({ call }) => {
      const res = await call("photo-2.jpg");
      assert.equal(res.status, 200);
      assert.equal(Buffer.from(await res.arrayBuffer()).equals(LOCAL_COVER), true);
    },
  );
});

test("image responses send nosniff", async () => {
  await withRemotePhoto(
    new Response(Buffer.from("remote-jpeg-bytes"), {
      status: 200,
      headers: { "content-type": "image/jpeg" },
    }),
    async ({ call }) => {
      const remote = await call("photo-2.jpg");
      const local = await call("cover.jpg");
      assert.equal(remote.headers.get("x-content-type-options"), "nosniff");
      assert.equal(local.headers.get("x-content-type-options"), "nosniff");
    },
  );
});

test("an oversize remote photo falls back", async () => {
  await withRemotePhoto(
    new Response(Buffer.alloc(8 * 1024 * 1024 + 1, 7), {
      status: 200,
      headers: { "content-type": "image/jpeg" },
    }),
    async ({ call }) => {
      const res = await call("photo-2.jpg");
      assert.equal(res.status, 200);
      assert.equal(Buffer.from(await res.arrayBuffer()).equals(LOCAL_COVER), true);
    },
  );
});

test("the remote fetch carries an abort signal", async () => {
  await withRemotePhoto(
    new Response(Buffer.from("jpeg-bytes"), {
      status: 200,
      headers: { "content-type": "image/jpeg" },
    }),
    async ({ call, lastInit }) => {
      await call("photo-2.jpg");
      assert.equal(lastInit()?.signal instanceof AbortSignal, true);
    },
  );
});

test("a real remote webp passes through unchanged", async () => {
  const bytes = Buffer.from("RIFF....WEBP");
  await withRemotePhoto(
    new Response(bytes, {
      status: 200,
      headers: { "content-type": "image/webp" },
    }),
    async ({ call }) => {
      const res = await call("photo-2.jpg");
      assert.equal(res.status, 200);
      assert.equal(Buffer.from(await res.arrayBuffer()).equals(bytes), true);
      assert.equal(res.headers.get("content-type"), "image/webp");
    },
  );
});

test("a remote photo with no content-type is still image/jpeg", async () => {
  const bytes = Uint8Array.from([4, 5, 6, 7, 8]);
  await withRemotePhoto(new Response(bytes), async ({ call }) => {
    const res = await call("photo-2.jpg");
    assert.equal(res.status, 200);
    assert.equal(Buffer.from(await res.arrayBuffer()).equals(Buffer.from(bytes)), true);
    assert.equal(res.headers.get("content-type"), "image/jpeg");
  });
});
