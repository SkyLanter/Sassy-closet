import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, test } from "node:test";
import { createMemoryBlobPort, getCatalogBlobPath, type BlobCatalogPort } from "../lib/blob-catalog";
import { isCatalogCorruptError } from "../lib/catalog-integrity";
import { readStoredCatalogRecord } from "../lib/catalog-store";

const ENV_KEYS = ["BLOB_READ_WRITE_TOKEN", "KV_REST_API_URL", "KV_REST_API_TOKEN", "VERCEL"] as const;

type SavedEnv = Record<(typeof ENV_KEYS)[number], string | undefined>;

function saveEnv(): SavedEnv {
  return {
    BLOB_READ_WRITE_TOKEN: process.env.BLOB_READ_WRITE_TOKEN,
    KV_REST_API_URL: process.env.KV_REST_API_URL,
    KV_REST_API_TOKEN: process.env.KV_REST_API_TOKEN,
    VERCEL: process.env.VERCEL,
  };
}

function applyStoredReadEnv(): void {
  process.env.BLOB_READ_WRITE_TOKEN = "vercel_blob_rw_teststore_fake";
  delete process.env.KV_REST_API_URL;
  delete process.env.KV_REST_API_TOKEN;
  delete process.env.VERCEL;
}

function restoreEnv(saved: SavedEnv): void {
  for (const key of ENV_KEYS) {
    const value = saved[key];
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
}

function downPort(): BlobCatalogPort {
  const base = createMemoryBlobPort();
  return {
    ...base,
    async getJson() {
      throw new Error("Failed to fetch blob: 503 Service Unavailable");
    },
    async list() {
      throw new Error("BlobServiceNotAvailable");
    },
  };
}

describe("readStoredCatalogRecord when Blob errors", { concurrency: false }, () => {
  let savedEnv: SavedEnv;
  let savedConsoleError: typeof console.error;

  beforeEach(() => {
    savedEnv = saveEnv();
    applyStoredReadEnv();
    savedConsoleError = console.error;
    console.error = () => undefined;
  });

  afterEach(() => {
    console.error = savedConsoleError;
    restoreEnv(savedEnv);
  });

  test("a Blob 5xx throws instead of reading KV or the local file", async () => {
    await assert.rejects(
      readStoredCatalogRecord({ blobPort: downPort() }),
      /not falling back to KV or the local file/,
    );
  });

  test("a real Blob miss still falls through", async () => {
    const result = await readStoredCatalogRecord({ blobPort: createMemoryBlobPort() });
    assert.ok(result === null || result.source !== "blob");
  });

  test("a corrupt Blob catalog still throws CatalogCorruptError", async () => {
    const port = createMemoryBlobPort();
    port.store.set(getCatalogBlobPath(), { body: "{", url: "memory://x" });
    await assert.rejects(
      readStoredCatalogRecord({ blobPort: port }),
      (error: unknown) => {
        assert.equal(isCatalogCorruptError(error), true);
        return true;
      },
    );
  });
});
