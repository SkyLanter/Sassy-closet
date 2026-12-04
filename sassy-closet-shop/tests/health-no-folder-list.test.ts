import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createMemoryBlobPort, getCatalogBlobPath, type BlobCatalogPort } from "../lib/blob-catalog";
import { getSeedDocument, inspectBlobStoreHealth } from "../lib/catalog-store";
import { toCatalogDocumentJson } from "../lib/product-parse";

const savedEnv = { ...process.env };
const savedError = console.error;

before(() => {
  process.env.BLOB_READ_WRITE_TOKEN = "vercel_blob_rw_teststore_fake";
  delete process.env.VERCEL;
  console.error = () => {};
});

after(() => {
  for (const key of Object.keys(process.env)) {
    if (!(key in savedEnv)) {
      delete process.env[key];
    }
  }
  for (const [key, value] of Object.entries(savedEnv)) {
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
  console.error = savedError;
});

async function storeWithCatalog() {
  const store = createMemoryBlobPort();
  await store.put(getCatalogBlobPath(), toCatalogDocumentJson(getSeedDocument()));
  return store;
}

function counting(base: BlobCatalogPort, failList = false) {
  const calls: string[] = [];
  const port: BlobCatalogPort = {
    ...base,
    async list(prefix) {
      calls.push(prefix);
      if (failList) throw new Error("rate limited");
      return base.list(prefix);
    },
  };
  return { port, calls };
}

test("catalog found by path makes no list call", async () => {
  const { port, calls } = counting(await storeWithCatalog());
  const result = await inspectBlobStoreHealth({ port });
  assert.equal(result.readable, true);
  assert.deepEqual(calls, []);
});

test("a failing list does not make a readable catalog unreadable", async () => {
  const { port } = counting(await storeWithCatalog(), true);
  const result = await inspectBlobStoreHealth({ port });
  assert.equal(result.readable, true);
  assert.equal(result.schema, "catalog.v1");
});

test("a missing catalog lists only the exact catalog path", async () => {
  const { port, calls } = counting(createMemoryBlobPort());
  const result = await inspectBlobStoreHealth({ port });
  assert.equal(result.readable, false);
  for (const prefix of calls) {
    assert.equal(prefix, getCatalogBlobPath());
  }
});

test("health result has no listed field", async () => {
  const { port } = counting(await storeWithCatalog());
  const result = await inspectBlobStoreHealth({ port });
  assert.equal("listed" in result, false);
});
