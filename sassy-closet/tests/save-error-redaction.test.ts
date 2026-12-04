import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { POST as postFx } from "../app/api/fx/route";
import { PATCH as patchSubmission } from "../app/api/submissions/[ma]/route";
import { POST as postSubmission } from "../app/api/submissions/route";
import { resetStoreBackendForTests } from "../lib/store-backend";
import { storeUnavailableResponse } from "../lib/store-unavailable";

// A file where the photos directory should be makes the local store mkdir throw
// EEXIST, with the temp path in the message and no status. No Blob.
async function withTemp(photosAsFile: boolean, fn: (tmp: string) => Promise<void>) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "save-redact-"));
  const saved = { ...process.env };
  for (const key of Object.keys(process.env)) {
    if (/BLOB|KV_|VERCEL/.test(key)) delete process.env[key];
  }
  process.env.SASSY_DATA_DIR = tmp;
  resetStoreBackendForTests();
  if (photosAsFile) fs.writeFileSync(path.join(tmp, "photos"), "not-a-directory");
  try {
    await fn(tmp);
  } finally {
    process.env = saved;
    resetStoreBackendForTests();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

function submissionRequest(fields: Record<string, string>): Request {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  return new Request("http://127.0.0.1/api/submissions", { method: "POST", body: form });
}

function fxRequest(body: unknown): Request {
  return new Request("http://127.0.0.1/api/fx", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function assertStoreUnavailable(res: Response, tmp: string) {
  const expected = storeUnavailableResponse(new Error("EEXIST probe"));
  assert.equal(res.status, expected.status);
  assert.notEqual(res.status, 400);
  const text = await res.text();
  assert.equal(text.includes("EEXIST"), false);
  assert.equal(text.includes(tmp), false);
}

test("POST /api/submissions redacts a raw store error", async () => {
  await withTemp(true, async (tmp) => {
    const res = await postSubmission(submissionRequest({ kind: "A", size: "M" }));
    await assertStoreUnavailable(res, tmp);
  });
});

test("PATCH /api/submissions/[ma] redacts a raw store error", async () => {
  await withTemp(true, async (tmp) => {
    const res = await patchSubmission(submissionRequest({ kind: "A", size: "M" }), {
      params: Promise.resolve({ ma: "A01" }),
    });
    await assertStoreUnavailable(res, tmp);
  });
});

test("S06 off $25 still returns its 409 and message", async () => {
  await withTemp(false, async () => {
    const res = await postSubmission(
      submissionRequest({
        kind: "S",
        new_ma: "S06",
        sell_usd: "24",
        sell_cny: "",
        sell_currency: "USD",
      }),
    );
    assert.equal(res.status, 409);
    const body = (await res.json()) as { error?: string; storeUnavailable?: boolean };
    assert.equal(body.error, "Không lưu S06 (s06-lock).");
    assert.equal(body.storeUnavailable, undefined);
  });
});

test("POST /api/fx redacts a thrown store error", async () => {
  await withTemp(true, async (tmp) => {
    const res = await postFx(fxRequest({ usd_cny: 6.71 }));
    await assertStoreUnavailable(res, tmp);
  });
});

test("POST /api/fx still rejects a non-positive rate", async () => {
  await withTemp(false, async () => {
    const res = await postFx(fxRequest({ usd_cny: 0 }));
    assert.equal(res.status, 400);
    const body = (await res.json()) as { error?: string };
    assert.match(body.error ?? "", /Tỷ giá phải là số dương/);
  });
});
