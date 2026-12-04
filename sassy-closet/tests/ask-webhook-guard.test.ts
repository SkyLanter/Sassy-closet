import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { createAsk, notifyWebhook } from "../lib/ask-store";

const realFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = realFetch;
  delete process.env.MINIBOSS_ASK_WEBHOOK_URL;
  delete process.env.MINIBOSS_ASK_WEBHOOK_KEY;
});

test("aborts a hung webhook after the timeout", { timeout: 5000 }, async () => {
  process.env.MINIBOSS_ASK_WEBHOOK_URL = "https://hooks.example.com/x";
  process.env.MINIBOSS_ASK_WEBHOOK_KEY = "hook-key";

  let captured: RequestInit | undefined;
  globalThis.fetch = ((
    _input: unknown,
    init?: RequestInit,
  ): Promise<Response> => {
    captured = init;
    return new Promise<Response>((_resolve, reject) => {
      const signal = init?.signal;
      assert.ok(signal, "fetch must receive an abort signal");
      signal.addEventListener("abort", () => reject(signal.reason), { once: true });
    });
  }) as unknown as typeof fetch;

  const keepAlive = setTimeout(() => {}, 5_000);
  try {
    const result = await notifyWebhook(createAsk("test question"), 20);
    assert.equal(result, false);
    assert.equal(captured?.signal?.aborted, true);
  } finally {
    clearTimeout(keepAlive);
  }
});

test("rejects unsafe or unparsable webhook URLs without fetching", { timeout: 5000 }, async () => {
  process.env.MINIBOSS_ASK_WEBHOOK_KEY = "hook-key";
  const credUrl = new URL("https://hooks.example.com/x");
  credUrl.username = "u";
  credUrl.password = "p";
  const urls = [
    "http://localhost.evil.com/x",
    "http://127.0.0.1.evil.com/x",
    "http://example.com/x",
    "file:///etc/passwd",
    credUrl.toString(),
    "not a url",
  ];

  for (const url of urls) {
    process.env.MINIBOSS_ASK_WEBHOOK_URL = url;
    let calls = 0;
    globalThis.fetch = (() => {
      calls += 1;
      return Promise.resolve(new Response("{}", { status: 200 }));
    }) as unknown as typeof fetch;

    assert.equal(await notifyWebhook(createAsk("test question")), false, url);
    assert.equal(calls, 0, url);
  }
});

test("allows https and loopback http webhooks", { timeout: 5000 }, async () => {
  process.env.MINIBOSS_ASK_WEBHOOK_KEY = "hook-key";

  for (const url of ["http://127.0.0.1:8787/x", "https://hooks.example.com/x"]) {
    process.env.MINIBOSS_ASK_WEBHOOK_URL = url;

    let calls = 0;
    globalThis.fetch = (() => {
      calls += 1;
      return Promise.resolve(new Response("{}", { status: 200 }));
    }) as unknown as typeof fetch;
    assert.equal(await notifyWebhook(createAsk("test question")), true, url);
    assert.equal(calls, 1, url);

    calls = 0;
    globalThis.fetch = (() => {
      calls += 1;
      return Promise.resolve(new Response("{}", { status: 500 }));
    }) as unknown as typeof fetch;
    assert.equal(await notifyWebhook(createAsk("test question")), false, url);
    assert.equal(calls, 1, url);
  }
});

test("sends auth headers and manual redirect on allowed URLs", { timeout: 5000 }, async () => {
  process.env.MINIBOSS_ASK_WEBHOOK_URL = "https://hooks.example.com/x";
  process.env.MINIBOSS_ASK_WEBHOOK_KEY = "hook-key";

  let captured: RequestInit | undefined;
  globalThis.fetch = ((
    _input: unknown,
    init?: RequestInit,
  ): Promise<Response> => {
    captured = init;
    return Promise.resolve(new Response("{}", { status: 200 }));
  }) as unknown as typeof fetch;

  assert.equal(await notifyWebhook(createAsk("test question")), true);
  const headers = captured?.headers as Record<string, string>;
  assert.equal(headers.authorization, "Bearer hook-key");
  assert.equal(headers["x-miniboss-ask-key"], "hook-key");
  assert.equal(captured?.redirect, "manual");

  process.env.MINIBOSS_ASK_WEBHOOK_URL = "http://example.com/x";
  let calls = 0;
  captured = undefined;
  globalThis.fetch = (() => {
    calls += 1;
    return Promise.resolve(new Response("{}", { status: 200 }));
  }) as unknown as typeof fetch;

  assert.equal(await notifyWebhook(createAsk("test question")), false);
  assert.equal(calls, 0);
  assert.equal(captured, undefined);
});

test("returns false when fetch throws a network error", { timeout: 5000 }, async () => {
  process.env.MINIBOSS_ASK_WEBHOOK_URL = "https://hooks.example.com/x";
  process.env.MINIBOSS_ASK_WEBHOOK_KEY = "hook-key";

  globalThis.fetch = (() =>
    Promise.reject(new Error("network down"))) as unknown as typeof fetch;

  assert.equal(await notifyWebhook(createAsk("test question")), false);
});
