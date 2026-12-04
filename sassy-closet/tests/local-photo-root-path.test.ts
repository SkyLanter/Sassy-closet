import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { GET as getPhoto } from "../app/api/photos/[...path]/route";
import { createLocalBackend, resetStoreBackendForTests } from "../lib/store-backend";

// Local disk store only: temp SASSY_DATA_DIR, no Blob/KV/Vercel env. No network.
async function withTemp(fn: (tmp: string) => Promise<void>) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "photo-root-"));
  const saved = { ...process.env };
  for (const key of Object.keys(process.env)) {
    if (/BLOB|KV_|VERCEL/.test(key)) delete process.env[key];
  }
  process.env.SASSY_DATA_DIR = tmp;
  resetStoreBackendForTests();
  fs.mkdirSync(path.join(tmp, "photos"), { recursive: true });
  try {
    await fn(tmp);
  } finally {
    process.env = saved;
    resetStoreBackendForTests();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

function get(parts: string[]): Promise<Response> {
  const url = `http://127.0.0.1/api/photos/${parts.map(encodeURIComponent).join("/")}`;
  return getPhoto(new Request(url), { params: Promise.resolve({ path: parts }) });
}

for (const parts of [[".."], ["."]]) {
  test(`GET /api/photos/${parts[0]} returns 404, not 503`, { timeout: 5000 }, async () => {
    await withTemp(async () => {
      const res = await get(parts);
      assert.equal(res.status, 404);
      assert.notEqual(res.status, 503);
    });
  });
}

test("writePhoto('..') rejects with status 400, not EISDIR", { timeout: 5000 }, async () => {
  await withTemp(async (tmp) => {
    const backend = createLocalBackend(tmp);
    await assert.rejects(
      () => backend.writePhoto("..", Buffer.from("x"), "image/jpeg"),
      (error: unknown) => (error as { status?: number }).status === 400,
    );
  });
});
