import assert from "node:assert/strict";
import fs from "node:fs";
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
async function withLocalCatalog(contents: string, run: () => Promise<void>): Promise<void> {
  const cwd = process.cwd();
  const savedEnv = { ...process.env };
  const savedConsoleError = console.error;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "stored-corrupt-"));
  fs.mkdirSync(path.join(tmp, "data"), { recursive: true });
  fs.writeFileSync(path.join(tmp, "data", "live-catalog.json"), contents);
  delete process.env.BLOB_READ_WRITE_TOKEN;
  delete process.env.KV_REST_API_URL;
  delete process.env.KV_REST_API_TOKEN;
  delete process.env.VERCEL;
  console.error = () => undefined;
  process.chdir(tmp);
  try {
    await run();
  } finally {
    console.error = savedConsoleError;
    process.chdir(cwd);
    process.env = savedEnv;
    fs.rmSync(tmp, { recursive: true, force: true });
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
