import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, test } from "node:test";
import { POST } from "../app/api/submissions/route";
import { saveFromForm } from "../lib/form-save";
import { exportCsv, getSubmission, hashBytes, saveSubmission, type SaveInput } from "../lib/store";
import { resetStoreBackendForTests } from "../lib/store-backend";

describe("form-save JSON array fields", { concurrency: 1 }, () => {
  let tmp = "";
  const prev: Record<string, string | undefined> = {};

  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "form-save-json-"));
    for (const key of Object.keys(process.env)) {
      if (/BLOB|KV_|VERCEL|INTAKE_DATASET/.test(key)) delete process.env[key];
    }
    prev.SASSY_DATA_DIR = process.env.SASSY_DATA_DIR;
    process.env.SASSY_DATA_DIR = tmp;
    resetStoreBackendForTests();
  });

  afterEach(() => {
    if (prev.SASSY_DATA_DIR === undefined) delete process.env.SASSY_DATA_DIR;
    else process.env.SASSY_DATA_DIR = prev.SASSY_DATA_DIR;
    resetStoreBackendForTests();
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  test("rejects keep_photos JSON that is not an array", async () => {
    const form = new FormData();
    form.set("kind", "A");
    form.set("size", "M");
    form.set("keep_photos", "123");
    await assert.rejects(() => saveFromForm(form), /ảnh giữ/);
    const res = await POST(new Request("http://l/", { method: "POST", body: form }));
    assert.equal(res.status, 400);
    const body = (await res.json()) as { error: string };
    assert.match(body.error, /ảnh giữ/);
    assert.doesNotMatch(body.error, /not iterable/i);
  });

  test("rejects pieces JSON that is not an array", async () => {
    const form = new FormData();
    form.set("kind", "A");
    form.set("size", "M");
    form.set("pieces", "{}");
    form.set("keep_photos", "[]");
    await assert.rejects(() => saveFromForm(form), /Danh sách màu/);
  });

  test("rejects keep_photos that is not valid JSON", async () => {
    const form = new FormData();
    form.set("kind", "A");
    form.set("size", "M");
    form.set("keep_photos", "[");
    await assert.rejects(() => saveFromForm(form), /ảnh giữ/);
    const res = await POST(new Request("http://l/", { method: "POST", body: form }));
    assert.equal(res.status, 400);
  });

  test("rejects pieces that is not valid JSON", async () => {
    const form = new FormData();
    form.set("kind", "A");
    form.set("size", "M");
    form.set("pieces", "[");
    form.set("keep_photos", "[]");
    await assert.rejects(() => saveFromForm(form), /Danh sách màu/);
  });

  test("a PATCH with broken keep_photos JSON keeps the row's photos", async () => {
    const bytes = Buffer.from("photo-A01");
    await saveSubmission({
      kind: "A",
      size: "M",
      link: "",
      color: "Kem",
      color_note: "",
      pieces: [],
      cost_usd: "",
      cost_cny: "",
      cost_currency: "USD",
      sell_usd: "",
      sell_cny: "",
      sell_currency: "USD",
      keep_photos: [],
      photos: [{ bytes, hash: hashBytes(bytes), ext: ".jpg" }],
      needs_research: false,
      taobao_snapshot: null,
      auto_price: null,
    } satisfies SaveInput);

    const form = new FormData();
    form.set("kind", "A");
    form.set("size", "M");
    form.set("keep_photos", '["A01/001.jpg"');
    await assert.rejects(() => saveFromForm(form, "A01"), /ảnh giữ/);

    const kept = await getSubmission("A01");
    assert.ok(kept);
    assert.deepEqual(kept.photo_paths, ["A01/001.jpg"]);
    assert.equal(kept.photo_hashes.length, 1);
  });

  test("drops invalid piece rows so CSV export still works", async () => {
    const form = new FormData();
    form.set("kind", "A");
    form.set("size", "M");
    form.set(
      "pieces",
      JSON.stringify([
        null,
        {
          id: "p1",
          photos: [],
          suggested: ["Đỏ"],
          color: "Đỏ",
          note: "",
        },
      ]),
    );
    form.set("keep_photos", "[]");
    await saveFromForm(form);
    const csv = await exportCsv();
    assert.match(csv, /A\d+,A,/);
  });
});