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

type RemoteHandler = (
  input: RequestInfo | URL,
  init?: RequestInit,
) => Response | Promise<Response>;

type RemoteCtx = {
  call: (file: string) => Promise<Response>;
  lastInit: () => RequestInit | undefined;
  fetchCount: () => number;
  fetchedUrls: () => string[];
};

type RemoteOpts = {
  src?: string;
  requireFetch?: boolean;
};

let queue: Promise<void> = Promise.resolve();

function withRemotePhoto(
  response: Response | RemoteHandler,
  run: (ctx: RemoteCtx) => Promise<void>,
  options: RemoteOpts = {},
): Promise<void> {
  const job = queue.then(() => exerciseRemotePhoto(response, run, options));
  queue = job.then(
    () => undefined,
    () => undefined,
  );
  return job;
}

async function exerciseRemotePhoto(
  response: Response | RemoteHandler,
  run: (ctx: RemoteCtx) => Promise<void>,
  options: RemoteOpts,
): Promise<void> {
  assert.equal(isOffLiveSell(MA), false);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "shop-photo-remote-"));
  const cwd = process.cwd();
  const savedEnv = { ...process.env };
  const savedFetch = globalThis.fetch;
  const src = options.src ?? REMOTE_SRC;
  const requireFetch = options.requireFetch !== false;
  let fetches = 0;
  const urls: string[] = [];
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
        { src, colorId: null, order: 2 },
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
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      fetches += 1;
      urls.push(String(input));
      recorded = init;
      if (typeof response === "function") {
        return response(input, init);
      }
      return response.clone();
    }) as typeof fetch;
    const call = async (file: string) => {
      const before = fetches;
      const result = await GET(new Request(`https://example.invalid/products/${MA}/${file}`), {
        params: Promise.resolve({ ma: MA, file }),
      });
      if (requireFetch && file === "photo-2.jpg" && fetches === before) {
        throw new Error(
          "remote image dropped by catalog hydrate on this mã; fetch stub was never called",
        );
      }
      return result;
    };
    await run({
      call,
      lastInit: () => recorded,
      fetchCount: () => fetches,
      fetchedUrls: () => urls.slice(),
    });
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

test("a remote photo with no content-type falls back to the local cover", async () => {
  const bytes = Uint8Array.from([4, 5, 6, 7, 8]);
  await withRemotePhoto(new Response(bytes), async ({ call }) => {
    const res = await call("photo-2.jpg");
    assert.equal(res.status, 200);
    assert.equal(Buffer.from(await res.arrayBuffer()).equals(LOCAL_COVER), true);
    assert.match(res.headers.get("content-type") ?? "", /^image\//);
  });
});

const REMOTE_JPEG = Buffer.from("remote-jpeg-bytes");

function redirectAware(location: string): RemoteHandler {
  return (input, init) => {
    const url = String(input);
    const manual = init?.redirect === "manual" || init?.redirect === "error";
    if (url === REMOTE_SRC && manual) {
      return new Response(null, { status: 302, headers: { location } });
    }
    if (url === location || (url === REMOTE_SRC && !manual)) {
      return new Response(REMOTE_JPEG, {
        status: 200,
        headers: { "content-type": "image/jpeg" },
      });
    }
    return new Response("no", { status: 404 });
  };
}

test("an http catalog photo is not fetched", async () => {
  await withRemotePhoto(
    new Response(REMOTE_JPEG, { status: 200, headers: { "content-type": "image/jpeg" } }),
    async ({ call, fetchCount }) => {
      const res = await call("photo-2.jpg");
      assert.equal(fetchCount(), 0);
      assert.equal(res.status, 200);
      assert.equal(Buffer.from(await res.arrayBuffer()).equals(LOCAL_COVER), true);
    },
    {
      src: "http://x.public.blob.vercel-storage.com/catalog/B01/photo-2.jpg",
      requireFetch: false,
    },
  );
});

test("a remote photo outside the image allowlist is not fetched", async () => {
  await withRemotePhoto(
    new Response(REMOTE_JPEG, { status: 200, headers: { "content-type": "image/jpeg" } }),
    async ({ call, fetchCount }) => {
      const res = await call("photo-2.jpg");
      assert.equal(fetchCount(), 0);
      assert.equal(res.status, 200);
      assert.equal(Buffer.from(await res.arrayBuffer()).equals(LOCAL_COVER), true);
    },
    { src: "https://evil.example/catalog/B01/photo-2.jpg", requireFetch: false },
  );
});

test("a remote photo redirect to another host is not followed", async () => {
  const evil = "https://evil.example/stolen.jpg";
  await withRemotePhoto(redirectAware(evil), async ({ call, fetchCount, fetchedUrls, lastInit }) => {
    const res = await call("photo-2.jpg");
    assert.equal(res.status, 200);
    assert.equal(Buffer.from(await res.arrayBuffer()).equals(LOCAL_COVER), true);
    assert.equal(fetchCount(), 1);
    assert.equal(lastInit()?.redirect, "manual");
    assert.equal(fetchedUrls().some((url) => url.includes("evil.example")), false);
  });
});

test("a remote photo redirect onto http is not followed", async () => {
  const next = "http://x.public.blob.vercel-storage.com/catalog/B01/photo-2b.jpg";
  await withRemotePhoto(redirectAware(next), async ({ call, fetchCount, fetchedUrls }) => {
    const res = await call("photo-2.jpg");
    assert.equal(res.status, 200);
    assert.equal(Buffer.from(await res.arrayBuffer()).equals(LOCAL_COVER), true);
    assert.equal(fetchCount(), 1);
    assert.equal(fetchedUrls().includes(next), false);
  });
});

test("a remote photo redirect to another allowlisted host is not followed", async () => {
  const next = "https://img.alicdn.com/imgextra/stolen.jpg";
  await withRemotePhoto(redirectAware(next), async ({ call, fetchedUrls }) => {
    const res = await call("photo-2.jpg");
    assert.equal(Buffer.from(await res.arrayBuffer()).equals(LOCAL_COVER), true);
    assert.equal(fetchedUrls().includes(next), false);
  });
});

test("a same-host https redirect of an allowlisted photo is followed", async () => {
  const next = "https://x.public.blob.vercel-storage.com/catalog/B01/photo-2b.jpg";
  await withRemotePhoto(redirectAware(next), async ({ call, fetchedUrls, lastInit }) => {
    const res = await call("photo-2.jpg");
    assert.equal(res.status, 200);
    assert.equal(Buffer.from(await res.arrayBuffer()).equals(REMOTE_JPEG), true);
    assert.equal(res.headers.get("content-type"), "image/jpeg");
    assert.deepEqual(fetchedUrls(), [REMOTE_SRC, next]);
    assert.equal(lastInit()?.redirect, "manual");
  });
});
