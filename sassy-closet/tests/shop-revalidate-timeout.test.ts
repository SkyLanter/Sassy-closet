import test from "node:test";
import assert from "node:assert/strict";

import { callShopRevalidate } from "../lib/shop-revalidate";

const URL_VALUE = "https://shop.example.com/api/admin/revalidate";
const SECRET_VALUE = "test-secret";

async function withConfig<T>(run: () => Promise<T>): Promise<T> {
  const previousUrl = process.env.SHOP_REVALIDATE_URL;
  const previousSecret = process.env.SHOP_REVALIDATE_SECRET;
  process.env.SHOP_REVALIDATE_URL = URL_VALUE;
  process.env.SHOP_REVALIDATE_SECRET = SECRET_VALUE;
  try {
    return await run();
  } finally {
    if (previousUrl === undefined) {
      delete process.env.SHOP_REVALIDATE_URL;
    } else {
      process.env.SHOP_REVALIDATE_URL = previousUrl;
    }
    if (previousSecret === undefined) {
      delete process.env.SHOP_REVALIDATE_SECRET;
    } else {
      process.env.SHOP_REVALIDATE_SECRET = previousSecret;
    }
  }
}

test("callShopRevalidate aborts a hung fetch after the timeout", { timeout: 5000 }, async () => {
  await withConfig(async () => {
    let captured: RequestInit | undefined;
    const stub = ((_input: RequestInfo | URL, init?: RequestInit) => {
      captured = init;
      return new Promise<Response>((_resolve, reject) => {
        const signal = init?.signal;
        if (!signal) {
          reject(new Error("missing signal"));
          return;
        }
        signal.addEventListener("abort", () => reject(signal.reason), { once: true });
      });
    }) as typeof fetch;

    const started = Date.now();
    const keepAlive = setTimeout(() => {}, 5_000);
    try {
      const result = await callShopRevalidate(stub, 20);
      const elapsed = Date.now() - started;

      assert.deepEqual(result, {
        ok: false,
        error: "Shop revalidate could not be reached.",
      });
      assert.equal(captured?.signal?.aborted, true);
      assert.ok(elapsed < 1000, `expected under 1s, took ${elapsed}ms`);
    } finally {
      clearTimeout(keepAlive);
    }
  });
});

test("callShopRevalidate passes an AbortSignal and succeeds on a fast response", { timeout: 5000 }, async () => {
  await withConfig(async () => {
    let captured: RequestInit | undefined;
    const stub = ((_input: RequestInfo | URL, init?: RequestInit) => {
      captured = init;
      return Promise.resolve(new Response("{}", { status: 200 }));
    }) as typeof fetch;

    const result = await callShopRevalidate(stub);

    assert.deepEqual(result, { ok: true });
    assert.ok(captured?.signal instanceof AbortSignal);
    assert.equal(captured?.signal?.aborted, false);
  });
});

test("callShopRevalidate reports a failed status", { timeout: 5000 }, async () => {
  await withConfig(async () => {
    const stub = (() =>
      Promise.resolve(new Response("{}", { status: 500 }))) as typeof fetch;

    const result = await callShopRevalidate(stub);

    assert.deepEqual(result, {
      ok: false,
      error: "Shop revalidate failed (500).",
    });
  });
});
