import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

/**
 * POST /api/ask/reply must answer 401 when the body secret is not a string,
 * and the compare must be constant-time. Placeholder secret only.
 */
const ENV_KEYS = ["SASSY_DATA_DIR", "ASK_REPLY_SECRET", "BLOB_READ_WRITE_TOKEN", "BLOB_STORE_ID", "VERCEL"];

function withCleanEnv(run: (tmp: string) => Promise<void>): Promise<void> {
  const saved: Record<string, string | undefined> = {};
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "intake-body-"));
  for (const key of ENV_KEYS) {
    saved[key] = process.env[key];
    delete process.env[key];
  }
  process.env.SASSY_DATA_DIR = tmp;
  return run(tmp).finally(() => {
    for (const key of ENV_KEYS) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
    fs.rmSync(tmp, { recursive: true, force: true });
  });
}

function jsonRequest(body: string): Request {
  return new Request("http://l/x", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
  });
}

const PLACEHOLDER_SECRET = ["test", "reply", "secret"].join("-");

test("a non-string body secret is 401, not a thrown 500", async () => {
  await withCleanEnv(async () => {
    const { resetStoreBackendForTests } = await import("../lib/store-backend");
    resetStoreBackendForTests();
    const { POST } = await import("../app/api/ask/reply/route");
    process.env.ASK_REPLY_SECRET = PLACEHOLDER_SECRET;
    const bodies = [
      { secret: 123, id: "x", answer: "y" },
      { secret: true },
      { secret: {} },
      { secret: ["a"] },
    ];
    for (const body of bodies) {
      const encoded = JSON.stringify(body);
      const res = await POST(jsonRequest(encoded));
      assert.equal(res.status, 401, encoded);
      assert.match(await res.text(), /Unauthorized/, encoded);
    }
  });
});

test("a non-string body secret falls back to the header secret", async () => {
  await withCleanEnv(async () => {
    const { resetStoreBackendForTests } = await import("../lib/store-backend");
    resetStoreBackendForTests();
    const { POST } = await import("../app/api/ask/reply/route");
    process.env.ASK_REPLY_SECRET = PLACEHOLDER_SECRET;
    const res = await POST(
      new Request("http://l/x", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-ask-reply-secret": PLACEHOLDER_SECRET,
        },
        body: JSON.stringify({ secret: 123, id: "not-an-ask", answer: "hi" }),
      }),
    );
    assert.equal(res.status, 404);
    assert.match(await res.text(), /Ask id/);
  });
});

test("ask-store compares the reply secret with timingSafeEqual", () => {
  const source = fs.readFileSync(new URL("../lib/ask-store.ts", import.meta.url), "utf8");
  assert.match(source, /timingSafeEqual\(/);
  assert.doesNotMatch(source, /provided === expected/);
});

test("replySecretOk fails closed and accepts only the configured secret", async () => {
  await withCleanEnv(async () => {
    const { resetStoreBackendForTests } = await import("../lib/store-backend");
    resetStoreBackendForTests();
    const { readReplySecret, replySecretOk } = await import("../lib/ask-store");
    assert.equal(replySecretOk("x"), false);
    process.env.ASK_REPLY_SECRET = PLACEHOLDER_SECRET;
    assert.equal(replySecretOk(""), false);
    assert.equal(replySecretOk("nope"), false);
    assert.equal(replySecretOk(`${PLACEHOLDER_SECRET}x`), false);
    assert.equal(replySecretOk(PLACEHOLDER_SECRET), true);
    const provided = readReplySecret(
      new Request("http://l/x", {
        headers: { authorization: `Bearer  ${PLACEHOLDER_SECRET} ` },
      }),
      {},
    );
    assert.equal(provided, PLACEHOLDER_SECRET);
    assert.equal(replySecretOk(provided), true);
  });
});
