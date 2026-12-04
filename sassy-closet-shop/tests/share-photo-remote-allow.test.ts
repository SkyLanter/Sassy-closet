import assert from "node:assert/strict";
import test from "node:test";
import { loadSharePhoto } from "../lib/share-photo";

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0x00, 0x01, 0x02, 0x03, 0x04]);
const ALLOWED = "https://x.public.blob.vercel-storage.com/catalog/A15/cover.jpg";

function asFetch(
  impl: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>,
): typeof fetch {
  return impl as typeof fetch;
}

test("loadSharePhoto does not fetch http or a host outside the allowlist", async () => {
  let calls = 0;
  const fetchImpl = asFetch(async () => {
    calls += 1;
    return new Response(JPEG, { status: 200, headers: { "content-type": "image/jpeg" } });
  });
  const httpPhoto = await loadSharePhoto("http://x.public.blob.vercel-storage.com/a.jpg", {
    fetchImpl,
  });
  const evilPhoto = await loadSharePhoto("https://evil.example/a.jpg", { fetchImpl });
  assert.equal(httpPhoto, null);
  assert.equal(evilPhoto, null);
  assert.equal(calls, 0);
});

test("loadSharePhoto does not treat a missing content-type as an image", async () => {
  const photo = await loadSharePhoto(ALLOWED, {
    fetchImpl: asFetch(async () => new Response(JPEG, { status: 200 })),
  });
  assert.equal(photo, null);
});

test("loadSharePhoto does not accept a remote body declared as text/html", async () => {
  const photo = await loadSharePhoto(ALLOWED, {
    fetchImpl: asFetch(
      async () => new Response(JPEG, { status: 200, headers: { "content-type": "text/html" } }),
    ),
  });
  assert.equal(photo, null);
});

function redirectFetch(location: string): { fetchImpl: typeof fetch; calls: string[] } {
  const calls: string[] = [];
  const fetchImpl = asFetch(async (input, init) => {
    const url = String(input);
    calls.push(url);
    const manual = init?.redirect === "manual" || init?.redirect === "error";
    if (url === ALLOWED && manual) {
      return new Response(null, { status: 302, headers: { location } });
    }
    if (url === location || (url === ALLOWED && !manual)) {
      return new Response(JPEG, { status: 200, headers: { "content-type": "image/jpeg" } });
    }
    return new Response("no", { status: 404 });
  });
  return { fetchImpl, calls };
}

test("loadSharePhoto does not follow a redirect to another host", async () => {
  const evil = "https://evil.example/stolen.jpg";
  const { fetchImpl, calls } = redirectFetch(evil);
  const photo = await loadSharePhoto(ALLOWED, { fetchImpl });
  assert.equal(photo, null);
  assert.deepEqual(calls, [ALLOWED]);
});

test("loadSharePhoto does not follow a redirect onto http", async () => {
  const next = "http://x.public.blob.vercel-storage.com/catalog/A15/cover-2.jpg";
  const { fetchImpl, calls } = redirectFetch(next);
  const photo = await loadSharePhoto(ALLOWED, { fetchImpl });
  assert.equal(photo, null);
  assert.deepEqual(calls, [ALLOWED]);
});

test("loadSharePhoto does not follow a redirect to another allowlisted host", async () => {
  const next = "https://img.alicdn.com/imgextra/stolen.jpg";
  const { fetchImpl, calls } = redirectFetch(next);
  const photo = await loadSharePhoto(ALLOWED, { fetchImpl });
  assert.equal(photo, null);
  assert.deepEqual(calls, [ALLOWED]);
});

test("loadSharePhoto follows a same-host https redirect", async () => {
  const next = "https://x.public.blob.vercel-storage.com/catalog/A15/cover-2.jpg";
  const { fetchImpl, calls } = redirectFetch(next);
  const photo = await loadSharePhoto(ALLOWED, { fetchImpl });
  assert.equal(photo?.mime, "image/jpeg");
  assert.deepEqual(calls, [ALLOWED, next]);
});
