import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, test } from "node:test";
import held from "../../data/held.json";
import { nextMa } from "../lib/mint";
import { publishBlock } from "../lib/publish-guard";
import { resetStoreBackendForTests } from "../lib/store-backend";
import { saveSubmission, type SaveInput } from "../lib/store";

test("next A stays A30, V04 and V05 stay skipped, and A16 is retired", () => {
  const heldMas: readonly string[] = held.heldIncomplete;
  assert.equal(heldMas.includes("A16"), false);
  assert.equal(heldMas.includes("V04"), true);
  assert.equal(heldMas.includes("V05"), true);
  assert.equal(nextMa("A", ["A15"]), "A17");
  assert.equal(nextMa("A", ["A23"], heldMas), "A30");
  assert.equal(nextMa("V", ["V03"], heldMas), "V06");
  assert.equal(nextMa("V", ["V03", "V06"], heldMas), "V07");
  assert.equal(publishBlock({ action: "create", ma: "A16" }), "retired");
  assert.equal(publishBlock({ action: "mint", ma: "a16" }), "retired");
  assert.equal(publishBlock({ action: "sync", ma: "A016" }), "retired");
  assert.equal(publishBlock({ action: "update", ma: "A16" }), null);
  assert.equal(publishBlock({ action: "create", ma: "S06", sellUsd: "25" }), null);
  assert.equal(publishBlock({ action: "create", ma: "S06", sellUsd: "30" }), "s06-lock");
  assert.equal(publishBlock({ action: "create", ma: "K06" }), "held");
});

describe("intake refuses to mint or rename onto A16", { concurrency: 1 }, () => {
  let tmp = "";
  const prev: Record<string, string | undefined> = {};

  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "intake-a16-retired-"));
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

  test("a typed A16 is a 409 and the next A after A15 is A17", async () => {
    await assert.rejects(
      () => saveSubmission(blankSave({ kind: "A", newMa: "A16" })),
      (error: unknown) =>
        (error as { status?: number }).status === 409 && /retired/.test(String(error)),
    );
    await saveSubmission(blankSave({ kind: "A", newMa: "A15" }));
    const minted = await saveSubmission(blankSave({ kind: "A" }));
    assert.equal(minted.ma, "A17");
    await assert.rejects(
      () => saveSubmission(blankSave({ kind: "A", existingMa: "A15", newMa: "A16" })),
      (error: unknown) =>
        (error as { status?: number }).status === 409 && /retired/.test(String(error)),
    );
  });
});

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
