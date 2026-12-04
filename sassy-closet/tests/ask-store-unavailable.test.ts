import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { GET as askGet } from "../app/api/ask/[id]/route";
import { POST as askPost } from "../app/api/ask/route";
import { POST as miniBossPost } from "../app/api/mini-boss/route";
import { createAsk } from "../lib/ask-store";
import { resetStoreBackendForTests } from "../lib/store-backend";
import { STORE_UNAVAILABLE_VI } from "../lib/store-unavailable";

const ENV_KEYS = [
  "SASSY_DATA_DIR",
  "BLOB_READ_WRITE_TOKEN",
  "BLOB_STORE_ID",
  "BLOB_ACCESS",
  "SHOP_BLOB_READ_WRITE_TOKEN",
  "VERCEL",
  "MINIBOSS_ASK_WEBHOOK_URL",
  "MINIBOSS_ASK_WEBHOOK_KEY",
  "ASK_REPLY_SECRET",
] as const;

async function withCorruptStore(run: () => Promise<void>): Promise<void> {
  const saved = new Map<string, string | undefined>(ENV_KEYS.map((key) => [key, process.env[key]]));
  const dir = mkdtempSync(path.join(tmpdir(), "sassy-ask-store-"));
  try {
    for (const key of ENV_KEYS) delete process.env[key];
    writeFileSync(path.join(dir, "submissions.json"), "{not json");
    process.env.SASSY_DATA_DIR = dir;
    resetStoreBackendForTests();
    await run();
  } finally {
    for (const [key, value] of saved) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    resetStoreBackendForTests();
    rmSync(dir, { recursive: true, force: true });
  }
}

function jsonRequest(url: string, body: unknown): Request {
  return new Request(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function assertStoreUnavailable(response: Response): Promise<void> {
  assert.equal(response.status, 503);
  assert.match(response.headers.get("cache-control") ?? "", /no-store/);
  const body = (await response.json()) as Record<string, unknown>;
  assert.equal(body.ok, false);
  assert.equal(body.error, STORE_UNAVAILABLE_VI);
  assert.equal(body.storeUnavailable, true);
}

test("POST /api/mini-boss returns 503 when the store cannot be read", { timeout: 5000 }, async () => {
  await withCorruptStore(async () => {
    const response = await miniBossPost(
      jsonRequest("http://localhost/api/mini-boss", { question: "còn A01" }),
    );
    await assertStoreUnavailable(response);
  });
});

test("POST /api/ask returns 503 when the store cannot be read", { timeout: 5000 }, async () => {
  await withCorruptStore(async () => {
    const response = await askPost(jsonRequest("http://localhost/api/ask", { question: "còn A01" }));
    await assertStoreUnavailable(response);
  });
});

test(
  "GET /api/ask/[id] returns 503 for a timed-out waiting ask when the store cannot be read",
  { timeout: 5000 },
  async () => {
    await withCorruptStore(async () => {
      const record = createAsk("còn A01");
      record.created_at = new Date(Date.now() - 60_000).toISOString();
      try {
        const response = await askGet(new Request(`http://localhost/api/ask/${record.id}`), {
          params: Promise.resolve({ id: record.id }),
        });
        await assertStoreUnavailable(response);
      } finally {
        const bag = (globalThis as typeof globalThis & { __sassyAsks?: Map<string, unknown> })
          .__sassyAsks;
        bag?.delete(record.id);
      }
    });
  },
);

test("POST /api/ask still returns 400 for a blank question", { timeout: 5000 }, async () => {
  await withCorruptStore(async () => {
    const response = await askPost(jsonRequest("http://localhost/api/ask", { question: "" }));
    assert.equal(response.status, 400);
  });
});
