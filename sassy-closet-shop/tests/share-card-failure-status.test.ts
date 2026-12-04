import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

// getProduct / getProductsByType call connection() before the catalog read.
// Outside a Next request that throws, so a direct call never reaches the
// catalog. This stand-in lets a normal read through, and lets the failure
// cases throw from that same gate.
const load = createRequire(import.meta.url);
const server = load("next/server") as { connection: () => Promise<void> };
let connectionMode: "ok" | "throw" = "ok";
server.connection = async () => {
  if (connectionMode === "throw") {
    throw new Error("catalog down");
  }
};

for (const key of Object.keys(process.env)) {
  if (/BLOB|KV_|VERCEL/.test(key)) {
    delete process.env[key];
  }
}

// Loaded after the connection stand-in. tsx compiles these tests to CJS, so
// this is a require rather than a top-level await.
type CardRoute<Key extends string> = {
  GET: (
    request: Request,
    context: { params: Promise<Record<Key, string>> },
  ) => Promise<Response>;
};
const { GET: getProductCard } = load("../app/share/m/[ma]/route") as CardRoute<"ma">;
const { GET: getCategoryCard } = load("../app/share/c/[slug]/route") as CardRoute<"slug">;

function productCard(ma: string): Promise<Response> {
  return getProductCard(new Request(`https://example.invalid/share/m/${ma}`), {
    params: Promise.resolve({ ma }),
  });
}

function categoryCard(slug: string): Promise<Response> {
  return getCategoryCard(new Request(`https://example.invalid/share/c/${slug}`), {
    params: Promise.resolve({ slug }),
  });
}

async function assertUnavailable(response: Response): Promise<void> {
  assert.equal(response.status, 503);
  assert.match(response.headers.get("cache-control") ?? "", /no-store/);
  assert.equal(response.headers.get("retry-after"), "300");
  assert.equal((response.headers.get("content-type") ?? "").includes("image/jpeg"), false);
  assert.equal((await response.arrayBuffer()).byteLength, 0);
}

test("share card routes", async (t) => {
  await t.test("a thrown product read is 503 and not a jpeg", async () => {
    connectionMode = "throw";
    await assertUnavailable(await productCard("A01"));
  });

  await t.test("a thrown category read is 503 and not a jpeg", async () => {
    connectionMode = "throw";
    await assertUnavailable(await categoryCard("ao"));
  });

  await t.test("held S14 stays 404 on a normal read", async () => {
    connectionMode = "ok";
    const response = await productCard("S14");
    assert.equal(response.status, 404);
    assert.match(response.headers.get("content-type") ?? "", /text\/plain/);
  });

  await t.test("an unknown mã stays 404", async () => {
    connectionMode = "ok";
    const response = await productCard("Z99");
    assert.equal(response.status, 404);
  });

  await t.test("an unknown category slug stays 404", async () => {
    connectionMode = "ok";
    const response = await categoryCard("not-a-slug");
    assert.equal(response.status, 404);
  });

  await t.test("a listed mã still returns a jpeg", async () => {
    connectionMode = "ok";
    const response = await productCard("A01");
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type") ?? "", /image\/jpeg/);
    const bytes = new Uint8Array(await response.arrayBuffer());
    assert.equal(bytes[0], 0xff);
    assert.equal(bytes[1], 0xd8);
  });

  await t.test("a listed category still returns a jpeg", async () => {
    connectionMode = "ok";
    const response = await categoryCard("ao");
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type") ?? "", /image\/jpeg/);
  });
});
