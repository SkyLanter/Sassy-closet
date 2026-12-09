import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { isCatalogCorruptError } from "../lib/catalog-integrity";
import { readStoredCatalogRecord } from "../lib/catalog-store";

/**
 * readStoredCatalogRecord() rethrows a CatalogCorruptError so a corrupt stored
 * catalog never looks like "no catalog". Its KV and local branches used to let a
 * JSON SyntaxError or a schema Error fall through to the generic catch, which
 * logged and returned null.
 */

const STORAGE_ENV = ["BLOB_READ_WRITE_TOKEN", "KV_REST_API_URL", "KV_REST_API_TOKEN", "VERCEL"] as const;

/** Save only the keys we touch and put them back one by one, never replace process.env. */
function withEnv(overrides: Partial<Record<(typeof STORAGE_ENV)[number], string | undefined>>): () => void {
  const saved = STORAGE_ENV.map((key) => [key, process.env[key]] as const);
  for (const key of STORAGE_ENV) {
    const value = overrides[key];
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
  return () => {
    for (const [key, value] of saved) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  };
}

async function withLocalCatalog(contents: string, run: () => Promise<void>): Promise<void> {
  const cwd = process.cwd();
  const restoreEnv = withEnv({});
  const savedConsoleError = console.error;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "stored-corrupt-"));
  fs.mkdirSync(path.join(tmp, "data"), { recursive: true });
  fs.writeFileSync(path.join(tmp, "data", "live-catalog.json"), contents);
  console.error = () => undefined;
  process.chdir(tmp);
  try {
    await run();
  } finally {
    console.error = savedConsoleError;
    process.chdir(cwd);
    restoreEnv();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

/**
 * A stand-in Upstash REST endpoint for @vercel/kv: it answers the client's
 * auto-pipelined POST with the same stored value for every command.
 */
async function withKvStub(value: unknown, run: () => Promise<void>): Promise<void> {
  const hits: string[] = [];
  const encoded = Buffer.from(JSON.stringify(value), "utf8").toString("base64");
  const server = http.createServer((request, response) => {
    hits.push(request.url ?? "");
    request.resume();
    request.on("end", () => {
      response.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
      const body =
        request.method === "POST" ? JSON.stringify([{ result: encoded }]) : JSON.stringify({ result: encoded });
      response.end(body);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  const restoreEnv = withEnv({
    KV_REST_API_URL: `http://127.0.0.1:${port}`,
    KV_REST_API_TOKEN: "test-token",
  });
  const savedConsoleError = console.error;
  console.error = () => undefined;
  try {
    await run();
    assert.ok(hits.length > 0, "the KV stub should have been read");
  } finally {
    console.error = savedConsoleError;
    restoreEnv();
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  }
}

test("a local catalog that is not JSON fails closed as CatalogCorruptError", async () => {
  await withLocalCatalog("{ not json", async () => {
    await assert.rejects(readStoredCatalogRecord(), (error: unknown) => {
      assert.equal(isCatalogCorruptError(error), true);
      return true;
    });
  });
});

test("a local catalog with the wrong shape fails closed as CatalogCorruptError", async () => {
  await withLocalCatalog(JSON.stringify({ products: "nope" }), async () => {
    await assert.rejects(readStoredCatalogRecord(), (error: unknown) => {
      assert.equal(isCatalogCorruptError(error), true);
      return true;
    });
  });
});

test("a KV catalog with the wrong shape fails closed as CatalogCorruptError", async () => {
  await withKvStub({ products: "nope" }, async () => {
    await assert.rejects(readStoredCatalogRecord(), (error: unknown) => {
      assert.equal(isCatalogCorruptError(error), true);
      assert.match(error instanceof Error ? error.message : "", /stored KV catalog is corrupt/i);
      return true;
    });
  });
});
