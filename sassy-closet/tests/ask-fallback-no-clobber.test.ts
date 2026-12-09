import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { POST } from "../app/api/ask/route";
import { applyLocalFallback, createAsk, getAsk, replyAsk } from "../lib/ask-store";

const realFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = realFetch;
  delete process.env.MINIBOSS_ASK_WEBHOOK_URL;
  delete process.env.MINIBOSS_ASK_WEBHOOK_KEY;
});

function askRequest(question: string): Request {
  return new Request("http://localhost/api/ask", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ question }),
  });
}

/** A webhook that answers 504 after the relay has already posted the real reply. */
function relayRepliesThenFails(answer: string): { replyIds: string[] } {
  const replyIds: string[] = [];
  globalThis.fetch = ((_input: unknown, init?: RequestInit): Promise<Response> => {
    const body = JSON.parse(String(init?.body ?? "{}")) as { id?: string };
    const id = String(body.id ?? "");
    replyIds.push(id);
    replyAsk(id, answer);
    return Promise.resolve(new Response("", { status: 504 }));
  }) as unknown as typeof fetch;
  return { replyIds };
}

test("a relay reply survives the local fallback that a failed webhook triggers", async () => {
  process.env.MINIBOSS_ASK_WEBHOOK_URL = "https://hooks.example.com/ask";
  process.env.MINIBOSS_ASK_WEBHOOK_KEY = "hook-key";
  const { replyIds } = relayRepliesThenFails("Boss reply");

  const response = await POST(askRequest("còn A03 không"));
  assert.equal(response.status, 200);
  const body = (await response.json()) as Record<string, unknown>;
  assert.equal(body.status, "ready");
  assert.equal(body.source, "relay");
  assert.equal(body.offline, false);
  assert.equal(body.answer, "Boss reply");
  assert.deepEqual(replyIds, [body.id]);
});

test("the stored record keeps the relay answer, not the local one", async () => {
  process.env.MINIBOSS_ASK_WEBHOOK_URL = "https://hooks.example.com/ask";
  process.env.MINIBOSS_ASK_WEBHOOK_KEY = "hook-key";
  relayRepliesThenFails("Boss reply");

  const response = await POST(askRequest("viết caption A03"));
  const body = (await response.json()) as { id: string };
  const stored = await getAsk(body.id);
  assert.ok(stored);
  assert.equal(stored.answer, "Boss reply");
  assert.equal(stored.source, "relay");
  assert.equal(stored.offline, false);
});

test("a fallback still answers when the webhook fails and nothing replied", async () => {
  process.env.MINIBOSS_ASK_WEBHOOK_URL = "https://hooks.example.com/ask";
  process.env.MINIBOSS_ASK_WEBHOOK_KEY = "hook-key";
  globalThis.fetch = (() => Promise.resolve(new Response("", { status: 504 }))) as unknown as typeof fetch;

  const response = await POST(askRequest("còn A03 không"));
  assert.equal(response.status, 200);
  const body = (await response.json()) as Record<string, unknown>;
  assert.equal(body.status, "ready");
  assert.equal(body.source, "local");
  assert.equal(body.offline, true);
  assert.ok(String(body.answer ?? "").length > 0);
});

test("no webhook configured still answers locally", async () => {
  const response = await POST(askRequest("còn A03 không"));
  assert.equal(response.status, 200);
  const body = (await response.json()) as Record<string, unknown>;
  assert.equal(body.source, "local");
  assert.equal(body.offline, true);
});

test("an already-ready ask is never overwritten by a later fallback", async () => {
  const record = createAsk("còn A03 không");
  replyAsk(record.id, "Boss reply");
  const after = await applyLocalFallback(record);
  assert.equal(after.answer, "Boss reply");
  assert.equal(after.source, "relay");
  assert.equal(after.offline, false);
});

test("a reply that lands while the local answer is being built wins", async () => {
  // applyLocalFallback() reads the store, then awaits the local desk; the relay reply
  // arrives in that window. Without the after-await guard the local text wins.
  const record = createAsk("còn A03 không");
  const pending = applyLocalFallback(record);
  replyAsk(record.id, "Boss reply");
  const after = await pending;
  assert.equal(after.status, "ready");
  assert.equal(after.answer, "Boss reply");
  assert.equal(after.source, "relay");
  assert.equal(after.offline, false);
  const stored = await getAsk(record.id);
  assert.equal(stored?.answer, "Boss reply");
});

test("a fallback still writes locally when no reply arrives during the await", async () => {
  const record = createAsk("còn A03 không");
  const after = await applyLocalFallback(record);
  assert.equal(after.status, "ready");
  assert.equal(after.source, "local");
  assert.equal(after.offline, true);
  assert.ok(after.answer.length > 0);
});
