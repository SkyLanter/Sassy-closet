import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { GET as getPhoto } from "../app/api/photos/[...path]/route";
import { resetStoreBackendForTests } from "../lib/store-backend";

// Local disk store only: temp SASSY_DATA_DIR, no Blob/KV/Vercel env. No network.
async function withTemp(fn: (tmp: string) => Promise<void>) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "photo-nosniff-"));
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

const HTML_BYTES = Buffer.from("<html><script>alert(1)</script></html>", "utf8");

for (const [ext, type] of [
  [".jpg", "image/jpeg"],
  [".png", "image/png"],
] as const) {
  test(`stored ${ext} with HTML-like bytes is served with nosniff and ${type}`, async () => {
    await withTemp(async (tmp) => {
      fs.mkdirSync(path.join(tmp, "photos", "A01"), { recursive: true });
      fs.writeFileSync(path.join(tmp, "photos", "A01", `1${ext}`), HTML_BYTES);
      const res = await get(["A01", `1${ext}`]);
      assert.equal(res.status, 200);
      assert.equal(res.headers.get("x-content-type-options"), "nosniff");
      assert.equal(res.headers.get("content-type"), type);
      const body = Buffer.from(await res.arrayBuffer());
      assert.equal(Buffer.compare(body, HTML_BYTES), 0);
    });
  });
}

test("traversal to the sibling submissions.json returns 404, not 400, and no store bytes", async () => {
  await withTemp(async (tmp) => {
    const secret = JSON.stringify({ nextId: 2, submissions: [], marker: "SIBLING-SECRET" });
    fs.writeFileSync(path.join(tmp, "submissions.json"), secret);
    const res = await get(["..", "submissions.json"]);
    assert.equal(res.status, 404);
    assert.notEqual(res.status, 400);
    assert.equal(res.headers.get("content-type")?.startsWith("application/json"), true);
    const text = await res.text();
    assert.equal(text.includes("SIBLING-SECRET"), false);
  });
});

test("a missing photo returns 404", async () => {
  await withTemp(async () => {
    const res = await get(["A01", "missing.jpg"]);
    assert.equal(res.status, 404);
  });
});
