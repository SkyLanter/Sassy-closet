import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, test } from "node:test";
import { resetStoreBackendForTests } from "../lib/store-backend";
import { getSubmission, hashBytes, saveSubmission, type SaveInput } from "../lib/store";

/**
 * Never reuse a lower gap: a mã that a row was renamed away from is retired and
 * must stay taken. writeSubmission used to build the taken list from the mãs
 * rows have right now, so renaming the newest A05 to B05 freed A05 and the next
 * Áo was minted as A05 again.
 */
describe("a renamed mã is never reissued at mint", { concurrency: 1 }, () => {
  let tmp = "";
  const prev: Record<string, string | undefined> = {};

  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "intake-retired-ma-"));
    for (const key of [
      "SASSY_DATA_DIR",
      "VERCEL",
      "BLOB_READ_WRITE_TOKEN",
      "BLOB_STORE_ID",
      "BLOB_ACCESS",
      "INTAKE_DATASET_SYNC_WEBHOOK_URL",
      "INTAKE_DATASET_SYNC_WEBHOOK_KEY",
    ]) {
      prev[key] = process.env[key];
      delete process.env[key];
    }
    process.env.SASSY_DATA_DIR = tmp;
    resetStoreBackendForTests();
  });

  afterEach(() => {
    for (const [key, value] of Object.entries(prev)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    resetStoreBackendForTests();
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  test("renaming the newest A to B does not free A05 for the next create", async () => {
    let last = await saveSubmission(blankSave({ kind: "A" }));
    for (let i = 0; i < 4; i += 1) last = await saveSubmission(blankSave({ kind: "A" }));
    assert.equal(last.ma, "A05");

    const withPhoto = await saveSubmission(
      blankSave({ kind: "A", existingMa: "A05", photos: [photo("photo-a05")] }),
    );
    assert.deepEqual(withPhoto.photo_paths, ["A05/001.jpg"]);

    const renamed = await saveSubmission(
      blankSave({ kind: "B", existingMa: "A05", newMa: "B05" }),
    );
    assert.equal(renamed.ma, "B05");

    const next = await saveSubmission(blankSave({ kind: "A", photos: [photo("photo-new")] }));
    assert.notEqual(next.ma, "A05");
    assert.equal(next.ma, "A06");

    const stored = await getSubmission("B05");
    assert.deepEqual(stored?.renamed_from, ["A05"]);
  });

  test("a manual new mã equal to a retired code is a 409", async () => {
    let last = await saveSubmission(blankSave({ kind: "A" }));
    for (let i = 0; i < 4; i += 1) last = await saveSubmission(blankSave({ kind: "A" }));
    assert.equal(last.ma, "A05");
    const renamed = await saveSubmission(
      blankSave({ kind: "B", existingMa: "A05", newMa: "B05" }),
    );
    assert.equal(renamed.ma, "B05");

    await assert.rejects(
      () => saveSubmission(blankSave({ kind: "A", existingMa: "A01", newMa: "A05" })),
      (e) => (e as { status?: number }).status === 409 && /đã có rồi/.test(String(e)),
    );
  });

  test("a same-mã edit keeps renamed_from; a create starts empty", async () => {
    let last = await saveSubmission(blankSave({ kind: "A" }));
    for (let i = 0; i < 4; i += 1) last = await saveSubmission(blankSave({ kind: "A" }));
    assert.equal(last.ma, "A05");
    await saveSubmission(blankSave({ kind: "B", existingMa: "A05", newMa: "B05" }));

    const edited = await saveSubmission(blankSave({ kind: "B", existingMa: "B05" }));
    assert.equal(edited.ma, "B05");
    assert.deepEqual(edited.renamed_from, ["A05"]);

    const fresh = await saveSubmission(blankSave({ kind: "A" }));
    assert.equal(fresh.ma, "A06");
    assert.deepEqual(fresh.renamed_from, []);
  });
});

function photo(text: string): SaveInput["photos"][number] {
  const bytes = Buffer.from(text);
  return { bytes, hash: hashBytes(bytes), ext: ".jpg" };
}

function blankSave(overrides: Partial<SaveInput> = {}): SaveInput {
  return {
    kind: "A",
    size: "",
    link: "",
    color: "",
    color_note: "",
    pieces: [],
    cost_usd: "",
    cost_cny: "",
    cost_currency: "USD",
    sell_usd: "",
    sell_cny: "",
    sell_currency: "USD",
    keep_photos: [],
    photos: [],
    needs_research: false,
    taobao_snapshot: null,
    auto_price: null,
    ...overrides,
  };
}
