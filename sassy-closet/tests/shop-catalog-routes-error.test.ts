import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { GET } from "../app/api/shop-catalog/route";
import { POST } from "../app/api/shop-catalog/save/route";

const ENV_KEYS = [
  "SHOP_BLOB_READ_WRITE_TOKEN",
  "BLOB_READ_WRITE_TOKEN",
  "VERCEL",
  "SHOP_CATALOG_FILE",
  "SHOP_REVALIDATE_URL",
  "SHOP_REVALIDATE_SECRET",
] as const;

const REVALIDATE_URL = "https://shop.example.invalid/api/admin/revalidate";
const REVALIDATE_SECRET = "revalidate-secret-should-not-leak";
const STORAGE_ERROR = "Shop catalog storage could not be reached.";

function catalog(): Record<string, unknown> {
  return {
    schema: "catalog.v1",
    version: 1,
    siteId: "sassy-closet-shop",
    updatedAt: "2026-11-01T00:00:00.000Z",
    products: [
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

async function withCatalogFile(
  contents: string | null,
  run: (ctx: { dir: string; file: string; fetchCalls: string[] }) => Promise<void>,
): Promise<void> {
  const saved = new Map<string, string | undefined>(ENV_KEYS.map((key) => [key, process.env[key]]));
  const originalFetch = globalThis.fetch;
  const dir = mkdtempSync(path.join(tmpdir(), "shop-catalog-routes-"));
  const file = path.join(dir, "catalog.v1.json");
  const fetchCalls: string[] = [];
  try {
    for (const key of ENV_KEYS) delete process.env[key];
    if (contents !== null) writeFileSync(file, contents);
    process.env.SHOP_CATALOG_FILE = file;
    process.env.SHOP_REVALIDATE_URL = REVALIDATE_URL;
    process.env.SHOP_REVALIDATE_SECRET = REVALIDATE_SECRET;
    globalThis.fetch = (async (input: string | URL | Request) => {
      fetchCalls.push(String(input instanceof Request ? input.url : input));
      return new Response("{}", { status: 200, headers: { "content-type": "application/json" } });
    }) as typeof fetch;
    await run({ dir, file, fetchCalls });
  } finally {
    globalThis.fetch = originalFetch;
    for (const [key, value] of saved) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    rmSync(dir, { recursive: true, force: true });
  }
}

function assertPrivateHeaders(response: Response): void {
  assert.match(response.headers.get("cache-control") ?? "", /no-store/);
  assert.equal(response.headers.get("x-robots-tag"), "noindex, nofollow, nosnippet");
}

function assertNoLeak(text: string, dir: string): void {
  assert.ok(!text.includes(dir), "body leaks the storage path");
  assert.ok(!text.includes("catalog.v1.json"), "body leaks the file name");
  assert.ok(!text.includes(REVALIDATE_SECRET), "body leaks a secret");
  assert.ok(!/\n\s+at /.test(text) && !/\bat .+:\d+:\d+/.test(text), "body leaks a stack trace");
  assert.ok(!/SyntaxError|Unexpected|JSON\.parse/i.test(text), "body leaks the raw error");
}

function saveRequest(body: unknown): Request {
  return new Request("http://localhost/api/shop-catalog/save", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

test("GET returns 503 JSON with private headers when the catalog cannot be read", async () => {
  await withCatalogFile("{ not json", async ({ dir }) => {
    const response = await GET();
    assert.equal(response.status, 503);
    assertPrivateHeaders(response);
    const text = await response.text();
    assertNoLeak(text, dir);
    assert.deepEqual(JSON.parse(text), { ok: false, error: STORAGE_ERROR });
  });
});

test("POST save returns 503 with blobWritten:false when the catalog cannot be read", async () => {
  await withCatalogFile("{ not json", async ({ dir, file, fetchCalls }) => {
    const response = await POST(saveRequest({ ma: "A03", titleVn: "Áo hai" }));
    assert.equal(response.status, 503);
    assertPrivateHeaders(response);
    const text = await response.text();
    assertNoLeak(text, dir);
    assert.deepEqual(JSON.parse(text), { ok: false, error: STORAGE_ERROR, blobWritten: false });
    assert.equal(readFileSync(file, "utf8"), "{ not json");
    assert.equal(fetchCalls.length, 0);
  });
});

test("GET on a valid catalog still lists it", async () => {
  await withCatalogFile(`${JSON.stringify(catalog(), null, 2)}\n`, async () => {
    const response = await GET();
    assert.equal(response.status, 200);
    assertPrivateHeaders(response);
    const body = (await response.json()) as { ok: boolean; siteId: string; products: { ma: string }[] };
    assert.equal(body.ok, true);
    assert.equal(body.siteId, "sassy-closet-shop");
    assert.deepEqual(
      body.products.map((product) => product.ma).sort(),
      ["A03", "S06"],
    );
  });
});

test("POST save on a valid catalog still writes and revalidates", async () => {
  await withCatalogFile(`${JSON.stringify(catalog(), null, 2)}\n`, async ({ file, fetchCalls }) => {
    const response = await POST(saveRequest({ ma: "A03", titleVn: "Áo hai" }));
    assert.equal(response.status, 200);
    assertPrivateHeaders(response);
    const body = (await response.json()) as Record<string, unknown>;
    assert.equal(body.ok, true);
    assert.equal(body.ma, "A03");
    assert.equal(body.blobWritten, true);
    assert.equal(body.revalidated, true);
    assert.deepEqual(fetchCalls, [REVALIDATE_URL]);
    const written = JSON.parse(readFileSync(file, "utf8")) as {
      products: { ma: string; titleVn: string; priceUsd: number | null; status: string }[];
    };
    const a03 = written.products.find((product) => product.ma === "A03");
    const s06 = written.products.find((product) => product.ma === "S06");
    assert.equal(a03?.titleVn, "Áo hai");
    assert.equal(a03?.priceUsd, 12);
    assert.equal(s06?.priceUsd, 25);
    assert.equal(s06?.status, "available");
  });
});

test("a missing catalog file is still 404 on GET and POST", async () => {
  await withCatalogFile(null, async ({ dir, fetchCalls }) => {
    const listed = await GET();
    assert.equal(listed.status, 404);
    assertPrivateHeaders(listed);
    const listedText = await listed.text();
    assertNoLeak(listedText, dir);
    assert.deepEqual(JSON.parse(listedText), { ok: false, error: "Shop catalog is missing." });

    const saved = await POST(saveRequest({ ma: "A03", titleVn: "Áo hai" }));
    assert.equal(saved.status, 404);
    assertPrivateHeaders(saved);
    const savedBody = (await saved.json()) as Record<string, unknown>;
    assert.equal(savedBody.ok, false);
    assert.equal(savedBody.error, "Shop catalog is missing.");
    assert.equal(savedBody.blobWritten, false);
    assert.equal(fetchCalls.length, 0);
  });
});
